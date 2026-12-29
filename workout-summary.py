#!/usr/bin/env python3
# DJ Training - v144 post-workout summary.
#
# serve.py starts this after a push when a workout is due a summary (summary_common.summary_due: enough sets,
# End Workout tapped or idleMin since the last set, not summarised yet, Claude not backed off), or from its
# one re-armable timer when that moment comes. It reads the phone's snapshot (device-logs.json: the workout
# context dj-workout-ctx, the logs) and the inbox, asks headless Claude once (no tools) with the owner's brief
# (private/summary-brief.md, required) and the generic rules, validates the JSON answer (summary_common:
# shape, length, no RIR/RPE) - one retry on a bad answer - and appends ONE `workout-summary` entry to
# shared-log.json. Python does all file I/O; the model only writes text.
#
# Fail-loud: an error never becomes a summary. A failed or rejected call leaves the workout queued and backs
# off (the meal count's rule: a usage limit's reset, else 15 min doubling to 6 h) in summary-state.json; there
# is no local-model fallback. Never touches autofill.lock (its own: summary.lock).
#
# Usage: workout-summary.py [APP_DIR] [--trigger=push|timer|start|manual]   Pause: summary.off in the app dir.

import json, os, sys, time
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import food_common
import worker_common   # v188: the worker registry and paths
import inbox   # v158: the one locked writer of shared-log.json
import summary_common as sc
from food_common import now_iso, read_json, RunLock, backoff_after_error, BACKOFF_KEYS, NO_BACKOFF

ARGS     = [a for a in sys.argv[1:] if not a.startswith('--')]
FLAGS    = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
APP_DIR  = (ARGS[0] if ARGS else None) or os.path.dirname(os.path.abspath(__file__))
TRIGGER  = FLAGS.get('trigger', 'manual')
DEVICE   = os.path.join(APP_DIR, 'device-logs.json')
PREV     = os.path.join(APP_DIR, 'device-logs.prev.json')
SHARED   = os.path.join(APP_DIR, 'shared-log.json')
_P, _AF  = worker_common.WorkerPaths.of(APP_DIR, 'summary'), worker_common.WorkerPaths.of(APP_DIR, 'autofill')   # v188
STATE, LOG, LOCK, OFF = _P.state, _P.log, _P.lock, _P.off
AF_STATE, AF_LOCK = _AF.state, _AF.lock
DRAFT_STATE = worker_common.WorkerPaths.of(APP_DIR, 'draft').state
CONFIG   = food_common.config_path(APP_DIR)
CLAUDE_TIMEOUT = 300
LOCK_STALE_S = 2 * CLAUDE_TIMEOUT + 300   # two calls (one retry) plus the wait for a meal count
AF_WAIT_S, AF_WAIT_STEP_S = 120, 5        # a meal count in flight is waited for: its finals belong in the food side
T0 = time.time()


def log(msg):
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(now_iso() + ' [' + TRIGGER + '] ' + msg + '\n')
    except OSError:
        pass


def write_state(result, error=None, queued=None, backoff=None, done=None, last_next=None):
    """summary-state.json (served network-only to the Home card's status line):
    {v, lastRun, startedBy, lastResult, error, queued:{date, sets}|null,
     done:{date:{count, sets, endedAt, at, id, entry?, resent?}} (v175: entry = the last written summary, kept for the
     newest date only, until the phone has stored it),
     lastNext:{session: [..]}, failures, autoRetryAt, limit, limitReset, durationS}."""
    prev = read_json(STATE, retries=0)
    prev = prev if isinstance(prev, dict) else {}
    st = {'v': 1, 'lastRun': now_iso(), 'startedBy': TRIGGER, 'lastResult': result, 'error': error, 'queued': queued,
          'done': done if done is not None else (prev.get('done') if isinstance(prev.get('done'), dict) else {}),
          'lastNext': last_next if last_next is not None else (prev.get('lastNext') if isinstance(prev.get('lastNext'), dict) else {}),
          'durationS': round(time.time() - T0)}
    st.update(backoff if backoff is not None else {k: prev.get(k, NO_BACKOFF[k]) for k in BACKOFF_KEYS})
    food_common.atomic_write(STATE, st, prefix='.summary-')
    return st


def run_claude(prompt, model):
    """One headless call, no tools at all (the context is in the prompt). A thin wrapper tests stand in."""
    return food_common.run_claude(APP_DIR, prompt, model, food_common.CLAUDE_TOOLS['summary'], CLAUDE_TIMEOUT, log)


def wait_for_meal_count(clock=time.time, sleep=time.sleep):
    """While the meal count holds autofill.lock, wait (at most AF_WAIT_S): its food-updates belong in the food side."""
    start = clock()
    while food_common.lock_live(AF_LOCK) and clock() - start < AF_WAIT_S:
        sleep(AF_WAIT_STEP_S)


def load_snapshot():
    dev = read_json(DEVICE)
    if not isinstance(dev, dict) or 'ls' not in dev:
        dev = read_json(PREV)
    return dev if isinstance(dev, dict) and 'ls' in dev else None


def resend(ls, state, now):
    """v175: the summary written for the context's date never reached the phone (it is not in its dj-workout-summaries,
    and no longer in the inbox): append the stored entry again - same id, same text, no model call."""
    date = sc.workout_ctx(ls)['date']
    d = sc.state_done(state, date)
    entry = d['entry']
    how, _, problems = inbox.add(APP_DIR, [entry], now=now)
    if how != 'ok':
        log('ERROR: re-sending %s: shared-log %s%s' % (entry.get('id'), how, (': ' + '; '.join(problems)[:600]) if problems else ''))
        write_state('write-error', error='shared-log ' + how, backoff=NO_BACKOFF); return 1
    done = dict(state.get('done') if isinstance(state.get('done'), dict) else {})
    done[date] = dict(d, resent=(d.get('resent') or 0) + 1)
    log('resent %s: the phone never stored it (no new model call)' % entry.get('id'))
    write_state('resent', done=done, backoff=NO_BACKOFF)
    return 0


def main(now=None):
    if os.path.exists(OFF):
        return 0
    try:
        cfg = sc.load_summary_cfg(APP_DIR)
    except sc.SummaryConfigError as ex:
        log('ERROR: ' + str(ex)); write_state('config-error', error=str(ex)); return 1
    if not cfg or not cfg['enabled']:
        return 0
    brief, limits, roll = sc.load_brief(APP_DIR), sc.load_limits(CONFIG), sc.load_food_roll_hour(CONFIG)
    if not brief:
        log('ERROR: the owner brief is missing: ' + sc.brief_path(APP_DIR))
        write_state('config-error', error='private/summary-brief.md missing'); return 1
    if not limits or roll is None:
        log('ERROR: SUMMARY_LIMITS / FOOD_DAY_ROLL_HOUR not found in ' + CONFIG)
        write_state('config-error', error='SUMMARY_LIMITS or FOOD_DAY_ROLL_HOUR not found in app/config.js'); return 1
    dev = load_snapshot()
    if not dev:
        log('ERROR: device-logs unreadable'); write_state('device-error', error='device-logs unreadable'); return 1
    ls = dev.get('ls') or {}
    state = read_json(STATE, retries=0)
    state = state if isinstance(state, dict) else {}
    due, why, _ = sc.summary_due(ls, state, read_json(AF_STATE, retries=0), cfg, now, sc.inbox_view(APP_DIR, ls))
    if not due:
        log('not due: %s' % why); return 0
    if why == 'resend':
        return resend(ls, state, now)
    ctx = sc.workout_ctx(ls)
    date, n_sets = ctx['date'], len(sc.work_sets_on(ls, ctx['date']))   # v152: working sets, as End Workout counts them
    queued = {'date': date, 'sets': n_sets}
    write_state('running', queued=queued)
    wait_for_meal_count()
    dev = load_snapshot() or dev   # the count may have landed meanwhile
    ls = dev.get('ls') or {}
    shared = read_json(SHARED)
    if not isinstance(shared, dict) or not isinstance(shared.get('entries'), list):
        log('ERROR: shared-log unreadable - touched nothing')
        write_state('shared-error', error='shared-log unreadable', queued=queued); return 1
    now = now or datetime.now(timezone.utc)
    drafts, dups = sc.draft_inputs_for_summary(read_json(DRAFT_STATE, retries=0), read_json(AF_STATE, retries=0))
    try:   # v205: the day's form checks join the context; a broken form config costs only them, said in the log
        form_cfg = sc.form_common.load_form_cfg(CONFIG)
    except sc.form_common.FormConfigError as ex:
        form_cfg = None
        log('ERROR: form checks left out of the summary: %s' % ex)
    prompt = sc.build_prompt(brief, sc.build_context(ls, shared['entries'], state, cfg, now, roll, drafts, dups,
                                                     sc.load_bias_min_n(CONFIG), form_cfg=form_cfg), limits)
    sections, err, rejected = None, None, None
    for attempt in range(2):
        text, err = run_claude(prompt if not rejected else prompt + '\n## Your previous answer was rejected\n%s\nAnswer again, '
                               'following every rule and the output format exactly.\n' % rejected, cfg['model'])
        if err:
            break
        sections, rejected = sc.validate_summary(sc.parse_answer(text), limits)
        if sections:
            break
        log('WARN: answer rejected (%s)%s' % (rejected, ' - asking once more' if attempt == 0 else ''))
    if not sections:
        result = 'estimator-error' if err else ('rule-violation' if rejected.startswith('rule:') else 'invalid-output')
        err = err or rejected
        bo = backoff_after_error(state, err)
        log('ERROR: %s - retry after %s%s' % (err, bo['autoRetryAt'], ' (usage limit)' if bo['limit'] else ''))
        write_state(result, error=err, queued=queued, backoff=bo); return 1
    prev_done = sc.state_done(state, date) or {}
    count = (prev_done.get('count') or 0) + 1
    # v158: never reuse an id the inbox or the phone's ledger already has (a lost summary-state used to restart the
    # count, and the phone skipped the new summary as already imported; inbox.py now refuses a repeated id)
    taken = {x.get('id') for x in shared['entries'] if isinstance(x, dict)} | food_common.inbox_acked_ids(APP_DIR)
    while 'ws-%s-%d' % (date, count) in taken:
        count += 1
    entry = {'id': 'ws-%s-%d' % (date, count), 'type': 'workout-summary', 'date': date, 'day': ctx.get('day'),
             'sess': ctx.get('sess'), 'sets': n_sets, 'model': cfg['model'] or 'default', 'at': now_iso(), 'sections': sections}
    how, _, problems = inbox.add(APP_DIR, [entry], now=now)
    if how != 'ok':
        log('ERROR: shared-log %s%s' % (how, (': ' + '; '.join(problems)[:600]) if problems else ''))
        write_state('write-error', error='shared-log ' + how, queued=queued, backoff=NO_BACKOFF); return 1
    done = {k: ({kk: vv for kk, vv in v.items() if kk != 'entry'} if isinstance(v, dict) else v)
            for k, v in (state.get('done') if isinstance(state.get('done'), dict) else {}).items()}   # v175: one stored entry, the newest
    done[date] = {'count': count, 'sets': n_sets, 'endedAt': ctx.get('endedAt'), 'at': entry['at'], 'id': entry['id'], 'entry': entry}
    last_next = dict(state.get('lastNext') if isinstance(state.get('lastNext'), dict) else {})
    if not sc.off_program(ctx):  # v146: a custom workout's "next" is not the program session's carry-over
        last_next[ctx.get('sess') or ctx.get('day')] = sections['next']
    log('wrote %s (%d sets): %s' % (entry['id'], n_sets, sections['headline'][:120]))
    write_state('written', queued=None, backoff=NO_BACKOFF, done=done, last_next=last_next)
    return 0


if __name__ == '__main__':
    locker = RunLock(LOCK, LOCK_STALE_S, TRIGGER, log)
    if not locker.acquire():
        sys.exit(0)  # a summary run is in flight; it writes the state
    try:
        sys.exit(main())
    except Exception as ex:  # never let a crash go unlogged
        log('FATAL: %r' % ex); write_state('crash', error=repr(ex)[:200]); sys.exit(1)
    finally:
        locker.release()
