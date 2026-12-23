#!/usr/bin/env python3
# DJ Training - helpers shared by the two meal estimators and the server:
#   autofill-food.py  (the FINAL count: headless Claude, per meal (v138) + nightly 04:30 sweep + "Count now")
#   draft-food.py     (the local DRAFT: Qwen on the GPU named in private/server.json - v138: the fallback while
#                      Claude is off, missing or backed off)
#   serve.py          (decides when to wake autofill-food.py or draft-food.py - the same "what needs work" rules)
#   server-watchdog.py (starts the draft model server on that same configured GPU)
# One copy of each rule lives here so they can't drift apart.

import json
import math, os, re, shutil, subprocess, sys, time, tempfile
from datetime import datetime, timezone, timedelta

MACROS = ('kcal', 'p', 'c', 'f')


def now_iso():
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def atomic_write(path, data, prefix='.food-'):
    """tmp + fsync + os.replace. Returns False (never raises) so callers can report write-error."""
    try:
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path), prefix=prefix, suffix='.tmp')
    except OSError:   # missing / unwritable folder: report it like any other failed write
        return False
    try:
        with os.fdopen(fd, 'w', encoding='utf-8') as f:
            json.dump(data, f, ensure_ascii=False, indent=1)
            f.flush(); os.fsync(f.fileno())
    except Exception:
        try: os.unlink(tmp)
        except OSError: pass
        return False
    for i in range(4):   # Windows: os.replace fails while a reader holds the dest open
        try:
            os.replace(tmp, path); return True
        except PermissionError:
            if i == 3:
                try: os.unlink(tmp)
                except OSError: pass
                return False
            time.sleep(0.05)


def read_json(path, retries=1):
    for i in range(retries + 1):
        try:
            with open(path, 'r', encoding='utf-8') as f:
                return json.load(f)
        except (OSError, ValueError):
            if i < retries:
                time.sleep(0.2)
    return None


class RunLock:
    """Single-instance lock file holding {pid,startedAt,trigger,staleAfter}. serve.py reads staleAfter
    to answer "already running" without its own copy of the timeout. A lock older than stale_s
    (crashed run) is taken over. refresh() is the heartbeat for long runs."""

    def __init__(self, path, stale_s, trigger, log=None):
        self.path, self.stale_s, self.trigger, self.log = path, stale_s, trigger, log

    def _write(self, f):
        json.dump({'pid': os.getpid(), 'startedAt': now_iso(), 'trigger': self.trigger,
                   'staleAfter': time.time() + self.stale_s}, f)

    def acquire(self):
        for _ in range(2):
            try:
                fd = os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
                with os.fdopen(fd, 'w') as f:
                    self._write(f)
                return True
            except FileExistsError:
                try:
                    if time.time() - os.path.getmtime(self.path) < self.stale_s:
                        return False
                    os.unlink(self.path)
                    if self.log:
                        self.log('WARN: removed stale lock')
                except OSError:
                    return False
        return False

    def refresh(self):
        try:
            with open(self.path, 'w') as f:
                self._write(f)
        except OSError:
            pass

    def release(self):
        try: os.unlink(self.path)
        except OSError: pass


def lock_live(path):
    """True while a RunLock file exists and its staleAfter is in the future."""
    lk = read_json(path, retries=0)
    return isinstance(lk, dict) and isinstance(lk.get('staleAfter'), (int, float)) and lk['staleAfter'] > time.time()


def config_path(app_dir):
    """The engine config script that declares NUTRIENTS (the app's single source for nutrient keys)."""
    return os.path.join(app_dir, 'app', 'config.js')


def defaults_path(app_dir):
    """The owner's estimator defaults (personal: portion habits, recipes) - private/, never committed."""
    return os.path.join(app_dir, 'private', 'food-defaults.md')


def load_defaults(app_dir):
    """The defaults text, or None when the file is missing or empty (callers fail loud on None)."""
    try:
        with open(defaults_path(app_dir), 'r', encoding='utf-8') as f:
            text = f.read().strip()
    except OSError:
        return None
    return text or None


def load_nutrients(config_file):
    """Nutrient keys come from app/config.js's NUTRIENTS config - never a hand-kept copy."""
    try:
        with open(config_file, 'r', encoding='utf-8') as f:
            src = f.read()
    except OSError:
        return None
    m = re.search(r'const NUTRIENTS=\[(.*?)\];', src, re.DOTALL)
    keys = re.findall(r"\bk:'(\w+)'", m.group(1)) if m else []
    return keys or None


def valid_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and 0 <= v < 20000


def pending_food_entries(ls):
    """Every pending meal in a phone snapshot's localStorage map, all dates: [(date, entry)]."""
    out = []
    for k, v in (ls or {}).items():
        if not k.startswith('dj-foodlog-'):
            continue
        date = k[len('dj-foodlog-'):]
        try:
            entries = json.loads(v)
        except (ValueError, TypeError):
            continue
        if not isinstance(entries, list):
            continue
        for e in entries:
            if isinstance(e, dict) and e.get('pending') is True and isinstance(e.get('id'), str):
                out.append((date, e))
    return out


def draft_inputs(entry):
    """What a draft is computed FROM. A draft (or a skip) is stale once these change."""
    return {'n': entry.get('n') or '', 'photo': entry.get('photo') or ''}


def same_inputs(entry, rec):
    """rec = a draft or a skip record carrying `of`. Mirrors sameDraftInputs() in index.html."""
    of = rec.get('of') if isinstance(rec, dict) else None
    return isinstance(of, dict) and draft_inputs(entry) == {'n': of.get('n') or '', 'photo': of.get('photo') or ''}


def food_photo_name(date, fid):
    """The file name /upload-food stores a meal photo under (serve.py) - and where the draft worker looks
    for a photo the phone has uploaded but not yet reported back in a push. One rule for both."""
    return '%s-%s.jpg' % (date, re.sub(r'[^A-Za-z0-9-]', '', fid or '') or 'meal')


def uploaded_photo(app_dir, date, entry):
    """'food-photos/<name>' when this queued meal's photo is already on disk, else None."""
    name = food_photo_name(date, entry.get('id'))
    return 'food-photos/' + name if os.path.isfile(os.path.join(app_dir, 'food-photos', name)) else None


def draft_work(ls, state, find_photo=None):
    """Split pending meals into (ready, waiting) for the draft worker.
    ready   = pending, photo uploaded (or text-only), and no current draft / non-transient skip for
              the same inputs (on the phone entry or in draft-state.json).
    waiting = photo still queued on the phone (it can't be drafted until /upload-food lands).
    find_photo(date, entry) -> 'food-photos/..' or None: a queued photo whose upload already landed on
    disk counts as ready (the phone's next push would only report the path); the ready entry is then a
    copy carrying that `photo`, so the draft's `of` matches what the phone will hold."""
    state = state if isinstance(state, dict) else {}
    drafts = state.get('drafts') if isinstance(state.get('drafts'), dict) else {}
    skips = {s.get('id'): s for s in (state.get('skipped') or []) if isinstance(s, dict)}
    ready, waiting = [], []
    for date, e in pending_food_entries(ls):
        if e.get('photoQueued') and not e.get('photo'):
            found = find_photo(date, e) if find_photo else None
            if not found:
                waiting.append((date, e)); continue
            e = dict(e, photo=found)
        if not (e.get('n') or e.get('photo')):
            continue   # nothing to estimate from
        if same_inputs(e, e.get('draft')) or same_inputs(e, drafts.get(e['id'])):
            continue
        sk = skips.get(e['id'])
        if sk and not sk.get('transient') and same_inputs(e, sk):
            continue
        ready.append((date, e))
    return ready, waiting


# ---------- the draft GPU (private/server.json "draftGpu") ----------
# The draft model runs on ONE named GPU. Which one is owner config, never code: there is no default card,
# and a missing or malformed entry stops the draft path loudly (FAULT gpu-config in the watchdog,
# config-error in draft-food.py). pciId is written the way Ollama's log prints it ("0000:2b:00.0").

DRAFT_GPU_KEYS = ('uuid', 'name', 'pciId', 'minFreeMiB')
_GPU_UUID = re.compile(r'^GPU-[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$')
_PCI_ID = re.compile(r'^[0-9a-f]{4}:[0-9a-f]{2}:[0-9a-f]{2}\.[0-7]$')
NVIDIA_SMI_TIMEOUT_S = 15


class GpuConfigError(ValueError):
    """private/server.json has no usable draftGpu, or the named card is not the one installed."""


def server_config_path(app_dir):
    return os.path.join(app_dir, 'private', 'server.json')


def load_draft_gpu(app_dir):
    """-> {uuid, name, pciId, minFreeMiB} from private/server.json. Raises GpuConfigError, never guesses."""
    path = server_config_path(app_dir)
    try:
        with open(path, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
    except FileNotFoundError:
        raise GpuConfigError('%s is missing (it must name the draft GPU in "draftGpu")' % path)
    except (OSError, ValueError) as ex:
        raise GpuConfigError('%s is unreadable: %s' % (path, ex))
    g = cfg.get('draftGpu') if isinstance(cfg, dict) else None
    if not isinstance(g, dict):
        raise GpuConfigError('%s has no "draftGpu" object' % path)
    if set(g) != set(DRAFT_GPU_KEYS):
        raise GpuConfigError('draftGpu needs exactly %s, got %s' % (', '.join(DRAFT_GPU_KEYS), ', '.join(sorted(g))))
    if not isinstance(g['uuid'], str) or not _GPU_UUID.match(g['uuid']):
        raise GpuConfigError('draftGpu.uuid %r is not an nvidia-smi GPU UUID (GPU-xxxxxxxx-...)' % (g['uuid'],))
    if not isinstance(g['name'], str) or not g['name'].strip():
        raise GpuConfigError('draftGpu.name must be the card name nvidia-smi prints')
    if not isinstance(g['pciId'], str) or not _PCI_ID.match(g['pciId']):
        raise GpuConfigError('draftGpu.pciId %r must look like Ollama prints it: "0000:2b:00.0"' % (g['pciId'],))
    if not (isinstance(g['minFreeMiB'], int) and not isinstance(g['minFreeMiB'], bool) and g['minFreeMiB'] > 0):
        raise GpuConfigError('draftGpu.minFreeMiB must be a positive whole number of MiB')
    return dict(g)


def ollama_pci_id(bus_id):
    """nvidia-smi's '00000000:2B:00.0' -> '0000:2b:00.0', the form Ollama's `inference compute` line uses."""
    m = re.match(r'^(?:[0-9A-Fa-f]*?)([0-9A-Fa-f]{4}):([0-9A-Fa-f]{2}):([0-9A-Fa-f]{2})\.([0-7])$', (bus_id or '').strip())
    return ('%s:%s:%s.%s' % m.groups()).lower() if m else None


def nvidia_gpus(run=subprocess.run):
    """Every NVIDIA GPU as {uuid, name, pciId, freeMiB, totalMiB}. Raises GpuConfigError when nvidia-smi is
    missing or fails: without it nothing can prove which card the draft model would land on."""
    exe = shutil.which('nvidia-smi')
    if not exe:
        raise GpuConfigError('nvidia-smi not found on PATH')
    try:
        out = run([exe, '--query-gpu=uuid,name,pci.bus_id,memory.free,memory.total', '--format=csv,noheader,nounits'],
                  capture_output=True, text=True, timeout=NVIDIA_SMI_TIMEOUT_S,
                  creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    except (OSError, subprocess.SubprocessError) as ex:
        raise GpuConfigError('nvidia-smi failed: %r' % (ex,))
    if out.returncode != 0:
        raise GpuConfigError('nvidia-smi exit %s: %s' % (out.returncode, (out.stderr or out.stdout or '').strip()[:200]))
    return parse_nvidia_gpus(out.stdout)


def parse_nvidia_gpus(text):
    """Pure: nvidia-smi csv,noheader,nounits rows (uuid, name, bus id, free, total) -> list of dicts."""
    gpus = []
    for line in (text or '').splitlines():
        parts = [p.strip() for p in line.split(',')]
        if len(parts) != 5:
            continue
        try:
            free, total = int(parts[3]), int(parts[4])
        except ValueError:
            continue
        gpus.append({'uuid': parts[0], 'name': parts[1], 'pciId': ollama_pci_id(parts[2]),
                     'freeMiB': free, 'totalMiB': total})
    return gpus


def configured_gpu_problem(gpu, gpus):
    """Pure: why the configured draft GPU does not match the installed cards, or None. The uuid must be
    present AND carry the configured name and PCI id (a stale or copy-pasted entry is caught here)."""
    row = next((x for x in gpus if x['uuid'] == gpu['uuid']), None)
    if row is None:
        return 'no GPU with uuid %s (installed: %s)' % (gpu['uuid'], ', '.join('%s %s' % (x['name'], x['uuid']) for x in gpus) or 'none')
    if row['name'] != gpu['name'] or row['pciId'] != gpu['pciId']:
        return 'uuid %s is %s at %s, config says %s at %s' % (gpu['uuid'], row['name'], row['pciId'], gpu['name'], gpu['pciId'])
    return None


# ---------- the final count (autofill-food.py) - v138 ----------

def answered_ids(shared_entries):
    """Meal ids that already have a FULL food-update waiting in the inbox (the phone has not merged it yet):
    never estimated again. The one "already answered" rule for the meal trigger, the sweep and Count now."""
    return {x.get('target') for x in (shared_entries or [])
            if isinstance(x, dict) and x.get('type') == 'food-update' and all(k in x for k in MACROS)}


def countable_draft(entry, drafts=None, dup_ids=()):
    """v145: the local estimate that counts (provisionally, marked approximate) for a PENDING meal, or None.
    Mirrors draftCountable() in app/food.js: same inputs as the meal, numeric macros, not held by the guard,
    and not reported as a duplicate by the final count. Looks at the phone's entry.draft first, then
    draft-state.json's drafts (the PC may have one the phone has not copied yet)."""
    if not (isinstance(entry, dict) and entry.get('pending') is True) or entry.get('id') in set(dup_ids or ()):
        return None
    for rec in (entry.get('draft'), (drafts or {}).get(entry.get('id'))):
        if (isinstance(rec, dict) and same_inputs(entry, rec) and not rec.get('hold')
                and all(valid_num(rec.get(k)) for k in MACROS)):
            return rec
    return None


def _js_round(x):
    """Math.round: halves go up (-22.5 -> -22), so the PC and the phone print the same number."""
    return int(math.floor(x + 0.5))


def estimate_bias(ls, min_n):
    """v145: the local model's usual error - median signed % (estimate vs final) for kcal and protein over every
    counted meal that kept its draft (not held). Mirrors draftAccuracy() in app/food.js. None below min_n."""
    ks, ps = [], []
    for k, v in (ls or {}).items():
        if not k.startswith('dj-foodlog-'):
            continue
        try:
            log = json.loads(v)
        except (ValueError, TypeError):
            continue
        for e in log if isinstance(log, list) else []:
            d = e.get('draft') if isinstance(e, dict) else None
            if (e.get('pending') if isinstance(e, dict) else True) or not isinstance(d, dict) or d.get('hold'):
                continue
            if not (valid_num(d.get('kcal')) and valid_num(d.get('p')) and valid_num(e.get('kcal')) and e['kcal'] > 0):
                continue
            ks.append(_js_round((d['kcal'] - e['kcal']) / e['kcal'] * 100))
            if valid_num(e.get('p')) and e['p'] > 0:
                ps.append(_js_round((d['p'] - e['p']) / e['p'] * 100))
    if len(ks) < min_n:
        return None

    def med(a):
        if not a:
            return None
        a = sorted(a)
        m = len(a) // 2
        return _js_round(a[m] if len(a) % 2 else (a[m - 1] + a[m]) / 2)
    return {'meals': len(ks), 'kcalPct': med(ks), 'proteinPct': med(ps)}


def meal_group(entry):
    """v140: the group id of a meal that is one photo of a multi-photo meal group ({g, gi, gn, gd}), else None."""
    g = entry.get('g') if isinstance(entry, dict) else None
    return g if isinstance(g, str) and g else None


# a ready group member waits while a sibling's photo is not countable yet: the description covers all the photos
GROUP_WAIT = {'waiting-photo': 'waiting-group', 'photo-missing': 'group-photo-missing'}


def fill_work(ls, shared_entries, find_photo=None, photo_exists=None):
    """Pure: the pending meals the final count can estimate now.
    -> (ready, skipped, pending): ready = [(date, entry, photo_rel or None)], skipped = [{id, reason}]
    (waiting-photo: still queued on the phone; photo-missing: named but not on disk), pending = every
    pending meal not already answered in the inbox. find_photo(date, entry) -> 'food-photos/..' for a queued
    photo whose upload already landed; photo_exists(rel) -> bool (default: assume it exists).
    v140 meal groups: members of one group (same `g`, across all dates - a member may have been re-dated) are
    counted together. While any pending member waits for its photo, its ready siblings are skipped
    `waiting-group` (`group-photo-missing` when a member's photo is missing on disk). Membership is what the
    snapshot holds: a deleted, counted or already-answered member never blocks the rest."""
    done = answered_ids(shared_entries)
    pending = [(d, e) for (d, e) in pending_food_entries(ls) if e['id'] not in done]
    ready, skipped = [], []
    for (date, e) in pending:
        photo = e.get('photo')
        if e.get('photoQueued') and not photo:
            photo = find_photo(date, e) if find_photo else None
            if not photo:
                skipped.append({'id': e['id'], 'reason': 'waiting-photo'}); continue
        if photo and photo_exists is not None and not photo_exists(photo):
            skipped.append({'id': e['id'], 'reason': 'photo-missing'}); continue
        ready.append((date, e, photo or None))
    by_id = {e['id']: e for (_, e) in pending}
    blocked = {}   # group id -> the sibling reason (missing outranks waiting: it will not resolve by itself)
    for sk in skipped:
        g = meal_group(by_id.get(sk['id']))
        if g and blocked.get(g) != GROUP_WAIT['photo-missing']:
            blocked[g] = GROUP_WAIT[sk['reason']]
    if blocked:
        keep = []
        for item in ready:
            g = meal_group(item[1])
            if g in blocked:
                skipped.append({'id': item[1]['id'], 'reason': blocked[g]})
            else:
                keep.append(item)
        ready = keep
    return ready, skipped, pending


def carry_skipped(prev_skipped, new_skipped, filled=(), pending_ids=None):
    """autofill-state v3: this run's skips, plus the previous run's skips for meals that are still pending and
    that this run neither filled nor re-skipped - so a `duplicateOf` (the app stops counting that meal's draft)
    no longer vanishes when a later run had nothing to say about the meal. pending_ids None = all carried."""
    new = [s for s in (new_skipped or []) if isinstance(s, dict)]
    seen = {s.get('id') for s in new} | set(filled or ())
    keep = [s for s in (prev_skipped or []) if isinstance(s, dict) and s.get('id') not in seen
            and (pending_ids is None or s.get('id') in pending_ids)]
    return keep + new


CLAUDE_DENY = 'Bash,Edit,Write,NotebookEdit'


def run_claude(app_dir, prompt, model, tools, timeout, log, claude=None):
    """One headless `claude -p` call, shared by the meal count and the workout summary (v144). tools = the
    built-in tools it may use (a tuple of names; () = none at all, `--tools ""`); shell/edit tools are always
    denied. claude = the CLI path (callers resolve it so tests can stand it in). Returns (text, error)."""
    claude = claude or find_claude()
    if not claude:
        return None, 'claude CLI not found'
    names = ','.join(tools)
    cmd = ['cmd', '/c', claude, '-p', '--tools', names]
    if names:
        cmd += ['--allowedTools', names]
    cmd += ['--disallowedTools', CLAUDE_DENY, '--no-session-persistence', '--output-format', 'json']
    if model:
        cmd += ['--model', model]
    try:
        proc = subprocess.run(cmd, input=prompt, capture_output=True, text=True, encoding='utf-8',
                              cwd=app_dir, timeout=timeout,
                              creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    except subprocess.TimeoutExpired:
        return None, 'claude timed out after %ds' % timeout
    try:
        env = json.loads(proc.stdout or '')
    except ValueError:
        if is_limit_error((proc.stdout or '') + (proc.stderr or '')):   # a limit printed as plain text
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


def append_inbox(path, new_entries, prune_days, now=None):
    """Append to shared-log.json the agent way (docs/agent-contracts.md §2): re-read the file now, append, prune
    entries older than prune_days, atomic write, read back. new_entries = a list, or a function of the file's
    current entries returning the list (so "already answered" is decided against what is there right now).
    -> (state, added): state 'ok' | 'unreadable' (touched nothing) | 'nothing' | 'write-error' | 'write-lost'."""
    shared = read_json(path)
    if not isinstance(shared, dict) or not isinstance(shared.get('entries'), list):
        return 'unreadable', []
    add = list(new_entries(shared['entries']) if callable(new_entries) else new_entries)
    if not add:
        return 'nothing', []
    shared['entries'].extend(add)
    cutoff = ((now or datetime.now(timezone.utc)) - timedelta(days=prune_days)).strftime('%Y-%m-%d')
    shared['entries'] = [x for x in shared['entries']
                         if not (isinstance(x, dict) and isinstance(x.get('date'), str) and x['date'] < cutoff)]
    if not atomic_write(path, shared):
        return 'write-error', add
    have = {x.get('id') for x in (read_json(path) or {}).get('entries', []) if isinstance(x, dict)}
    if any(x.get('id') not in have for x in add):
        return 'write-lost', add
    return 'ok', add


def counted_meals(ls, shared_entries, dates):
    """Pure: the meals COUNTED on the given food days, with every number they carry -> [{date, id, n, at, kcal, p,
    c, f, <nutrients>}] in date order: the phone's counted meals, the inbox's plain food entries, and a pending
    meal whose full food-update is waiting in the inbox (counted with those numbers, its own `at`). One row per
    id. Final numbers only: a pending meal's local draft is never part of it."""
    rows, seen, pend = [], set(), {}
    for date in sorted(dates):
        try:
            log = json.loads((ls or {}).get('dj-foodlog-' + date) or '[]')
        except (ValueError, TypeError):
            log = []
        for e in log if isinstance(log, list) else []:
            if not (isinstance(e, dict) and isinstance(e.get('id'), str)):
                continue
            if e.get('pending'):
                pend[e['id']] = (date, e); continue
            if valid_num(e.get('kcal')):
                seen.add(e['id']); rows.append(_meal_row(date, e['id'], e, e))
    for x in shared_entries or []:
        if not (isinstance(x, dict) and x.get('date') in dates and valid_num(x.get('kcal'))):
            continue
        if x.get('type') is None and isinstance(x.get('id'), str) and x['id'] not in seen:   # a plain inbox meal
            seen.add(x['id']); rows.append(_meal_row(x['date'], x['id'], x, x))
        elif (x.get('type') == 'food-update' and isinstance(x.get('target'), str) and x['target'] not in seen
                and all(valid_num(x.get(k)) for k in MACROS)):   # a final the phone has not merged yet
            src = pend.get(x['target'], (None, {}))[1]
            seen.add(x['target']); rows.append(_meal_row(x['date'], x['target'], dict(src, **x), src))
    rows.sort(key=lambda r: r['date'])
    return rows


def _meal_row(date, mid, nums, entry):
    row = {'date': date, 'id': mid, 'n': str(nums.get('n') or entry.get('n') or ''), 'at': entry.get('at')}
    for k, v in nums.items():
        if k not in row and k not in ('id', 'type', 'target', 'date', 'pending', 'draft', 'photo', 'photoQueued', 'src',
                                      'g', 'gi', 'gn', 'gd', 'preset') and valid_num(v):
            row[k] = v
    return row


def find_claude():
    """The claude CLI, or None (then the final count can't run: the draft is the fallback)."""
    c = shutil.which('claude')
    if c:
        return c
    guess = os.path.join(os.environ.get('APPDATA', ''), 'npm', 'claude.cmd')
    return guess if os.path.isfile(guess) else None


# private/server.json "autofill": {"model": null | "<model>", "perMeal": true|false, "quietS": 1..60}
AUTOFILL_KEYS = ('model', 'perMeal', 'quietS')
QUIET_MAX_S = 60   # a meal-triggered run waits for quiet at most this long (a burst of photos is one call)


class AutofillConfigError(ValueError):
    """private/server.json has a malformed "autofill" block."""


def load_autofill_cfg(app_dir):
    """-> {model, perMeal, quietS} or None when server.json or its "autofill" block is absent (then there is no
    per-meal count: the nightly sweep and Count now still run with the CLI's default model). Raises
    AutofillConfigError on a malformed block, never guesses."""
    path = server_config_path(app_dir)
    try:
        with open(path, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as ex:
        raise AutofillConfigError('%s is unreadable: %s' % (path, ex))
    a = cfg.get('autofill') if isinstance(cfg, dict) else None
    if a is None:
        return None
    if not isinstance(a, dict) or set(a) != set(AUTOFILL_KEYS):
        raise AutofillConfigError('"autofill" needs exactly %s' % ', '.join(AUTOFILL_KEYS))
    if not (a['model'] is None or (isinstance(a['model'], str) and a['model'].strip())):
        raise AutofillConfigError('autofill.model must be null (the claude CLI default) or a model name')
    if not isinstance(a['perMeal'], bool):
        raise AutofillConfigError('autofill.perMeal must be true or false')
    if not (isinstance(a['quietS'], int) and not isinstance(a['quietS'], bool) and 1 <= a['quietS'] <= QUIET_MAX_S):
        raise AutofillConfigError('autofill.quietS must be a whole number of seconds, 1-%d' % QUIET_MAX_S)
    return dict(a)


# ---------- Claude limit / error backoff ----------
# A failed final count leaves the meals pending and sets autoRetryAt; until then a new meal goes to the local
# draft instead of Claude (serve.py). Count now and the nightly sweep ignore it. A usage-limit message with a
# reset time retries a minute after that reset; any other error backs off 15 min, doubling, capped at 6 h.
BACKOFF_FIRST_S = 15 * 60
BACKOFF_MAX_S = 6 * 3600
LIMIT_RESET_MARGIN_S = 60
BACKOFF_KEYS = ('failures', 'autoRetryAt', 'limit', 'limitReset')
NO_BACKOFF = {'failures': 0, 'autoRetryAt': None, 'limit': False, 'limitReset': None}

_LIMIT_RX = re.compile(r"hit your [\w -]*limit|usage limit|rate[ -]limit|limit reached|out of (?:extra )?usage", re.I)
_MONTHS = {m: i for i, m in enumerate(('jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'), 1)}
_RESET_RX = re.compile(
    r"resets\s+(?:at\s+)?(?:(?P<mon>[A-Za-z]{3,9})\.?\s+(?P<day>\d{1,2})(?:st|nd|rd|th)?,?\s+(?:at\s+)?)?"
    r"(?P<h>\d{1,2})(?::(?P<m>\d{2}))?\s*(?P<ap>[ap]\.?m\.?)?"
    r"(?:\s*\((?P<tz>[A-Za-z_]+(?:/[A-Za-z0-9_+-]+)+)\))?", re.I)


def is_limit_error(text):
    return bool(_LIMIT_RX.search(text or ''))


def parse_limit_reset(text, now=None):
    """The reset moment in a Claude usage-limit message, as an aware UTC datetime, or None. Formats:
    "resets 7am", "resets 7:30 pm", "resets 19:00" (next occurrence after now), "resets Nov 3, 7am" /
    "resets Dec 10 at 7:30am" (that date; next year if it is long past), each optionally followed by an IANA
    zone in parentheses, "(America/Toronto)" - without one, the PC's local time."""
    m = _RESET_RX.search(text or '')
    if not m:
        return None
    h, mi, ap = int(m.group('h')), int(m.group('m') or 0), (m.group('ap') or '').lower().replace('.', '')
    if ap:
        if not 1 <= h <= 12:
            return None
        h = h % 12 + (12 if ap == 'pm' else 0)
    elif m.group('m') is None or h > 23:
        return None   # a bare number is not a time
    if mi > 59:
        return None
    tz = None
    if m.group('tz'):
        try:
            from zoneinfo import ZoneInfo
            tz = ZoneInfo(m.group('tz'))
        except Exception:
            tz = None   # unknown zone: the PC's local time is the best guess
    now = now or datetime.now(timezone.utc)
    local_now = now.astimezone(tz) if tz else now.astimezone()
    zone = local_now.tzinfo
    if m.group('mon'):
        mon = _MONTHS.get(m.group('mon')[:3].lower())
        if not mon:
            return None
        try:
            at = datetime(local_now.year, mon, int(m.group('day')), h, mi, tzinfo=zone)
        except ValueError:
            return None
        if at < local_now - timedelta(days=180):
            at = at.replace(year=at.year + 1)
    else:
        at = local_now.replace(hour=h, minute=mi, second=0, microsecond=0)
        if at <= local_now:
            at += timedelta(days=1)
    if tz:   # a zoneinfo zone gives the right offset for that date
        at = datetime(at.year, at.month, at.day, at.hour, at.minute, tzinfo=tz)
    return at.astimezone(timezone.utc)


def _iso(dt):
    return dt.astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ') if dt else None


def parse_iso(s):
    try:
        return datetime.fromisoformat(str(s).replace('Z', '+00:00'))
    except (ValueError, TypeError):
        return None


def backoff_after_error(prev_state, error, now=None):
    """-> the backoff fields after a failed Claude call (see BACKOFF_*)."""
    now = now or datetime.now(timezone.utc)
    prev = prev_state if isinstance(prev_state, dict) else {}
    n = prev.get('failures')
    failures = (n if isinstance(n, int) and not isinstance(n, bool) and n >= 0 else 0) + 1
    limit = is_limit_error(error)
    reset = parse_limit_reset(error, now) if limit else None
    if reset and reset > now:
        at = reset + timedelta(seconds=LIMIT_RESET_MARGIN_S)
    else:
        at = now + timedelta(seconds=min(BACKOFF_FIRST_S * 2 ** (failures - 1), BACKOFF_MAX_S))
    return {'failures': failures, 'autoRetryAt': _iso(at), 'limit': limit, 'limitReset': _iso(reset)}


def claude_backed_off(state, now=None):
    """True while the last failed count's autoRetryAt is in the future."""
    at = parse_iso(state.get('autoRetryAt')) if isinstance(state, dict) else None
    return bool(at and at > (now or datetime.now(timezone.utc)))


def spawn_detached(app_dir, script, trigger):
    """Start one of the app's worker scripts detached (no window, no inherited handles)."""
    subprocess.Popen([sys.executable, os.path.join(app_dir, script), app_dir, '--trigger=' + trigger], cwd=app_dir,
                     stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                     creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0) | getattr(subprocess, 'DETACHED_PROCESS', 0))


def wake_draft(app_dir, ls, trigger, popen=None):
    """Wake draft-food.py when a pending meal needs a draft: a run in flight gets draft.poke instead.
    -> 'off' | 'none' | 'poked' | 'spawned'. The one rule serve.py (fallback after a push or upload) and
    autofill-food.py (fallback after a failed count) share."""
    if os.path.exists(os.path.join(app_dir, 'draft.off')) or not os.path.exists(os.path.join(app_dir, 'draft-food.py')):
        return 'off'
    ready, _ = draft_work(ls, read_json(os.path.join(app_dir, 'draft-state.json'), retries=0),
                          find_photo=lambda d, e: uploaded_photo(app_dir, d, e))
    if not ready:
        return 'none'
    if lock_live(os.path.join(app_dir, 'draft.lock')):
        open(os.path.join(app_dir, 'draft.poke'), 'a').close(); return 'poked'
    (popen or spawn_detached)(app_dir, 'draft-food.py', trigger)
    return 'spawned'
