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

import json, os, sys, time, subprocess   # subprocess: tests stand in subprocess.run (food_common.run_claude uses it)
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import food_common
import worker_common   # v188: the worker registry, paths and the draft wake rule
import inbox   # v158: the one locked writer of shared-log.json
from food_common import (MACROS, now_iso, formula_like, atomic_write as _atomic_write, read_json, RunLock,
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
_P         = worker_common.WorkerPaths.of(APP_DIR, 'autofill')   # v188: one naming rule for every worker's files
LOG, STATE, LOCK, OFF = _P.log, _P.state, _P.lock, _P.off
POKE       = _P.poke   # serve.py touches it on every meal push/upload (activity)
MAX_PASSES = 3                                        # a meal run re-counts when meals land mid-run, at most this often


def now_utc():
    """The run's clock (UTC). One seam so tests can pin "now" instead of depending on the real date."""
    return datetime.now(timezone.utc)


def local_tz():
    """v151: the zone the phone logs meals in - None = the PC's own local zone (the phone and the PC are the owner's,
    in one zone). One seam so tests can pin it; the prompt's logged times and the stated-day checks read it."""
    return None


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
        how = worker_common.wake_draft(APP_DIR, ls, 'fallback')
        log('fallback: draft worker %s' % how)
    except Exception as ex:   # the count already failed loudly; a failed wake must not hide that
        log('ERROR: draft fallback failed: %r' % ex)


def counted_context(ls, shared_entries, dates):
    """Pure: what is ALREADY counted on the given food days, so the estimator can spot a pending meal
    that repeats one (DJ logs a photo, then Claude adds the same meal from chat). -> [(date, id, name, kcal)]:
    the phone's counted meals plus the inbox's food entries for those dates, one row per id (v144:
    food_common.counted_meals, which the workout summary reads with every macro). Final numbers only: a pending
    meal's local draft is never part of it (the final stays independent of the draft)."""
    rows = food_common.counted_meals(ls, shared_entries, dates)
    return [(r['date'], r['id'], r['n'], r['kcal']) for r in rows]


def group_ids(ls):
    """v140: {meal id: group id} for every meal on the phone that is one photo of a multi-photo group."""
    out = {}
    for k, v in (ls or {}).items():
        if not k.startswith('dj-foodlog-'):
            continue
        try:
            entries = json.loads(v)
        except (ValueError, TypeError):
            continue
        for e in entries if isinstance(entries, list) else []:
            if isinstance(e, dict) and isinstance(e.get('id'), str) and food_common.meal_group(e):
                out[e['id']] = e['g']
    return out


def group_description(members):
    """The group's shared description (gd, the same on every member); '' when none was typed."""
    return next((e['gd'] for (_, e, _) in members if isinstance(e.get('gd'), str) and e['gd'].strip()), '')


def day_label(date):
    """'Thu 2026-12-24' for a food day key (the key itself when it is not a date)."""
    try:
        d = datetime.strptime(date, '%Y-%m-%d')
    except (TypeError, ValueError):
        return str(date)
    return '%s %s' % (food_common.WEEKDAYS[d.weekday()], date)


def logged_label(entry):
    """v151: when DJ logged the meal, in local time: 'Thu 2026-12-24 13:05 local' ('unknown' without `at`)."""
    at = food_common.parse_iso(entry.get('at'))
    if at is None or at.tzinfo is None:
        return 'unknown'
    t = at.astimezone(local_tz())
    return '%s %s local' % (day_label(t.strftime('%Y-%m-%d')), t.strftime('%H:%M'))


def build_prompt(defaults, nutrients, items, counted=(), groups_of=None, bound=None):
    """items = [(date, entry, photo path or None)]. v140: members of a meal group (several photos staged with
    one description) are one block: the shared description once, then each member's id, food day and photo.
    groups_of = {meal id: group id} for the counted rows (a sibling counted in an earlier run is tagged).
    v151: each meal line names its food day and logged time with the weekday, and the stated-day rule asks for
    {day, dayQuote} when the description says which day the food was eaten (bound = FOOD_BACKDATE_DAYS)."""
    lines, groups, order = [], {}, []
    for it in items:
        g = food_common.meal_group(it[1])
        if g is None:
            order.append(('meal', it))
        else:
            if g not in groups:
                groups[g] = []; order.append(('group', g))
            groups[g].append(it)
    label = {}
    i = 0
    for kind, x in order:
        i += 1
        if kind == 'meal':
            date, e, full = x
            lines.append('%d. id: %s | food day: %s | logged: %s\n   description: %s\n   photo: %s'
                         % (i, e['id'], day_label(date), logged_label(e),
                            json.dumps(e.get('n', ''), ensure_ascii=False), full or 'none'))
            continue
        members = sorted(groups[x], key=lambda it: it[1].get('gi') if isinstance(it[1].get('gi'), int) else 0)
        label[x] = 'meal group %d' % i
        lines.append('%d. MEAL GROUP (%d photos of one meal, one shared description)\n   description: %s\n   members:\n%s'
                     % (i, len(members), json.dumps(group_description(members), ensure_ascii=False),
                        '\n'.join('   - id: %s | food day: %s | logged: %s | photo: %s'
                                   % (e['id'], day_label(date), logged_label(e), full or 'none') for (date, e, full) in members)))
    groups_of = groups_of or {}
    done = ['- %s | id: %s | %s | %g kcal%s' % (d, i, json.dumps(n, ensure_ascii=False), k,
                                                 ' | same group as %s' % label[groups_of[i]] if groups_of.get(i) in label else '')
            for (d, i, n, k) in counted]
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
        + (GROUP_RULES if groups else "") + day_rule(bound, bool(groups)) +
        "- If an item cannot be estimated at all, return {\"id\":\"...\",\"skip\":true,\"reason\":\"short reason\"} - never guess zeros.\n"
        "- Output ONLY a raw JSON array, one object per id listed, no markdown fences, no prose, no \"Sources\" list:\n"
        "  [" + example + "]\n"
    )


GROUP_RULES = (
    "- A MEAL GROUP is one meal shot as several photos, with ONE description for all of them. Match each part of the "
    "description to the photo that shows it. Each member's numbers cover ONLY what its own photo shows; every item "
    "described is counted exactly once across the group. An item described but shown in no photo goes on the most "
    "related member, and that member's \"n\" says so.\n"
    "- Every group member needs its own \"n\" (what its photo shows).\n"
    "- Two photos of the same food: count it on one member and return the other as "
    "{\"id\":\"...\",\"skip\":true,\"duplicateOf\":\"<that sibling's id>\",\"reason\":\"duplicate\"}.\n"
    "- A row \"same group as meal group N\" under Already counted is a photo of that group counted earlier: count only the rest.\n")


def day_rule(bound, grouped):
    """v151: the stated-day rule. Python checks every answer (food_common.resolve_stated_day): the words must be in
    the description and name that day, so a guessed day never moves a meal."""
    return ("- If the description says the food was eaten on an EARLIER day than its food day (\"this was Tuesday\", "
            "\"yesterday's dinner\", \"leftovers from Dec 22\"), add \"day\":\"YYYY-MM-DD\" (that day, worked out from "
            "the logged time above%s) and \"dayQuote\":\"<the exact words of the description that say so>\". "
            "Otherwise omit both - never infer a day the description does not state.\n"
            % (', at most %d days before the food day' % bound if bound else '')
            + ("- A MEAL GROUP: the same day and dayQuote on every member, or on none.\n" if grouped else ""))


AUTOFILL_TOOLS = food_common.CLAUDE_TOOLS['meal']   # read the photos, look up published nutrition


def run_claude(prompt):
    """One headless call (food_common.run_claude). Returns (text, error). Read-only + web lookups; no shell/edit
    tools. A thin wrapper so tests can stand it in."""
    claude = find_claude()
    if not claude:
        return None, 'claude CLI not found'
    return food_common.run_claude(APP_DIR, prompt, claude_model(), AUTOFILL_TOOLS, CLAUDE_TIMEOUT, log, claude=claude,
                                  read_dir=os.path.join(APP_DIR, 'food-photos'))   # v160: Read only the photo folder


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
    roll, bound = food_common.load_food_roll_hour(CONFIG), food_common.load_food_backdate_days(CONFIG)
    if roll is None or bound is None:
        log('ERROR: FOOD_DAY_ROLL_HOUR / FOOD_BACKDATE_DAYS not found in ' + CONFIG)
        write_state('config-error', error='FOOD_DAY_ROLL_HOUR / FOOD_BACKDATE_DAYS not found in app/config.js'); return 1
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
    by_desc = {e['id']: e.get('n') or e.get('gd') or '' for (_, e, _) in items}
    counted = counted_context(ls, shared['entries'], set(by_date.values()))
    counted_ids = {i for (_, i, _, _) in counted}
    group_of = {e['id']: food_common.meal_group(e) for (_, e, _) in items if food_common.meal_group(e)}

    phone_groups = group_ids(ls)
    text, err = run_claude(build_prompt(defaults, nutrients, items, counted, phone_groups, bound))
    if err:
        bo = backoff_after_error(read_json(STATE, retries=0), err)
        log('ERROR: %s - retry after %s%s' % (err, bo['autoRetryAt'], ' (usage limit)' if bo['limit'] else ''))
        write_state('estimator-error', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, error=err,
                    pending_ids=pending_ids, backoff=bo)
        wake_draft_fallback(ls)
        return 1
    results = food_common.first_object_array(text)
    if results is None:
        shown = text if len(text) <= 1200 else text[:600] + ' [...] ' + text[-600:]   # both ends: the fault may be in either
        log('ERROR: no JSON array in result: ' + shown.replace('\n', ' '))
        write_state('parse-error', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, error='estimator returned no JSON array', pending_ids=pending_ids, backoff=backoff_after_error(read_json(STATE, retries=0), 'estimator returned no JSON array')); wake_draft_fallback(ls); return 1

    updates, answered, answers = [], set(), {}
    # v140: a group member may be a duplicate of a SIBLING that this same answer counts
    estimated = {r['id'] for r in results if isinstance(r, dict) and r.get('id') in by_date
                 and r.get('skip') is not True and all(valid_num(r.get(k)) for k in MACROS)}
    for r in results:
        if not isinstance(r, dict) or r.get('id') not in by_date:
            continue
        rid = r['id']; answered.add(rid); answers[rid] = r
        if r.get('skip') is True:
            sk = {'id': rid, 'reason': 'estimator-skip: ' + str(r.get('reason') or '')[:120]}
            dup = r.get('duplicateOf')
            sibling = (dup in estimated and dup != rid and group_of.get(rid) is not None
                       and group_of.get(dup) == group_of.get(rid))
            if dup in counted_ids or sibling:   # structured, and only an id that really is counted
                sk['duplicateOf'] = dup
            skipped.append(sk); continue
        if not all(valid_num(r.get(k)) for k in MACROS):
            skipped.append({'id': rid, 'reason': 'invalid-numbers'}); continue
        vals = {k: round(float(r[k]), 1) for k in MACROS}
        for k in nutrients:
            if valid_num(r.get(k)):
                vals[k] = round(float(r[k]), 1)
        name = r['n'].strip() if isinstance(r.get('n'), str) else ''
        if formula_like(name):   # v185: a name a sheet would run as a formula; the numbers still land
            log('WARN: %s answered a name that reads as a formula, not used: %r' % (rid, name[:40]))
        elif 0 < len(name) <= 200:
            vals['n'] = name
        elif rid in group_of:   # the rule asks for one; the numbers still land, the row shows "Photo i of N"
            log('WARN: group member %s answered without a name' % rid)
        updates.append((rid, by_date[rid], vals))
    for rid in by_date:
        if rid not in answered:
            skipped.append({'id': rid, 'reason': 'estimator-omitted'})

    if not updates:
        log('WARN: nothing usable from claude for %d item(s)' % len(items))
        write_state('nothing-usable', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, pending_ids=pending_ids, backoff=NO_BACKOFF); return 1

    # v151: a day the description states moves the meal (food-move first, then the count dated to it); a refused one
    # leaves it where it is, and the count carries the reason (dateNote) for the row
    now = now_utc()
    entry_of = {e['id']: e for (_, e, _) in items}
    members = {}
    for mid, g in phone_groups.items():
        members.setdefault(g, set()).add(mid)
    days = food_common.resolve_stated_days([(date, entry_of[rid]) for (rid, date, _) in updates], answers,
                                           roll, bound, local_tz(), members,
                                           today=food_common.food_day_of(now, roll, local_tz()))

    # re-read shared-log at write time, under its lock (inbox.add -> food_common.append_inbox)
    stamp = now.strftime('%Y%m%dT%H%M%SZ')
    filled = []

    def new_entries(existing):
        now_done = answered_ids(existing)
        out = []
        for rid, date, vals in updates:
            if rid in now_done:
                continue
            dest, why = days[rid]
            if dest:   # docs/agent-contracts.md §2: the move comes first, the count after it carries the destination
                out.append({'id': 'mv-%s-auto-%s' % (stamp, rid), 'type': 'food-move', 'date': dest, 'from': date,
                            'target': rid, 'why': why})
            # v158: the meal id, not the batch index, makes the id unique: two runs in the same second used to mint
            # the same u-<stamp>-auto-0, and the phone then skipped the second count as already imported
            # v177: ifPending - the count applies only while the meal is still pending (a meal DJ counted himself stays his)
            ent = {'id': 'u-%s-auto-%s' % (stamp, rid), 'type': 'food-update', 'date': dest or date, 'target': rid, 'ifPending': True}
            ent.update(vals)
            if why and not dest:
                ent['dateNote'] = why
            out.append(ent); filled.append(rid)
        return out
    how, added, problems = inbox.add(APP_DIR, new_entries, now=now)
    if how == 'invalid':   # a bug here, never the model's numbers (validated above): nothing written
        log('ERROR: the inbox refused the updates: %s' % '; '.join(problems)[:600])
        write_state('write-error', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, error='inbox refused: ' + '; '.join(problems)[:200], pending_ids=pending_ids, backoff=NO_BACKOFF); return 1
    if how in ('lock-timeout', 'config-error'):
        log('ERROR: shared-log not written: %s' % how)
        write_state('write-error', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, error='shared-log ' + how, pending_ids=pending_ids, backoff=NO_BACKOFF); return 1
    if how == 'unreadable':
        log('ERROR: shared-log unreadable at write time')
        write_state('shared-error', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, error='shared-log unreadable at write time', pending_ids=pending_ids, backoff=NO_BACKOFF); return 1
    if how == 'nothing':
        write_state('already-filled', skipped=skipped, snapshot_at=snapshot_at, pending_ids=pending_ids, backoff=NO_BACKOFF); return 0
    if how == 'write-error':
        log('ERROR: failed to write shared-log')
        write_state('write-error', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, error='shared-log write failed', pending_ids=pending_ids, backoff=NO_BACKOFF); return 1
    if how == 'write-lost':   # verify-after-write: the shared-log has a known concurrent-writer race
        log('ERROR: food-update(s) vanished after write: %s' % [x['id'] for x in added])
        write_state('write-lost', skipped=skipped, pending=len(pending), snapshot_at=snapshot_at, error='%d updates lost after write' % len(added), pending_ids=pending_ids, backoff=NO_BACKOFF); return 1
    for x in added:
        if x['type'] == 'food-move':
            log('moved %s %s -> %s: %s' % (x['target'], x['from'], x['date'], json.dumps(x['why'], ensure_ascii=False)))
            continue
        log('filled %s %s -> "%s" %gkcal %gp %gc %gf' % (x['target'], json.dumps(by_desc.get(x['target'], ''), ensure_ascii=False),
            x.get('n', ''), x['kcal'], x['p'], x['c'], x['f']))
        if x.get('dateNote'):
            log('day not changed for %s: %s' % (x['target'], x['dateNote']))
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
