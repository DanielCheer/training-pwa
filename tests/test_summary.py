"""v144 post-workout summary: summary_common (when it is due, the context, the prompt, the answer check),
workout-summary.py (one headless call, one retry on a rejected answer, the backoff, the inbox entry) and serve.py
(spawn once per workout, the one re-armable timer). Never calls the real claude CLI (run_claude / subprocess are
replaced) and every app dir is a tmp fixture."""
import json
import os
import re
import time
from datetime import datetime, timezone, timedelta

import pytest

from conftest import load_script, REPO, write_server_json, claude_stream
import food_common as fc
import summary_common as sc

CFG = {'model': None, 'enabled': True, 'idleMin': 30, 'minSets': 3, 'foodDays': 3, 'maxAgeH': 48, 'maxPerDay': 2}
D = '2026-12-09'
NOW = datetime(2026, 12, 9, 23, 0, tzinfo=timezone.utc)
LIMITS = {'items': 4, 'chars': 240}
LIMIT = "claude error: You've hit your weekly limit · resets 7am (America/Toronto)"


def iso(dt):
    return dt.strftime('%Y-%m-%dT%H:%M:%SZ')


def ctx(last=NOW - timedelta(minutes=40), ended=None, date=D, **extra):
    c = {'v': 1, 'date': date, 'day': 'wed', 'sess': 'pull', 'focus': 'Pull', 'note': '', 'name': 'Alex',
         'phase': {'i': 1, 'n': 'Build', 'held': True}, 'week': 9, 'goal': {'bw': 170, 'bfPct': 12}, 'repCap': 7,
         'dayTargets': {'kcal': [2600, 2800], 'p': [150, 170], 'c': [300, 340], 'f': [70, 90]},
         'nutrients': [{'k': 'sugar', 'label': 'Sugar', 'tgt': [0, 100], 'kind': 'ceil'}],
         'shakes': [{'id': 'shake-1', 'n': 'Whey shake', 'kcal': 242, 'p': 32, 'c': 15, 'f': 7}],
         'lifts': [{'slot': 'main0', 'sec': 'main', 'exercise': 'Barbell Row', 'rx': '3 × 5–6', 'ld': 'bar', 'timed': False,
                    'hold': None, 'target': {'kind': 'beat-reps', 'weight': 135, 'unit': 'lb', 'text': '135 lb · beat 6 reps at this weight'}},
                   {'slot': 'main1', 'sec': 'main', 'exercise': 'Knee Iso Hold', 'rx': '3 × 45 s', 'ld': 'hold', 'timed': True,
                    'hold': 'knee rehab', 'target': None}],
         'lastSetAt': iso(last) if last else None, 'endedAt': iso(ended) if ended else None}
    c.update(extra)
    return c


def sets(n, date=D, ex='Barbell Row'):
    return [{'id': 'w-%s-%d' % (date, i), 'date': date, 'day': 'wed', 'exercise': ex, 'weight': 135, 'sets': 1, 'reps': 6,
             'ld': 'bar', 'unit': 'lb'} for i in range(n)]


def LS(c=None, n=4, extra=None):
    ls = {'dj-workout-ctx': json.dumps(c if c is not None else ctx()), 'dj-workout-log': json.dumps(sets(n))}
    ls.update(extra or {})
    return ls


# ---------- when it is due ----------

@pytest.mark.parametrize('case,ls,state,af,want', [
    ('no context', {'dj-workout-log': json.dumps(sets(4))}, {}, {}, (False, 'no-context')),
    ('too few sets', 'few', {}, {}, (False, 'few-sets')),
    ('idle reached', 'idle', {}, {}, (True, 'due')),
    ('still training', 'busy', {}, {}, (False, 'waiting-idle')),
    ('ended now', 'ended', {}, {}, (True, 'due')),
    ('too old', 'old', {}, {}, (False, 'too-old')),
    ('already summarised', 'idle', {'done': {D: {'count': 1, 'sets': 4, 'endedAt': None}}}, {}, (False, 'already')),
    ('ended again with more sets', 'ended6', {'done': {D: {'count': 1, 'sets': 4, 'endedAt': None}}}, {}, (True, 'due')),
    ('ended again, max per day', 'ended6', {'done': {D: {'count': 2, 'sets': 4, 'endedAt': None}}}, {}, (False, 'already')),
    ('ended again, no new sets', 'ended', {'done': {D: {'count': 1, 'sets': 4, 'endedAt': None}}}, {}, (False, 'already')),
    ('summary backed off', 'idle', {'autoRetryAt': iso(NOW + timedelta(hours=2))}, {}, (False, 'backed-off')),
    ('meal count backed off (usage limit)', 'idle', {}, {'autoRetryAt': iso(NOW + timedelta(hours=8))}, (False, 'backed-off')),
])
def test_summary_due_matrix(case, ls, state, af, want):
    ls = {'few': LS(n=2), 'idle': LS(), 'busy': LS(ctx(last=NOW - timedelta(minutes=10))),
          'ended': LS(ctx(last=NOW - timedelta(minutes=2), ended=NOW)), 'old': LS(ctx(last=NOW - timedelta(hours=60))),
          'ended6': LS(ctx(last=NOW - timedelta(minutes=2), ended=NOW), n=6)}.get(ls, ls) if isinstance(ls, str) else ls
    due, why, nxt = sc.summary_due(ls, state, af, CFG, NOW)
    assert (due, why) == want, case
    if why == 'waiting-idle':
        assert nxt == NOW - timedelta(minutes=10) + timedelta(minutes=30)
    if why == 'backed-off':
        assert nxt is not None and nxt > NOW


@pytest.mark.parametrize('block,ok', [
    (CFG, True), (dict(CFG, model='claude-sonnet-4-5'), True), (dict(CFG, idleMin=2), False),
    (dict(CFG, enabled='yes'), False), (dict(CFG, model=''), False), ({k: v for k, v in CFG.items() if k != 'maxPerDay'}, False),
    (dict(CFG, extra=1), False)])
def test_summary_config_is_validated(tmp_path, block, ok):
    write_server_json(tmp_path, summary=block)
    if ok:
        assert sc.load_summary_cfg(str(tmp_path)) == block
    else:
        with pytest.raises(sc.SummaryConfigError):
            sc.load_summary_cfg(str(tmp_path))


def test_no_block_means_off(tmp_path):
    assert sc.load_summary_cfg(str(tmp_path)) is None
    write_server_json(tmp_path)
    assert sc.load_summary_cfg(str(tmp_path)) is None


def test_the_limits_and_the_roll_hour_come_from_app_config():
    cfg = os.path.join(str(REPO), 'app', 'config.js')
    assert sc.load_limits(cfg) == LIMITS and sc.load_food_roll_hour(cfg) == 4


# ---------- the context ----------

def food_ls(extra_meals=(), shared=()):
    meals = [{'id': 'f-c', 'n': 'Chicken rice', 'kcal': 650, 'p': 50, 'c': 70, 'f': 12, 'sugar': 3, 'at': '2026-12-09T17:00:00Z'},
             {'id': 'f-ans', 'n': '', 'pending': True, 'at': '2026-12-09T19:00:00Z', 'photo': 'food-photos/x.jpg',
              'draft': {'kcal': 777.7, 'p': 11, 'c': 99, 'f': 33}},
             {'id': 'f-wait', 'n': 'Burrito bowl', 'pending': True, 'at': '2026-12-09T21:00:00Z',
              'draft': {'kcal': 654.3, 'p': 7, 'c': 77, 'f': 21}}] + list(extra_meals)
    return LS(extra={'dj-foodlog-' + D: json.dumps(meals)})


ANSWER = [{'id': 'u-1', 'type': 'food-update', 'date': D, 'target': 'f-ans', 'n': 'Pho', 'kcal': 800, 'p': 40, 'c': 100, 'f': 20}]


def test_food_side_counts_finals_and_inbox_answers_flags_the_rest_and_never_a_draft():
    c = sc.build_context(food_ls(), ANSWER, {}, CFG, NOW, 4)
    days = c['food']['days']
    assert [d['date'] for d in days] == ['2026-12-07', '2026-12-08', D]
    today = days[-1]
    assert [m['name'] for m in today['meals']] == ['Chicken rice', 'Pho'], 'counted + the inbox-answered pending meal'
    assert today['totals']['kcal'] == 1450 and today['totals']['p'] == 90 and today['totals']['sugar'] == 3
    assert today['uncounted'] == ['Burrito bowl'] and today['incomplete'] is True
    assert 'inProgressAsOf' in today and 'inProgressAsOf' not in days[0]
    blob = json.dumps(c)
    for n in ('777.7', '654.3', '777', '654'):
        assert n not in blob, 'a local draft number reached the summary context'


def test_a_1am_meal_belongs_to_the_previous_food_day():
    at_2am = datetime(2026, 12, 10, 2, 0).astimezone()   # local 02:00 on the 10th: still food day the 9th
    late = {'id': 'f-late', 'n': 'Late noodles', 'kcal': 500, 'p': 20, 'c': 70, 'f': 15,
            'at': datetime(2026, 12, 10, 1, 0).astimezone().astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')}
    c = sc.build_context(food_ls([late]), ANSWER, {}, CFG, at_2am, 4)
    today = c['food']['days'][-1]
    assert today['date'] == D and 'inProgressAsOf' in today
    late_row = [m for m in today['meals'] if m['name'] == 'Late noodles'][0]
    assert late_row['hour'] == '01:00'


def test_workout_side_has_todays_sets_history_targets_and_notes_by_slot():
    log = sets(3, '2026-12-02') + sets(2, '2026-11-25') + sets(4)
    log[-1]['drops'] = [{'weight': 95, 'reps': 8}]
    ls = LS(extra={'dj-workout-log': json.dumps(log),
                   'dj-exlog-archive': json.dumps([{'slot': 'wedmain1', 'exercise': 'Knee Iso Hold', 'date': D, 'note': 'knee 2/10'},
                                                   {'slot': 'wedmain0', 'exercise': 'Barbell Row', 'date': '2026-12-02', 'note': 'old'}]),
                   'dj-exlog-wedmain0': json.dumps([{'d': D, 't': 'grip gave out on set 4'}, {'d': '2026-12-01', 't': 'older'}]),
                   'dj-bw-log': json.dumps([{'d': '2026-12-06', 'w': 165.2}]),
                   'dj-cardio-log': json.dumps([{'id': 'c1', 'date': D, 'activity': 'Bike', 'min': 10}])})
    w = sc.build_context(ls, [], {'lastNext': {'pull': ['Row 140 lb']}}, CFG, NOW, 4)['workout']
    assert len(w['sets']) == 4 and w['sets'][-1]['drops'] == [{'weight': 95, 'reps': 8}]
    assert [h['date'] for h in w['history']['Barbell Row']] == ['2026-11-25', '2026-12-02']
    assert w['lifts'][0]['target']['kind'] == 'beat-reps' and w['lifts'][1]['hold'] == 'knee rehab'
    assert {'exercise': 'Knee Iso Hold', 'note': 'knee 2/10'} in w['notes']
    assert {'exercise': 'Barbell Row', 'note': 'grip gave out on set 4'} in w['notes'], 'a live slot note is named through the context slot'
    assert not any(n['note'] in ('old', 'older') for n in w['notes'])
    assert w['cardio'] == [{'activity': 'Bike', 'min': 10}] and w['previousNext'] == ['Row 140 lb']


def test_prompt_has_the_brief_and_the_generic_rules_and_public_code_has_no_personal_numbers():
    p = sc.build_prompt('OWNER BRIEF: train hard', sc.build_context(food_ls(), ANSWER, {}, CFG, NOW, 4), LIMITS)
    assert p.startswith("## The owner's rules (authoritative)\nOWNER BRIEF: train hard")
    assert 'No medical diagnosis' in p and 'never call it a shortfall' in p and 'Do not write the terms RIR, RPE' in p
    assert 'at most 4 items' in p and 'at most 240 characters' in p
    for f in ('summary_common.py', 'workout-summary.py'):
        src = (REPO / f).read_text(encoding='utf-8')
        # personal rules (targets, allergies, habits) live in private/summary-brief.md: no amount with a unit here
        hits = re.findall(r'(?<![\w.])\d+(?:\.\d+)?\s*(?:lb|lbs|kg|g|kcal|%)(?![\w-])', src)
        assert not hits, '%s hardcodes %s: personal numbers belong in private/summary-brief.md' % (f, hits)


# ---------- the answer ----------

GOOD = {'headline': 'Strong pull day.', 'progress': ['Row 135 x 6 on every set.'], 'improve': [], 'add': ['Face pulls 2 x 15.'],
        'goal': 'On track.', 'next': ['Row 140 lb, beat 5 reps.'], 'food': {'verdict': 'Protein was short.', 'changes': ['Add the whey shake.']},
        'flags': []}


@pytest.mark.parametrize('mut,why', [
    (lambda o: o.pop('flags'), 'shape'), (lambda o: o.update(extra='x'), 'shape'), (lambda o: o.update(progress='x'), 'shape'),
    (lambda o: o.update(headline=''), 'shape'), (lambda o: o.update(goal='x' * 241), 'shape'),
    (lambda o: o.update(next=['a', 'b', 'c', 'd', 'e']), 'shape'), (lambda o: o['food'].update(changes='x'), 'shape'),
    (lambda o: o.update(improve=['Leave 2 RIR on rows.']), 'rule'), (lambda o: o.update(add=['Stop at RPE 8.']), 'rule'),
    (lambda o: o['food'].update(verdict='Keep 1 rep in reserve.'), 'rule')])
def test_validate_rejects_wrong_shapes_too_long_and_banned_terms(mut, why):
    o = json.loads(json.dumps(GOOD))
    mut(o)
    out, err = sc.validate_summary(o, LIMITS)
    assert out is None and err.startswith(why + ':')


def test_validate_accepts_a_good_answer_and_parse_strips_fences():
    out, err = sc.validate_summary(sc.parse_answer('```json\n' + json.dumps(GOOD) + '\n```'), LIMITS)
    assert err is None and out == GOOD


# ---------- workout-summary.py end to end ----------

def make_app(tmp_path, ls=None, shared=(), cfg=CFG, brief='Train to failure.'):
    (tmp_path / 'app').mkdir(exist_ok=True)
    (tmp_path / 'app' / 'config.js').write_text((REPO / 'app' / 'config.js').read_text(encoding='utf-8'), encoding='utf-8')
    (tmp_path / 'private').mkdir(exist_ok=True)
    if brief:
        (tmp_path / 'private' / 'summary-brief.md').write_text(brief, encoding='utf-8')
    write_server_json(tmp_path, summary=cfg)
    (tmp_path / 'device-logs.json').write_text(json.dumps({'v': 2, 'pushedAt': iso(NOW), 'seq': 1, 'ls': ls or LS()}), encoding='utf-8')
    (tmp_path / 'shared-log.json').write_text(json.dumps({'v': 1, 'entries': list(shared)}), encoding='utf-8')
    return load_script('workout-summary.py', [str(tmp_path), '--trigger=push'])


def entries(tmp_path):
    return json.loads((tmp_path / 'shared-log.json').read_text(encoding='utf-8'))['entries']


def state(tmp_path):
    return json.loads((tmp_path / 'summary-state.json').read_text(encoding='utf-8'))


def test_a_good_answer_writes_one_inbox_entry_and_the_state(tmp_path, monkeypatch):
    ws = make_app(tmp_path)
    seen = []
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: seen.append(p) or (json.dumps(GOOD), None))
    assert ws.main(NOW) == 0
    (e,) = entries(tmp_path)
    assert e['id'] == 'ws-%s-1' % D and e['type'] == 'workout-summary' and e['date'] == D and e['sets'] == 4
    assert e['sess'] == 'pull' and e['sections'] == GOOD and e['model'] == 'default'
    st = state(tmp_path)
    assert st['lastResult'] == 'written' and st['queued'] is None and st['done'][D]['count'] == 1 and st['done'][D]['sets'] == 4
    assert st['lastNext'] == {'pull': GOOD['next']} and st['autoRetryAt'] is None
    assert len(seen) == 1 and 'Train to failure.' in seen[0]
    # the same workout is not summarised twice
    assert ws.main(NOW) == 0 and len(seen) == 1 and len(entries(tmp_path)) == 1


def test_a_lost_summary_state_never_reuses_an_id_the_inbox_has(tmp_path, monkeypatch):
    """v158: with summary-state.json gone the count restarts at 1; ws-<date>-1 is already in the inbox (and the
    phone's ledger), so the new summary takes the next free id instead of being skipped (or refused) as a repeat."""
    old = {'id': 'ws-%s-1' % D, 'type': 'workout-summary', 'date': D, 'day': 'thu', 'sess': 'pull', 'sets': 2,
           'model': 'default', 'at': iso(NOW), 'sections': GOOD}
    ws = make_app(tmp_path, shared=[old])
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: (json.dumps(GOOD), None))
    assert ws.main(NOW) == 0
    assert [e['id'] for e in entries(tmp_path)] == ['ws-%s-1' % D, 'ws-%s-2' % D]


def test_a_limit_backs_off_writes_no_entry_and_keeps_the_workout_queued(tmp_path, monkeypatch):
    ws = make_app(tmp_path)
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: (None, LIMIT))
    assert ws.main(NOW) == 1
    assert entries(tmp_path) == []
    st = state(tmp_path)
    assert st['lastResult'] == 'estimator-error' and st['limit'] is True and st['queued'] == {'date': D, 'sets': 4}
    assert fc.parse_iso(st['autoRetryAt']) > NOW


def test_a_rule_violation_is_asked_once_more_then_recorded_never_written(tmp_path, monkeypatch):
    ws = make_app(tmp_path)
    bad = dict(GOOD, improve=['Leave 2 RIR.'])
    calls = []
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: calls.append(p) or (json.dumps(bad), None))
    assert ws.main(NOW) == 1
    assert len(calls) == 2 and 'Your previous answer was rejected' in calls[1] and 'rule:' in calls[1]
    assert entries(tmp_path) == [] and state(tmp_path)['lastResult'] == 'rule-violation'
    # a fixed answer on the retry is written
    (tmp_path / 'summary-state.json').unlink()
    answers = iter([json.dumps(bad), json.dumps(GOOD)])
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: (next(answers), None))
    assert ws.main(NOW) == 0 and len(entries(tmp_path)) == 1


def test_a_missing_brief_is_a_config_error(tmp_path, monkeypatch):
    ws = make_app(tmp_path, brief=None)
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: pytest.fail('no call without the brief'))
    assert ws.main(NOW) == 1 and state(tmp_path)['lastResult'] == 'config-error'


def test_run_claude_with_no_tools_sends_an_empty_tools_list(tmp_path, monkeypatch):
    calls = []

    class P:
        returncode, stderr = 0, ''
        stdout = claude_stream('{}')
    monkeypatch.setattr(fc.subprocess, 'run', lambda cmd, **k: calls.append(cmd) or P())
    text, err = fc.run_claude(str(tmp_path), 'x', 'claude-sonnet-4-5', (), 60, lambda m: None, claude='claude')
    cmd = calls[0]
    assert err is None and cmd[cmd.index('--tools') + 1] == '' and '--allowedTools' not in cmd
    assert fc.CLAUDE_DENY in cmd and cmd[-2:] == ['--model', 'claude-sonnet-4-5']


# ---------- serve.py ----------

import serve


class FakeTimer:
    armed = []

    def __init__(self, delay, fn):
        self.delay, self.fn, self.cancelled = delay, fn, False
        FakeTimer.armed.append(self)

    def start(self):
        pass

    def cancel(self):
        self.cancelled = True


@pytest.fixture
def route(tmp_path, monkeypatch):
    serve.set_app_dir(str(tmp_path))
    (tmp_path / 'workout-summary.py').write_text('# stand-in', encoding='utf-8')
    write_server_json(tmp_path, summary=CFG)
    spawned = []
    monkeypatch.setattr(fc, 'spawn_detached', lambda app_dir, script, trigger: spawned.append((script, trigger)))
    FakeTimer.armed = []
    yield spawned
    serve.arm_summary_timer(None)
    serve.set_app_dir(os.path.dirname(serve.__file__))


def test_a_due_workout_spawns_the_summary_once(route, tmp_path):
    assert serve.maybe_spawn_summary(LS(), NOW, timer=FakeTimer) == 'spawned'
    assert route == [('workout-summary.py', 'push')]
    (tmp_path / 'summary.lock').write_text(json.dumps({'staleAfter': time.time() + 600}), encoding='utf-8')
    assert serve.maybe_spawn_summary(LS(), NOW, timer=FakeTimer) == 'running' and len(route) == 1
    (tmp_path / 'summary.lock').unlink()
    (tmp_path / 'summary-state.json').write_text(json.dumps({'done': {D: {'count': 1, 'sets': 4, 'endedAt': None}}}), encoding='utf-8')
    assert serve.maybe_spawn_summary(LS(), NOW, timer=FakeTimer) == 'not-due:already' and len(route) == 1


def test_mid_workout_the_timer_arms_for_last_set_plus_idle(route):
    last = NOW - timedelta(minutes=10)
    assert serve.maybe_spawn_summary(LS(ctx(last=last)), NOW, timer=FakeTimer) == 'not-due:waiting-idle'
    assert route == [] and len(FakeTimer.armed) == 1
    assert abs(FakeTimer.armed[0].delay - (20 * 60 + 1)) < 1
    # another set lands: the one timer is re-armed, never a second
    assert serve.maybe_spawn_summary(LS(ctx(last=NOW)), NOW, timer=FakeTimer) == 'not-due:waiting-idle'
    assert FakeTimer.armed[0].cancelled and not FakeTimer.armed[1].cancelled and abs(FakeTimer.armed[1].delay - (30 * 60 + 1)) < 1


@pytest.mark.parametrize('why', ['no block', 'disabled', 'summary.off'])
def test_off_spawns_nothing(route, tmp_path, why):
    if why == 'no block':
        write_server_json(tmp_path)
    elif why == 'disabled':
        write_server_json(tmp_path, summary=dict(CFG, enabled=False))
    else:
        (tmp_path / 'summary.off').write_text('', encoding='utf-8')
    assert serve.maybe_spawn_summary(LS(), NOW, timer=FakeTimer) == 'off' and route == []


def test_a_bad_config_never_breaks_the_push(route, tmp_path):
    write_server_json(tmp_path, summary={'model': None})
    assert serve.maybe_spawn_summary(LS(), NOW, timer=FakeTimer) == 'error' and route == []
    assert 'ERROR' in (tmp_path / 'summary.log').read_text(encoding='utf-8')


# ---------- v145: local estimates in the summary ----------

def est_ls(draft_on_phone=True, hold=None):
    rec = {'kcal': 712, 'p': 39, 'c': 80, 'f': 25.4, 'of': {'n': 'beef rice', 'photo': ''}, 'at': '2026-12-09T22:48:57Z'}
    if hold:
        rec['hold'] = hold
    meal = {'id': 'f-est', 'n': 'beef rice', 'pending': True, 'at': '2026-12-09T22:46:30Z'}
    if draft_on_phone:
        meal['draft'] = rec
    return food_ls([meal]), rec


def test_a_countable_local_estimate_is_named_approximate_and_not_uncounted():
    ls, _ = est_ls()
    today = sc.build_context(ls, ANSWER, {}, CFG, NOW, 4)['food']['days'][-1]
    assert today['estimated'] == [{'name': 'beef rice', 'by': 'local model', 'kcal': 712, 'p': 39, 'c': 80, 'f': 25.4}]
    assert today['totals']['kcal'] == 1450, 'totals stay finals only'
    assert today['totalsWithEstimates']['kcal'] == 2162 and today['totalsWithEstimates']['p'] == 129
    assert today['uncounted'] == ['Burrito bowl'], 'f-wait has a draft without `of`: nothing countable, still uncounted'


def test_a_draft_only_on_the_pc_counts_too_and_a_duplicate_or_held_one_does_not():
    ls, rec = est_ls(draft_on_phone=False)
    day = lambda **kw: sc.build_context(ls, ANSWER, {}, CFG, NOW, 4, **kw)['food']['days'][-1]
    assert [x['name'] for x in day(drafts={'f-est': rec})['estimated']] == ['beef rice'], "draft-state.json's draft is used"
    assert day(drafts={'f-est': rec}, dup_ids={'f-est'})['estimated'] == [], 'the final count called it a duplicate'
    assert 'beef rice' in day()['uncounted'], 'no draft anywhere: uncounted'
    ls2, _ = est_ls(hold='placeholder')
    assert sc.build_context(ls2, ANSWER, {}, CFG, NOW, 4)['food']['days'][-1]['estimated'] == []


def test_estimate_bias_mirrors_the_app_median_and_rounding():
    def fin(i, k, p, dk, dp, hold=None):
        d = {'kcal': dk, 'p': dp}
        if hold:
            d['hold'] = hold
        return {'id': i, 'n': i, 'kcal': k, 'p': p, 'c': 1, 'f': 1, 'draft': d}
    meals = [fin('a', 1000, 50, 660, 30), fin('b', 500, 40, 400, 30), fin('c', 1000, 50, 700, 40), fin('d', 1000, 50, 900, 50),
             fin('e', 1000, 50, 1050, 55), fin('m', 800, 40, 400, 20), fin('h', 1000, 50, 100, 5, hold='placeholder')]
    ls = {'dj-foodlog-2026-10-16': json.dumps(meals)}
    assert fc.estimate_bias(ls, 5) == {'meals': 6, 'kcalPct': -25, 'proteinPct': -22}, 'same numbers as harness P45 (-22.5 -> -22)'
    assert fc.estimate_bias(ls, 7) is None
    real = {'dj-foodlog-2026-12-14': json.dumps([fin('f-1797288390700-vdrvky', 1074, 65, 712, 39)])}
    assert fc.estimate_bias(real, 1) == {'meals': 1, 'kcalPct': -34, 'proteinPct': -40}


def test_bias_threshold_comes_from_app_config_and_the_prompt_explains_estimates():
    assert sc.load_bias_min_n(os.path.join(str(REPO), 'app', 'config.js')) == 5
    ls, _ = est_ls()
    ctx = sc.build_context(ls, ANSWER, {}, CFG, NOW, 4, bias_min_n=5)
    assert ctx['food']['localEstimateBias'] is None, 'no compared meals yet'
    p = sc.build_prompt('BRIEF', ctx, LIMITS)
    assert 'totalsWithEstimates' in p and 'localEstimateBias' in p


def test_draft_inputs_for_summary_reads_both_state_files():
    drafts, dups = sc.draft_inputs_for_summary({'drafts': {'f-1': {'kcal': 1}}},
                                               {'skipped': [{'id': 'f-2', 'duplicateOf': 'f-0'}, {'id': 'f-3', 'reason': 'x'}]})
    assert drafts == {'f-1': {'kcal': 1}} and dups == {'f-2'}
    assert sc.draft_inputs_for_summary(None, None) == ({}, set())


# ---------- v146: a custom workout that replaced the program ----------

def test_a_custom_workout_is_off_program_no_previous_next_and_one_prompt_line():
    state = {'lastNext': {'pull': ['Row 140 lb'], 'custom': ['stale']}}
    plain = sc.build_context(LS(), [], state, CFG, NOW, 4)
    assert 'custom' not in plain['workout'] and plain['workout']['previousNext'] == ['Row 140 lb']
    assert 'Off-program session' not in sc.build_prompt('B', plain, LIMITS)
    for flag in ('Friends routine', True):
        w = sc.build_context(LS(ctx(sess='custom', custom=flag)), [], state, CFG, NOW, 4)
        assert w['workout']['custom'] == flag and w['workout']['previousNext'] == [], 'no carry-over from any session'
        p = sc.build_prompt('B', w, LIMITS)
        assert p.count('Off-program session') == 1 and p.index('Off-program session') < p.index('## Context (JSON)')
    for bad in ('', '  ', 0, False, None, ['x']):
        assert sc.off_program(ctx(custom=bad)) is None


def test_a_custom_workout_summary_writes_no_last_next(tmp_path, monkeypatch):
    ws = make_app(tmp_path, ls=LS(ctx(sess='custom', custom='Friends routine')))
    (tmp_path / 'summary-state.json').write_text(json.dumps({'v': 1, 'lastNext': {'pull': ['Row 140 lb']}}), encoding='utf-8')
    seen = []
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: seen.append(p) or (json.dumps(GOOD), None))
    assert ws.main(NOW) == 0
    (e,) = entries(tmp_path)
    assert e['sess'] == 'custom' and e['sections'] == GOOD
    st = state(tmp_path)
    assert st['lastResult'] == 'written' and st['lastNext'] == {'pull': ['Row 140 lb']}, 'the program session carry-over is untouched'
    assert 'Off-program session' in seen[0] and '"custom": "Friends routine"' in seen[0]


# ---------- v147: exercises added to / removed from today's program ----------

def test_day_edits_reach_the_context_and_add_one_prompt_rule():
    plain = sc.build_context(LS(), [], {}, CFG, NOW, 4)
    assert 'removed' not in plain['workout'] and 'Day edits' not in sc.build_prompt('B', plain, LIMITS)
    removed = [{'slot': 'main2', 'exercise': 'Leg Extension'}]
    w = sc.build_context(LS(ctx(removed=removed)), [], {}, CFG, NOW, 4)
    assert w['workout']['removed'] == removed
    p = sc.build_prompt('B', w, LIMITS)
    assert p.count('Day edits') == 1 and p.index('Day edits') < p.index('## Context (JSON)')
    lifts = ctx()['lifts'] + [{'slot': 'main2', 'sec': 'main', 'exercise': 'Leg Press', 'added': True, 'rx': '3 × 6', 'ld': 'sled',
                               'timed': False, 'hold': None, 'target': None}]
    a = sc.build_context(LS(ctx(lifts=lifts)), [], {}, CFG, NOW, 4)
    assert 'removed' not in a['workout'] and a['workout']['lifts'][-1]['added'] is True
    assert sc.build_prompt('B', a, LIMITS).count('Day edits') == 1, 'an added lift alone brings the rule'
    for bad in (None, [], 'x', [{'slot': 'main0'}], [{'exercise': ''}], {'exercise': 'x'}):
        assert sc.day_removed(ctx(removed=bad)) is None


# ---------- v152: warm-up / hold sets ----------

def warm(n, date=D, ex='Barbell Row', **extra):
    return [dict({'id': 'w-wu-%s-%d' % (date, i), 'date': date, 'day': 'wed', 'exercise': ex, 'weight': 25, 'sets': 1,
                  'reps': None, 'sec': 35, 'ld': 'bar', 'unit': 'lb', 'wu': True}, **extra) for i in range(n)]


@pytest.mark.parametrize('e,want', [
    ({'reps': 6}, True), ({'reps': 6, 'wu': False}, True), ({'reps': 6, 'wu': None}, True),
    ({'sec': 35, 'wu': True}, False), ({'reps': 6, 'wu': 'yes'}, True)])
def test_is_work_set_mirrors_the_phone(e, want):
    # the phone's isWorkSet: only wu === true is a warm-up (a malformed wu never reaches the log: the inbox refuses it)
    assert sc.is_work_set(e) is want


def test_warm_ups_never_count_toward_min_sets_or_the_summary_count():
    two_plus_warm = LS(extra={'dj-workout-log': json.dumps(sets(2) + warm(3))})
    assert sc.summary_due(two_plus_warm, {}, {}, CFG, NOW)[:2] == (False, 'few-sets'), '2 working sets + 3 warm-ups < minSets 3'
    assert len(sc.work_sets_on(two_plus_warm, D)) == 2
    four_plus_warm = LS(extra={'dj-workout-log': json.dumps(warm(2) + sets(4))})
    assert sc.summary_due(four_plus_warm, {}, {}, CFG, NOW)[:2] == (True, 'due')
    # a second End Workout with only a new warm-up is not "more sets"
    ended = LS(ctx(last=NOW - timedelta(minutes=2), ended=NOW), extra={'dj-workout-log': json.dumps(sets(4) + warm(1))})
    assert sc.summary_due(ended, {'done': {D: {'count': 1, 'sets': 4, 'endedAt': None}}}, {}, CFG, NOW)[:2] == (False, 'already')


def test_a_warm_up_row_is_marked_never_has_drops_and_a_warm_up_only_day_is_no_session():
    log = warm(1, '2026-12-05') + sets(2, '2026-12-02') + warm(1, '2026-12-02') + warm(1, drops=[{'weight': 20, 'reps': 5}]) + sets(3)
    c = sc.build_context(LS(extra={'dj-workout-log': json.dumps(log)}), [], {}, CFG, NOW, 4)
    w = c['workout']
    rows = w['sets']
    assert rows[0] == {'exercise': 'Barbell Row', 'weight': 25, 'sec': 35, 'unit': 'lb', 'ld': 'bar', 'warmUp': True}
    assert 'drops' not in rows[0], 'a warm-up never carries drops into the context'
    assert all('warmUp' not in r for r in rows[1:]) and len(rows) == 4
    hist = {h['date']: h['sets'] for h in w['history']['Barbell Row']}
    assert list(hist) == ['2026-12-02'], 'a date with only a warm-up of the lift is not one of its past sessions'
    assert [r.get('warmUp') for r in hist['2026-12-02']] == [None, None, True], 'its warm-ups ride along, marked'
    assert c['body']['sessionsLast14Days'] == ['2026-12-02', D], 'Dec 5 had only a warm-up: not a session trained'
    p = sc.build_prompt('B', c, LIMITS)
    assert p.count('- Warm-ups:') == 1 and p.index('- Warm-ups:') < p.index('## Context (JSON)')


def test_the_warm_up_rule_only_comes_with_a_warm_up():
    assert '- Warm-ups:' not in sc.build_prompt('B', sc.build_context(LS(), [], {}, CFG, NOW, 4), LIMITS)
    only_history = LS(extra={'dj-workout-log': json.dumps(sets(2, '2026-12-02') + warm(1, '2026-12-02') + sets(4))})
    assert sc.build_prompt('B', sc.build_context(only_history, [], {}, CFG, NOW, 4), LIMITS).count('- Warm-ups:') == 1


def test_the_summary_entry_counts_working_sets_only(tmp_path, monkeypatch):
    ws = make_app(tmp_path, ls=LS(extra={'dj-workout-log': json.dumps(warm(2) + sets(4))}))
    seen = []
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: seen.append(p) or (json.dumps(GOOD), None))
    assert ws.main(NOW) == 0
    (e,) = entries(tmp_path)
    assert e['sets'] == 4 and state(tmp_path)['done'][D]['sets'] == 4
    assert '"warmUp": true' in seen[0] and '- Warm-ups:' in seen[0]


# ---------- v175: a summary counts as done only once it is in the mirror ----------

def test_a_summary_the_phone_never_stored_is_re_sent_without_a_new_model_call(tmp_path, monkeypatch):
    """v175 (D10): summary-state said done, so a summary lost before the phone stored it (its storage wiped after the
    inbox let it go) was never sent again. Now: done only once the id is in the mirror (stored summaries or the
    inbox ledger); written but not there and gone from the inbox -> the stored entry is appended again, same id and
    text, no model call, at most RESEND_MAX times; still in the inbox -> waiting for the phone."""
    ws = make_app(tmp_path)
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: (json.dumps(GOOD), None))
    assert ws.main(NOW) == 0
    (written,) = entries(tmp_path)
    assert state(tmp_path)['done'][D]['entry'] == written
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: pytest.fail('a re-send never asks the model again'))
    # still in the inbox: the phone has not synced since -> nothing to do
    assert ws.main(NOW) == 0 and entries(tmp_path) == [written]
    view = sc.inbox_view(str(tmp_path), LS())
    assert sc.summary_due(LS(), state(tmp_path), {}, CFG, NOW, view)[:2] == (False, 'waiting-phone')
    # the inbox let it go and the phone never stored it -> re-sent, once per run, at most RESEND_MAX times
    for n in range(1, sc.RESEND_MAX + 1):
        (tmp_path / 'shared-log.json').write_text(json.dumps({'v': 1, 'entries': []}), encoding='utf-8')
        assert ws.main(NOW) == 0
        assert entries(tmp_path) == [written], 'the same entry, same id and text'
        assert state(tmp_path)['done'][D]['resent'] == n and state(tmp_path)['lastResult'] == 'resent'
    (tmp_path / 'shared-log.json').write_text(json.dumps({'v': 1, 'entries': []}), encoding='utf-8')
    assert sc.summary_due(LS(), state(tmp_path), {}, CFG, NOW, sc.inbox_view(str(tmp_path), LS()))[:2] == (False, 'already'), \
        'after RESEND_MAX re-sends it is left alone'


@pytest.mark.parametrize('where', ['summaries', 'ledger', 'old-ledger'])
def test_a_summary_in_the_mirror_is_done(tmp_path, monkeypatch, where):
    ws = make_app(tmp_path)
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: (json.dumps(GOOD), None))
    assert ws.main(NOW) == 0
    wid = entries(tmp_path)[0]['id']
    extra = {'summaries': {'dj-workout-summaries': json.dumps([{'id': wid}])},
             'ledger': {'dj-shared-imported-ids': json.dumps({wid: D})},
             'old-ledger': {'dj-shared-imported-ids': json.dumps([wid])}}[where]
    view = sc.inbox_view(str(tmp_path), LS(extra=extra))
    view['inbox'] = set()   # gone from the inbox
    assert sc.summary_due(LS(extra=extra), state(tmp_path), {}, CFG, NOW, view)[:2] == (False, 'already')


def test_without_the_inbox_view_nothing_is_re_sent(tmp_path, monkeypatch):
    ws = make_app(tmp_path)
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: (json.dumps(GOOD), None))
    assert ws.main(NOW) == 0
    assert sc.summary_due(LS(), state(tmp_path), {}, CFG, NOW)[:2] == (False, 'already'), 'unknown view: no duplicate on a guess'
    assert sc.summary_due(LS(), state(tmp_path), {}, CFG, NOW, {'inbox': None, 'phone': set()})[:2] == (False, 'already'), \
        'an unreadable inbox: no re-send'


def test_only_the_newest_date_keeps_its_entry(tmp_path, monkeypatch):
    ws = make_app(tmp_path)
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: (json.dumps(GOOD), None))
    old = {'2026-12-01': {'count': 1, 'sets': 4, 'endedAt': None, 'at': iso(NOW), 'id': 'ws-2026-12-01-1', 'entry': {'id': 'ws-2026-12-01-1'}}}
    (tmp_path / 'summary-state.json').write_text(json.dumps({'v': 1, 'done': old}), encoding='utf-8')
    assert ws.main(NOW) == 0
    done = state(tmp_path)['done']
    assert 'entry' not in done['2026-12-01'] and done['2026-12-01']['id'] == 'ws-2026-12-01-1' and 'entry' in done[D]


def test_a_live_note_is_named_by_the_exercise_it_was_written_on():
    """v181: the note stores the card's exercise; the slot (since swapped) is only the fallback for older notes."""
    ls = LS(extra={'dj-workout-log': json.dumps(sets(4)),
                   'dj-exlog-wedmain0': json.dumps([{'d': D, 't': 'elbow twinge', 'ex': 'Pendlay Row'},
                                                    {'d': D, 't': 'no name stored'}])})
    notes = sc.build_context(ls, [], {}, CFG, NOW, 4)['workout']['notes']
    assert {'exercise': 'Pendlay Row', 'note': 'elbow twinge'} in notes
    assert {'exercise': 'Barbell Row', 'note': 'no name stored'} in notes, 'an older note: the context slot names it'


# ---------- v205: the day's form checks ----------

FORM_CFG = __import__('form_common').load_form_cfg(str(REPO / 'app' / 'config.js'))


def form_rec(id_='fc-20261209T190501-a1b2c3', date=D, exercise='Barbell Row', **kw):
    r = {'id': id_, 'date': date, 'exercise': exercise, 'state': 'done', 'at': '2026-12-09T19:06:00Z', 'pattern': 'row',
         'side': 'left', 'held': False, 'cm': False, 'partials': 0, 'cut': 1, 'score': 78, 'cueKey': 'eccMinS',
         'cue': 'Lower slower: 0.8 s down, aim for 1.5 s', 'fade': {'romPct': -6, 'liftPct': 20},
         'frames': {'total': 300, 'used': 290, 'noBody': 0, 'hidden': 10, 'drift': 0},
         'reps': [{'n': n, 'liftS': 1.0 + n / 10, 'pauseS': 0.2, 'lowerS': 0.6 + n / 10, 'romDeg': 60 + n, 'torsoDeg': 15, 'score': 78}
                  for n in (1, 2, 3)]}
    r.update(kw)
    return r


def test_the_days_form_checks_reach_the_context_with_one_rule():
    recs = [form_rec(), form_rec('fc-20261209T180501-a1b2c3', score=50),               # older check of the same lift: left out
            form_rec('fc-20261208T190501-a1b2c3', date='2026-12-08'),                  # another day
            {'id': 'fc-20261209T200501-a1b2c3', 'date': D, 'exercise': 'Lat Pulldown', 'state': 'pending', 'at': 'x'},
            form_rec('fc-20261209T210501-a1b2c3', exercise='Lat Pulldown', score=140),   # refused by the validator
            form_rec('fc-20261209T220501-a1b2c3', exercise='Hammer Curl', state='unreadable')]
    ls = LS(extra={'dj-formchecks': json.dumps(recs)})
    w = sc.build_context(ls, [], {}, CFG, NOW, 4, form_cfg=FORM_CFG)['workout']
    assert w['formChecks'] == [{'exercise': 'Barbell Row', 'reps': 4, 'score': 78, 'cue': 'Lower slower: 0.8 s down, aim for 1.5 s',
                                'held': False, 'lowerS': 0.8, 'liftS': 1.2, 'romDeg': 62, 'fade': {'romPct': -6, 'liftPct': 20}}]
    p = sc.build_prompt('B', sc.build_context(ls, [], {}, CFG, NOW, 4, form_cfg=FORM_CFG), LIMITS)
    assert p.count('- Form checks:') == 1 and 'never a diagnosis' in p and 'Mention at most one form check' in p


def test_no_form_checks_no_field_and_no_rule():
    plain = sc.build_context(LS(), [], {}, CFG, NOW, 4, form_cfg=FORM_CFG)
    assert 'formChecks' not in plain['workout'] and '- Form checks:' not in sc.build_prompt('B', plain, LIMITS)
    other_day = LS(extra={'dj-formchecks': json.dumps([form_rec(date='2026-12-08')])})
    assert 'formChecks' not in sc.build_context(other_day, [], {}, CFG, NOW, 4, form_cfg=FORM_CFG)['workout']
    no_cfg = LS(extra={'dj-formchecks': json.dumps([form_rec()])})
    assert 'formChecks' not in sc.build_context(no_cfg, [], {}, CFG, NOW, 4)['workout'], 'no form config: left out'


def test_a_held_lifts_check_reaches_the_context_without_a_cue():
    ls = LS(extra={'dj-formchecks': json.dumps([form_rec(held=True, cue=None, cueKey=None)])})
    (c,) = sc.build_context(ls, [], {}, CFG, NOW, 4, form_cfg=FORM_CFG)['workout']['formChecks']
    assert c['held'] is True and c['cue'] is None


def test_the_worker_puts_the_days_form_check_in_its_one_call(tmp_path, monkeypatch):
    ws = make_app(tmp_path, ls=LS(extra={'dj-formchecks': json.dumps([form_rec()])}))
    seen = []
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: seen.append(p) or (json.dumps(GOOD), None))
    assert ws.main(NOW) == 0 and len(seen) == 1, 'no extra call'
    assert '"formChecks"' in seen[0] and '"lowerS": 0.8' in seen[0] and seen[0].count('- Form checks:') == 1


def test_a_broken_form_config_costs_only_the_form_checks(tmp_path, monkeypatch):
    ws = make_app(tmp_path, ls=LS(extra={'dj-formchecks': json.dumps([form_rec()])}))
    cfg = tmp_path / 'app' / 'config.js'
    cfg.write_text(cfg.read_text(encoding='utf-8').replace('"replayCrf":26', '"replayCrf":99'), encoding='utf-8')
    seen = []
    monkeypatch.setattr(ws, 'run_claude', lambda p, m: seen.append(p) or (json.dumps(GOOD), None))
    assert ws.main(NOW) == 0 and len(seen) == 1 and '"formChecks"' not in seen[0]
    assert 'form checks left out of the summary: FORM_CHECK.replayCrf' in (tmp_path / 'summary.log').read_text(encoding='utf-8')
