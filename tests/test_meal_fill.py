"""v138: Claude counts each meal as it lands, and the local draft is the failsafe.
- food_common: fill_work (the "already answered" rule), carry_skipped, the autofill config, the usage-limit
  parser and the backoff.
- autofill-food.py: a failed Claude call sets autoRetryAt (from the limit message's reset when it names one)
  and wakes the draft worker, never leaves a food-update; the meal trigger waits for quiet, respects the backoff,
  and every update carries its date; the model comes from config (env overrides).
- serve.py: a push with a meal to count spawns the meal run (or pokes a live one); while Claude is backed off,
  off or missing the draft worker is woken instead; once autoRetryAt passes, Claude again.
Never calls the real claude CLI (run_claude / subprocess are replaced) and every app dir is a tmp fixture."""
import json
import os
import time
from datetime import datetime, timezone, timedelta

import pytest

from conftest import load_script, REPO, write_server_json, claude_stream
import food_common as fc
import worker_common

D = '2026-12-08'


@pytest.fixture(autouse=True)
def _pin_autofill_clock(monkeypatch):
    """Every autofill-food.py this module loads runs with "now" pinned to the fixture's day. The inbox prune
    (PRUNE_DAYS) is measured from now_utc(), so the real date would start deleting these 2026-12-08 entries
    14 days later and fail the tests for no code change (same fix as test_autofill's `af` fixture)."""
    real = load_script

    def pinned(name, argv):
        mod = real(name, argv)
        if name == 'autofill-food.py':
            mod.now_utc = lambda: datetime(2026, 12, 8, 23, 0, tzinfo=timezone.utc)
        return mod
    monkeypatch.setitem(globals(), 'load_script', pinned)
LIMIT = "claude error: You've hit your weekly limit · resets 7am (America/Toronto)"
NOW = datetime(2026, 12, 9, 4, 0, tzinfo=timezone.utc)   # 23:00 Toronto, Dec 8


# ---------- food_common ----------

def test_fill_work_splits_ready_waiting_missing_and_answered():
    meals = [{'id': 'f-t', 'n': 'eggs', 'pending': True},
             {'id': 'f-q', 'n': '', 'pending': True, 'photoQueued': True},
             {'id': 'f-up', 'n': '', 'pending': True, 'photoQueued': True},
             {'id': 'f-gone', 'n': '', 'pending': True, 'photo': 'food-photos/gone.jpg'},
             {'id': 'f-done', 'n': 'oats', 'pending': True},
             {'id': 'f-final', 'n': 'rice', 'kcal': 300, 'p': 5, 'c': 60, 'f': 2}]
    shared = [{'id': 'u-1', 'type': 'food-update', 'date': D, 'target': 'f-done', 'kcal': 1, 'p': 1, 'c': 1, 'f': 1},
              {'id': 'u-2', 'type': 'food-update', 'date': D, 'target': 'f-t', 'n': 'renamed only'}]
    ready, skipped, pending = fc.fill_work({'dj-foodlog-' + D: json.dumps(meals)}, shared,
                                           find_photo=lambda d, e: 'food-photos/up.jpg' if e['id'] == 'f-up' else None,
                                           photo_exists=lambda rel: rel != 'food-photos/gone.jpg')
    assert [(d, e['id'], p) for d, e, p in ready] == [(D, 'f-t', None), (D, 'f-up', 'food-photos/up.jpg')]
    assert skipped == [{'id': 'f-q', 'reason': 'waiting-photo'}, {'id': 'f-gone', 'reason': 'photo-missing'}]
    assert {e['id'] for _, e in pending} == {'f-t', 'f-q', 'f-up', 'f-gone'}, 'a full food-update waiting = answered; a name-only one is not'


def test_carry_skipped_keeps_a_duplicate_of_while_the_meal_is_pending():
    prev = [{'id': 'f-a', 'reason': 'estimator-skip: duplicate', 'duplicateOf': 'f-x'}, {'id': 'f-b', 'reason': 'x'},
            {'id': 'f-gone', 'reason': 'y'}]
    out = fc.carry_skipped(prev, [{'id': 'f-b', 'reason': 'new'}], filled=['f-c'], pending_ids={'f-a', 'f-b'})
    assert out == [{'id': 'f-a', 'reason': 'estimator-skip: duplicate', 'duplicateOf': 'f-x'}, {'id': 'f-b', 'reason': 'new'}]
    assert fc.carry_skipped(prev, [], pending_ids=None) == prev


@pytest.mark.parametrize('cfg,ok', [
    ({'model': None, 'perMeal': True, 'quietS': 10}, True),
    ({'model': 'claude-sonnet-4-5', 'perMeal': False, 'quietS': 60}, True),
    ({'model': '', 'perMeal': True, 'quietS': 10}, False),
    ({'model': None, 'perMeal': 'yes', 'quietS': 10}, False),
    ({'model': None, 'perMeal': True, 'quietS': 0}, False),
    ({'model': None, 'perMeal': True, 'quietS': 61}, False),
    ({'model': None, 'perMeal': True}, False)])
def test_autofill_config_is_validated(tmp_path, cfg, ok):
    write_server_json(tmp_path, autofill=cfg)
    if ok:
        assert fc.load_autofill_cfg(str(tmp_path)) == cfg
    else:
        with pytest.raises(fc.AutofillConfigError):
            fc.load_autofill_cfg(str(tmp_path))


def test_no_autofill_block_means_no_per_meal_count(tmp_path):
    assert fc.load_autofill_cfg(str(tmp_path)) is None
    write_server_json(tmp_path)
    assert fc.load_autofill_cfg(str(tmp_path)) is None


@pytest.mark.parametrize('text,want', [
    ("You've hit your weekly limit · resets 7am (America/Toronto)", '2026-12-09T12:00:00Z'),
    ("You've hit your monthly spend limit · raise it at https://claude.ai/settings/usage · your weekly limit resets Dec 10, 7am (America/Toronto)", '2026-12-10T12:00:00Z'),
    ("You've hit your session limit · resets 11:30pm (America/Toronto)", '2026-12-09T04:30:00Z'),
    ("hit your limit · resets Dec 12 at 7:30 a.m. (America/Toronto)", '2026-12-12T12:30:00Z'),
    ("hit your limit · resets 19:00 (America/Toronto)", '2026-12-10T00:00:00Z'),
    ("hit your limit · resets 5 (America/Toronto)", None),
    ("hit your limit, try later", None)])
def test_limit_reset_formats(text, want):
    assert fc.is_limit_error(text)
    got = fc.parse_limit_reset(text, NOW)
    assert (got.strftime('%Y-%m-%dT%H:%M:%SZ') if got else None) == want


def test_a_limit_message_retries_a_minute_after_its_reset_other_errors_double_to_six_hours():
    bo = fc.backoff_after_error({}, LIMIT, NOW)
    assert bo == {'failures': 1, 'autoRetryAt': '2026-12-09T12:01:00Z', 'limit': True, 'limitReset': '2026-12-09T12:00:00Z'}
    st, ats = {}, []
    for _ in range(7):
        st = fc.backoff_after_error(st, 'claude timed out after 600s', NOW)
        ats.append((fc.parse_iso(st['autoRetryAt']) - NOW).total_seconds() / 60)
    assert ats == [15, 30, 60, 120, 240, 360, 360] and st['limit'] is False
    assert fc.claude_backed_off({'autoRetryAt': '2026-12-09T12:01:00Z'}, NOW)
    assert not fc.claude_backed_off({'autoRetryAt': '2026-12-09T03:59:00Z'}, NOW) and not fc.claude_backed_off({}, NOW)


# ---------- autofill-food.py ----------

def make_app(tmp_path, meals, shared=(), autofill=None, trigger='meal'):
    (tmp_path / 'app').mkdir(exist_ok=True)
    (tmp_path / 'app' / 'config.js').write_text((REPO / 'app' / 'config.js').read_text(encoding='utf-8'), encoding='utf-8')
    (tmp_path / 'private').mkdir(exist_ok=True)
    (tmp_path / 'private' / 'food-defaults.md').write_text('Milk is 2%.', encoding='utf-8')
    write_server_json(tmp_path, autofill=autofill or {'model': None, 'perMeal': True, 'quietS': 1})
    (tmp_path / 'device-logs.json').write_text(json.dumps(
        {'v': 2, 'pushedAt': '2026-12-08T15:00:00Z', 'seq': 3, 'ls': {'dj-foodlog-' + D: json.dumps(meals)}}), encoding='utf-8')
    (tmp_path / 'shared-log.json').write_text(json.dumps({'entries': list(shared)}), encoding='utf-8')
    mod = load_script('autofill-food.py', [str(tmp_path), '--trigger=' + trigger])
    mod.wait_quiet = lambda q, **k: 0   # no real waiting
    return mod


def state(tmp_path):
    return json.loads((tmp_path / 'autofill-state.json').read_text(encoding='utf-8'))


MEAL = [{'id': 'f-1', 'n': 'chicken rice bowl', 'pending': True, 'at': '2026-12-08T22:00:00Z'}]


def test_a_limit_sets_auto_retry_at_from_the_reset_and_wakes_the_draft_not_claude(tmp_path, monkeypatch):
    af = make_app(tmp_path, MEAL)
    woke = []
    monkeypatch.setattr(af.worker_common, 'wake_draft', lambda app_dir, ls, trigger: woke.append((trigger, sorted(ls))) or 'spawned')
    calls = []
    monkeypatch.setattr(af, 'run_claude', lambda p: calls.append(p) or (None, LIMIT))
    before = (tmp_path / 'shared-log.json').read_bytes()
    assert af.main() == 1
    st = state(tmp_path)
    assert st['v'] == 3 and st['lastResult'] == 'estimator-error' and st['limit'] is True and st['failures'] == 1
    reset = fc.parse_limit_reset(LIMIT)
    assert st['limitReset'] == reset.strftime('%Y-%m-%dT%H:%M:%SZ')
    assert fc.parse_iso(st['autoRetryAt']) == reset + timedelta(seconds=60)
    assert woke == [('fallback', ['dj-foodlog-' + D])], 'the draft worker is woken for the waiting meal'
    assert (tmp_path / 'shared-log.json').read_bytes() == before, 'no food-update from a failed count'
    # a meal during the backoff: the meal trigger does not call Claude again
    af2 = load_script('autofill-food.py', [str(tmp_path), '--trigger=meal'])
    monkeypatch.setattr(af2, 'run_claude', lambda p: calls.append(p) or (None, 'should not run'))
    assert af2.main() == 0 and len(calls) == 1
    # Count now ignores the backoff, succeeds, and clears it; the update carries its date
    af3 = load_script('autofill-food.py', [str(tmp_path), '--trigger=request'])
    monkeypatch.setattr(af3, 'run_claude', lambda p: calls.append(p) or (json.dumps([{'id': 'f-1', 'kcal': 650, 'p': 40, 'c': 70, 'f': 20}]), None))
    assert af3.main() == 0 and len(calls) == 2
    st = state(tmp_path)
    assert st['lastResult'] == 'filled' and st['autoRetryAt'] is None and st['failures'] == 0 and st['limit'] is False
    ups = [x for x in json.loads((tmp_path / 'shared-log.json').read_text(encoding='utf-8'))['entries'] if x.get('type') == 'food-update']
    assert len(ups) == 1 and ups[0]['date'] == D and ups[0]['target'] == 'f-1'
    assert ups[0]['ifPending'] is True, 'v177: the count applies only while the meal is still pending (a meal counted on the phone stays)'


def test_after_auto_retry_at_passes_the_meal_trigger_runs_claude_again(tmp_path, monkeypatch):
    af = make_app(tmp_path, MEAL)
    (tmp_path / 'autofill-state.json').write_text(json.dumps(
        {'v': 3, 'lastResult': 'estimator-error', 'failures': 2, 'limit': False, 'limitReset': None,
         'autoRetryAt': (datetime.now(timezone.utc) - timedelta(minutes=1)).strftime('%Y-%m-%dT%H:%M:%SZ'), 'skipped': []}), encoding='utf-8')
    calls = []
    monkeypatch.setattr(af, 'run_claude', lambda p: calls.append(p) or (json.dumps([{'id': 'f-1', 'kcal': 650, 'p': 40, 'c': 70, 'f': 20}]), None))
    assert af.main() == 0 and len(calls) == 1
    assert state(tmp_path)['lastResult'] == 'filled' and state(tmp_path)['autoRetryAt'] is None


def test_other_errors_back_off_and_double(tmp_path, monkeypatch):
    af = make_app(tmp_path, MEAL, trigger='task')
    monkeypatch.setattr(af.worker_common, 'wake_draft', lambda *a: 'none')
    monkeypatch.setattr(af, 'run_claude', lambda p: (None, 'claude timed out after 600s'))
    t0 = datetime.now(timezone.utc)
    assert af.main() == 1
    first = fc.parse_iso(state(tmp_path)['autoRetryAt'])
    assert timedelta(minutes=14) < first - t0 < timedelta(minutes=16) and state(tmp_path)['limit'] is False
    assert af.main() == 1
    assert state(tmp_path)['failures'] == 2 and timedelta(minutes=29) < fc.parse_iso(state(tmp_path)['autoRetryAt']) - t0 < timedelta(minutes=31)


def test_skips_carry_forward_between_runs(tmp_path, monkeypatch):
    meals = MEAL + [{'id': 'f-2', 'n': 'second bowl', 'pending': True, 'at': '2026-12-08T22:05:00Z'}]
    af = make_app(tmp_path, meals, shared=[{'id': 'c-x', 'date': D, 'n': 'bowl', 'kcal': 500, 'p': 1, 'c': 1, 'f': 1}], trigger='request')
    monkeypatch.setattr(af, 'run_claude', lambda p: (json.dumps([{'id': 'f-1', 'skip': True, 'duplicateOf': 'c-x', 'reason': 'duplicate'},
                                                                  {'id': 'f-2', 'kcal': 1, 'p': 1, 'c': 1, 'f': 1}]), None))
    assert af.main() == 0
    # the next run has f-1 pending still but says nothing about it (a Claude error): the duplicateOf stays
    monkeypatch.setattr(af.worker_common, 'wake_draft', lambda *a: 'none')
    monkeypatch.setattr(af, 'run_claude', lambda p: (None, 'claude error: boom'))
    assert af.main() == 1
    assert {'id': 'f-1', 'reason': 'estimator-skip: duplicate', 'duplicateOf': 'c-x'} in state(tmp_path)['skipped']


def test_the_model_comes_from_config_and_the_env_overrides_it(tmp_path, monkeypatch):
    af = make_app(tmp_path, MEAL, autofill={'model': 'claude-haiku-4-5', 'perMeal': True, 'quietS': 5})
    monkeypatch.setattr(af, 'find_claude', lambda: 'claude')
    seen = []

    class P:
        returncode, stderr = 0, ''
        stdout = claude_stream('[]', tools=fc.CLAUDE_TOOLS['meal'])
    monkeypatch.setattr(af.subprocess, 'run', lambda cmd, **k: seen.append(cmd) or P())
    monkeypatch.delenv('AUTOFILL_MODEL', raising=False)
    af.run_claude('x')
    assert seen[-1][-2:] == ['--model', 'claude-haiku-4-5']
    monkeypatch.setenv('AUTOFILL_MODEL', 'claude-sonnet-4-5')
    af.run_claude('x')
    assert seen[-1][-2:] == ['--model', 'claude-sonnet-4-5']
    monkeypatch.delenv('AUTOFILL_MODEL')
    write_server_json(tmp_path, autofill={'model': None, 'perMeal': True, 'quietS': 5})
    af.run_claude('x')
    assert '--model' not in seen[-1], 'null = the CLI default'


def test_a_plain_text_limit_from_the_cli_is_an_error_with_its_message(tmp_path, monkeypatch):
    af = make_app(tmp_path, MEAL)
    monkeypatch.setattr(af, 'find_claude', lambda: 'claude')

    class P:
        returncode, stderr = 1, ''
        stdout = "You've hit your weekly limit · resets 7am (America/Toronto)"
    monkeypatch.setattr(af.subprocess, 'run', lambda cmd, **k: P())
    text, err = af.run_claude('x')
    assert text is None and fc.is_limit_error(err) and fc.parse_limit_reset(err) is not None


def test_wait_quiet_waits_for_quiet_and_is_capped():
    t = [0.0]
    slept = []
    clock = lambda: t[0]

    def sleep(s):
        slept.append(s); t[0] += s
    af_mod = load_script('autofill-food.py', [os.path.join(os.path.realpath(__import__('tempfile').gettempdir()), 'x-none')])
    # the last activity is 4 s ago, quiet is 10 s -> waits 6 s
    assert af_mod.wait_quiet(10, cap_s=60, clock=clock, sleep=sleep, activity=lambda: -4.0) == 6.0
    # activity keeps landing -> stops at the cap
    t[0] = 0.0
    assert af_mod.wait_quiet(10, cap_s=60, clock=clock, sleep=sleep, activity=lambda: t[0]) >= 60


def test_meal_run_counts_again_only_for_meals_that_landed_mid_run(tmp_path, monkeypatch):
    af = make_app(tmp_path, MEAL)
    sent = []

    def fake(prompt):
        sent.append(prompt)
        if len(sent) == 1:   # a second meal lands while the first is being counted
            meals = MEAL + [{'id': 'f-2', 'n': 'shake', 'pending': True, 'at': '2026-12-08T22:01:00Z'}]
            (tmp_path / 'device-logs.json').write_text(json.dumps(
                {'v': 2, 'pushedAt': '2026-12-08T22:01:00Z', 'seq': 4, 'ls': {'dj-foodlog-' + D: json.dumps(meals)}}), encoding='utf-8')
            os.utime(tmp_path / 'device-logs.json', (time.time() + 5, time.time() + 5))
            return json.dumps([{'id': 'f-1', 'kcal': 650, 'p': 40, 'c': 70, 'f': 20}]), None
        return json.dumps([{'id': 'f-2', 'kcal': 300, 'p': 30, 'c': 30, 'f': 5}]), None
    monkeypatch.setattr(af, 'run_claude', fake)
    assert af.main() == 0
    assert len(sent) == 2 and 'id: f-1 | food day' not in sent[1] and '1. id: f-2 | food day' in sent[1], 'the second pass sends only the new meal'


# ---------- serve.py routing ----------

import serve


@pytest.fixture
def route(tmp_path, monkeypatch):
    """serve bound to a tmp app dir with stand-in worker scripts; spawns are recorded, never run."""
    serve.set_app_dir(str(tmp_path))
    for f in ('autofill-food.py', 'draft-food.py'):
        (tmp_path / f).write_text('# stand-in', encoding='utf-8')
    (tmp_path / 'shared-log.json').write_text('{"entries": []}', encoding='utf-8')
    write_server_json(tmp_path, autofill={'model': None, 'perMeal': True, 'quietS': 10})
    spawned = []
    monkeypatch.setattr(fc, 'spawn_detached', lambda app_dir, script, trigger: spawned.append((script, trigger)))
    monkeypatch.setattr(fc, 'find_claude', lambda: 'claude')
    yield spawned
    serve.set_app_dir(os.path.dirname(serve.__file__))


LS = {'dj-foodlog-' + D: json.dumps(MEAL)}


def go(ls=LS):
    if not serve.maybe_spawn_fill(ls):
        worker_common.wake_draft(serve.APP_DIR, ls, 'push')


def test_a_new_meal_spawns_the_claude_meal_run_not_the_draft(route, tmp_path):
    go()
    assert route == [('autofill-food.py', 'meal')]
    assert (tmp_path / 'autofill.poke').exists()


def test_a_live_meal_run_is_poked_not_respawned(route, tmp_path):
    (tmp_path / 'autofill.lock').write_text(json.dumps({'staleAfter': time.time() + 600}), encoding='utf-8')
    (tmp_path / 'autofill.poke').write_text('', encoding='utf-8')
    os.utime(tmp_path / 'autofill.poke', (1, 1))
    go()
    assert route == [] and os.path.getmtime(tmp_path / 'autofill.poke') > 1000


def test_while_backed_off_a_new_meal_gets_a_draft(route, tmp_path):
    (tmp_path / 'autofill-state.json').write_text(json.dumps(
        {'autoRetryAt': (datetime.now(timezone.utc) + timedelta(hours=8)).strftime('%Y-%m-%dT%H:%M:%SZ')}), encoding='utf-8')
    go()
    assert route == [('draft-food.py', 'push')]


def test_after_the_backoff_passes_claude_counts_again(route, tmp_path):
    (tmp_path / 'autofill-state.json').write_text(json.dumps(
        {'autoRetryAt': (datetime.now(timezone.utc) - timedelta(seconds=5)).strftime('%Y-%m-%dT%H:%M:%SZ')}), encoding='utf-8')
    go()
    assert route == [('autofill-food.py', 'meal')]


@pytest.mark.parametrize('why', ['per-meal off', 'no config', 'cli missing', 'autofill.off', 'bad config'])
def test_claude_off_or_missing_falls_back_to_the_draft(route, tmp_path, monkeypatch, why):
    if why == 'per-meal off':
        write_server_json(tmp_path, autofill={'model': None, 'perMeal': False, 'quietS': 10})
    elif why == 'no config':
        write_server_json(tmp_path)
    elif why == 'cli missing':
        monkeypatch.setattr(fc, 'find_claude', lambda: None)
    elif why == 'autofill.off':
        (tmp_path / 'autofill.off').write_text('', encoding='utf-8')
    else:
        write_server_json(tmp_path, autofill={'model': None})
    go()
    assert route == [('draft-food.py', 'push')]


def test_nothing_to_count_spawns_nothing(route):
    go({'dj-foodlog-' + D: json.dumps([{'id': 'f-1', 'n': 'eggs', 'kcal': 1, 'p': 1, 'c': 1, 'f': 1}])})
    assert route == []


def test_a_shake_preset_meal_is_final_and_never_queued_for_claude_or_the_draft():
    """v139: a preset tap logs a final meal (full macros, no `pending`): neither estimator picks it up."""
    meal = {'id': 'f-shake', 'n': 'Shake 2+2 (banana) — 2× Whey isolate (Schinoussa), 1 scoop · …', 'kcal': 630, 'p': 71.3,
            'c': 59, 'f': 13.5, 'preset': 'shake-2-2', 'at': '2026-12-08T15:00:00Z'}
    ls = {'dj-foodlog-' + D: json.dumps([meal])}
    assert fc.fill_work(ls, []) == ([], [], [])
    assert fc.draft_work(ls, {}) == ([], [])


# ---------- v140: multi-photo meal groups ----------

def grp(ids, landed, gd='burger, fries, shake and a cookie', date=D):
    """Group members f-<id>: photo on disk when the id is in `landed`, else still queued on the phone."""
    return [dict({'id': i, 'n': '', 'pending': True, 'at': '2026-12-09T18:00:0%dZ' % k, 'photoQueued': True,
                  'g': 'g-1-abc', 'gi': k, 'gn': len(ids), 'gd': gd},
                 **({'photo': 'food-photos/%s-%s.jpg' % (date, i)} if i in landed else {}))
            for k, i in enumerate(ids)]


G4 = ['f-a', 'f-b', 'f-c', 'f-d']


def test_a_group_waits_until_every_photo_has_landed():
    ls = {'dj-foodlog-' + D: json.dumps(grp(G4, {'f-a'}))}
    ready, skipped, pending = fc.fill_work(ls, [])
    assert ready == [] and len(pending) == 4
    assert {s['id']: s['reason'] for s in skipped} == {'f-a': 'waiting-group', 'f-b': 'waiting-photo',
                                                       'f-c': 'waiting-photo', 'f-d': 'waiting-photo'}
    ls = {'dj-foodlog-' + D: json.dumps(grp(G4, set(G4)))}
    ready, skipped, _ = fc.fill_work(ls, [])
    assert [e['id'] for _, e, _ in ready] == G4 and skipped == []


def test_a_missing_group_photo_blocks_its_siblings_loudly():
    ls = {'dj-foodlog-' + D: json.dumps(grp(['f-a', 'f-b'], {'f-a', 'f-b'}))}
    ready, skipped, _ = fc.fill_work(ls, [], photo_exists=lambda rel: not rel.endswith('f-b.jpg'))
    assert ready == [] and {s['id']: s['reason'] for s in skipped} == {'f-a': 'group-photo-missing', 'f-b': 'photo-missing'}


def test_a_deleted_or_answered_member_never_blocks_and_a_moved_member_stays_grouped():
    members = grp(G4, {'f-a', 'f-b', 'f-c'})
    deleted = [m for m in members if m['id'] != 'f-d']   # DJ deleted the one still waiting
    ready, skipped, _ = fc.fill_work({'dj-foodlog-' + D: json.dumps(deleted)}, [])
    assert [e['id'] for _, e, _ in ready] == ['f-a', 'f-b', 'f-c'] and skipped == []
    answered = [{'id': 'u-d', 'type': 'food-update', 'date': D, 'target': 'f-d', 'kcal': 1, 'p': 1, 'c': 1, 'f': 1}]
    ready, _, _ = fc.fill_work({'dj-foodlog-' + D: json.dumps(members)}, answered)
    assert len(ready) == 3
    # one member re-dated to the day before (food-move) while another still waits: the group still waits
    Y = '2026-12-07'
    ls = {'dj-foodlog-' + D: json.dumps(members[1:]), 'dj-foodlog-' + Y: json.dumps(members[:1])}
    ready, skipped, _ = fc.fill_work(ls, [])
    assert ready == [] and {s['id'] for s in skipped if s['reason'] == 'waiting-group'} == {'f-a', 'f-b', 'f-c'}


def test_ungrouped_meals_are_unchanged_by_a_waiting_group():
    ls = {'dj-foodlog-' + D: json.dumps(grp(G4, {'f-a'}) + MEAL)}
    ready, _, _ = fc.fill_work(ls, [])
    assert [e['id'] for _, e, _ in ready] == ['f-1']


def landed_app(tmp_path, meals, **k):
    af = make_app(tmp_path, meals, **k)
    (tmp_path / 'food-photos').mkdir(exist_ok=True)
    for m in meals:
        if m.get('photo'):
            (tmp_path / m['photo']).write_bytes(b'x')
    return af


def ans(i, kcal, n=None, **extra):
    r = {'id': i, 'kcal': kcal, 'p': 10, 'c': 20, 'f': 5}
    if n:
        r['n'] = n
    r.update(extra)
    return r


def updates(tmp_path):
    return [x for x in json.loads((tmp_path / 'shared-log.json').read_text(encoding='utf-8'))['entries'] if x.get('type') == 'food-update']


def test_the_prompt_has_one_group_block_with_the_description_once_and_each_member_gets_its_own_answer(tmp_path, monkeypatch):
    meals = grp(G4, set(G4)) + MEAL
    af = landed_app(tmp_path, meals, trigger='request')
    seen = []
    monkeypatch.setattr(af, 'run_claude', lambda p: seen.append(p) or (json.dumps(
        [ans('f-a', 650, 'Burger'), ans('f-b', 380, 'Fries'), ans('f-c', 520, 'Shake'), ans('f-d', 220, 'Cookie'),
         ans('f-1', 600)]), None))
    assert af.main() == 0
    p = seen[0]
    assert p.count('MEAL GROUP (4 photos of one meal, one shared description)') == 1
    assert p.count('"burger, fries, shake and a cookie"') == 1, 'the shared description is sent once'
    for i in G4:
        assert '   - id: %s | food day: Tue %s | logged: ' % (i, D) in p   # v151: the weekday rides with the day
    assert 'Every group member needs its own "n"' in p and 'counted exactly once across the group' in p
    assert '1. id: f-1 | food day' in p or '2. id: f-1 | food day' in p, 'the ungrouped meal is listed as before'
    ups = {u['target']: u for u in updates(tmp_path)}
    assert {i: ups[i].get('n') for i in G4} == {'f-a': 'Burger', 'f-b': 'Fries', 'f-c': 'Shake', 'f-d': 'Cookie'}
    assert all(ups[i]['date'] == D for i in G4)


def test_no_group_rules_without_a_group(tmp_path, monkeypatch):
    af = make_app(tmp_path, MEAL, trigger='request')
    seen = []
    monkeypatch.setattr(af, 'run_claude', lambda p: seen.append(p) or (json.dumps([ans('f-1', 600)]), None))
    assert af.main() == 0
    assert 'MEAL GROUP' not in seen[0]


def test_a_duplicate_of_a_sibling_counted_in_the_same_answer_is_accepted_a_foreign_one_is_not(tmp_path, monkeypatch):
    meals = grp(['f-a', 'f-b'], {'f-a', 'f-b'}) + MEAL
    af = landed_app(tmp_path, meals, trigger='request')
    monkeypatch.setattr(af, 'run_claude', lambda p: (json.dumps(
        [ans('f-a', 650, 'Burger'), {'id': 'f-b', 'skip': True, 'duplicateOf': 'f-a', 'reason': 'duplicate'},
         {'id': 'f-1', 'skip': True, 'duplicateOf': 'f-a', 'reason': 'duplicate'}]), None))
    assert af.main() == 0
    sk = {s['id']: s for s in state(tmp_path)['skipped']}
    assert sk['f-b'].get('duplicateOf') == 'f-a', 'a sibling with a valid estimate in the same answer'
    assert 'duplicateOf' not in sk['f-1'], 'not a sibling: rejected'


def test_a_group_member_without_a_name_keeps_its_numbers_and_warns(tmp_path, monkeypatch):
    meals = grp(['f-a', 'f-b'], {'f-a', 'f-b'})
    af = landed_app(tmp_path, meals, trigger='request')
    monkeypatch.setattr(af, 'run_claude', lambda p: (json.dumps([ans('f-a', 650, 'Burger'), ans('f-b', 300)]), None))
    assert af.main() == 0
    ups = {u['target']: u for u in updates(tmp_path)}
    assert ups['f-b']['kcal'] == 300 and 'n' not in ups['f-b']
    assert 'WARN: group member f-b answered without a name' in (tmp_path / 'autofill.log').read_text(encoding='utf-8')


def test_a_partial_answer_lands_the_counted_and_the_next_run_sends_only_the_rest_tagged_same_group(tmp_path, monkeypatch):
    meals = grp(['f-a', 'f-b', 'f-c'], {'f-a', 'f-b', 'f-c'})
    af = landed_app(tmp_path, meals, trigger='request')
    monkeypatch.setattr(af, 'run_claude', lambda p: (json.dumps([ans('f-a', 650, 'Burger'), ans('f-b', 380, 'Fries')]), None))
    assert af.main() == 0
    assert {s['id']: s['reason'] for s in state(tmp_path)['skipped']} == {'f-c': 'estimator-omitted'}
    seen = []
    af2 = load_script('autofill-food.py', [str(tmp_path), '--trigger=request'])
    monkeypatch.setattr(af2, 'run_claude', lambda p: seen.append(p) or (json.dumps([ans('f-c', 520, 'Shake')]), None))
    assert af2.main() == 0
    p = seen[0]
    assert '   - id: f-c | food day' in p and '   - id: f-a |' not in p and '   - id: f-b |' not in p
    assert p.count('same group as meal group 1') == 2, 'the siblings counted earlier are tagged in Already counted'
    assert sorted(u['target'] for u in updates(tmp_path)) == ['f-a', 'f-b', 'f-c']
    got = [u['id'] for u in updates(tmp_path)]   # v158: both runs share the pinned clock's second
    assert len(set(got)) == 3, 'two runs in the same second minted the same id; the phone skips the second as imported'


def test_four_group_uploads_spawn_the_count_only_on_the_fourth(route, tmp_path):
    """The 12/09 bug: the first photo's upload started a count with only that photo. Now each upload re-checks,
    and only the last one (every member's photo on disk) makes the group ready."""
    (tmp_path / 'food-photos').mkdir()
    ls = {'dj-foodlog-' + D: json.dumps(grp(G4, set()))}
    for k, i in enumerate(G4):
        (tmp_path / 'food-photos' / fc.food_photo_name(D, i)).write_bytes(b'x')
        go(ls)
        assert route == ([] if k < 3 else [('autofill-food.py', 'meal')]), 'upload %d' % (k + 1)


# ---------- v151: a day the description states moves the meal ----------

EST = timezone(timedelta(hours=-5))   # the phone's zone in these fixtures (pinned through af.local_tz)


def all_entries(tmp_path):
    return json.loads((tmp_path / 'shared-log.json').read_text(encoding='utf-8'))['entries']


def stated_app(tmp_path, meals, **k):
    af = make_app(tmp_path, meals, trigger='request', **k)
    af.local_tz = lambda: EST
    return af


def test_a_stated_day_writes_the_move_first_then_the_count_dated_to_it(tmp_path, monkeypatch):
    """Tue Dec 8, 17:00 local: "leftovers, this was Sunday" -> the meal moves to Sun Dec 6 and is counted there."""
    meal = [{'id': 'f-1', 'n': 'leftovers, this was Sunday', 'pending': True, 'at': '2026-12-08T22:00:00Z'}]
    af = stated_app(tmp_path, meal)
    monkeypatch.setattr(af, 'run_claude', lambda p: (json.dumps([ans('f-1', 600, day='2026-12-06', dayQuote='this was Sunday')]), None))
    assert af.main() == 0
    mv, up = all_entries(tmp_path)
    assert mv['type'] == 'food-move' and mv['id'].startswith('mv-') and (mv['date'], mv['from'], mv['target']) == ('2026-12-06', D, 'f-1')
    assert mv['why'] == 'this was Sunday'
    assert up['type'] == 'food-update' and up['date'] == '2026-12-06' and up['target'] == 'f-1' and up['kcal'] == 600
    assert 'dateNote' not in up and 'day' not in up and 'dayQuote' not in up, 'the answer\'s day fields are not data'
    log = (tmp_path / 'autofill.log').read_text(encoding='utf-8')
    assert 'moved f-1 %s -> 2026-12-06: "this was Sunday"' % D in log


def test_a_refused_day_still_counts_the_meal_with_the_reason(tmp_path, monkeypatch):
    meal = [{'id': 'f-1', 'n': 'leftovers, this was Monday', 'pending': True, 'at': '2026-12-08T22:00:00Z'}]
    af = stated_app(tmp_path, meal)
    monkeypatch.setattr(af, 'run_claude', lambda p: (json.dumps([ans('f-1', 600, day='2026-12-06', dayQuote='this was Monday')]), None))
    assert af.main() == 0
    (up,) = all_entries(tmp_path)
    assert up['type'] == 'food-update' and up['date'] == D and up['kcal'] == 600
    assert up['dateNote'] == '"this was Monday" is Mon Dec 7, not Sun Dec 6'
    assert state(tmp_path)['filled'] == ['f-1']
    assert 'day not changed for f-1: "this was Monday" is Mon Dec 7, not Sun Dec 6' in (tmp_path / 'autofill.log').read_text(encoding='utf-8')


def test_a_meal_with_no_stated_day_is_written_as_before(tmp_path, monkeypatch):
    af = stated_app(tmp_path, MEAL)
    monkeypatch.setattr(af, 'run_claude', lambda p: (json.dumps([ans('f-1', 600)]), None))
    assert af.main() == 0
    (up,) = all_entries(tmp_path)
    assert up['type'] == 'food-update' and up['date'] == D and 'dateNote' not in up


def test_a_group_moves_together_or_not_at_all(tmp_path, monkeypatch):
    meals = [dict(m, at='2026-12-08T22:00:0%dZ' % k) for k, m in enumerate(grp(['f-a', 'f-b'], {'f-a', 'f-b'}, gd='sunday leftovers'))]
    af = landed_app(tmp_path, meals, trigger='request')
    af.local_tz = lambda: EST
    monkeypatch.setattr(af, 'run_claude', lambda p: (json.dumps([ans('f-a', 500, 'Rice', day='2026-12-06', dayQuote='sunday leftovers'),
                                                               ans('f-b', 300, 'Beef', day='2026-12-06', dayQuote='sunday leftovers')]), None))
    assert af.main() == 0
    assert [(x['type'], x['target'], x['date']) for x in all_entries(tmp_path)] == [
        ('food-move', 'f-a', '2026-12-06'), ('food-update', 'f-a', '2026-12-06'),
        ('food-move', 'f-b', '2026-12-06'), ('food-update', 'f-b', '2026-12-06')]


def test_a_group_that_disagrees_stays_put(tmp_path, monkeypatch):
    meals = [dict(m, at='2026-12-08T22:00:0%dZ' % k) for k, m in enumerate(grp(['f-a', 'f-b'], {'f-a', 'f-b'}, gd='sunday leftovers'))]
    af = landed_app(tmp_path, meals, trigger='request')
    af.local_tz = lambda: EST
    monkeypatch.setattr(af, 'run_claude', lambda p: (json.dumps([ans('f-a', 500, 'Rice', day='2026-12-06', dayQuote='sunday leftovers'),
                                                               ans('f-b', 300, 'Beef')]), None))
    assert af.main() == 0
    ents = all_entries(tmp_path)
    assert [x['type'] for x in ents] == ['food-update', 'food-update'] and all(x['date'] == D for x in ents)
    assert {x['dateNote'] for x in ents} == {'the photos of this meal disagree on the day'}


def test_the_prompt_names_the_weekday_and_the_local_logged_time(tmp_path, monkeypatch):
    af = stated_app(tmp_path, MEAL)
    seen = []
    monkeypatch.setattr(af, 'run_claude', lambda p: seen.append(p) or (json.dumps([ans('f-1', 600)]), None))
    assert af.main() == 0
    assert '1. id: f-1 | food day: Tue 2026-12-08 | logged: Tue 2026-12-08 17:00 local' in seen[0]
    assert '"day":"YYYY-MM-DD"' in seen[0] and '"dayQuote"' in seen[0] and 'at most 7 days before the food day' in seen[0]
    assert 'A MEAL GROUP: the same day' not in seen[0], 'the group line rides only with a group'


@pytest.mark.parametrize('line,want', [
    ('', 'FOOD_DAY_ROLL_HOUR / FOOD_BACKDATE_DAYS not found in app/config.js'),
])
def test_a_missing_backdate_bound_is_a_config_error(tmp_path, monkeypatch, line, want):
    """v158: the bound no longer has to sit below an inbox prune age (an unacknowledged entry is never pruned), but a
    missing line still stops the run."""
    af = stated_app(tmp_path, MEAL)
    cfg = tmp_path / 'app' / 'config.js'
    src = cfg.read_text(encoding='utf-8')
    assert '"FOOD_BACKDATE_DAYS":7,' in src   # v187: the value lives in the SHARED block
    cfg.write_text(src.replace('"FOOD_BACKDATE_DAYS":7,', line), encoding='utf-8')
    calls = []
    monkeypatch.setattr(af, 'run_claude', lambda p: calls.append(p) or (None, 'should not run'))
    assert af.main() == 1
    st = state(tmp_path)
    assert st['lastResult'] == 'config-error' and st['error'] == want and calls == []
    assert all_entries(tmp_path) == []


def test_the_shipped_config_has_the_bound_and_the_roll_hour(tmp_path):
    assert fc.load_food_backdate_days(str(REPO / 'app' / 'config.js')) is not None
    assert fc.load_food_roll_hour(str(REPO / 'app' / 'config.js')) is not None


def test_a_name_that_reads_as_a_formula_is_refused_and_the_numbers_still_land(tmp_path, monkeypatch):
    """v185: a meal name starting with = + - @ (or a tab / CR) would run as a formula in a spreadsheet the record
    reaches; the estimator's name is dropped (with a warning) and the meal keeps the name DJ typed."""
    af = landed_app(tmp_path, MEAL, trigger='request')
    monkeypatch.setattr(af, 'run_claude', lambda p: (json.dumps([ans('f-1', 600, '=HYPERLINK("http://x","y")')]), None))
    assert af.main() == 0
    ups = {u['target']: u for u in updates(tmp_path)}
    assert ups['f-1']['kcal'] == 600 and 'n' not in ups['f-1']
    assert 'reads as a formula' in (tmp_path / 'autofill.log').read_text(encoding='utf-8')


def test_formula_like_names_the_spreadsheet_lead_characters():
    import food_common
    assert all(food_common.formula_like(s) for s in ('=1', '+1', '-x', '@a', '\tx', '\rx'))
    assert not any(food_common.formula_like(s) for s in ('Oats -2 tbsp', '', 'Pho', None, 5))
