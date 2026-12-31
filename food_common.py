#!/usr/bin/env python3
# DJ Training - helpers shared by the two meal estimators and the server:
#   autofill-food.py  (the FINAL count: headless Claude, per meal (v138) + nightly 04:30 sweep + "Count now")
#   draft-food.py     (the local DRAFT: Qwen on the GPU named in private/server.json - v138: the fallback while
#                      Claude is off, missing or backed off)
#   serve.py          (decides when to wake autofill-food.py or draft-food.py - the same "what needs work" rules)
#   server-keeper.py (starts the draft model server on that same configured GPU)
# One copy of each rule lives here so they can't drift apart.

import contextlib
import json
import math, os, re, shutil, subprocess, sys, time, tempfile
from datetime import datetime, timezone, timedelta

MACROS = ('kcal', 'p', 'c', 'f')


def now_iso():
    return datetime.now(timezone.utc).strftime('%Y-%m-%dT%H:%M:%SZ')


def atomic_write_bytes(path, data, prefix='.food-'):
    """Write `data` (bytes) to path: tmp in the same folder + fsync + os.replace, retried while a reader holds the
    destination open (Windows). Returns False, never raises (any OSError, any failed replace), so callers can report
    write-error. The one copy of the rule: serve.py's device mirror, its .prev and its dated snapshots use it too."""
    try:
        fd, tmp = tempfile.mkstemp(dir=os.path.dirname(path) or '.', prefix=prefix, suffix='.tmp')
    except OSError:   # missing / unwritable folder: report it like any other failed write
        return False
    try:
        with os.fdopen(fd, 'wb') as f:
            f.write(data)
            f.flush(); os.fsync(f.fileno())
    except Exception:
        _unlink_quietly(tmp)
        return False
    for i in range(4):   # Windows: os.replace fails while a reader holds the dest open
        try:
            os.replace(tmp, path); return True
        except PermissionError:
            if i == 3:
                break
            time.sleep(0.05)
        except OSError:
            break
    _unlink_quietly(tmp)
    return False


def _unlink_quietly(path):
    try: os.unlink(path)
    except OSError: pass


def atomic_write(path, data, prefix='.food-'):
    """JSON-encode `data` and write it with atomic_write_bytes. Returns False (never raises) so callers can report
    write-error."""
    try:
        raw = json.dumps(data, ensure_ascii=False, indent=1).encode('utf-8')
    except (TypeError, ValueError):
        return False
    return atomic_write_bytes(path, raw, prefix)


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
    (crashed run) is taken over. refresh() is the heartbeat for long runs.
    v158: the takeover runs under an OS lock (file_lock on <name>.takeover.lock), so two runs that both find the
    same stale lock cannot both take it over (before, the second's unlink removed the first's fresh lock)."""

    def __init__(self, path, stale_s, trigger, log=None):
        self.path, self.stale_s, self.trigger, self.log = path, stale_s, trigger, log
        self.guard = os.path.splitext(path)[0] + '.takeover.lock'

    def _write(self, f):
        json.dump({'pid': os.getpid(), 'startedAt': now_iso(), 'trigger': self.trigger,
                   'staleAfter': time.time() + self.stale_s}, f)

    def _create(self):
        try:
            fd = os.open(self.path, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        except OSError:   # FileExistsError: held; any other OSError: cannot lock, so do not run
            return False
        with os.fdopen(fd, 'w') as f:
            self._write(f)
        return True

    def acquire(self):
        if self._create():
            return True
        try:
            with file_lock(self.guard, timeout=0):   # one takeover at a time; a second contender just does not run
                try:
                    age = time.time() - os.path.getmtime(self.path)
                except FileNotFoundError:   # released meanwhile
                    return self._create()
                except OSError:
                    return False
                if age < self.stale_s:
                    return False
                try:
                    os.unlink(self.path)
                except FileNotFoundError:
                    pass
                except OSError:
                    return False
                if self.log:
                    self.log('WARN: removed stale lock')
                return self._create()
        except OSError:   # LockTimeout (another run is taking it over) or the guard file cannot be opened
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


SHARED_BEGIN, SHARED_END = '/*SHARED-BEGIN*/', '/*SHARED-END*/'


def load_shared(config_file):
    """v187: app/config.js's SHARED block - every constant the phone and the PC scripts both read, one copy, parsed
    as strict JSON. -> dict, or None when the file, a marker or valid JSON is missing (callers fail loud on None)."""
    try:
        with open(config_file, 'r', encoding='utf-8') as f:
            src = f.read()
    except OSError:
        return None
    a, b = src.find(SHARED_BEGIN), src.find(SHARED_END)
    if a < 0 or b < a:
        return None
    try:
        out = json.loads(src[a + len(SHARED_BEGIN):b])
    except ValueError:
        return None
    return out if isinstance(out, dict) else None


def shared_value(config_file, name, kind):
    """One SHARED value of type `kind` (int excludes bool), or None."""
    v = (load_shared(config_file) or {}).get(name)
    if kind is int and isinstance(v, bool):
        return None
    return v if isinstance(v, kind) else None


def load_nutrients(config_file):
    """Nutrient keys come from SHARED.NUTRIENTS in app/config.js - never a hand-kept copy."""
    rows = shared_value(config_file, 'NUTRIENTS', list) or []
    keys = [r['k'] for r in rows if isinstance(r, dict) and isinstance(r.get('k'), str) and r['k']]
    return keys if keys and len(keys) == len(rows) else None


def config_int(config_file, name):
    """A whole-number SHARED constant from app/config.js, or None when the file or the value is missing (callers
    fail loud on None). One copy of each number: the phone reads the same block."""
    return shared_value(config_file, name, int)


FORMULA_LEAD = ('=', '+', '-', '@', '\t', '\r')


def formula_like(s):
    """v185: text a spreadsheet would read as a formula (it starts with = + - @, or a tab / CR some readers strip).
    A meal name like that is refused (autofill-food.py); the budget sheet's script also writes such text quoted."""
    return isinstance(s, str) and s.startswith(FORMULA_LEAD)


def load_food_roll_hour(config_file):
    """FOOD_DAY_ROLL_HOUR from app/config.js: a meal eaten before this hour belongs to the previous food day."""
    return config_int(config_file, 'FOOD_DAY_ROLL_HOUR')


def load_food_backdate_days(config_file):
    """v151: FOOD_BACKDATE_DAYS from app/config.js - how many food days back a meal can be dated (the phone's day
    picker, and the furthest a stated day may move a meal)."""
    return config_int(config_file, 'FOOD_BACKDATE_DAYS')


def food_day_of(at, roll_hour, tz=None):
    """The food day (YYYY-MM-DD) of an aware datetime: local time minus roll_hour, as the phone's todayKey() does
    (the hours come off the instant, then it is read in the local zone). tz None = the PC's local zone."""
    return (at.astimezone(timezone.utc) - timedelta(hours=roll_hour)).astimezone(tz).strftime('%Y-%m-%d')


def valid_num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and 0 <= v < 20000


def first_object_array(text):
    """The first JSON array of objects in a model's answer, or None. Prose around it is ignored, brackets included:
    after a web search Claude appends "Sources:" with [markdown](links), so "first [ to last ]" is not the array."""
    decoder = json.JSONDecoder()
    for m in re.finditer(r'\[', text or ''):
        try:
            value, _ = decoder.raw_decode(text, m.start())
        except ValueError:
            continue
        if isinstance(value, list) and all(isinstance(x, dict) for x in value):
            return value
    return None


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
# and a missing or malformed entry stops the draft path loudly (FAULT gpu-config in the keeper,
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


# ---------- v151: the day a meal's description states ----------
# DJ sometimes logs a meal later than he ate it and says so in the text ("leftovers, this was Tuesday"). The count
# may answer {"day": "YYYY-MM-DD", "dayQuote": "<the exact words>"}; Python decides whether the meal moves, and every
# check fails closed: a refused day never moves the meal (it is still counted, with the reason on the row).

WEEKDAYS = ('Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun')
_MON_ABBR = ('Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec')
_WEEKDAY_RX = re.compile(r"\b(monday|mon|tuesday|tues|tue|wednesday|weds|wed|thursday|thurs|thur|thu|friday|fri|"
                         r"saturday|sat|sunday|sun)\b", re.I)
_MONTHS_RX = (r"(january|jan|february|feb|march|mar|april|apr|may|june|jun|july|jul|august|aug|september|sept|sep|"
              r"october|oct|november|nov|december|dec)")
_MONTH_DAY_RX = re.compile(r"\b" + _MONTHS_RX + r"\.?\s+(\d{1,2})(?:st|nd|rd|th)?\b|\b(\d{1,2})(?:st|nd|rd|th)?\s+(?:of\s+)?"
                           + _MONTHS_RX + r"\b", re.I)
_WEEKDAY_NAMES = ('monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday')
# relative words, longest first (the two-day form contains the one-day word): days before the food day it was logged
_RELATIVE = ((re.compile(r"\bday before (?:yesterday|yday)\b", re.I), 2),
             (re.compile(r"\b(?:yesterday|yday|ystd)(?:'s)?\b|\blast night(?:'s)?\b", re.I), 1))


def fmt_day(d):
    """'Tue Dec 22' for a date - fixed English names, never the PC's locale."""
    return '%s %s %d' % (WEEKDAYS[d.weekday()], _MON_ABBR[d.month - 1], d.day)


def _iso_day(s):
    try:
        return datetime.strptime(s, '%Y-%m-%d').date() if isinstance(s, str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}', s) else None
    except ValueError:
        return None


def _one_edit_apart(a, b):
    """True when a and b differ by exactly one letter added, dropped or changed."""
    if a == b or abs(len(a) - len(b)) > 1:
        return False
    if len(a) == len(b):
        return sum(x != y for x, y in zip(a, b)) == 1
    short, long_ = (a, b) if len(a) < len(b) else (b, a)
    return any(long_[:i] + long_[i + 1:] == short for i in range(len(long_)))


def _typo_weekday(word):
    """The weekday a misspelt full name stands for ('thesday' -> 1), when it is one letter from exactly one weekday
    name; else None. Only words of 5+ letters, so a short word never reads as a day."""
    w = word.lower()
    hits = [i for i, n in enumerate(_WEEKDAY_NAMES) if len(w) >= 5 and _one_edit_apart(w, n)]
    return hits[0] if len(hits) == 1 else None


def _quote_days(quote, anchor):
    """The dates the words in a quote name, relative to the anchor food day (a date): a weekday is the latest such
    day before the anchor (a full name with one typo counts: 'thesday'), 'yesterday' / 'last night' the day before it,
    'day before yesterday' two days, a month and day the latest such date not after it.
    -> (set of dates, bad words) - bad = a month/day that is no real date."""
    out, rest = set(), quote
    for rx, n in _RELATIVE:
        if rx.search(rest):
            out.add(anchor - timedelta(days=n))
            rest = rx.sub(' ', rest)
    wds = [[w.lower() for w in WEEKDAYS].index(m.group(1).lower()[:3]) for m in _WEEKDAY_RX.finditer(rest)]
    wds += [t for t in (_typo_weekday(w) for w in re.findall(r'[a-z]+', _WEEKDAY_RX.sub(' ', rest), re.I)) if t is not None]
    for wd in wds:
        out.add(anchor - timedelta(days=(anchor.weekday() - wd - 1) % 7 + 1))
    bad = []
    for m in _MONTH_DAY_RX.finditer(rest):
        mon, day = (m.group(1), m.group(2)) if m.group(1) else (m.group(4), m.group(3))
        mi = [x.lower() for x in _MON_ABBR].index(mon.lower()[:3]) + 1
        try:
            d = anchor.replace(month=mi, day=int(day))
            if d > anchor:
                d = d.replace(year=d.year - 1)
        except ValueError:
            bad.append(m.group(0)); continue
        out.add(d)
    return out, bad


def resolve_stated_day(entry, cur_date, answer, roll_hour, bound, tz=None, today=None):
    """Pure: may this meal move to the day its description states? entry = the phone's meal (its `at`, `n`, `gd`),
    cur_date = the food day it sits on now, answer = the count's object for it ({day?, dayQuote?}), bound =
    FOOD_BACKDATE_DAYS, tz = the zone the phone logs in (None = the PC's local zone), today = the food day now
    (YYYY-MM-DD; the destination may not be older than today minus bound either - the phone's picker window, and the
    inbox keeps entries only so long).
    -> (dest, quote) to move it, (None, reason) when a stated day is refused, (None, None) when there is nothing to
    do (no day stated, or the meal is already on that day). Every check fails closed:
      1. anchor = the food day of `at`; a meal that no longer sits on it was moved or dated by DJ - that day wins;
      2. day is ISO, before the anchor and at most `bound` days before it (and before `today`);
      3. dayQuote is in the description (n or gd), case-insensitive;
      4. every day the quote names (weekday, yesterday, a month and day) is that day, and it names one;
      5. a relative word ('yesterday') logged between midnight and the roll hour is ambiguous.
    Group members must also agree (resolve_stated_days)."""
    answer = answer if isinstance(answer, dict) else {}
    day, quote = answer.get('day'), answer.get('dayQuote')
    if day in (None, '') and quote in (None, ''):   # no day stated (an empty string is the model's "none")
        return None, None
    if not (isinstance(day, str) and isinstance(quote, str) and quote.strip()):
        return None, 'the counter gave a day without the words that say so'
    want, quote = _iso_day(day), quote.strip()
    if want is None:
        return None, 'the counter gave "%s", which is not a date' % day[:20]
    text = ' '.join(x for x in (entry.get('n'), entry.get('gd')) if isinstance(x, str))
    if quote.lower() not in text.lower():
        return None, 'the counter quoted "%s", which is not in your description' % quote[:60]
    at = parse_iso(entry.get('at'))
    if at is None or at.tzinfo is None:
        return None, 'the meal has no logged time to count back from'
    anchor = _iso_day(food_day_of(at, roll_hour, tz))
    cur = _iso_day(cur_date)
    if cur != anchor:
        return (None, None) if cur == want else (None, 'you already dated it %s' % fmt_day(cur) if cur else 'it sits on no valid day')
    local = at.astimezone(tz)
    if local.hour < roll_hour and any(rx.search(quote) for rx, _ in _RELATIVE):
        return None, '"%s" logged at %s, before the food day rolls at %02d:00, is ambiguous' % (quote[:40], local.strftime('%H:%M'), roll_hour)
    if want == anchor:
        return None, None
    if want > anchor:
        return None, '%s is after the day it was logged' % fmt_day(want)
    if want < anchor - timedelta(days=bound):
        return None, '%s is more than %d days before it was logged' % (fmt_day(want), bound)
    now_day = _iso_day(today) if today is not None else None
    if today is not None and (now_day is None or want < now_day - timedelta(days=bound)):
        return None, '%s is more than %d days ago' % (fmt_day(want), bound)
    named, bad = _quote_days(quote, anchor)
    if bad:
        return None, '"%s" is not a real date' % bad[0]
    if not named:
        return None, '"%s" names no day that can be checked' % quote[:60]
    if len(named) > 1:
        return None, '"%s" names more than one day' % quote[:60]
    (said,) = named
    if said != want:
        return None, '"%s" is %s, not %s' % (quote[:40], fmt_day(said), fmt_day(want))
    return day, quote


def resolve_stated_days(items, answers, roll_hour, bound, tz=None, group_members=None, today=None):
    """items = [(cur_date, entry)] the count answered with numbers, answers = {id: the count's object}.
    -> {id: (dest, why)} for every item (resolve_stated_day). Rule 6: the photos of one meal group move together
    or not at all - every member in items must resolve to the same day, and no member may be missing from this run
    (group_members = {group id: every member id on the phone}); otherwise every member gets the refusal."""
    out = {e['id']: resolve_stated_day(e, d, answers.get(e['id']), roll_hour, bound, tz, today) for d, e in items}
    groups = {}
    for _, e in items:
        g = meal_group(e)
        if g:
            groups.setdefault(g, []).append(e['id'])
    for g, ids in groups.items():
        res = [out[i] for i in ids]
        if all(r == (None, None) for r in res):
            continue
        missing = set((group_members or {}).get(g, ids)) - set(ids)
        dests = {r[0] for r in res}
        if not missing and len(dests) == 1 and None not in dests:
            continue
        reason = next((r[1] for r in res if r[0] is None and r[1]), None)
        if not reason:
            reason = ('not every photo of this meal was counted in this run' if missing
                      else 'the photos of this meal disagree on the day')
        for i in ids:
            out[i] = (None, reason)
    return out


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


CLAUDE_DENY = 'Bash,PowerShell,Edit,Write,NotebookEdit'
# v160 (S1): the sandbox every headless call runs in, so nothing comes from the owner's own Claude settings.
#   --strict-mcp-config  no MCP server (no connector tool: Drive, Sheets, Docs, paid generation, ...); no
#                        --mcp-config is ever passed, so the server list is empty
#   --restricted         ignores the user, project and local settings files (their default permission mode, hooks
#                        and allow rules) and confines the file tools to the working directory
#   --permission-mode dontAsk   explicit and never auto: anything not allowed below is denied, nobody is asked
# Read is allowed only as Read(./**) and the call runs IN the one folder it may read (the photo folder), so it can
# open nothing else. Checked live by tools/check-claude-sandbox.py; run_claude also refuses an answer whose init
# event shows anything else (sandbox_problems).
CLAUDE_SANDBOX = ('--strict-mcp-config', '--restricted', '--permission-mode', 'dontAsk')
CLAUDE_PERMISSION_MODE = 'dontAsk'
# v160: every headless call and the built-in tools it may use (tools/check-claude-sandbox.py probes each distinct set).
# A call with Read also passes read_dir, its one folder: meal -> food-photos, car -> private/car-photos.
CLAUDE_TOOLS = {
    'meal':    ('Read', 'WebSearch', 'WebFetch'),   # read the photos, look up published nutrition (decision 10)
    'car':     ('Read',),                           # read the pump / receipt / odometer photos; no web
    'summary': (),                                  # the context is in the prompt
}


def claude_command(claude, tools, model, read_dir=None):
    """v160: the argv of one headless call. tools = the built-in tools it may use (() = none, `--tools ""`);
    'Read' needs read_dir (the call then runs in that folder and may Read only inside it) and read_dir needs 'Read'.
    Every call gets CLAUDE_SANDBOX: no caller can leave it out."""
    tools = tuple(tools)
    if ('Read' in tools) != bool(read_dir):
        raise ValueError('Read and read_dir go together (tools=%r, read_dir=%r)' % (tools, read_dir))
    names = ','.join(tools)
    cmd = ['cmd', '/c', claude, '-p', '--tools', names]
    if tools:
        cmd += ['--allowedTools', ','.join('Read(./**)' if t == 'Read' else t for t in tools)]
    cmd += ['--disallowedTools', CLAUDE_DENY, *CLAUDE_SANDBOX,
            '--no-session-persistence', '--output-format', 'stream-json', '--verbose']
    if model:
        cmd += ['--model', model]
    return cmd


def parse_claude_stream(stdout):
    """`--output-format stream-json --verbose`: one JSON event per line. -> (init event or None, result event or
    None). Lines that are not JSON objects are ignored (the CLI may print a warning)."""
    init = result = None
    for line in (stdout or '').splitlines():
        line = line.strip()
        if not line.startswith('{'):
            continue
        try:
            ev = json.loads(line)
        except ValueError:
            continue
        if not isinstance(ev, dict):
            continue
        if ev.get('type') == 'system' and ev.get('subtype') == 'init' and init is None:
            init = ev
        elif ev.get('type') == 'result':
            result = ev
    return init, result


def sandbox_problems(init, tools):
    """v160, fail closed: what is wrong with the session a call actually ran in (its init event), [] if nothing.
    Wrong = no init event, any MCP server or mcp__ tool, a tool it was not given, a permission mode other than
    CLAUDE_PERMISSION_MODE."""
    if not isinstance(init, dict):
        return ['no init event (cannot see the tools or the permission mode)']
    out = []
    have = init.get('tools')
    if not isinstance(have, list):
        out.append('init has no tool list')
    else:
        mcp = [t for t in have if isinstance(t, str) and t.startswith('mcp__')]
        if mcp:
            out.append('%d mcp__ tool(s): %s' % (len(mcp), ', '.join(mcp[:5])))
        extra = sorted(t for t in have if isinstance(t, str) and not t.startswith('mcp__') and t not in tools)
        if extra:
            out.append('tools it was not given: %s' % ', '.join(extra))
    servers = init.get('mcp_servers')
    if servers:
        out.append('MCP servers: %s' % ', '.join(str(s.get('name') if isinstance(s, dict) else s) for s in servers[:5]))
    mode = init.get('permissionMode')
    if mode != CLAUDE_PERMISSION_MODE:
        out.append('permission mode %r, not %r' % (mode, CLAUDE_PERMISSION_MODE))
    return out


def run_claude(app_dir, prompt, model, tools, timeout, log, claude=None, read_dir=None):
    """One headless `claude -p` call, shared by the meal count, the workout summary (v144) and the car read (v150).
    tools = the built-in tools it may use (a tuple of names; () = none at all); read_dir = the one folder it may
    Read (required with 'Read'; the call runs there, else in app_dir). Shell/edit tools are always denied and the
    v160 sandbox is always on (claude_command). claude = the CLI path (callers resolve it so tests can stand it in).
    Returns (text, error); an answer from a session that was not sandboxed is an error, never used."""
    claude = claude or find_claude()
    if not claude:
        return None, 'claude CLI not found'
    cmd = claude_command(claude, tools, model, read_dir)
    try:
        proc = subprocess.run(cmd, input=prompt, capture_output=True, text=True, encoding='utf-8',
                              cwd=read_dir or app_dir, timeout=timeout,
                              creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0))
    except subprocess.TimeoutExpired:
        return None, 'claude timed out after %ds' % timeout
    out = (proc.stdout or '') + (proc.stderr or '')
    init, env = parse_claude_stream(proc.stdout)
    if env is None:
        if is_limit_error(out):   # a limit printed as plain text
            return None, 'claude error: ' + out.strip()[:200].replace('\n', ' ')
        return None, 'claude output had no result event (rc=%s): %s' % (proc.returncode, out[:200].replace('\n', ' '))
    problems = sandbox_problems(init, tuple(tools))
    if problems:
        log('ERROR: claude sandbox check failed, answer discarded: %s' % '; '.join(problems))
        return None, 'claude sandbox check failed: %s' % '; '.join(problems)
    denials = env.get('permission_denials') or []
    if denials:
        log('WARN: permission denials: %s' % json.dumps(denials)[:400])
    if env.get('is_error'):
        return None, 'claude error: %s' % str(env.get('result'))[:200]
    log('claude ok: %ss, cost $%s' % (round((env.get('duration_ms') or 0) / 1000), env.get('total_cost_usd')))
    return env.get('result') or '', None


class LockTimeout(OSError):
    """file_lock() could not get the lock within its timeout (another writer holds it)."""


@contextlib.contextmanager
def file_lock(path, timeout=10.0, poll=0.05):
    """v158: an exclusive OS lock on `path` (created if missing) for the duration of the with-block: msvcrt.locking on
    Windows, fcntl.flock elsewhere. The OS drops the lock when its holder exits or crashes, so a lock file left on disk
    by a dead process never blocks anyone and there is nothing to take over (the plan's rename-and-check-the-pid
    takeover is not needed). Raises LockTimeout after `timeout` seconds (0 = one try)."""
    fd = os.open(path, os.O_RDWR | os.O_CREAT, 0o644)
    try:
        deadline = time.monotonic() + timeout
        while not _try_lock(fd):
            if time.monotonic() >= deadline:
                raise LockTimeout('lock held by another writer: %s' % path)
            time.sleep(poll)
        try:
            yield
        finally:
            _unlock(fd)
    finally:
        os.close(fd)


def _try_lock(fd):
    try:
        if os.name == 'nt':
            import msvcrt
            os.lseek(fd, 0, os.SEEK_SET)
            msvcrt.locking(fd, msvcrt.LK_NBLCK, 1)
        else:
            import fcntl
            fcntl.flock(fd, fcntl.LOCK_EX | fcntl.LOCK_NB)
        return True
    except OSError:
        return False


def _unlock(fd):
    try:
        if os.name == 'nt':
            import msvcrt
            os.lseek(fd, 0, os.SEEK_SET)
            msvcrt.locking(fd, msvcrt.LK_UNLCK, 1)
        else:
            import fcntl
            fcntl.flock(fd, fcntl.LOCK_UN)
    except OSError:
        pass


INBOX_RETENTION_DEFAULT = 14   # days an ACKNOWLEDGED inbox entry is kept (private/server.json "inboxRetentionDays")


class InboxConfigError(ValueError):
    pass


def load_inbox_retention_days(app_dir):
    """v158: the one retention setting every script reads: private/server.json "inboxRetentionDays" (a whole number
    >= 1), INBOX_RETENTION_DEFAULT without the file or the key. Raises InboxConfigError for a malformed value."""
    cfg = read_json(server_config_path(app_dir), retries=0) if os.path.exists(server_config_path(app_dir)) else {}
    if not isinstance(cfg, dict):
        raise InboxConfigError('private/server.json is unreadable')
    if 'inboxRetentionDays' not in cfg:
        return INBOX_RETENTION_DEFAULT
    n = cfg['inboxRetentionDays']
    if not isinstance(n, int) or isinstance(n, bool) or n < 1:
        raise InboxConfigError('private/server.json "inboxRetentionDays" must be a whole number >= 1')
    return n


def imported_key(app_dir):
    """The phone's inbox ledger key (SHARED.IMPORTED_KEY in app/config.js: one copy of the name), or None."""
    return shared_value(config_path(app_dir), 'IMPORTED_KEY', str) or None


def inbox_status_key(app_dir):
    """v175: the phone's acknowledgement key (SHARED.INBOX_STATUS_KEY in app/config.js), or None."""
    return shared_value(config_path(app_dir), 'INBOX_STATUS_KEY', str) or None


def ledger_ids(raw):
    """The ids in the phone's inbox ledger value (a JSON string): v175 {id: the day it was imported}, before v175 a list
    of ids. Anything else is the empty set (fail safe)."""
    try:
        v = json.loads(raw) if isinstance(raw, str) else None
    except ValueError:
        v = None
    if isinstance(v, dict):
        return {k for k in v if isinstance(k, str)}
    return {x for x in v if isinstance(x, str)} if isinstance(v, list) else set()


def inbox_acked_ids(app_dir):
    """The inbox ids the phone has acknowledged: its ledger as of its last push (device-logs.json). An unreadable
    mirror or ledger is the empty set, so nothing is pruned (fail safe: an entry is never dropped on a guess)."""
    key = imported_key(app_dir)
    dev = read_json(os.path.join(app_dir, 'device-logs.json'))
    raw = (dev.get('ls') or {}).get(key) if key and isinstance(dev, dict) and isinstance(dev.get('ls'), dict) else None
    return ledger_ids(raw)


def inbox_entry_age_key(x):
    """When an entry was written: its `at` (UTC ISO, stamped by append_inbox since v158), else - for an entry from
    before v158 - its `date` at 00:00 UTC. None when it has neither."""
    at = parse_iso(x.get('at')) if isinstance(x.get('at'), str) else None
    if at:
        return at if at.tzinfo else at.replace(tzinfo=timezone.utc)
    d = x.get('date')
    if isinstance(d, str) and re.match(r'^\d{4}-\d{2}-\d{2}$', d):
        try:
            return datetime.strptime(d, '%Y-%m-%d').replace(tzinfo=timezone.utc)
        except ValueError:
            return None
    return None


def prune_inbox(entries, acked, retention_days, now):
    """v158: keep every entry except one the phone acknowledged (its id is in `acked`) that is older than the retention.
    An unacknowledged entry is never dropped, whatever its age (an old count for a backdated meal, an update waiting
    for its target). Pure. -> (kept, pruned)."""
    cutoff = now - timedelta(days=retention_days)
    kept, pruned = [], []
    for x in entries:
        age = inbox_entry_age_key(x) if isinstance(x, dict) else None
        if isinstance(x, dict) and x.get('id') in acked and age is not None and age < cutoff:
            pruned.append(x)
        else:
            kept.append(x)
    return kept, pruned


def inbox_paths(app_dir):
    return os.path.join(app_dir, 'shared-log.json'), os.path.join(app_dir, 'shared-log.lock')


def append_inbox(app_dir, new_entries, now=None, validate=None, lock_timeout=10.0):
    """Append to shared-log.json - the ONE write path (v158; inbox.py add is its front door for scripts and chat
    sessions, docs/agent-contracts.md §2). Under shared-log.lock: re-read the file, decide the entries (new_entries =
    a list, or a function of the file's current entries returning the list, so "already answered" is decided against
    what is there right now), check them (validate(entries, existing) -> list of problems; any problem = nothing
    written), stamp `at` (UTC) on each that has none, prune only acknowledged entries past the retention, atomic
    write, read back.
    -> (state, added): 'ok' | 'unreadable' (touched nothing) | 'nothing' | 'invalid' | 'config-error' |
    'lock-timeout' | 'write-error' | 'write-lost'."""
    shared_path, lock_path = inbox_paths(app_dir)
    now = now or datetime.now(timezone.utc)
    try:
        retention = load_inbox_retention_days(app_dir)
    except InboxConfigError:
        return 'config-error', []
    try:
        with file_lock(lock_path, timeout=lock_timeout):
            shared = read_json(shared_path)
            if not isinstance(shared, dict) or not isinstance(shared.get('entries'), list):
                return 'unreadable', []
            add = list(new_entries(shared['entries']) if callable(new_entries) else new_entries)
            if not add:
                return 'nothing', []
            if validate and validate(add, shared['entries']):
                return 'invalid', add
            stamp = now.strftime('%Y-%m-%dT%H:%M:%SZ')   # copies: the caller's dicts are never changed
            add = [dict(x, at=stamp) if isinstance(x, dict) and 'at' not in x else x for x in add]
            shared['entries'], _ = prune_inbox(shared['entries'] + add, inbox_acked_ids(app_dir), retention, now)
            if not atomic_write(shared_path, shared):
                return 'write-error', add
            have = {x.get('id') for x in (read_json(shared_path) or {}).get('entries', []) if isinstance(x, dict)}
            if any(x.get('id') not in have for x in add):
                return 'write-lost', add
            return 'ok', add
    except LockTimeout:
        return 'lock-timeout', []
    except OSError:   # the lock file itself cannot be opened (read_json / atomic_write never raise)
        return 'write-error', []


def _phone_meal_ids(ls):
    """Pure: the id of every meal on the phone, on any food day (a meal can have been moved to another day)."""
    out = set()
    for k, v in (ls or {}).items():
        if not k.startswith('dj-foodlog-'):
            continue
        try:
            entries = json.loads(v)
        except (ValueError, TypeError):
            continue
        out.update(e['id'] for e in (entries if isinstance(entries, list) else [])
                   if isinstance(e, dict) and isinstance(e.get('id'), str))
    return out


def _phone_imported_ids(ls):
    """Pure: the inbox ids the phone has already taken in (its ledger: {id: day}, or a plain list before v175)."""
    try:
        v = json.loads((ls or {}).get('dj-shared-imported-ids') or '{}')
    except (ValueError, TypeError):
        return set()
    return {i for i in v if isinstance(i, str)} if isinstance(v, (dict, list)) else set()


def counted_meals(ls, shared_entries, dates):
    """Pure: the meals COUNTED on the given food days, with every number they carry -> [{date, id, n, at, kcal, p,
    c, f, <nutrients>}] in date order: the phone's counted meals, the inbox's plain food entries, and a pending
    meal whose full food-update is waiting in the inbox (counted with those numbers, its own `at`). One row per
    id. Final numbers only: a pending meal's local draft is never part of it.
    A meal deleted on the phone is not counted, though the inbox still holds its entry or its food-update: else the
    same meal logged again would be called a duplicate of the deleted one and never counted."""
    rows, seen, pend = [], set(), {}
    on_phone, imported = _phone_meal_ids(ls), _phone_imported_ids(ls)
    waiting = {x['id'] for x in shared_entries or [] if isinstance(x, dict) and x.get('type') is None
               and isinstance(x.get('id'), str) and x['id'] not in imported}   # inbox meals the phone has not taken in yet
    alive = on_phone | waiting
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
        if x.get('type') is None and isinstance(x.get('id'), str) and x['id'] in alive and x['id'] not in seen:   # a plain inbox meal
            seen.add(x['id']); rows.append(_meal_row(x['date'], x['id'], x, x))
        elif (x.get('type') == 'food-update' and isinstance(x.get('target'), str) and x['target'] in alive and x['target'] not in seen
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
