#!/usr/bin/env python3
# DJ Training - v144 post-workout summary: the pure rules, shared by workout-summary.py (the run) and serve.py
# (when to start it). No file writes here; every function takes its inputs.
#
# The phone writes dj-workout-ctx (today's lifts with their targets, computed by the SAME JS that draws the
# cards, plus the phase, goal, day targets and shake presets): Python never re-implements the target engine and
# never parses data/*.js. The food side reads the food log the meal count already reads (food_common).

import json, os, re
from datetime import datetime, timezone, timedelta

import food_common
import form_common   # v205: the form checks the summary may name (one validator: form_common.result_problems)
from food_common import valid_num, parse_iso, claude_backed_off, MACROS, load_food_roll_hour, food_day_of   # v151: one copy, shared with the meal count

# private/server.json "summary": {"model": null|"<model>", "enabled": bool, "idleMin": 5..240, "minSets": 1..50,
#  "foodDays": 1..14, "maxAgeH": 1..168, "maxPerDay": 1..5}. No block = the feature is off.
SUMMARY_KEYS = ('model', 'enabled', 'idleMin', 'minSets', 'foodDays', 'maxAgeH', 'maxPerDay')
SUMMARY_RANGES = {'idleMin': (5, 240), 'minSets': (1, 50), 'foodDays': (1, 14), 'maxAgeH': (1, 168), 'maxPerDay': (1, 5)}
HISTORY_SESSIONS = 4      # raw sets of the last N sessions of each lift trained today
WEIGH_INS = 8
TRAINED_WINDOW_D = 14
RULE_RX = re.compile(r'\bRIR\b|\bRPE\b|reps?\s+in\s+reserve', re.I)
OUTPUT_LISTS = ('progress', 'improve', 'add', 'next', 'flags')


class SummaryConfigError(ValueError):
    """private/server.json has a malformed "summary" block, or the owner's brief is missing."""


def brief_path(app_dir):
    """The owner's rules for the summary (personal: training rules, targets, allergies) - private/, required."""
    return os.path.join(app_dir, 'private', 'summary-brief.md')


def load_brief(app_dir):
    try:
        with open(brief_path(app_dir), 'r', encoding='utf-8') as f:
            text = f.read().strip()
    except OSError:
        return None
    return text or None


def load_summary_cfg(app_dir):
    """-> the "summary" block, or None when server.json or the block is absent (feature off). Raises
    SummaryConfigError on a malformed block, never guesses."""
    path = food_common.server_config_path(app_dir)
    try:
        with open(path, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as ex:
        raise SummaryConfigError('%s is unreadable: %s' % (path, ex))
    s = cfg.get('summary') if isinstance(cfg, dict) else None
    if s is None:
        return None
    if not isinstance(s, dict) or set(s) != set(SUMMARY_KEYS):
        raise SummaryConfigError('"summary" needs exactly %s' % ', '.join(SUMMARY_KEYS))
    if not (s['model'] is None or (isinstance(s['model'], str) and s['model'].strip())):
        raise SummaryConfigError('summary.model must be null (the claude CLI default) or a model name')
    if not isinstance(s['enabled'], bool):
        raise SummaryConfigError('summary.enabled must be true or false')
    for k, (lo, hi) in SUMMARY_RANGES.items():
        v = s[k]
        if not (isinstance(v, int) and not isinstance(v, bool) and lo <= v <= hi):
            raise SummaryConfigError('summary.%s must be a whole number %d-%d' % (k, lo, hi))
    return dict(s)


def load_limits(config_file):
    """SHARED.SUMMARY_LIMITS {items, chars} from app/config.js (one copy of the rule, the phone checks the same)."""
    v = food_common.shared_value(config_file, 'SUMMARY_LIMITS', dict)
    ok = v is not None and set(v) == {'items', 'chars'} and all(
        isinstance(v[k], int) and not isinstance(v[k], bool) and v[k] > 0 for k in v)
    return {'items': v['items'], 'chars': v['chars']} if ok else None


def load_bias_min_n(config_file):
    """v145: DRAFT_BIAS_MIN_N from app/config.js - meals needed before the local model's usual error is shown."""
    return food_common.config_int(config_file, 'DRAFT_BIAS_MIN_N')


def draft_inputs_for_summary(draft_state, af_state):
    """v145: (drafts, duplicate ids) from draft-state.json and autofill-state.json, for countable_draft."""
    drafts = draft_state.get('drafts') if isinstance(draft_state, dict) and isinstance(draft_state.get('drafts'), dict) else {}
    sk = af_state.get('skipped') if isinstance(af_state, dict) and isinstance(af_state.get('skipped'), list) else []
    return drafts, {x.get('id') for x in sk if isinstance(x, dict) and x.get('duplicateOf')}


def _json_key(ls, key, want):
    try:
        v = json.loads((ls or {}).get(key) or 'null')
    except (ValueError, TypeError):
        return None
    return v if isinstance(v, want) else None


_DAY = re.compile(r'^\d{4}-\d{2}-\d{2}$')


def workout_ctx(ls):
    """The phone's dj-workout-ctx, or None when missing or not a v1 context."""
    c = _json_key(ls, 'dj-workout-ctx', dict)
    if not c or c.get('v') != 1 or not isinstance(c.get('date'), str) or not _DAY.match(c['date']):
        return None
    if not isinstance(c.get('lifts'), list):
        return None
    return c


def workout_log(ls):
    return [e for e in (_json_key(ls, 'dj-workout-log', list) or []) if isinstance(e, dict) and isinstance(e.get('date'), str)]


def is_work_set(e):
    """v152: the phone's isWorkSet (app/plan.js). A set with wu: true is a warm-up / hold set: logged and shown to the
    model, but never a working set - it is never counted (minSets, the summary's set count, sessions trained). A set
    without wu is a working set."""
    return e.get('wu') is not True


def work_sets_on(ls, date):
    """The date's working sets (warm-ups left out): what summary_due counts against minSets, and the summary's `sets`."""
    return [e for e in workout_log(ls) if e['date'] == date and is_work_set(e)]


def state_done(state, date):
    d = (state or {}).get('done') if isinstance(state, dict) else None
    x = d.get(date) if isinstance(d, dict) else None
    return x if isinstance(x, dict) else None


RESEND_MAX = 2   # v175: how many times one written summary is re-sent before it is left to the owner (no loop)


def summaries_on_phone(ls):
    """v175: the ids of the summaries the phone has stored (dj-workout-summaries in the mirror)."""
    return {x.get('id') for x in (_json_key(ls, 'dj-workout-summaries', list) or []) if isinstance(x, dict)}


def inbox_view(app_dir, ls):
    """v175: what summary_due needs to tell a lost summary from one on its way: {'inbox': the ids shared-log.json holds
    now (None when it is unreadable), 'phone': every id the phone has seen (its stored summaries + its inbox ledger,
    from the mirror ls)}."""
    shared = food_common.read_json(food_common.inbox_paths(app_dir)[0], retries=0)
    ids = {x.get('id') for x in shared['entries'] if isinstance(x, dict)} \
        if isinstance(shared, dict) and isinstance(shared.get('entries'), list) else None
    key = food_common.imported_key(app_dir)
    return {'inbox': ids, 'phone': summaries_on_phone(ls) | food_common.ledger_ids((ls or {}).get(key) if key else None)}


def summary_due(ls, state, af_state, cfg, now=None, view=None):
    """-> (due, why, next_at). Due when the context's date has >= minSets working sets (v152: warm-ups are not
    counted), the workout ended (End Workout) or has been idle idleMin since the last set, it is not older than maxAgeH, it was not summarised yet (a second
    only when End Workout was tapped again with more sets, up to maxPerDay), and neither this summary nor the meal
    count is backed off. next_at = the next moment worth checking again (idle reached, or a backoff ending).
    v175: a summary counts as done only once its id is in the mirror (view['phone']: the phone's stored summaries or
    its inbox ledger - a summary it rejected is in the ledger and shows in `inbox.py status`, re-sending the same id
    would change nothing). Written, not in the mirror, and no longer in the inbox (the phone's storage was wiped after
    the inbox let it go) -> (True, 'resend'): the stored entry is appended again, without a new model call, at most
    RESEND_MAX times. Still in the inbox -> 'waiting-phone'. view None (unknown) -> never re-sent (no duplicate on a
    guess)."""
    now = now or datetime.now(timezone.utc)
    ctx = workout_ctx(ls)
    if not ctx:
        return False, 'no-context', None
    n = len(work_sets_on(ls, ctx['date']))
    if n < cfg['minSets']:
        return False, 'few-sets', None
    last, ended = parse_iso(ctx.get('lastSetAt')), parse_iso(ctx.get('endedAt'))
    ref = max(t for t in (last, ended) if t) if (last or ended) else None
    if ref is None or now - ref > timedelta(hours=cfg['maxAgeH']):
        return False, 'too-old', None
    done = state_done(state, ctx['date'])
    if done and view is not None and isinstance(done.get('entry'), dict) and done.get('id') \
            and done['id'] not in view['phone'] and view['inbox'] is not None:
        if done['id'] in view['inbox']:
            return False, 'waiting-phone', None
        if (done.get('resent') or 0) < RESEND_MAX:
            return True, 'resend', None
    if done:
        again = (ended and ctx.get('endedAt') != done.get('endedAt') and n > (done.get('sets') or 0)
                 and (done.get('count') or 0) < cfg['maxPerDay'])
        if not again:
            return False, 'already', None
    if not ended:
        idle_at = last + timedelta(minutes=cfg['idleMin'])
        if now < idle_at:
            return False, 'waiting-idle', idle_at
    for st in (state, af_state):
        if claude_backed_off(st, now):
            return False, 'backed-off', parse_iso(st.get('autoRetryAt'))
    return True, 'due', None


# ---------- the context for the prompt ----------

def _local(iso):
    t = parse_iso(iso)
    return t.astimezone() if t else None


def _set_row(e):
    out = {k: e[k] for k in ('exercise', 'weight', 'reps', 'sec', 'unit', 'ld', 'slot', 'swapFor') if e.get(k) is not None}
    if not is_work_set(e):
        out['warmUp'] = True   # v152: a warm-up never has drops (the phone refuses them), and WARMUP_RULE tells the model
    elif isinstance(e.get('drops'), list) and e['drops']:
        out['drops'] = e['drops']
    if isinstance(e.get('note'), str) and e['note']:
        out['note'] = e['note']
    return out


def _notes(ls, ctx):
    """Today's notes: the archive rows for the date, plus notes still in the slots. v181: a live note names its own
    exercise (`ex`, what the card showed when it was written); an older one is named through the context's
    slot -> exercise map (a slot key is day + section + index, e.g. wedmain0)."""
    date, day = ctx['date'], ctx.get('day') or ''
    out = [{'exercise': a.get('exercise'), 'note': a.get('note')}
           for a in (_json_key(ls, 'dj-exlog-archive', list) or [])
           if isinstance(a, dict) and a.get('date') == date and isinstance(a.get('note'), str)]
    for lift in ctx['lifts']:
        if not isinstance(lift, dict) or not isinstance(lift.get('slot'), str):
            continue
        for n in _json_key(ls, 'dj-exlog-' + day + lift['slot'], list) or []:
            if isinstance(n, dict) and n.get('d') == date and isinstance(n.get('t'), str):
                ex = n.get('ex') if isinstance(n.get('ex'), str) and n.get('ex') else lift.get('exercise')
                row = {'exercise': ex, 'note': n['t']}
                if row not in out:
                    out.append(row)
    return out


def _food_days(ls, shared_entries, ctx, cfg, now, roll_hour, drafts=None, dup_ids=()):
    today = food_day_of(now, roll_hour)
    t0 = datetime.strptime(today, '%Y-%m-%d')
    days = [(t0 - timedelta(days=i)).strftime('%Y-%m-%d') for i in range(cfg['foodDays'])][::-1]
    rows = food_common.counted_meals(ls, shared_entries, set(days))
    answered = food_common.answered_ids(shared_entries)
    keys = list(MACROS) + [n.get('k') for n in ctx.get('nutrients') or [] if isinstance(n, dict) and isinstance(n.get('k'), str)]
    out = []
    for d in days:
        meals = []
        for r in rows:
            if r['date'] != d:
                continue
            at = _local(r.get('at'))
            meals.append(dict({'name': r['n'], 'hour': at.strftime('%H:%M') if at else None},
                              **{k: r[k] for k in keys if valid_num(r.get(k))}))
        pend = [e for e in _json_key(ls, 'dj-foodlog-' + d, list) or []
                if isinstance(e, dict) and e.get('pending') is True and e.get('id') not in answered]
        tot = {k: round(sum(m.get(k, 0) for m in meals), 1) for k in keys}
        # v145: a pending meal with a countable local estimate is "estimated" (approximate, named); only a meal
        # with nothing to count is "uncounted". totalsWithEstimates = totals + the estimates.
        est, unc = [], []
        for e in pend:
            name = str(e.get('n') or e.get('gd') or 'photo meal')
            rec = food_common.countable_draft(e, drafts, dup_ids)
            if rec:
                est.append(dict({'name': name, 'by': 'local model'}, **{k: rec[k] for k in MACROS}))
            else:
                unc.append(name)
        day = {'date': d, 'meals': meals, 'totals': tot,
               'estimated': est,
               'totalsWithEstimates': {k: round(tot.get(k, 0) + sum(x[k] for x in est), 1) for k in MACROS},
               'uncounted': unc,
               'incomplete': bool(unc)}
        if d == today:
            day['inProgressAsOf'] = now.astimezone().strftime('%H:%M')
        out.append(day)
    return out


def form_checks_on(ls, date, form_cfg):
    """v205: the day's measured form checks from the mirror (dj-formchecks, the phone's copy of what form-check.py
    sent), the newest per exercise, each as the summary sees it: {exercise, reps (seen: measured + cut), score, cue
    (null on a held lift), held, lowerS / liftS (the median rep's seconds), romDeg (the median), fade}. A record the
    form check's own validator refuses is left out. [] without form_cfg or checks."""
    if not form_cfg:
        return []
    seen, out = set(), []
    recs = _json_key(ls, 'dj-formchecks', list) or []
    for r in sorted((x for x in recs if isinstance(x, dict)), key=lambda x: str(x.get('id')), reverse=True):
        if r.get('state') != 'done' or r.get('date') != date or not isinstance(r.get('exercise'), str) or r['exercise'] in seen:
            continue
        if form_common.result_problems({k: v for k, v in r.items() if k not in ('id', 'date', 'exercise', 'slot', 'at')}, form_cfg):
            continue
        seen.add(r['exercise'])
        med = lambda k: form_common.median([m[k] for m in r['reps']])
        out.append({'exercise': r['exercise'], 'reps': len(r['reps']) + r['cut'], 'score': r['score'],
                    'cue': r['cue'], 'held': r['held'], 'lowerS': round(med('lowerS'), 1), 'liftS': round(med('liftS'), 1),
                    'romDeg': round(med('romDeg')), 'fade': r.get('fade')})
    return sorted(out, key=lambda x: x['exercise'])


def build_context(ls, shared_entries, state, cfg, now, roll_hour, drafts=None, dup_ids=(), bias_min_n=None, form_cfg=None):
    """Everything the summary is written from, as one JSON-able dict (see docs/agent-contracts.md §9). v205:
    form_cfg (form_common.load_form_cfg) adds workout.formChecks when the day has any."""
    ctx = workout_ctx(ls)
    date = ctx['date']
    log = workout_log(ls)
    today = [e for e in log if e['date'] == date]
    trained = sorted({e.get('exercise') for e in today if isinstance(e.get('exercise'), str)})
    history = {}
    for ex in trained:
        # v152: a past session is a date with a working set of the lift (its warm-ups ride along, marked)
        prior = sorted({e['date'] for e in log if e.get('exercise') == ex and e['date'] < date and is_work_set(e)})[-HISTORY_SESSIONS:]
        history[ex] = [{'date': d, 'sets': [_set_row(e) for e in log if e.get('exercise') == ex and e['date'] == d]} for d in prior]
    since = (datetime.strptime(date, '%Y-%m-%d') - timedelta(days=TRAINED_WINDOW_D)).strftime('%Y-%m-%d')
    sessions = sorted({e['date'] for e in log if since < e['date'] <= date and is_work_set(e)})
    bw = sorted([b for b in _json_key(ls, 'dj-bw-log', list) or [] if isinstance(b, dict) and isinstance(b.get('d'), str)
                 and valid_num(b.get('w'))], key=lambda b: b['d'])[-WEIGH_INS:]
    cardio = [{'activity': c.get('activity'), 'min': c.get('min')} for c in _json_key(ls, 'dj-cardio-log', list) or []
              if isinstance(c, dict) and c.get('date') == date]
    sess = ctx.get('sess') or ctx.get('day')
    custom = off_program(ctx)
    # v146: an off-program (custom) workout has no "next time this session" to carry over
    last_next = (state or {}).get('lastNext')
    prev_next = last_next.get(sess) if isinstance(last_next, dict) and not custom else None
    workout = {'date': date, 'day': ctx.get('day'), 'session': ctx.get('sess'), 'focus': ctx.get('focus'),
               'dayNote': ctx.get('note'), 'ended': bool(ctx.get('endedAt')),
               'sets': [_set_row(e) for e in today], 'lifts': ctx['lifts'], 'history': history,
               'notes': _notes(ls, ctx), 'cardio': cardio,
               'previousNext': prev_next if isinstance(prev_next, list) else []}
    if custom:
        workout['custom'] = custom
    removed = day_removed(ctx)
    if removed:
        workout['removed'] = removed   # v147: taken off today's program on purpose (lifts[].added = added today)
    checks = form_checks_on(ls, date, form_cfg)
    if checks:
        workout['formChecks'] = checks   # v205: the PC's video measurements of single sets
    return {
        'workout': workout,
        'program': {'phase': ctx.get('phase'), 'week': ctx.get('week'), 'repCap': ctx.get('repCap')},
        'goal': ctx.get('goal'), 'name': ctx.get('name'),
        'body': {'weighIns': [{'date': b['d'], 'lb': b['w']} for b in bw],
                 'sessionsLast%dDays' % TRAINED_WINDOW_D: sessions},
        'food': {'dayTargets': ctx.get('dayTargets'), 'nutrients': ctx.get('nutrients'), 'shakes': ctx.get('shakes'),
                 'days': _food_days(ls, shared_entries, ctx, cfg, now, roll_hour, drafts, dup_ids),
                 'localEstimateBias': food_common.estimate_bias(ls, bias_min_n) if bias_min_n else None},
    }


def off_program(ctx):
    """v146: the phone's ctx.custom - the custom workout's name, or True - when a custom workout replaced the
    program that day; None otherwise (a custom workout kept beside the program is the program's session)."""
    c = (ctx or {}).get('custom')
    if c is True or (isinstance(c, str) and c.strip()):
        return c
    return None


def day_removed(ctx):
    """v147: the phone's ctx.removed - [{slot, exercise}] taken off today's program on purpose - or None."""
    r = (ctx or {}).get('removed')
    if not isinstance(r, list):
        return None
    out = [x for x in r if isinstance(x, dict) and isinstance(x.get('exercise'), str) and x['exercise']]
    return out or None


# ---------- the prompt and the answer ----------

GENERIC_RULES = (
    "## Rules (always)\n"
    "- You are a strength coach writing a short summary right after the session, for the person named in the context.\n"
    "- Work only from the context below: today's sets and notes, the last sessions of each lift, the targets the app "
    "showed (lifts[].target), the program phase and the food log. Never invent a set, a weight or a meal.\n"
    "- Short and actionable: every item names an exercise, a number or a food, and what to do about it.\n"
    "- No medical diagnosis. For a lift with a `hold` reason, or a note about pain, stay within the program's own "
    "rx wording for it, and say to stop and see a professional if the pain rises.\n"
    "- Do not write the terms RIR, RPE or \"reps in reserve\".\n"
    "- Food: look for patterns over the days (eating out, late meals, protein gaps, sugar, saturated fat) against "
    "dayTargets and the nutrient targets. A day marked incomplete has meals still uncounted: never call it a "
    "shortfall. A day with `estimated` meals (a local model's guess, not the final count): use totalsWithEstimates, "
    "say \"about\" and name the estimated meal; localEstimateBias says how far off those guesses usually are. Give concrete changes, or say there is nothing to change. When one of `shakes` or a simple meal "
    "swap closes a gap, name it. Tie it to the goal and the program phase.\n"
    "- \"next\" = what to aim for next time this session comes round, lift by lift.\n"
)


OFF_PROGRAM_RULE = (
    "- Off-program session: today was a custom workout (workout.custom) in place of the program's session. Judge each "
    "lift against its own history and targets, never against the program's planned session; \"next\" = what to aim "
    "for the next time each of these lifts comes round.\n"
)


WARMUP_RULE = (
    "- Warm-ups: a set with \"warmUp\": true is a warm-up or hold done before the working sets. It is not a working "
    "set: never judge it as a top set, a missed target or a drop in strength, and never count it in a set total.\n"
)


DAY_EDIT_RULE = (
    "- Day edits: workout.removed lists exercises taken off today's program on purpose - not a missed lift, never call "
    "it skipped or a shortfall. A lift with \"added\": true was added to the program for today only - judge it against "
    "its own history.\n"
)


FORM_CHECK_RULE = (
    "- Form checks: workout.formChecks are the PC's measurements of one filmed set each, from one phone camera: rep "
    "count, lifting and lowering seconds (the median rep), range in degrees, a 0-100 tempo-and-range score and its one "
    "cue. A form-check number is a measurement of tempo and range, never a diagnosis: never infer an injury, a cause or "
    "a muscle imbalance from it. Mention at most one form check, by its numbers and its cue; a check with no cue (a "
    "held lift) gets no advice beyond the program's rx.\n"
)


def build_prompt(brief, context, limits):
    n, c = limits['items'], limits['chars']
    w = (context or {}).get('workout') or {}
    custom = w.get('custom')
    edited = bool(w.get('removed')) or any(isinstance(l, dict) and l.get('added') is True for l in w.get('lifts') or [])
    rows = list(w.get('sets') or []) + [r for h in (w.get('history') or {}).values() for d in h for r in d.get('sets') or []]
    warm = any(isinstance(r, dict) and r.get('warmUp') is True for r in rows)
    return (
        "## The owner's rules (authoritative)\n" + brief + "\n\n" + GENERIC_RULES + (OFF_PROGRAM_RULE if custom else '')
        + (DAY_EDIT_RULE if edited else '') + (WARMUP_RULE if warm else '') + (FORM_CHECK_RULE if w.get('formChecks') else '') + "\n"
        "## Context (JSON)\n" + json.dumps(context, ensure_ascii=False, indent=1) + "\n\n"
        "## Output\n"
        "Reply with ONLY one JSON object, no markdown fences, no prose:\n"
        '{"headline": "...", "progress": ["..."], "improve": ["..."], "add": ["..."], "goal": "...", "next": ["..."], '
        '"food": {"verdict": "...", "changes": ["..."]}, "flags": ["..."]}\n'
        "Every list has at most %d items (an empty list is fine); every text is at most %d characters.\n" % (n, c)
    )


def parse_answer(text):
    """The model's JSON object (it may wrap it in prose/fences), or None."""
    text = (text or '').strip()
    for cand in (text, text[text.find('{'):text.rfind('}') + 1] if '{' in text else ''):
        try:
            obj = json.loads(cand)
            if isinstance(obj, dict):
                return obj
        except ValueError:
            pass
    return None


def validate_summary(obj, limits):
    """-> (sections, None) or (None, why). why starts with 'shape:' (wrong types / too long) or 'rule:' (a banned
    term). Never trims or repairs: a bad answer is never written."""
    n, c = limits['items'], limits['chars']

    def text(v):
        return isinstance(v, str) and v.strip() and len(v) <= c

    def lst(v):
        return isinstance(v, list) and len(v) <= n and all(text(x) for x in v)
    if not isinstance(obj, dict):
        return None, 'shape: not a JSON object'
    want = {'headline', 'goal', 'food'} | set(OUTPUT_LISTS)
    if set(obj) != want:
        return None, 'shape: keys must be exactly %s' % ', '.join(sorted(want))
    for k in ('headline', 'goal'):
        if not text(obj[k]):
            return None, 'shape: %s must be text of 1-%d characters' % (k, c)
    for k in OUTPUT_LISTS:
        if not lst(obj[k]):
            return None, 'shape: %s must be a list of at most %d texts of 1-%d characters' % (k, n, c)
    f = obj['food']
    if not (isinstance(f, dict) and set(f) == {'verdict', 'changes'} and text(f['verdict']) and lst(f['changes'])):
        return None, 'shape: food must be {verdict, changes[]} within the limits'
    for t in [obj['headline'], obj['goal'], f['verdict']] + f['changes'] + [x for k in OUTPUT_LISTS for x in obj[k]]:
        if RULE_RX.search(t):
            return None, 'rule: uses RIR/RPE/reps in reserve: %s' % t[:80]
    return {'headline': obj['headline'], 'goal': obj['goal'], 'food': {'verdict': f['verdict'], 'changes': list(f['changes'])},
            **{k: list(obj[k]) for k in OUTPUT_LISTS}}, None
