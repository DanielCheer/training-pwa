#!/usr/bin/env python3
# DJ Training - helpers shared by the two meal estimators and the server:
#   autofill-food.py  (the FINAL count: headless Claude, nightly 04:30 + "Count now")
#   draft-food.py     (the instant DRAFT: local Qwen on the GPU named in private/server.json, after every push)
#   serve.py          (decides when to wake draft-food.py - needs the same "does a meal need a draft" rule)
#   server-watchdog.py (starts the draft model server on that same configured GPU)
# One copy of each rule lives here so they can't drift apart.

import json, os, re, shutil, subprocess, time, tempfile
from datetime import datetime, timezone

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
