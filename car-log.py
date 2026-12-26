#!/usr/bin/env python3
# DJ Training - v150 gas fills and odometer readings by photo.
#
# serve.py starts this after a push or a car-photo upload when the phone's dj-car-log has work
# (car_common.car_work: an entry whose photos have all landed, or one DJ typed / confirmed), and pokes a live
# run instead (car.poke: the run re-scans before it exits). For each entry: headless Claude reads its photos
# once (tools: Read only; a re-run with the same photos never pays again), car_common checks the numbers
# against the sheet's own car summary (one budget_common.fetch_summary per pass), and a clean entry is posted
# to the budget sheet's web app (budget_common.post_rows: deduped there by Id). Anything uncertain waits for
# DJ in the app (needs-confirm), never a guess. Python does all file I/O; the model only reads photos.
#
# Fail-loud: a failed read backs off (the meal count's rule: a usage limit's reset, else 15 min doubling to
# 6 h; a live meal-count backoff is honoured too) and the phone offers the typed form; a failed post keeps the
# read and only the post is retried, on the next push. The post stage is never gated by the Claude backoff.
# Nothing is posted to a script older than v2 (it would drop the gauge fields and refuse Odometer rows).
#
# State: car-state.json (single writer: this script; served network-only to the phone).
# Usage: car-log.py [APP_DIR] [--trigger=push|upload|manual]   Pause: car.off in the app dir.

import json, os, sys, time
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import budget_common
import car_common as cc
import food_common
import worker_common   # v188: the worker registry and paths
from food_common import read_json, RunLock, backoff_after_error, BACKOFF_KEYS, NO_BACKOFF, claude_backed_off

ARGS     = [a for a in sys.argv[1:] if not a.startswith('--')]
FLAGS    = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
APP_DIR  = (ARGS[0] if ARGS else None) or os.path.dirname(os.path.abspath(__file__))
TRIGGER  = FLAGS.get('trigger', 'manual')
DEVICE   = os.path.join(APP_DIR, 'device-logs.json')
PREV     = os.path.join(APP_DIR, 'device-logs.prev.json')
_P       = worker_common.WorkerPaths.of(APP_DIR, 'car')   # v188: one naming rule for every worker's files
STATE, LOG, LOCK, OFF, POKE = _P.state, _P.log, _P.lock, _P.off, _P.poke
AF_STATE = worker_common.WorkerPaths.of(APP_DIR, 'autofill').state
PHOTO_REL = 'private/car-photos'          # relative to the app dir (v160: the Claude call runs in it and may Read only it)
CAR_DIR  = os.path.join(APP_DIR, *PHOTO_REL.split('/'))
CLAUDE_TIMEOUT = 300
LOCK_STALE_S = 2 * CLAUDE_TIMEOUT + 120   # one entry's read (one retry) plus the post; refreshed per entry
MAX_PASSES = 3                            # a poke mid-run is picked up this many times at most
RESULT_STATE = {'added': 'logged', 'duplicate': 'duplicate', 'manual-match': 'manual-match', 'out-of-order': 'out-of-order'}
T0 = time.time()
_locker = None


def now_utc():
    """The run's clock (UTC). One seam so tests pin "now" instead of depending on the real date."""
    return datetime.now(timezone.utc)


def iso(dt):
    return dt.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def local_day(dt):
    """The PC's local calendar day for dt (a fill's date is DJ's local day)."""
    return dt.astimezone().strftime('%Y-%m-%d')


def log(msg):
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(iso(now_utc()) + ' [' + TRIGGER + '] ' + msg + '\n')
    except OSError:
        pass


def load_state():
    st = read_json(STATE, retries=0)
    return st if isinstance(st, dict) and isinstance(st.get('entries'), dict) else {'entries': {}}


def write_state(state, result, now, error=None, cfg=None):
    """car-state.json: {v, lastRun, startedBy, lastResult, error, failures, autoRetryAt, limit, limitReset,
    lastPostAt, scriptV, cfg:{oilSoonKm}, entries:{<id>: {kind, sig, photoSig, state, read, problems, hint, values,
    row, posted, error, at}}}. values = what the phone's confirm form starts from (car_common.form_values)."""
    out = {'v': 1, 'lastRun': iso(now), 'startedBy': TRIGGER, 'lastResult': result, 'error': error,
           'lastPostAt': state.get('lastPostAt'), 'scriptV': state.get('scriptV'),
           'cfg': {'oilSoonKm': cfg['oilSoonKm']} if cfg else state.get('cfg'),
           'durationS': round(time.time() - T0),
           'entries': cc.trim_entries(state.get('entries') or {})}
    out.update({k: state.get(k, NO_BACKOFF[k]) for k in BACKOFF_KEYS})
    if not food_common.atomic_write(STATE, out, prefix='.car-'):
        log('ERROR: car-state.json write failed')
    return out


def run_claude(prompt, model):
    """One headless call that may only Read (the photos). A thin wrapper tests stand in."""
    return food_common.run_claude(APP_DIR, prompt, model, food_common.CLAUDE_TOOLS['car'], CLAUDE_TIMEOUT, log, read_dir=CAR_DIR)   # v160: only the car photos


def load_snapshot():
    dev = read_json(DEVICE)
    if not isinstance(dev, dict) or 'ls' not in dev:
        dev = read_json(PREV)
    return dev if isinstance(dev, dict) and isinstance(dev.get('ls'), dict) else None


def photo_exists(name):
    return os.path.isfile(os.path.join(CAR_DIR, name))


def read_entry(e, model):
    """Claude reads one entry's photos -> (read, None) or (None, why). A malformed answer is asked once more."""
    paths = [(p['i'], os.path.join(CAR_DIR, cc.photo_file(e, p))) for p in sorted(e['photos'], key=lambda p: p['i'])]   # v160: absolute (the call runs in CAR_DIR)
    prompt, rejected = cc.build_prompt(e, paths), None
    for attempt in range(2):
        if _locker:
            _locker.refresh()
        text, err = run_claude(prompt if not rejected else prompt + '\nYour previous answer was rejected (%s). '
                               'Answer again with the JSON object only, exactly in that shape.\n' % rejected, model)
        if err:
            return None, err
        read, rejected = cc.validate_read(cc.parse_answer(text), e)
        if read:
            return read, None
        log('WARN: %s answer rejected (%s)%s' % (e['id'], rejected, ' - asking once more' if attempt == 0 else ''))
    return None, 'invalid-output: ' + rejected


def entry_state(state, e, now):
    s = state['entries'].get(e['id'])
    s = dict(s) if isinstance(s, dict) else {}
    s.update(kind=e['kind'], at=e.get('at') if isinstance(e.get('at'), str) else s.get('at') or iso(now))
    state['entries'][e['id']] = s
    return s


def set_state(s, e, name, **fields):
    for k in ('problems', 'hint', 'error', 'values'):
        s.pop(k, None)
    s.update(state=name, sig=cc.input_sig(e), **fields)


def reads_backed_off(state, now):
    """None, or the backoff to wait for: our own, else a live meal-count backoff (the same Claude account)."""
    if claude_backed_off(state, now):
        return {k: state.get(k) for k in BACKOFF_KEYS}
    af = read_json(AF_STATE, retries=0)
    if claude_backed_off(af, now):
        return {'failures': state.get('failures') or 0, 'autoRetryAt': af.get('autoRetryAt'),
                'limit': bool(af.get('limit')), 'limitReset': af.get('limitReset')}
    return None


def one_pass(state, cfg, bcfg, now):
    """One scan of the phone's car log. -> the run's result word."""
    dev = load_snapshot()
    if not dev:
        log('ERROR: device-logs unreadable - touched nothing'); return 'device-error', 'device-logs unreadable'
    ls = dev['ls']
    entries, invalid = cc.parse_car_log(ls)
    for e in entries:                                  # DJ cancelled it on the phone: forget it
        if e.get('cancelled'):
            state['entries'].pop(e['id'], None)
    for eid, why in invalid:
        log('WARN: dj-car-log entry %s skipped: %s' % (eid, why))
        if eid != '?':
            state['entries'][eid] = {'state': 'invalid', 'error': why, 'at': iso(now)}
    work = cc.car_work(ls, state, photo_exists)
    for e in work['waiting']:
        set_state(entry_state(state, e, now), e, 'waiting-photo')
    if not work['read'] and not work['post']:
        return 'nothing-to-do', None
    today = local_day(now)
    summary, why = budget_common.fetch_summary(bcfg, today[:7])
    car = summary.get('car') if summary else None
    state['scriptV'] = summary.get('v') if summary else state.get('scriptV')

    check, read_err = list(work['post']), None
    if work['read']:
        for e in work['read']:
            set_state(entry_state(state, e, now), e, 'reading')
        write_state(state, 'running', now, cfg=cfg)   # the phone shows "Reading the photos…" while Claude looks
    for e in work['read']:
        s = entry_state(state, e, now)
        bo = reads_backed_off(state, now)
        if bo:
            state.update(bo)
            read_err = 'Claude is backed off until %s%s' % (bo['autoRetryAt'], ' (usage limit)' if bo['limit'] else '')
            set_state(s, e, 'read-failed', error=read_err, values=cc.form_values(None, e))
            continue
        read, err = read_entry(e, cfg['model'])
        if err:
            bo = backoff_after_error(state, err, now)
            state.update(bo)
            log('ERROR: %s read failed: %s - retry after %s' % (e['id'], err, bo['autoRetryAt']))
            read_err = err[:200]
            set_state(s, e, 'read-failed', error=read_err, values=cc.form_values(None, e))
            continue
        state.update(NO_BACKOFF)
        s.update(read=read, photoSig=cc.photo_sig(e), readAt=iso(now))
        log('read %s: %s' % (e['id'], json.dumps(read, ensure_ascii=False)[:300]))
        check.append(e)

    rows, by_id = [], {}
    for e in check:
        s = entry_state(state, e, now)
        if not summary:
            set_state(s, e, 'post-failed', error='budget sheet: ' + why); continue
        if not isinstance(summary.get('v'), int) or summary['v'] < 2 or car is None:
            set_state(s, e, 'script-old', error='the budget script is older than v2: redeploy it'); continue
        if car.get('ok') is not True:
            set_state(s, e, 'post-failed', error='Gas Log: %s' % car.get('error')); continue
        row, probs, hint = cc.validate_entry(s.get('read'), e, car, cfg, today)
        if probs:
            set_state(s, e, 'needs-confirm', problems=probs, hint=hint, values=cc.form_values(s.get('read'), e))
            log('needs-confirm %s: %s' % (e['id'], ', '.join(p['code'] for p in probs)))
            continue
        set_state(s, e, 'posting', row=row)
        rows.append(row); by_id[row['id']] = (s, e)
    if not rows:
        return ('read-failed', read_err) if read_err else ('checked', None)
    reply, why = budget_common.post_rows(bcfg, rows)
    if not why and not (isinstance(reply.get('results'), list) and reply.get('v') == 2):
        why = 'unexpected reply from the budget script'
    if why:
        log('ERROR: post failed: %s - the reads are kept, retried on the next push' % why)
        for s, e in by_id.values():
            set_state(s, e, 'post-failed', row=s.get('row'), error=why)
        return 'post-failed', why
    for res in reply['results']:
        if not isinstance(res, dict) or res.get('id') not in by_id:
            continue
        s, e = by_id.pop(res['id'])
        name = RESULT_STATE.get(res.get('state'))
        if not name:
            set_state(s, e, 'post-failed', row=s.get('row'), error='unknown result %r' % res.get('state')); continue
        posted = {k: res[k] for k in ('row', 'lastDate', 'filled', 'fillSkip') if k in res}
        posted.update(at=iso(now), state=res['state'])
        set_state(s, e, name, row=s.get('row'), posted=posted)
        if name in cc.DONE_STATES:
            state['lastPostAt'] = iso(now)
        log('%s %s%s' % (name, e['id'], (' (sheet row %s)' % res['row']) if res.get('row') else ''))
    for s, e in by_id.values():                         # the script answered without them: never assume
        set_state(s, e, 'post-failed', row=s.get('row'), error='no result for this row')
    return 'posted', None


def main(now=None):
    if os.path.exists(OFF):
        return 0
    now = now or now_utc()
    state = load_state()
    try:
        cfg = cc.load_car_cfg(APP_DIR)
        bcfg = budget_common.load_config(APP_DIR)
    except (cc.CarConfigError, budget_common.ConfigError) as ex:
        log('ERROR: %s' % ex); write_state(state, 'config-error', now, error=str(ex)); return 1
    if not cfg or not cfg['enabled']:
        return 0
    if bcfg is None:
        log('ERROR: private/budget.json missing'); write_state(state, 'config-error', now, error='private/budget.json missing', cfg=cfg)
        return 1
    result, err = None, None
    for _ in range(MAX_PASSES):
        started = time.time()
        result, err = one_pass(state, cfg, bcfg, now)
        write_state(state, result, now, error=err, cfg=cfg)
        try:
            poked = os.path.getmtime(POKE) >= started
        except OSError:
            poked = False
        if not poked or result == 'device-error':
            break
        now = now_utc()
    return 0 if err is None else 1


if __name__ == '__main__':
    _locker = RunLock(LOCK, LOCK_STALE_S, TRIGGER, log)
    if not _locker.acquire():
        sys.exit(0)  # a run is in flight; serve.py touched car.poke and it re-scans before it exits
    try:
        sys.exit(main())
    except Exception as ex:  # never let a crash go unlogged
        log('FATAL: %r' % ex); write_state(load_state(), 'crash', now_utc(), error=repr(ex)[:200]); sys.exit(1)
    finally:
        _locker.release()
