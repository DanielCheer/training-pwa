#!/usr/bin/env python3
# DJ Training - meal-log macro autofill.
#
# Runs per meal (v138: serve.py spawns --trigger=meal after a push or photo upload with a meal to count, and
# pokes a live run; the run waits for ~quietS of quiet so a burst of photos is one call), once a day at 04:30
# as the sweep (Task Scheduler "DJ Food Autofill", just after FOOD_DAY_ROLL_HOUR) and on demand when DJ taps
# "Count now" (serve.py POST /request-fill, --trigger=request). All paths share one lock (autofill.lock).
#
# v138 failsafe: a failed Claude call (a usage limit, or any estimator error) leaves the meals pending and
# sets autoRetryAt in autofill-state.json - a minute after the reset time a limit message names, else 15 min
# doubling to 6 h - and wakes the local draft worker (draft-food.py, the GPU) so the meals get a ≈ number now.
# Until autoRetryAt, serve.py sends new meals to the draft instead of here; Count now and the 04:30 sweep
# ignore the backoff, and the next successful count replaces the drafts with finals (food-update + date).
#
# Finds every meal DJ logged in the app that is still `pending:true` (text-only, photo, or both,
# across ALL dates), sends them to headless Claude in ONE call together with food-defaults.md, and
# writes each estimate back to shared-log.json as a `food-update` (the phone patches the entry in
# place and clears `pending` on its next sync). Python does ALL file I/O; the model only reads
# photos / looks up restaurant nutrition and returns a JSON array.
#
# v132: the prompt also lists what is ALREADY counted on those food days (counted meals + inbox food,
# final numbers only - never a local draft), so a repeat is estimated as the remainder or skipped with a
# structured `duplicateOf` that the app reads to stop counting that meal's draft.
#
# Fail-loud contract: an estimator error never becomes data. Entries the model skips or returns
# junk for stay pending, and the reason lands in autofill-state.json (`skipped`), which the app
# shows next to the row. Zero Claude cost on empty runs.
#
# Usage: autofill-food.py [APP_DIR] [--trigger=task|request|meal]
# AUTOFILL_DIR env overrides the app dir (tests). The model: private/server.json autofill.model (null = the
# claude CLI default); the AUTOFILL_MODEL env var overrides it.
# Pause with an `autofill.off` file in the app dir.

import json, os, re, sys, time, subprocess
from datetime import datetime, timezone, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import food_common
from food_common import (MACROS, now_iso, atomic_write as _atomic_write, read_json, RunLock,
                         load_nutrients as _load_nutrients, valid_num, fill_work, answered_ids,
                         config_path, defaults_path, load_defaults, carry_skipped, uploaded_photo,
                         backoff_after_error, claude_backed_off, BACKOFF_KEYS, NO_BACKOFF,
                         load_autofill_cfg, AutofillConfigError, QUIET_MAX_S)

ARGS       = [a for a in sys.argv[1:] if not a.startswith('--')]
FLAGS      = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
APP_DIR    = (ARGS[0] if ARGS else os.environ.get('AUTOFILL_DIR')) or os.path.dirname(os.path.abspath(__file__))
TRIGGER    = FLAGS.get('trigger', 'task')
DEVICE     = os.path.join(APP_DIR, 'device-logs.json')
PREV       = os.path.join(APP_DIR, 'device-logs.prev.json')
SHARED     = os.path.join(APP_DIR, 'shared-log.json')
CONFIG     = config_path(APP_DIR)        # app/config.js: NUTRIENTS
LOG        = os.path.join(APP_DIR, 'autofill.log')
STATE      = os.path.join(APP_DIR, 'autofill-state.json')
LOCK       = os.path.join(APP_DIR, 'autofill.lock')
OFF        = os.path.join(APP_DIR, 'autofill.off')
POKE       = os.path.join(APP_DIR, 'autofill.poke')   # serve.py touches it on every meal push/upload (activity)
MAX_PASSES = 3                                        # a meal run re-counts when meals land mid-run, at most this often
PRUNE_DAYS = 14
CLAUDE_TIMEOUT = 600
LOCK_STALE_S   = CLAUDE_TIMEOUT + 120   # serve.py reads this file's mtime with the same rule
STALE_SNAPSHOT_H = 24
T0 = time.time()
ATTEMPTED = set()   # meal ids this process already sent to Claude: a meal run's later passes only send new ones


def log(msg):
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(now_iso() + ' [' + TRIGGER + '] ' + msg + '\n')
    except OSError:
        pass


def atomic_write(path, data):
    return _atomic_write(path, data, prefix='.autofill-')


def write_state(result, filled=(), skipped=(), pending=0, snapshot_at=None, error=None, pending_ids=None, backoff=None):
    """autofill-state.json v3 - read by the app's status strip and meal rows (served network-only).
    v3: skips carry forward for meals still pending (carry_skipped), and the backoff fields (failures,
    autoRetryAt, limit, limitReset) persist until a Claude call succeeds (backoff=NO_BACKOFF)."""
    prev = read_json(STATE, retries=0)
    prev = prev if isinstance(prev, dict) else {}
    bo = backoff if backoff is not None else {k: prev.get(k, NO_BACKOFF[k]) for k in BACKOFF_KEYS}
    st = {'v': 3, 'lastRun': now_iso(), 'startedBy': TRIGGER, 'lastResult': result,
          'filled': list(filled), 'skipped': carry_skipped(prev.get('skipped'), skipped, filled, pending_ids),
          'pending': pending, 'snapshotAt': snapshot_at, 'durationS': round(time.time() - T0), 'error': error}
    st.update(bo)
    atomic_write(STATE, st)


LOCKER = RunLock(LOCK, LOCK_STALE_S, TRIGGER, log)


def load_nutrients():
    return _load_nutrients(CONFIG)


def find_claude():
    return food_common.find_claude()


def claude_model():
    """AUTOFILL_MODEL env, else private/server.json autofill.model, else None (the CLI default)."""
    if os.environ.get('AUTOFILL_MODEL'):
        return os.environ['AUTOFILL_MODEL']
    cfg = load_autofill_cfg(APP_DIR)   # AutofillConfigError propagates: main() reports config-error
    return cfg['model'] if cfg else None


def last_activity():
    """Newest of the phone's last push and serve.py's activity poke (epoch s, 0 when neither exists)."""
    t = 0.0
    for p in (DEVICE, POKE):
        try:
            t = max(t, os.path.getmtime(p))
        except OSError:
            pass
    return t


def wait_quiet(quiet_s, cap_s=QUIET_MAX_S, clock=time.time, sleep=time.sleep, activity=None):
    """A meal run first waits until nothing has landed for quiet_s (a burst of photos is one call), at most
    cap_s. Returns the seconds waited."""
    activity = activity or last_activity
    start = clock()
    while True:
        waited, idle = clock() - start, clock() - activity()
        if idle >= quiet_s or waited >= cap_s:
            return waited
        sleep(max(0.05, min(quiet_s - idle, cap_s - waited)))


def wake_draft_fallback(ls):
    """After a failed Claude call: the local draft worker gives the waiting meals a ≈ number now."""
    try:
        how = food_common.wake_draft(APP_DIR, ls, 'fallback')
        log('fallback: draft worker %s' % how)
    except Exception as ex:   # the count already failed loudly; a failed wake must not hide that
        log('ERROR: draft fallback failed: %r' % ex)


def counted_context(ls, shared_entries, dates):
    """Pure: what is ALREADY counted on the given food days, so the estimator can spot a pending meal
    that repeats one (DJ logs a photo, then Claude adds the same meal from chat). -> [(date, id, name, kcal)]:
    the phone's counted meals plus the inbox's food entries for those dates, one row per id. Final numbers
    only: a pending meal's local draft is never part of it (the final stays independent of the draft)."""
    rows, seen = [], set()
    for date in sorted(dates):
        try:
            log = json.loads((ls or {}).get('dj-foodlog-' + date) or '[]')
        except (ValueError, TypeError):
            log = []
        for e in log if isinstance(log, list) else []:
            if isinstance(e, dict) and not e.get('pending') and isinstance(e.get('id'), str) and valid_num(e.get('kcal')):
                seen.add(e['id']); rows.append((date, e['id'], str(e.get('n') or ''), e['kcal']))
    for x in shared_entries or []:
        if not (isinstance(x, dict) and x.get('date') in dates and valid_num(x.get('kcal'))):
            continue
        if x.get('type') is None and isinstance(x.get('id'), str) and x['id'] not in seen:   # a plain inbox meal
            seen.add(x['id']); rows.append((x['date'], x['id'], str(x.get('n') or ''), x['kcal']))
        elif (x.get('type') == 'food-update' and isinstance(x.get('target'), str) and x['target'] not in seen
                and all(valid_num(x.get(k)) for k in MACROS)):   # a final the phone has not merged yet
            seen.add(x['target']); rows.append((x['date'], x['target'], str(x.get('n') or ''), x['kcal']))
    return rows


def build_prompt(defaults, nutrients, items, counted=()):
    lines = []
    for i, (date, e, full) in enumerate(items, 1):
        lines.append('%d. id: %s | food day: %s | logged at: %s\n   description: %s\n   photo: %s'
                     % (i, e['id'], date, e.get('at') or 'unknown',
                        json.dumps(e.get('n', ''), ensure_ascii=False), full or 'none'))
    done = ['- %s | id: %s | %s | %g kcal' % (d, i, json.dumps(n, ensure_ascii=False), k) for (d, i, n, k) in counted]
    keys = list(MACROS) + nutrients
    example = '{' + ','.join('"%s":%s' % (k, v) for k, v in zip(['id'] + keys, ['"f-123"', 930, 70, 52, 50] + [5] * len(nutrients))) + ',"n":"optional cleaned-up name"}'
    return (
        "You are the automated nutrition estimator for DJ's training log. Estimate every meal below.\n\n"
        "## DJ's standing defaults (authoritative - apply them exactly)\n" + defaults + "\n\n"
        "## Meals\n" + "\n".join(lines) + "\n\n"
        "## Already counted on these food days - do not count again\n"
        + ("\n".join(done) if done else "(nothing yet)") + "\n\n"
        "## Rules\n"
        "- If a meal above repeats one that is already counted (same food, same sitting - e.g. a photo of a meal "
        "that was also logged by name), estimate ONLY the part not already counted, or, when nothing is left, "
        "return {\"id\":\"...\",\"skip\":true,\"duplicateOf\":\"<already-counted id>\",\"reason\":\"duplicate\"}.\n"
        "- The description says WHAT the food is; the photo (when present - open it with the Read tool) says HOW MUCH. "
        "Text-only meals: estimate from the description + the defaults above.\n"
        "- When a restaurant, chain or packaged brand is named, use WebSearch/WebFetch to find its real published "
        "nutrition before estimating. If you estimate instead, put the basis in the name as \"[est.: ...]\".\n"
        "- Estimate: " + ', '.join(keys) + " (kcal, then grams).\n"
        "- \"n\" is optional: return it only to replace DJ's shorthand with a clear name (e.g. expanding \"gom\").\n"
        "- If an item cannot be estimated at all, return {\"id\":\"...\",\"skip\":true,\"reason\":\"short reason\"} - never guess zeros.\n"
        "- Output ONLY a raw JSON array, one object per id listed, no markdown fences, no prose:\n"
        "  [" + example + "]\n"
    )


def run_claude(prompt):
    """One headless call. Returns (text, error). Read-only + web lookups; no shell/edit tools."""
    claude = find_claude()
    if not claude:
        return None, 'claude CLI not found'
    cmd = ['cmd', '/c', claude, '-p',
           '--tools', 'Read,WebSearch,WebFetch',
           '--allowedTools', 'Read,WebSearch,WebFetch',
           '--disallowedTools', 'Bash,Edit,Write,NotebookEdit',
           '--no-session-persistence', '--output-format', 'json']
    model = claude_model()
    if model:
        cmd += ['--model', model]
    try:
        proc = subprocess.run(cmd, input=prompt, capture_output=True, text=True, encoding='utf-8',
                              cwd=APP_DIR, timeout=CLAUDE_TIMEOUT,
                              creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    except subprocess.TimeoutExpired:
        return None, 'claude timed out after %ds' % CLAUDE_TIMEOUT
    try:
        env = json.loads(proc.stdout or '')
    except ValueError:
        if food_common.is_limit_error((proc.stdout or '') + (proc.stderr or '')):   # a limit printed as plain text
            return None, 'claude error: ' + ((proc.stdout or '') + ' ' + (proc.stderr or '')).strip()[:200].replace('\n', ' ')
        return None, 'claude output not JSON (rc=%s): %s' % (proc.returncode, ((proc.stdout or '') + (proc.stderr or ''))[:200].replace('\n', ' '))
    if isinstance(env, list):   # newer CLIs emit the whole event list; the answer is the `result` event
        env = next((x for x in reversed(env) if isinstance(x, dict) and x.get('type') == 'result'), None)
    if not isinstance(env, dict):
        return None, 'claude JSON had no result event (rc=%s)' % proc.returncode
    denials = env.get('permission_denials') or []
    if denials:
        log('WARN: permission denials: %s' % json.dumps(denials)[:400])
    if env.get('is_error'):
        return None, 'claude error: %s' % str(env.get('result'))[:200]
    log('claude ok: %ss, cost $%s' % (round((env.get('duration_ms') or 0) / 1000), env.get('total_cost_usd')))
    return env.get('result') or '', None


def main():
    ATTEMPTED.clear()
    if os.path.exists(OFF):
        return 0  # paused; silent
    if TRIGGER == 'meal':
        if claude_backed_off(read_json(STATE, retries=0)):
            log('meal trigger: Claude backed off until %s - the draft covers it' % (read_json(STATE, retries=0) or {}).get('autoRetryAt'))
            return 0
        try:
            cfg = load_autofill_cfg(APP_DIR)
        except AutofillConfigError as ex:
            log('ERROR: ' + str(ex)); write_state('config-error', error=str(ex)); return 1
        quiet = cfg['quietS'] if cfg else QUIET_MAX_S
        rc = 0
        for n in range(MAX_PASSES):
            prev = read_json(STATE, retries=0)
            write_state('running', filled=(prev or {}).get('filled') or (), pending=(prev or {}).get('pending') or 0,
                        snapshot_at=(prev or {}).get('snapshotAt'))
            log('meal trigger: waited %.0fs for quiet' % wait_quiet(quiet))
            started = time.time()
            rc = count_once()
            if rc != 0 or last_activity() <= started:
                return rc
            log('meal trigger: more landed during the run - counting again')
        return rc
    return count_once()


def count_once():

    try:
        load_autofill_cfg(APP_DIR)
    except AutofillConfigError as ex:
        log('ERROR: ' + str(ex)); write_state('config-error', error=str(ex)); return 1
    nutrients = load_nutrients()
    if not nutrients:
        log('ERROR: NUTRIENTS config not found in ' + CONFIG)
        write_state('config-error', error='NUTRIENTS not found in app/config.js'); return 1
    defaults = load_defaults(APP_DIR)
    if not defaults:
        log('ERROR: estimator defaults missing/empty: ' + defaults_path(APP_DIR))
        write_state('config-error', error='private/food-defaults.md missing'); return 1

    dev = read_json(DEVICE)
    if not isinstance(dev, dict) or 'ls' not in dev:
        dev = read_json(PREV)
    if not isinstance(dev, dict) or 'ls' not in dev:
        log('ERROR: device-logs unreadable'); write_state('device-error', error='device-logs unreadable'); return 1
    ls = dev.get('ls') or {}
    snapshot_at = dev.get('pushedAt')
    try:
        age_h = (time.time() - datetime.fromisoformat(str(snapshot_at).replace('Z', '+00:00')).timestamp()) / 3600
        if age_h > STALE_SNAPSHOT_H:
            log('WARN: phone snapshot is %.0fh old (pushedAt %s) - phone not syncing?' % (age_h, snapshot_at))
    except ValueError:
        log('WARN: snapshot has no valid pushedAt')

    shared = read_json(SHARED)
    if not isinstance(shared, dict) or not isinstance(shared.get('entries'), list):
        log('ERROR: shared-log unreadable - aborting, touched nothing')
        write_state('shared-error', snapshot_at=snapshot_at, error='shared-log unreadable'); return 1
    # an id already answered (phone hasn't re-pushed yet) is not re-estimated (food_common.fill_work)
    full_path = lambda rel: os.path.join(APP_DIR, rel.replace('/', os.sep))
    ready, skipped, pending = fill_work(ls, shared['entries'],
                                        find_photo=lambda d, e: uploaded_photo(APP_DIR, d, e),
                                        photo_exists=lambda rel: os.path.isfile(full_path(rel)))
    pending_ids = {e['id'] for (_, e) in pending}
    for sk in skipped:
        if sk['reason'] == 'photo-missing':
            log('skip (photo missing): %s' % sk['id'])
    if not pending:
        write_state('empty', snapshot_at=snapshot_at, pending_ids=pending_ids); return 0
    items = [(date, e, full_path(rel) if rel else None) for (date, e, rel) in ready if e['id'] not in ATTEMPTED]
    if ATTEMPTED and not items:
        log('meal trigger: nothing new since the last pass'); return 0
    ATTEMPTED.update(e['id'] for (_, e, _) in items)
    if not items:
        write_state('nothing-ready', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, pending_ids=pending_ids); return 0

    by_date = {e['id']: date for (date, e, _) in items}
    by_desc = {e['id']: e.get('n', '') for (_, e, _) in items}
    counted = counted_context(ls, shared['entries'], set(by_date.values()))
    counted_ids = {i for (_, i, _, _) in counted}

    text, err = run_claude(build_prompt(defaults, nutrients, items, counted))
    if err:
        bo = backoff_after_error(read_json(STATE, retries=0), err)
        log('ERROR: %s - retry after %s%s' % (err, bo['autoRetryAt'], ' (usage limit)' if bo['limit'] else ''))
        write_state('estimator-error', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, error=err,
                    pending_ids=pending_ids, backoff=bo)
        wake_draft_fallback(ls)
        return 1
    mm = re.search(r'\[.*\]', text, re.DOTALL)
    try:
        results = json.loads(mm.group(0)) if mm else None
    except ValueError:
        results = None
    if not isinstance(results, list):
        log('ERROR: no JSON array in result: ' + text[:200].replace('\n', ' '))
        write_state('parse-error', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, error='estimator returned no JSON array', pending_ids=pending_ids, backoff=backoff_after_error(read_json(STATE, retries=0), 'estimator returned no JSON array')); wake_draft_fallback(ls); return 1

    updates, answered = [], set()
    for r in results:
        if not isinstance(r, dict) or r.get('id') not in by_date:
            continue
        rid = r['id']; answered.add(rid)
        if r.get('skip') is True:
            sk = {'id': rid, 'reason': 'estimator-skip: ' + str(r.get('reason') or '')[:120]}
            if r.get('duplicateOf') in counted_ids:   # structured, and only an id that really is counted
                sk['duplicateOf'] = r['duplicateOf']
            skipped.append(sk); continue
        if not all(valid_num(r.get(k)) for k in MACROS):
            skipped.append({'id': rid, 'reason': 'invalid-numbers'}); continue
        vals = {k: round(float(r[k]), 1) for k in MACROS}
        for k in nutrients:
            if valid_num(r.get(k)):
                vals[k] = round(float(r[k]), 1)
        if isinstance(r.get('n'), str) and 0 < len(r['n'].strip()) <= 200:
            vals['n'] = r['n'].strip()
        updates.append((rid, by_date[rid], vals))
    for rid in by_date:
        if rid not in answered:
            skipped.append({'id': rid, 'reason': 'estimator-omitted'})

    if not updates:
        log('WARN: nothing usable from claude for %d item(s)' % len(items))
        write_state('nothing-usable', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, pending_ids=pending_ids, backoff=NO_BACKOFF); return 1

    # re-read shared-log to narrow the race with an interactive Claude writing the same file
    shared = read_json(SHARED)
    if not isinstance(shared, dict) or not isinstance(shared.get('entries'), list):
        log('ERROR: shared-log unreadable at write time')
        write_state('shared-error', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, error='shared-log unreadable at write time', pending_ids=pending_ids, backoff=NO_BACKOFF); return 1
    now_done = answered_ids(shared['entries'])
    stamp = datetime.now(timezone.utc).strftime('%Y%m%dT%H%M%SZ')
    new_ids, filled = [], []
    for i, (rid, date, vals) in enumerate(updates):
        if rid in now_done:
            continue
        ent = {'id': 'u-%s-auto-%d' % (stamp, i), 'type': 'food-update', 'date': date, 'target': rid}
        ent.update(vals)
        shared['entries'].append(ent)
        new_ids.append(ent['id']); filled.append(rid)
        log('filled %s %s -> "%s" %gkcal %gp %gc %gf' % (rid, json.dumps(by_desc.get(rid, ''), ensure_ascii=False),
            vals.get('n', ''), vals['kcal'], vals['p'], vals['c'], vals['f']))
    if not filled:
        write_state('already-filled', skipped=skipped, snapshot_at=snapshot_at, pending_ids=pending_ids, backoff=NO_BACKOFF); return 0

    cutoff = (datetime.now(timezone.utc) - timedelta(days=PRUNE_DAYS)).strftime('%Y-%m-%d')
    shared['entries'] = [x for x in shared['entries']
                         if not (isinstance(x, dict) and isinstance(x.get('date'), str) and x['date'] < cutoff)]

    if not atomic_write(SHARED, shared):
        log('ERROR: failed to write shared-log')
        write_state('write-error', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, error='shared-log write failed', pending_ids=pending_ids, backoff=NO_BACKOFF); return 1
    # verify-after-write: the shared-log has a known concurrent-writer race
    check = read_json(SHARED) or {}
    have = {x.get('id') for x in check.get('entries', []) if isinstance(x, dict)}
    lost = [i for i in new_ids if i not in have]
    if lost:
        log('ERROR: %d food-update(s) vanished after write: %s' % (len(lost), lost))
        write_state('write-lost', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, error='%d updates lost after write' % len(lost), pending_ids=pending_ids, backoff=NO_BACKOFF); return 1
    write_state('filled', filled=filled, skipped=skipped, pending=len(pending) - len(filled), snapshot_at=snapshot_at, pending_ids=pending_ids, backoff=NO_BACKOFF)
    return 0


if __name__ == '__main__':
    if not LOCKER.acquire():
        sys.exit(0)  # another run (nightly or button) is in flight; it writes the state
    try:
        sys.exit(main())
    except Exception as ex:  # never let a crash go unlogged
        log('FATAL: %r' % ex); write_state('crash', error=repr(ex)[:200]); sys.exit(1)
    finally:
        LOCKER.release()
