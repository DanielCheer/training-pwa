#!/usr/bin/env python3
# DJ Training - instant DRAFT estimates for pending meals, from a LOCAL model on the configured GPU.
#
# The FINAL count is still autofill-food.py (headless Claude, nightly 04:30 + "Count now"). This worker
# gives DJ a number within about a minute of logging a meal. v132: a draft counts PROVISIONALLY on the
# Today card only (marked ≈) until the final replaces it; it is still never a record:
#   - it lives in draft-state.json (written only here) and on the phone as entry.draft;
#   - it never clears `pending`, never enters Meal History / verdict / Sheet / CSV macro columns;
#   - autofill-food.py never sees it (the final stays unanchored, so draft-vs-final is an honest metric).
# A draft that trips the guard (draft_hold: Qwen's flat-1000 placeholder, or far off DJ's own history)
# keeps its number but carries `hold`, and the app does not count it.
#
# Trigger: serve.py spawns this after a /push-logs snapshot that holds a pending meal needing a draft, and
# after an /upload-food that lands a queued meal's photo (food_common.draft_work). If a run is already
# going, serve.py touches draft.poke instead; the running worker re-scans before it exits.
#
# Model: Ollama instance on 127.0.0.1:11435 that server-watchdog.py runs pinned to the GPU named in
# private/server.json "draftGpu" (v132: the RTX 3090). Bake-off 2026-10-18 (78 real meals vs Claude):
# ~11% median kcal error on text, 17-22% on photos (runs HIGH on photos - not scaled, the app says so),
# protein within 2-4 g; outliers where it answered a flat 1000 when unsure - hence the itemised answer +
# `unsure` flag + consistency checks below. A failed check is a SKIP with a reason, never a number.
#
# GPU: full offload or no draft. The 3090 also drives the desktop and may host ICC or the AI studio, so
# before loading, the card must have draftGpu.minFreeMiB free (else skip `gpu-busy`); every request asks
# for all layers on the GPU (num_gpu); and after the answer, /api/ps must show the whole model in VRAM
# (else the answer is discarded, the model unloaded, skip `gpu-partial`). Both are transient: the run
# retries after GPU_RETRY_S, then the next push retries. Never a silent CPU fallback.
#
# Memory: every request names its own keep_alive (KEEP_ALIVE_CHAT, long enough for the next meal of the
# same batch) and after the last meal of a run the model is unloaded explicitly (keep_alive 0), so the
# VRAM goes back within seconds. The watchdog's OLLAMA_KEEP_ALIVE=1m is only the backstop for a crash.
#
# Usage: draft-food.py [APP_DIR] [--trigger=push|manual]
# Env overrides (tests/tuning): DRAFT_HOST, DRAFT_MODEL. Pause with a draft.off file (the watchdog then
# also stops (re)starting the draft Ollama instance, giving its memory back).

import base64, io, json, os, sys, time, urllib.request, urllib.error
from datetime import datetime, timezone, timedelta

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import food_common
import worker_common   # v188: the worker registry and paths; the draft port and model (private/server.json)
from food_common import (MACROS, now_iso, atomic_write, read_json, RunLock, load_nutrients, valid_num,
                         pending_food_entries, draft_inputs, draft_work, config_path, defaults_path, load_defaults,
                         uploaded_photo, load_draft_gpu, nvidia_gpus, GpuConfigError, meal_group)

ARGS     = [a for a in sys.argv[1:] if not a.startswith('--')]
FLAGS    = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
APP_DIR  = ARGS[0] if ARGS else os.path.dirname(os.path.abspath(__file__))
TRIGGER  = FLAGS.get('trigger', 'push')
DEVICE   = os.path.join(APP_DIR, 'device-logs.json')
PREV     = os.path.join(APP_DIR, 'device-logs.prev.json')
SHARED   = os.path.join(APP_DIR, 'shared-log.json')
CONFIG   = config_path(APP_DIR)   # app/config.js: NUTRIENTS
_P       = worker_common.WorkerPaths.of(APP_DIR, 'draft')   # v188: one naming rule for every worker's files
STATE, LOG, LOCK, POKE, OFF = _P.state, _P.log, _P.lock, _P.poke, _P.off

# v188: the port and the model are owner config (private/server.json "ports".draft, "draftModel"; defaults in
# worker_common); a malformed entry is a config-error in main(), never a guessed default.
try:
    _PORT, _MODEL, CFG_ERROR = worker_common.load_ports(APP_DIR)['draft'], worker_common.load_draft_model(APP_DIR), None
except worker_common.WorkerConfigError as _ex:
    _PORT, _MODEL, CFG_ERROR = worker_common.DEFAULT_PORTS['draft'], worker_common.DEFAULT_DRAFT_MODEL, str(_ex)
DRAFT_HOST        = os.environ.get('DRAFT_HOST', 'http://127.0.0.1:%d' % _PORT)
DRAFT_MODEL       = os.environ.get('DRAFT_MODEL', _MODEL)
DRAFT_MAX_SIDE    = 896     # px; a 1600 px photo is ~12k vision tokens and overflows the context
DRAFT_NUM_CTX     = 8192
DRAFT_NUM_PREDICT = 900
DRAFT_HTTP_TIMEOUT_S = 300  # covers a cold 17 GB load (Ollama's own load timeout is 5 min)
ITEMS_TOL   = (50, 0.10)    # sum of items may differ from the total by max(50 kcal, 10%)
ATWATER_TOL = 0.25          # 4p+4c+9f may differ from kcal by 25% (fibre, alcohol, rounding)
LOCK_STALE_S = DRAFT_HTTP_TIMEOUT_S + 120   # refreshed after every meal, so a long batch never looks stale
KEEP_ALIVE_CHAT = '2m'      # per meal: long enough for the next meal of the same batch, short when idle
UNLOAD_TIMEOUT_S = 30
API_TIMEOUT_S = 10          # /api/ps and /api/show: metadata, answered at once by a live server
OUTPUT_LAYER = 1            # llama.cpp counts the output layer on top of the model's blocks: all = blocks + 1
GPU_BUSY = ('gpu-busy', 'gpu-partial')
GPU_RETRY_S = (60, 180)     # a busy GPU is retried after 60 s, then 180 s more; after that, on the next push
TIMEOUT_RETRIES = 1         # a timed-out meal is asked once more before the run gives up
TRANSIENT = {'ollama-down', 'timeout', 'http-error'} | set(GPU_BUSY)
OK_RESULTS = ('drafted', 'empty', 'nothing-ready', 'nothing-usable')   # DRAFT_OK in app/config.js minus 'running' (pinned: tests/test_shared_constants.py)
# The guard (draft_hold): drafts kept but not counted when they look like Qwen's known misses.
DRAFT_PLACEHOLDER_KCAL = 1000   # its flat "I don't know" answer (bake-off 2026-10-18)
HOLD_HISTORY_DAYS = 30          # history window: final meals on the food days before this one
HOLD_RATIO = 2.5                # held when kcal > median x 2.5 or < median / 2.5
HOLD_MIN_SAME_NAME = 3          # same-name finals needed to judge by that name...
HOLD_MIN_ALL = 10               # ...else this many finals of any name; with less history there is no check
T0 = time.time()


def log(msg):
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(now_iso() + ' [' + TRIGGER + '] ' + msg + '\n')
    except OSError:
        pass


LOCKER = RunLock(LOCK, LOCK_STALE_S, TRIGGER, log)


# ---------- prompt + model ----------

def build_prompt(defaults, nutrients, date, entry, has_photo):
    # Deliberately SHORT on the output side: the 27B generates only ~2-3 tokens/s split across the
    # 3070 + CPU, so every output token is latency DJ waits through. Items carry name+kcal only (enough
    # for the sum check); nutrients (sugar/fiber/satf) are left to the final count.
    keys = list(MACROS)
    desc = (entry.get('n') or '').strip()
    gd = entry['gd'].strip() if isinstance(entry.get('gd'), str) else ''
    if meal_group(entry) and not desc:
        # v140: one photo of a multi-photo meal; the shared description covers every photo of it
        n = entry.get('gn') if isinstance(entry.get('gn'), int) and not isinstance(entry.get('gn'), bool) else 0
        what = ('This is one of %s photos of one meal. DJ described the whole meal: %s\n'
                'Estimate ONLY what is visible in this photo.\n'
                % (n or 'several', json.dumps(gd, ensure_ascii=False) if gd else '(nothing)'))
    else:
        what = ('DJ typed: %s\n' % json.dumps(desc, ensure_ascii=False) if desc else 'DJ typed nothing.\n') + \
               ('The photo shows the meal - use it to judge HOW MUCH.\n' if has_photo else 'There is no photo.\n')
    return _prompt(date, defaults, what, keys)


def _prompt(date, defaults, what, keys):
    """The one-meal prompt around `what` (the description / photo lines)."""
    return (
        "You estimate nutrition for ONE meal DJ ate (food day %s).\n\n"
        "## DJ's standing defaults (authoritative - apply them exactly)\n%s\n\n"
        "## The meal\n%s\n"
        "## How to answer\n"
        "- List every food/drink as its own item with an amount you can see or that DJ stated, then add them up.\n"
        "- Judge portions from the plate, cup and hand sizes in the photo. Count only what is listed or clearly eaten.\n"
        "- If you cannot tell what the food is or roughly how much there is, set \"unsure\": true. "
        "Never output a round placeholder number instead of an estimate.\n"
        "- \"basis\": at most 8 words on how you sized it.\n"
        "- Reply with ONLY this JSON object, numbers in kcal and grams:\n"
        "{\"items\":[{\"name\":\"...\",\"kcal\":0}],%s,\"unsure\":false,\"basis\":\"...\"}\n"
        % (date, defaults, what, ','.join('"%s":0' % k for k in keys))
    )


def encode_photo(path):
    from PIL import Image   # only photo meals need Pillow
    im = Image.open(path)
    im = im.convert('RGB')
    im.thumbnail((DRAFT_MAX_SIDE, DRAFT_MAX_SIDE))
    buf = io.BytesIO()
    im.save(buf, 'JPEG', quality=85)
    return base64.b64encode(buf.getvalue()).decode(), im.size


def _post(path, body, timeout):
    req = urllib.request.Request(DRAFT_HOST + path, json.dumps(body).encode(), {'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(req, timeout=timeout))


def parse_answer(txt):
    """The model's JSON object (it may wrap it in prose/fences). None if there is none."""
    txt = (txt or '').strip()
    for cand in (txt, txt[txt.find('{'):txt.rfind('}') + 1] if '{' in txt else ''):
        try:
            obj = json.loads(cand)
            if isinstance(obj, dict):
                return obj
        except ValueError:
            pass
    return None


MODEL_USED = False   # set once this run sends a chat request


def chat_body(msg, num_gpu):
    return {'model': DRAFT_MODEL, 'messages': [msg], 'stream': False, 'think': False, 'keep_alive': KEEP_ALIVE_CHAT,
            'options': {'temperature': 0, 'num_ctx': DRAFT_NUM_CTX, 'num_predict': DRAFT_NUM_PREDICT, 'num_gpu': num_gpu}}


def unload_body():
    return {'model': DRAFT_MODEL, 'keep_alive': 0}


def unload_model():
    """Free the model now (Ollama: /api/generate with keep_alive 0). Never raises: the drafts are already
    saved, and the per-request keep_alive / watchdog backstop unloads it anyway if this fails."""
    try:
        _post('/api/generate', unload_body(), UNLOAD_TIMEOUT_S)
        log('unloaded %s' % DRAFT_MODEL)
        return True
    except Exception as ex:
        log('unload failed (keep_alive %s will free it): %r' % (KEEP_ALIVE_CHAT, ex))
        return False


def _get(path, timeout=API_TIMEOUT_S):
    return json.load(urllib.request.urlopen(DRAFT_HOST + path, timeout=timeout))


def model_gpu_layers():
    """All of the draft model's layers (num_gpu for a full offload), read from the model itself."""
    info = _post('/api/show', {'model': DRAFT_MODEL}, API_TIMEOUT_S).get('model_info') or {}
    blocks = [v for k, v in info.items() if k.endswith('.block_count') and isinstance(v, int) and v > 0]
    if len(blocks) != 1:
        raise ValueError('model_info has no single <arch>.block_count: %r' % sorted(k for k in info if 'block' in k))
    return blocks[0] + OUTPUT_LAYER


def loaded_draft_model():
    """The /api/ps entry for the draft model, or None when it is not loaded."""
    for m in _get('/api/ps').get('models') or []:
        if (m.get('name') or m.get('model')) in (DRAFT_MODEL, DRAFT_MODEL + ':latest'):
            return m
    return None


def fully_in_vram(m):
    """Pure: an /api/ps entry with the whole model in VRAM (Ollama reports size and size_vram in bytes)."""
    return isinstance(m, dict) and isinstance(m.get('size'), int) and m['size'] > 0 and m.get('size_vram') == m['size']


def gpu_free_mib(gpu):
    """Free VRAM on the configured card right now (nvidia-smi). Raises GpuConfigError if it is gone."""
    row = next((g for g in nvidia_gpus() if g['uuid'] == gpu['uuid']), None)
    if row is None:
        raise GpuConfigError('draft GPU %s not found by nvidia-smi' % gpu['uuid'])
    return row['freeMiB']


def gpu_gate(gpu):
    """Before a meal: None when the model may run, else the transient skip reason. An already loaded,
    fully resident model needs no VRAM check (it is what holds the VRAM); a partially resident one is
    unloaded (never left to run half on the CPU)."""
    m = loaded_draft_model()
    if m is not None:
        if fully_in_vram(m):
            return None
        log('model loaded only partly in VRAM (%s of %s bytes): unloading' % (m.get('size_vram'), m.get('size')))
        unload_model()
        return 'gpu-partial'
    free = gpu_free_mib(gpu)
    if free < gpu['minFreeMiB']:
        log('gpu-busy: %d MiB free on %s, need %d' % (free, gpu['name'], gpu['minFreeMiB']))
        return 'gpu-busy'
    return None


def placement_after_answer():
    """After an answer: None when the model ran wholly in VRAM, else 'gpu-partial' (model unloaded)."""
    m = loaded_draft_model()
    if fully_in_vram(m):
        return None
    log('answer discarded: model not fully in VRAM after load (%s)' % (
        'not loaded' if m is None else '%s of %s bytes' % (m.get('size_vram'), m.get('size'))))
    unload_model()
    return 'gpu-partial'


def ask_model(prompt, img_b64=None, num_gpu=None):
    """-> (obj, reason, ms). reason is a skip reason when obj is None."""
    msg = {'role': 'user', 'content': prompt}
    if img_b64:
        msg['images'] = [img_b64]
    body = chat_body(msg, num_gpu)
    global MODEL_USED
    MODEL_USED = True   # from here on the model may be loaded: main() unloads it after the last meal
    t = time.time()
    try:
        r = _post('/api/chat', body, DRAFT_HTTP_TIMEOUT_S)
    except urllib.error.HTTPError as ex:
        return None, 'http-error', {'total': round((time.time() - t) * 1000)}
    except urllib.error.URLError as ex:
        refused = isinstance(ex.reason, ConnectionRefusedError) or 'refused' in str(ex.reason).lower()
        return None, 'ollama-down' if refused else 'http-error', {'total': round((time.time() - t) * 1000)}
    except (TimeoutError, OSError):
        return None, 'timeout', {'total': round((time.time() - t) * 1000)}
    ms = {'total': round((time.time() - t) * 1000), 'load': round((r.get('load_duration') or 0) / 1e6),
          'eval': round((r.get('eval_duration') or 0) / 1e6), 'tokens': r.get('eval_count')}
    obj = parse_answer((r.get('message') or {}).get('content'))
    return (obj, None if obj is not None else 'parse-error', ms)


def validate_draft(obj, nutrients):
    """Pure. -> (vals, None) or (None, reason). Errors never become data: no clamping, no scaling."""
    if not isinstance(obj, dict):
        return None, 'parse-error'
    if obj.get('unsure') is True:
        return None, 'estimator-unsure'
    if not all(valid_num(obj.get(k)) for k in MACROS) or obj['kcal'] <= 0:
        return None, 'invalid-numbers'
    k, p, c, f = (float(obj[x]) for x in MACROS)
    items = obj.get('items')
    if not isinstance(items, list) or not items or not all(isinstance(i, dict) and valid_num(i.get('kcal')) for i in items):
        return None, 'inconsistent'
    if abs(sum(float(i['kcal']) for i in items) - k) > max(ITEMS_TOL[0], ITEMS_TOL[1] * k):
        return None, 'inconsistent'
    if abs(4 * p + 4 * c + 9 * f - k) > ATWATER_TOL * k:
        return None, 'inconsistent'
    vals = {x: round(float(obj[x]), 1) for x in MACROS}
    for x in nutrients:
        if valid_num(obj.get(x)):
            vals[x] = round(float(obj[x]), 1)
    return vals, None


def _name_key(n):
    return ' '.join(str(n or '').lower().split())


def final_meal_history(ls, date, exclude_id):
    """Pure: [(name_key, kcal)] of FINAL (counted) meals on the HOLD_HISTORY_DAYS food days up to `date`."""
    try:
        end = datetime.strptime(date, '%Y-%m-%d')
    except (TypeError, ValueError):
        return []
    start = (end - timedelta(days=HOLD_HISTORY_DAYS)).strftime('%Y-%m-%d')
    out = []
    for k, v in (ls or {}).items():
        d = k[len('dj-foodlog-'):] if k.startswith('dj-foodlog-') else None
        if not d or not (start <= d <= date):
            continue
        try:
            entries = json.loads(v)
        except (ValueError, TypeError):
            continue
        for e in entries if isinstance(entries, list) else []:
            if (isinstance(e, dict) and not e.get('pending') and e.get('id') != exclude_id
                    and valid_num(e.get('kcal')) and e['kcal'] > 0):
                out.append((_name_key(e.get('n')), float(e['kcal'])))
    return out


def _median(xs):
    xs = sorted(xs)
    mid = len(xs) // 2
    return xs[mid] if len(xs) % 2 else (xs[mid - 1] + xs[mid]) / 2


def draft_hold(kcal, entry, history):
    """Pure guard -> None, or why this draft is kept but NOT counted: 'placeholder' (the flat 1000 Qwen
    answers when unsure) or 'off-history' (more than HOLD_RATIO x off the median of DJ's final meals of the
    same name, or of all his finals when the name has too little history)."""
    if kcal == DRAFT_PLACEHOLDER_KCAL:
        return 'placeholder'
    name = _name_key(entry.get('n'))
    same = [k for n, k in history if name and n == name]
    ref = same if len(same) >= HOLD_MIN_SAME_NAME else ([k for _, k in history] if len(history) >= HOLD_MIN_ALL else None)
    if ref:
        med = _median(ref)
        if kcal > med * HOLD_RATIO or kcal < med / HOLD_RATIO:
            return 'off-history'
    return None


# ---------- state ----------

def load_state():
    st = read_json(STATE, retries=1)
    if not isinstance(st, dict) or st.get('v') != 1:
        st = {'v': 1, 'drafts': {}, 'skipped': []}
    st.setdefault('drafts', {}); st.setdefault('skipped', [])
    return st


def save_state(st, result, error=None, snapshot_at=None):
    st.pop('warmed', None)   # v132: the warm-up is gone
    st.update({'v': 1, 'lastRun': now_iso(), 'startedBy': TRIGGER, 'lastResult': result, 'error': error,
               'host': DRAFT_HOST, 'model': DRAFT_MODEL, 'durationS': round(time.time() - T0),
               'snapshotAt': snapshot_at})
    if not atomic_write(STATE, st, prefix='.draft-'):
        log('ERROR: failed to write draft-state.json')
        return False
    return True


def prune(st, ls_pending_ids):
    try:   # v158: the one retention setting (private/server.json inboxRetentionDays), shared with the inbox
        days = food_common.load_inbox_retention_days(APP_DIR)
    except food_common.InboxConfigError as ex:
        log('ERROR: %s - nothing pruned' % ex); return
    cutoff = (datetime.now(timezone.utc) - timedelta(days=days)).strftime('%Y-%m-%dT%H:%M:%SZ')
    # v145: a draft is kept that long whether or not its meal is still pending. Claude's count can land before
    # the phone has copied the draft onto the meal (entry.draft); dropping it then lost the draft-vs-final
    # comparison for good (12/14). draft_work only walks pending meals, so a kept draft is never re-drafted.
    st['drafts'] = {i: d for i, d in st['drafts'].items()
                    if isinstance(d, dict) and str(d.get('at', '')) >= cutoff}
    st['skipped'] = [s for s in st['skipped'] if isinstance(s, dict) and s.get('id') in ls_pending_ids
                     and str(s.get('at', '')) >= cutoff]


def set_skip(st, entry, reason):
    st['skipped'] = [s for s in st['skipped'] if s.get('id') != entry['id']]
    st['skipped'].append({'id': entry['id'], 'reason': reason, 'of': draft_inputs(entry),
                          'transient': reason in TRANSIENT, 'at': now_iso()})


# ---------- main ----------

def load_snapshot():
    dev = read_json(DEVICE)
    if not isinstance(dev, dict) or 'ls' not in dev:
        dev = read_json(PREV)
    return dev if isinstance(dev, dict) and 'ls' in dev else None


def one_pass(st, defaults, nutrients, gpu):
    """Draft everything ready in the current snapshot. Returns (result, error, snapshot_at)."""
    dev = load_snapshot()
    if not dev:
        return 'device-error', 'device-logs unreadable', None
    ls, snapshot_at = dev.get('ls') or {}, dev.get('pushedAt')
    pend = pending_food_entries(ls)
    prune(st, {e['id'] for _, e in pend})

    shared = read_json(SHARED) or {}
    final = {x.get('target') for x in shared.get('entries', [])
             if isinstance(x, dict) and x.get('type') == 'food-update' and all(k in x for k in MACROS)}

    if TRIGGER == 'manual':   # a manual run retries non-transient skips too
        st['skipped'] = [s for s in st['skipped'] if s.get('transient')]
    ready, waiting = draft_work(ls, st, find_photo=lambda d, e: uploaded_photo(APP_DIR, d, e))
    ready = [(d, e) for d, e in ready if e['id'] not in final]   # Claude already answered; phone not synced yet
    if not ready:
        return ('nothing-ready' if waiting else 'empty'), None, snapshot_at

    ready.sort(key=lambda de: str(de[1].get('at') or ''), reverse=True)   # the meal DJ is looking at first
    drafted, num_gpu = 0, None
    for date, e in ready:
        LOCKER.refresh()
        img, size, photo = None, None, e.get('photo') or ''
        if photo:
            full = os.path.join(APP_DIR, photo.replace('/', os.sep))
            if not os.path.isfile(full):
                set_skip(st, e, 'photo-missing'); save_state(st, 'running', snapshot_at=snapshot_at); continue
            try:
                img, size = encode_photo(full)
            except Exception as ex:
                log('ERROR: photo decode %s: %r' % (photo, ex))
                set_skip(st, e, 'photo-unreadable'); save_state(st, 'running', snapshot_at=snapshot_at); continue
        try:
            reason = gpu_gate(gpu)
            if reason is None and num_gpu is None:
                num_gpu = model_gpu_layers()
        except GpuConfigError as ex:
            return 'config-error', str(ex), snapshot_at
        except urllib.error.URLError as ex:
            refused = isinstance(ex.reason, ConnectionRefusedError) or 'refused' in str(ex.reason).lower()
            reason = 'ollama-down' if refused else 'http-error'
        except (OSError, ValueError) as ex:
            log('ERROR: GPU/model check failed: %r' % (ex,))
            reason = 'http-error'
        obj, ms = None, {}
        if reason is None:
            for attempt in range(TIMEOUT_RETRIES + 1):
                obj, reason, ms = ask_model(build_prompt(defaults, nutrients, date, e, bool(img)), img, num_gpu)
                if reason != 'timeout' or attempt == TIMEOUT_RETRIES:
                    break
                log('timeout on %s after %.1fs: asking once more' % (e['id'], ms.get('total', 0) / 1000))
                LOCKER.refresh()
            if reason is None:
                try:
                    reason = placement_after_answer()
                except (OSError, ValueError) as ex:
                    log('ERROR: placement check failed: %r' % (ex,))
                    reason = 'http-error'
                if reason:
                    obj = None
        vals = None
        if obj is not None:
            vals, reason = validate_draft(obj, nutrients)
        if vals is None:
            set_skip(st, e, reason)
            log('skip %s %s -> %s (%.1fs)%s' % (e['id'], json.dumps(e.get('n') or '', ensure_ascii=False), reason,
                ms.get('total', 0) / 1000, ' answer=' + json.dumps(obj, ensure_ascii=False)[:300] if obj else ''))
            if reason in TRANSIENT:
                save_state(st, reason, error='local model %s at %s' % (reason, DRAFT_HOST), snapshot_at=snapshot_at)
                return reason, 'local model %s at %s' % (reason, DRAFT_HOST), snapshot_at
            save_state(st, 'running', snapshot_at=snapshot_at)
            continue
        hold = draft_hold(vals['kcal'], e, final_meal_history(ls, date, e['id']))
        src = 'both' if (img and (e.get('n') or '').strip()) else ('photo' if img else 'text')
        rec = dict(vals, date=date, of=draft_inputs(e), src=src, model=DRAFT_MODEL, at=now_iso(),
                   basis=str(obj.get('basis') or '')[:120], ms=ms)
        if hold:
            rec['hold'] = hold
        st['drafts'][e['id']] = rec
        st['skipped'] = [s for s in st['skipped'] if s.get('id') != e['id']]
        drafted += 1
        log('drafted %s %s src=%s -> %g/%g/%g/%g%s (%.1fs, load %.1fs%s)' % (
            e['id'], json.dumps(e.get('n') or '', ensure_ascii=False), src, vals['kcal'], vals['p'], vals['c'], vals['f'],
            ' HOLD ' + hold if hold else '', ms['total'] / 1000, ms.get('load', 0) / 1000, ', sent %dx%d' % size if size else ''))
        save_state(st, 'running', snapshot_at=snapshot_at)   # progressive: a crash loses nothing
    return ('drafted' if drafted else 'nothing-usable'), None, snapshot_at


def main():
    if os.path.exists(OFF):
        return 0
    nutrients = load_nutrients(CONFIG)
    st = load_state()
    if CFG_ERROR:
        log('ERROR: ' + CFG_ERROR)
        save_state(st, 'config-error', error=CFG_ERROR); return 1
    if not nutrients:
        log('ERROR: NUTRIENTS config not found in ' + CONFIG)
        save_state(st, 'config-error', error='NUTRIENTS not found in app/config.js'); return 1
    defaults = load_defaults(APP_DIR)
    if not defaults:
        log('ERROR: estimator defaults missing/empty: ' + defaults_path(APP_DIR))
        save_state(st, 'config-error', error='private/food-defaults.md missing'); return 1
    try:
        gpu = load_draft_gpu(APP_DIR)
    except GpuConfigError as ex:
        log('ERROR: draft GPU config: %s' % ex)
        save_state(st, 'config-error', error='draft GPU config: %s' % ex); return 1
    busy_retries = list(GPU_RETRY_S)
    while True:
        try: os.unlink(POKE)
        except OSError: pass
        result, err, snap = one_pass(st, defaults, nutrients, gpu)
        # a run with nothing to do writes nothing - unless it clears an earlier error off the status strip
        if result != 'empty' or err or st.get('lastResult') not in OK_RESULTS:
            save_state(st, result, error=err, snapshot_at=snap)
        if result in GPU_BUSY and busy_retries:
            wait = busy_retries.pop(0)
            log('%s: retrying in %ds' % (result, wait))
            LOCKER.refresh()
            time.sleep(wait)
            continue
        if err or not os.path.exists(POKE):
            if MODEL_USED:   # the run is over: give the VRAM back now
                unload_model()
            return 1 if err else 0
        log('poke: rescanning')


if __name__ == '__main__':
    if not LOCKER.acquire():
        try:
            open(POKE, 'a').close()   # a run is in flight: ask it to re-scan before it exits
        except OSError:
            pass
        sys.exit(0)
    try:
        sys.exit(main())
    except Exception as ex:   # never let a crash go unlogged
        log('FATAL: %r' % ex)
        try: save_state(load_state(), 'crash', error=repr(ex)[:200])
        except Exception: pass
        sys.exit(1)
    finally:
        LOCKER.release()
