# DJ Training - app server.
# Replaces `python -m http.server 8000`: allowlisted static serving on loopback, plus POST /push-logs so the phone can drop its
# localStorage snapshot (device-logs.json) where Claude can read it, plus
# GET /upload + POST /upload-video so DJ can send big files (form-check /
# exercise videos) from the phone straight to disk - built after Taildrop
# failed twice on flaky wifi; this rides the same tailnet HTTPS the app uses.
# Also POST /upload-food -> food-photos/ so meal pics ride with the food log (idempotent: the same bytes
# again reuse the stored name; a landed photo wakes the draft worker).
# Also POST /request-fill -> runs autofill-food.py now (the in-app "Count now" button).
# v155: every accepted push is also kept as private/snapshots/device-logs-<PC date>.json (the day's last push; the
# newest private/server.json snapshotDays, default 90, are kept) and the previous mirror rotates into .prev atomically.
# v156: the mirror is pinned to one browser install (pin_common, private/device-pin.json): a push from any other
# install is refused 409 foreign-device; re-pinning is PC-side only (tools/device-pin.py).
# v150: POST /upload-car -> private/car-photos/ (never served back); after a push or a car-photo upload with car
# work (car_common.car_work), car-log.py reads the photos, checks the numbers and posts the fill to the budget sheet.
# v138: after a push or a meal-photo upload with a meal to count, Claude counts it (autofill-food.py
# --trigger=meal, or a poke to the run in flight); the local draft (draft-food.py) is the fallback while
# that is off (private/server.json autofill.perMeal), the claude CLI is missing, or a failed count backed off.
# v159: POST /restore -> the mirror's keys, once, to the install a PC-side grant names (tools/device-pin.py
# --grant-restore); the pin moves when that install pushes the restored store (pin_common).
# Every POST must carry the right Content-Type and the X-Train-Client header (push-logs: JSON alone, for
# sendBeacon), and an Origin, when sent, must be allowed (private/server.json, else same-host): a page on
# another origin can't make a browser send either without a CORS preflight, which this server never grants.
# Run: python serve.py [--port N] [--dir APP_DIR]   (defaults: 8000, this file's folder; loopback only)
# Private overlay: when <dir>/private/data/ exists, the OVERLAYABLE paths are served from <dir>/private/
# instead of the committed demo copies - all-or-nothing, a file missing there is a 404 (never the demo).

import filecmp, json, os, re, shutil, socket, subprocess, sys, tempfile, threading, time
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

def set_app_dir(app_dir):
    """Every on-disk path the server touches derives from the one app dir (set once, at startup)."""
    global APP_DIR, PRIVATE_DIR, DEVICE, PREV, UPLOAD_DIR, FOOD_DIR, AUTOFILL, FILL_LOCK
    global DRAFTER, DRAFT_STATE, DRAFT_LOCK, DRAFT_POKE, DRAFT_OFF, DRAFT_LOG, ALLOWED_ORIGINS, UPLOAD_BUDGET_FILE
    global SHARED, FILL_STATE, FILL_POKE, FILL_OFF, FILL_LOG
    global SUMMARIZER, SUMMARY_STATE, SUMMARY_LOCK, SUMMARY_OFF, SUMMARY_LOG
    global CAR_DIR, CAR_WORKER, CAR_STATE, CAR_LOCK, CAR_POKE, CAR_OFF, CAR_LOG
    global SNAPSHOT_DIR, SNAPSHOT_DAYS, ERROR_LOG, ALLOWED_HOSTS
    APP_DIR     = os.path.abspath(app_dir)
    PRIVATE_DIR = os.path.join(APP_DIR, 'private')               # gitignored: the owner's real data overlay
    DEVICE      = os.path.join(APP_DIR, 'device-logs.json')
    PREV        = os.path.join(APP_DIR, 'device-logs.prev.json')
    UPLOAD_DIR  = os.path.join(APP_DIR, 'videos')
    FOOD_DIR    = os.path.join(APP_DIR, 'food-photos')
    AUTOFILL    = os.path.join(APP_DIR, 'autofill-food.py')
    FILL_LOCK   = os.path.join(APP_DIR, 'autofill.lock')   # written by autofill-food.py (carries staleAfter)
    FILL_STATE  = os.path.join(APP_DIR, 'autofill-state.json')   # v138: its autoRetryAt = the Claude backoff
    FILL_POKE   = os.path.join(APP_DIR, 'autofill.poke')    # touched on every meal push/upload: a live meal run counts again
    FILL_OFF    = os.path.join(APP_DIR, 'autofill.off')
    FILL_LOG    = os.path.join(APP_DIR, 'autofill.log')
    SHARED      = os.path.join(APP_DIR, 'shared-log.json')
    DRAFTER     = os.path.join(APP_DIR, 'draft-food.py')    # v119: local-model draft for each new pending meal
    DRAFT_STATE = os.path.join(APP_DIR, 'draft-state.json')
    DRAFT_LOCK  = os.path.join(APP_DIR, 'draft.lock')
    DRAFT_POKE  = os.path.join(APP_DIR, 'draft.poke')
    DRAFT_OFF   = os.path.join(APP_DIR, 'draft.off')
    DRAFT_LOG   = os.path.join(APP_DIR, 'draft.log')
    SUMMARIZER    = os.path.join(APP_DIR, 'workout-summary.py')   # v144: the post-workout summary
    SUMMARY_STATE = os.path.join(APP_DIR, 'summary-state.json')
    SUMMARY_LOCK  = os.path.join(APP_DIR, 'summary.lock')
    SUMMARY_OFF   = os.path.join(APP_DIR, 'summary.off')
    SUMMARY_LOG   = os.path.join(APP_DIR, 'summary.log')
    CAR_DIR    = os.path.join(PRIVATE_DIR, 'car-photos')   # v150: gas-fill / odometer photos - no GET route, ever
    CAR_WORKER = os.path.join(APP_DIR, 'car-log.py')
    CAR_STATE  = os.path.join(APP_DIR, 'car-state.json')    # written only by car-log.py; served no-store
    CAR_LOCK   = os.path.join(APP_DIR, 'car.lock')
    CAR_POKE   = os.path.join(APP_DIR, 'car.poke')
    CAR_OFF    = os.path.join(APP_DIR, 'car.off')
    CAR_LOG    = os.path.join(APP_DIR, 'car.log')
    SNAPSHOT_DIR = os.path.join(PRIVATE_DIR, 'snapshots')   # v155: one dated copy of the mirror per PC day (never served)
    ERROR_LOG  = os.path.join(APP_DIR, 'serve-error.log')     # v155: what the server could not do (a snapshot, a .prev)
    ALLOWED_ORIGINS = load_allowed_origins(os.path.join(PRIVATE_DIR, 'server.json'))
    ALLOWED_HOSTS = allowed_hosts(ALLOWED_ORIGINS)
    SNAPSHOT_DAYS = load_snapshot_days(os.path.join(PRIVATE_DIR, 'server.json'))
    UPLOAD_BUDGET_FILE = os.path.join(PRIVATE_DIR, 'upload-budget.json')   # {date, bytes}: today's upload total

def load_allowed_origins(path):
    """The Origins a browser POST may come from, from private/server.json {"allowedOrigins": [...]}: the
    public URL(s) the app is opened at (e.g. the Tailscale HTTPS name), which a reverse proxy hides from
    the Host header. None (no file) = same-host only. A malformed file stops the server: guessing would
    either lock the phone out or open the door."""
    try:
        with open(path, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
    except FileNotFoundError:
        return None
    origins = cfg.get('allowedOrigins') if isinstance(cfg, dict) else None
    if not isinstance(origins, list) or not all(isinstance(o, str) and re.match(r'^https?://[^/\s]+$', o) for o in origins):
        raise SystemExit('serve.py: %s needs {"allowedOrigins": ["https://host[:port]", ...]}' % path)
    return frozenset(origins)

# v178: the Host names a request may carry. Loopback (the PC itself, and a proxy that rewrites Host to its target) plus
# the host of every allowed origin (Tailscale Serve passes the public name through). Anything else - a page on another
# site whose DNS name points at this PC (DNS rebinding) - is 421 before any route runs. By name, not port: the
# rebinding defence is the name; the port differs between the proxy's public side and this socket.
LOOPBACK_HOSTS = frozenset({'127.0.0.1', 'localhost', '::1'})

def allowed_hosts(origins):
    from urllib.parse import urlsplit
    return LOOPBACK_HOSTS | frozenset((urlsplit(o).hostname or '').lower() for o in (origins or ()))

def host_name(header):
    """The host name in a Host header ('name', 'name:port', '[v6]:port'), lower-cased; None when absent or malformed."""
    if not isinstance(header, str) or not header or any(c.isspace() for c in header):
        return None
    m = re.match(r'^\[([0-9A-Fa-f:.]+)\](?::\d+)?$', header) or re.match(r'^([^:\[\]]+)(?::\d+)?$', header)
    return m.group(1).lower() if m else None

SNAPSHOT_DAYS_DEFAULT = 90   # v155: dated mirror snapshots kept (private/server.json "snapshotDays" overrides)
SNAPSHOT_RX = re.compile(r'^device-logs-(\d{4}-\d{2}-\d{2})\.json$')

def load_snapshot_days(path):
    """How many dated snapshots of the device mirror to keep: private/server.json "snapshotDays" (a whole number >= 1),
    SNAPSHOT_DAYS_DEFAULT without the file or the key. A malformed value stops the server, like allowedOrigins: a
    guess would either fill the disk or keep too few copies to recover from."""
    try:
        with open(path, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
    except FileNotFoundError:
        return SNAPSHOT_DAYS_DEFAULT
    if not isinstance(cfg, dict) or 'snapshotDays' not in cfg:
        return SNAPSHOT_DAYS_DEFAULT
    n = cfg['snapshotDays']
    if not isinstance(n, int) or isinstance(n, bool) or n < 1:
        raise SystemExit('serve.py: %s "snapshotDays" must be a whole number >= 1' % path)
    return n

set_app_dir(os.path.dirname(os.path.abspath(__file__)))
MAX_BODY   = 2 * 1024 * 1024           # push-logs: full localStorage dump is ~100-200 KB worst case
MAX_VIDEO  = 2 * 1024 * 1024 * 1024    # uploads: phone videos, be generous
MAX_FOOD   = 15 * 1024 * 1024          # food photos: client downscales to ~1600px JPEG before upload
UPLOAD_DAY_BUDGET = 4 * 1024 ** 3      # all uploads together, per local day: a runaway or hostile client can't fill the disk
DISK_FLOOR = 10 * 1024 ** 3            # never accept an upload that would leave less free space than this
LOCK       = threading.Lock()
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import food_common   # the same "does this meal need a draft" rule draft-food.py uses
import summary_common  # v144: when a workout is due its summary (the same rule workout-summary.py checks)
import budget_common  # v128: the budget sheet web app client (Money tab)
import car_common     # v150: the car photo name and "what needs doing" rules (shared with car-log.py)
import pin_common     # v156: which browser install may replace the mirror (private/device-pin.json)
MONEY_CACHE_S  = 60    # s a month summary is reused: the Money tab re-fetches on every open
_money_cache   = {}    # month -> (fetched epoch s, reply)
FILL_MIN_GAP   = 60    # s between button-triggered runs
ACCESS_LOG_MAX = 400_000  # bytes; serve-access.log is trimmed to its newest half past this
FRESH_PUSH_S   = 120   # the phone pushes right before /request-fill; an older snapshot means that push failed
CLIENT_HEADER  = 'X-Train-Client'   # the app's fetches (and the upload page) send "X-Train-Client: 1"
UPLOAD_TYPES   = ('image/', 'video/', 'application/octet-stream')
# route -> (accepted Content-Types: exact, or a prefix ending in "/"; whether X-Train-Client is required).
# /push-logs takes JSON alone: the app's background flush uses navigator.sendBeacon, which can't set headers,
# and a cross-origin page can't send application/json without a preflight anyway.
POST_RULES = {'/push-logs':    (('application/json',), False),
              '/request-fill': (('application/json',), True),
              '/restore':      (('application/json',), True),   # v159: a granted install fetches the PC's copy
              '/upload-food':  (UPLOAD_TYPES, True),
              '/upload-car':   (UPLOAD_TYPES, True),
              '/upload-video': (UPLOAD_TYPES, True)}

def reserve_upload(n):
    """Book n upload bytes: None if accepted, else why not ('disk-floor' / 'day-budget' / 'budget-write').
    The day's total lives in private/upload-budget.json and resets at local midnight."""
    with LOCK:
        if shutil.disk_usage(APP_DIR).free - n < DISK_FLOOR:
            return 'disk-floor'
        day = local_day()
        b = food_common.read_json(UPLOAD_BUDGET_FILE, retries=0)
        used = b['bytes'] if isinstance(b, dict) and b.get('date') == day and isinstance(b.get('bytes'), int) else 0
        if used + n > UPLOAD_DAY_BUDGET:
            return 'day-budget'
        os.makedirs(os.path.dirname(UPLOAD_BUDGET_FILE), exist_ok=True)
        if not food_common.atomic_write(UPLOAD_BUDGET_FILE, {'date': day, 'bytes': used + n}, prefix='.budget-'):
            return 'budget-write'   # can't account for it -> don't take it
        return None

def refund_upload(n):
    """Give back the bytes of an upload that didn't land (same day only)."""
    with LOCK:
        b = food_common.read_json(UPLOAD_BUDGET_FILE, retries=0)
        if isinstance(b, dict) and b.get('date') == local_day() and isinstance(b.get('bytes'), int):
            food_common.atomic_write(UPLOAD_BUDGET_FILE, {'date': b['date'], 'bytes': max(0, b['bytes'] - n)}, prefix='.budget-')

def is_seq(v):
    return isinstance(v, int) and not isinstance(v, bool) and v >= 0

def local_day():
    """The PC's local date, YYYY-MM-DD (the upload budget's day and the snapshot's name). One function so a test
    can move the clock."""
    return time.strftime('%Y-%m-%d')

def server_error(msg):
    """One line in serve-error.log: something the server could not do that did not fail the request (a dated
    snapshot, the .prev rotation). Never raises."""
    try:
        with open(ERROR_LOG, 'a', encoding='utf-8') as f:
            f.write('%s %s\n' % (food_common.now_iso(), msg))
    except OSError:
        pass

def write_snapshot(body):
    """v155: keep the accepted push as private/snapshots/device-logs-<PC local date>.json (the day's last push wins),
    then prune to the newest SNAPSHOT_DAYS dated files, counted by name, never by file age. Only that file name
    pattern is ever pruned (a hand-made folder there is left alone). Atomic like the mirror. -> True, or False after
    logging why (the push itself still succeeds)."""
    try:
        os.makedirs(SNAPSHOT_DIR, exist_ok=True)
    except OSError as ex:
        server_error('snapshot: cannot create %s: %r' % (SNAPSHOT_DIR, ex)); return False
    name = 'device-logs-%s.json' % local_day()
    if not food_common.atomic_write_bytes(os.path.join(SNAPSHOT_DIR, name), body, prefix='.snap-'):
        server_error('snapshot: writing %s failed' % name); return False
    try:
        dated = sorted(n for n in os.listdir(SNAPSHOT_DIR) if SNAPSHOT_RX.match(n))
        for old in dated[:-SNAPSHOT_DAYS]:
            os.unlink(os.path.join(SNAPSHOT_DIR, old))
    except OSError as ex:
        server_error('snapshot: pruning failed: %r' % ex)   # the new copy is on disk: still a success
    return True

def content_type_ok(header, accepted):
    mt = (header or '').split(';', 1)[0].strip().lower()
    return bool(mt) and any(mt.startswith(a) if a.endswith('/') else mt == a for a in accepted)
_fill_last = 0.0

UPLOAD_PAGE = b"""<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light"><meta name="theme-color" content="#F3EEE4">
<title>Send files to the PC</title><style>
/* v173: the app's palette (styles.css :root, light only); tests/test_upload_page.py keeps every colour here a
   value of a styles.css token */
body{background:#F3EEE4;color:#2A2520;font-family:-apple-system,system-ui,sans-serif;padding:24px 16px;max-width:520px;margin:0 auto}
h1{font-size:20px;margin-bottom:4px}p{color:#5F574D;font-size:13px;line-height:1.5;margin-bottom:16px}
input[type=file]{display:none}
label{display:flex;align-items:center;justify-content:center;min-height:46px;background:#7A5426;color:#FFFDF8;font-weight:800;border-radius:10px;font-size:15px;margin-bottom:14px}
.f{background:#FBF8F2;border:1px solid #DDD3C2;border-radius:10px;padding:10px 12px;margin-bottom:8px;font-size:13px;overflow-wrap:anywhere}
.bar{height:6px;background:#E0D7C7;border-radius:3px;margin-top:7px}.fill{height:100%;background:#7A5426;border-radius:3px;width:0%}
.done{color:#3F6B2A;font-weight:700}.err{color:#9A1F3D;font-weight:700}</style></head><body>
<h1>Send files to the PC</h1>
<p>Pick the videos - they upload <b>one at a time</b>, straight to the machine that serves this app over your own tailnet, and <b>auto-retry</b> if your wifi hiccups. Keep this page open until every file says saved.</p>
<label for="pick">Choose files</label>
<input id="pick" type="file" multiple>
<div id="list"></div>
<script>
/* Sequential queue: exactly one upload in flight at a time (parallel uploads over flaky wifi
   were stalling and looking "frozen"), with auto-retry + backoff on network drops/timeouts. */
var listEl=document.getElementById('list'),queue=[],active=false;
document.getElementById('pick').addEventListener('change',function(e){
 for(var i=0;i<e.target.files.length;i++){
  var f=e.target.files[i];
  var row=document.createElement('div');row.className='f';
  /* v173 (S8): the file name is text, never markup - a name like <img onerror=...>.mp4 must not run */
  var head=document.createElement('div'),nm=document.createElement('span'),st=document.createElement('span');
  nm.textContent=f.name+' ('+(f.size/1048576).toFixed(1)+' MB) ';st.className='st';st.textContent='queued';
  head.appendChild(nm);head.appendChild(st);
  var bar=document.createElement('div'),fill=document.createElement('div');bar.className='bar';fill.className='fill';bar.appendChild(fill);
  row.appendChild(head);row.appendChild(bar);
  listEl.appendChild(row);
  queue.push({file:f,row:row,tries:0,done:false});
 }
 e.target.value='';
 pump();
});
function pump(){
 if(active)return;
 var job=null;
 for(var i=0;i<queue.length;i++){if(!queue[i].done){job=queue[i];break;}}
 if(!job)return;
 active=true;send(job);
}
function send(job){
 var st=job.row.querySelector('.st'),fill=job.row.querySelector('.fill');
 st.textContent=job.tries?'uploading (retry '+job.tries+')':'uploading';st.className='st';
 var xhr=new XMLHttpRequest();
 xhr.open('POST','/upload-video?name='+encodeURIComponent(job.file.name));
 xhr.setRequestHeader('X-Train-Client','1');
 xhr.setRequestHeader('Content-Type',/^(image|video)\//.test(job.file.type)?job.file.type:'application/octet-stream');
 xhr.timeout=1200000;
 xhr.upload.onprogress=function(ev){if(ev.lengthComputable)fill.style.width=(ev.loaded/ev.total*100).toFixed(0)+'%';};
 xhr.onload=function(){
  if(xhr.status===200){st.textContent='saved';st.className='st done';fill.style.width='100%';job.done=true;active=false;pump();}
  else fail(job,'HTTP '+xhr.status);
 };
 xhr.onerror=function(){fail(job,'network');};
 xhr.ontimeout=function(){fail(job,'timeout');};
 xhr.send(job.file);
}
function fail(job,why){
 job.tries++;
 var st=job.row.querySelector('.st'),fill=job.row.querySelector('.fill');
 fill.style.width='0%';
 if(job.tries<4){
  st.textContent='dropped ('+why+') - retrying in '+job.tries+'s';st.className='st';
  active=false;setTimeout(pump,job.tries*1000);
 }else{
  st.textContent='FAILED ('+why+') - pick this file again to retry';st.className='st err';
  job.done=true;active=false;pump();
 }
}
</script></body></html>"""

# GET/HEAD allowlist: exactly what the PWA (and DJ's own pages) load. Everything else in APP_DIR -
# the device-logs mirror (the phone's whole store), logs, exports, sources,
# harness/, .claude/ - is a 404, and no directory is ever listed. Checked on the decoded, normalized
# path, so /./x, /a/../x and %2D spellings can't route around it (they did around the old prefix blocklist).
# v165: the allowlist is named by role. STATE_FILES = what the PC writes (or computes) and the app reads live: the
# service worker never intercepts them, so they are always fresh (tests/test_sw_registry.py: never in sw.js SHELL,
# and every state file the app fetches is listed here). LIVE_DIRS = photo / video folders, also never cached.
SHELL_FILES  = {'', 'index.html', 'manifest.json', 'styles.css'}
STATE_FILES  = {'shared-log.json', 'autofill-state.json', 'draft-state.json', 'summary-state.json',
                'money.json', 'car-state.json'}   # v185: server-synced.json (the retired Sheet sync's channel) is gone
PAGE_FILES   = {'sw.js', 'upload'}   # the worker script itself (the browser fetches it past the worker) and the upload page
PUBLIC_FILES = SHELL_FILES | STATE_FILES | PAGE_FILES
LIVE_DIRS    = ('food-photos/', 'videos/')
PUBLIC_DIRS  = ('icons/', 'app/', 'data/') + LIVE_DIRS   # one file deep, never the folder itself
# Served from PRIVATE_DIR instead of the committed demo copies whenever PRIVATE_DIR/data/ exists. All or
# nothing: an overlayable file missing from the overlay is a 404, never a fallback to the demo file -
# a silent per-file fallback could seed demo content into a real install.
OVERLAYABLE  = {'data/profile.js', 'data/program.js', 'data/overrides.js', 'data/seed.js', 'manifest.json'}
# v178: the only file kinds a live folder serves (and /upload-video accepts), each with its one Content-Type. Anything
# else on disk there is served as application/octet-stream, never as a page (with nosniff, see end_headers).
LIVE_TYPES   = {'food-photos/': {'.jpg': 'image/jpeg', '.jpeg': 'image/jpeg'},
                'videos/': {'.mp4': 'video/mp4', '.m4v': 'video/x-m4v', '.mov': 'video/quicktime'}}

def live_type(rel):
    """The Content-Type of a file in a live folder: its allowed type, else application/octet-stream."""
    for d, types in LIVE_TYPES.items():
        if rel.startswith(d):
            return types.get(os.path.splitext(rel)[1].lower(), 'application/octet-stream')
    return None

def overlay_active():
    return os.path.isdir(os.path.join(PRIVATE_DIR, 'data'))

def public_rel(raw_path):
    """The allowlisted APP_DIR-relative path a request names, or None if it isn't servable."""
    import posixpath
    from urllib.parse import unquote
    p = unquote(raw_path.split('?', 1)[0].split('#', 1)[0])
    if '\\' in p or '\x00' in p:
        return None
    rel = posixpath.normpath('/' + p).lstrip('/')
    rel = '' if rel == '.' else rel
    if rel in PUBLIC_FILES:
        return rel
    for d in PUBLIC_DIRS:
        name = rel[len(d):]
        if rel.startswith(d) and name and '/' not in name and not name.startswith('.'):
            return rel
    return None

class Handler(SimpleHTTPRequestHandler):
    # HTTP/1.1: the phone reuses one TLS-proxied connection for the shell's ~18 files instead of one per
    # file. The contract that makes keep-alive safe: every response states its length (Content-Length,
    # also on 206/416 and every JSON answer), and every request body is either read in full or the
    # connection is closed (send_error and _json(close=True) do that) - an unread body would otherwise
    # be parsed as the next request. Idle connections are dropped after `timeout` seconds.
    protocol_version = "HTTP/1.1"
    timeout = 120

    # v178: one parse per request. `_rel` = public_rel(self.path), computed once in _begin; the allowlist, the routes,
    # the file served, its Content-Type and its cache headers all come from it (before, the routes and headers read
    # the raw path, so /%76ideos/a.html passed the allowlist as videos/a.html but skipped the video route and was
    # served by the stock handler as text/html).
    _rel = None

    def _begin(self, get=True):
        """Per request (a keep-alive connection reuses this object): the Host check, then the path. -> False when a
        refusal was sent."""
        self._rel = public_rel(self.path) if get else None
        if host_name(self.headers.get('Host')) not in ALLOWED_HOSTS:
            # recorded, so a lockout after a proxy change says which name to add to allowedOrigins
            server_error('421 for Host %r (allowed: loopback + the allowedOrigins hosts)' % (self.headers.get('Host') or '')[:100])
            self.send_error(421, 'Misdirected Request'); return False
        if get and self._rel is None:
            self.send_error(404); return False
        return True

    def translate_path(self, path):
        # The allowlist already ran (_begin); the file is the one `_rel` names, re-rooted for the overlay.
        rel = self._rel or ''
        if rel in OVERLAYABLE and overlay_active():
            return os.path.join(PRIVATE_DIR, *rel.split('/'))
        return os.path.join(APP_DIR, *rel.split('/')) if rel else APP_DIR

    def guess_type(self, path):
        return live_type(self._rel or '') or super().guess_type(path)

    def do_GET(self):
        if not self._begin():
            return
        rel = self._rel
        if rel == 'upload':
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(UPLOAD_PAGE)))
            self.end_headers()
            self.wfile.write(UPLOAD_PAGE)
            return
        if rel.startswith('videos/'):
            self._serve_video(rel); return
        if rel == 'money.json':
            self._serve_money(); return
        if rel in OVERLAYABLE:
            # The file behind an overlayable path depends on whether the overlay is on, so the
            # stdlib's mtime-based 304 can confirm a cached copy of the OTHER file (seen: a demo
            # profile.js revalidated as current after the overlay came back). Always send it fresh.
            del self.headers['If-Modified-Since']
        super().do_GET()

    # One line per request in serve-access.log (the stock handler logs to stderr, which is DEVNULL
    # under the watchdog, so "did the phone actually fetch the new sw.js?" was unanswerable).
    # Trimmed to the newest half once it passes ACCESS_LOG_MAX so it can't grow without bound.
    def log_message(self, fmt, *args):
        try:
            line = '%s %s %s\n' % (time.strftime('%Y-%m-%dT%H:%M:%S'), self.client_address[0], fmt % args)
            path = os.path.join(APP_DIR, 'serve-access.log')
            if os.path.exists(path) and os.path.getsize(path) > ACCESS_LOG_MAX:
                with open(path, 'r', encoding='utf-8', errors='replace') as f:
                    keep = f.readlines()[-ACCESS_LOG_MAX // 200:]
                with open(path, 'w', encoding='utf-8') as f:
                    f.writelines(keep)
            with open(path, 'a', encoding='utf-8') as f:
                f.write(line)
        except Exception as ex:   # logging must never break a response; v178: but it is recorded
            server_error('access log write failed: %r' % ex)

    def end_headers(self):
        # Force the browser to REVALIDATE the shell so a bumped sw.js VERSION is actually detected.
        # SimpleHTTPRequestHandler sends no Cache-Control → browsers hold a stale sw.js/index.html and
        # never notice a deploy (the "closed it 20 times, still old" symptom). no-cache = store but
        # revalidate; offline still works (the SW serves from its own VERSION cache). Videos/photos/
        # JSON aren't matched. (Note: serve.py must be launched with a valid stderr — see the serving
        # memory; bare pythonw crashes the handler on the per-request log, unrelated to this header.)
        # v178: from the parsed path (_rel), never the raw one; and nosniff on every response, so a browser never
        # second-guesses a Content-Type into a page.
        rel = self._rel
        if rel is not None:
            # app/*.js, data/*.js (and styles.css) are shell too: a heuristically-cached data/program.js
            # would pair a new index.html with an old program (or demo data with the private overlay).
            if (rel == '' or rel.endswith('.html') or rel in ('sw.js', 'manifest.json')
                    or rel.startswith('app/') or rel.startswith('data/') or rel.endswith('.css')):
                self.send_header('Cache-Control', 'no-cache, must-revalidate')
            elif rel in ('money.json', 'car-state.json'):   # finances: never kept in a browser/HTTP cache (the app keeps its own copy)
                self.send_header('Cache-Control', 'no-store')
        self.send_header('X-Content-Type-Options', 'nosniff')
        super().end_headers()

    # iOS Safari refuses to play video without byte-range (206) support, which the
    # stdlib handler doesn't implement - so /videos/ gets its own range-aware server.
    def _serve_video(self, rel):
        full = os.path.join(UPLOAD_DIR, rel[len('videos/'):])   # public_rel: one file deep, decoded, no dot-names
        if not os.path.isfile(full):
            self.send_error(404); return
        size = os.path.getsize(full)
        rng = self.headers.get('Range')
        start, end = 0, size - 1
        status = 200
        if rng:
            m = re.match(r'bytes=(\d*)-(\d*)$', rng.strip())
            if m and (m.group(1) or m.group(2)):
                if m.group(1):
                    start = int(m.group(1))
                    if m.group(2):
                        end = min(int(m.group(2)), size - 1)
                else:  # suffix range: last N bytes
                    start = max(0, size - int(m.group(2)))
                if start > end or start >= size:
                    self.send_response(416)
                    self.send_header('Content-Range', f'bytes */{size}')
                    self.send_header('Content-Length', '0')
                    self.end_headers(); return
                status = 206
        length = end - start + 1
        self.send_response(status)
        self.send_header('Content-Type', live_type(rel))
        self.send_header('Accept-Ranges', 'bytes')
        self.send_header('Content-Length', str(length))
        if status == 206:
            self.send_header('Content-Range', f'bytes {start}-{end}/{size}')
        self.end_headers()
        with open(full, 'rb') as f:
            f.seek(start)
            remaining = length
            while remaining > 0:
                chunk = f.read(min(1024 * 256, remaining))
                if not chunk:
                    break
                try:
                    self.wfile.write(chunk)
                except (ConnectionAbortedError, ConnectionResetError, BrokenPipeError):
                    self.close_connection = True
                    return  # player closed the connection mid-stream - normal for video scrubbing
                remaining -= len(chunk)

    def do_HEAD(self):
        if not self._begin():
            return
        super().do_HEAD()

    def _receive_upload(self, cap, dest_dir, name, reuse_identical=False):
        """Read the request body (Content-Length bytes, at most `cap`) into dest_dir/name without clobbering
        an earlier file (name-1, name-2, ...). Before reading, the bytes are reserved against the day's
        upload budget and the free-disk floor (507 when either says no); a failed upload gives them back.
        reuse_identical: when a file of that name (or name-N) already holds exactly these bytes - the phone
        retrying an upload whose answer it never saw - that file is the result and the copy is dropped
        (its bytes are refunded), so a retry never mints a "-1.jpg" the draft and the phone disagree on.
        Returns (path, bytes) on success; otherwise the error response is already sent and it returns None."""
        try:
            n = int(self.headers.get('Content-Length', ''))
        except ValueError:
            self.send_error(411); return None
        if n <= 0 or n > cap:
            self.send_error(413); return None
        why = reserve_upload(n)
        if why:
            self._json(507, {'ok': False, 'state': why}, close=True); return None
        os.makedirs(dest_dir, exist_ok=True)
        fd, tmp = tempfile.mkstemp(dir=dest_dir, prefix='.up-', suffix='.tmp')
        got = 0
        try:
            with os.fdopen(fd, 'wb') as f:
                while got < n:
                    chunk = self.rfile.read(min(1024 * 1024, n - got))
                    if not chunk:
                        break
                    f.write(chunk); got += len(chunk)
                f.flush(); os.fsync(f.fileno())
            self._body_pending = got != n
            if got != n:
                os.unlink(tmp); refund_upload(n); self.send_error(400); return None
            dest = os.path.join(dest_dir, name)
            base, ext = os.path.splitext(name)
            i = 1
            while os.path.exists(dest):  # never clobber an earlier upload
                if reuse_identical and filecmp.cmp(dest, tmp, shallow=False):
                    os.unlink(tmp); refund_upload(n)
                    return dest, got
                dest = os.path.join(dest_dir, f"{base}-{i}{ext}"); i += 1
            os.replace(tmp, dest)
        except Exception as ex:
            server_error('upload to %s failed: %r' % (os.path.basename(dest_dir), ex))   # v178: never silent
            try: os.unlink(tmp)
            except OSError: pass
            refund_upload(n)
            self.send_error(500); return None
        return dest, got

    def _upload_video(self):
        from urllib.parse import urlparse, parse_qs, unquote
        q = parse_qs(urlparse(self.path).query)
        raw = unquote(q.get('name', ['video'])[0])
        name = re.sub(r'[^A-Za-z0-9._ -]', '_', os.path.basename(raw)) or 'video'
        if live_type('videos/' + name) == 'application/octet-stream' or name.startswith('.'):   # v178: video files only
            self.send_error(415, 'Only %s videos' % ', '.join(sorted(LIVE_TYPES['videos/']))); return
        res = self._receive_upload(MAX_VIDEO, UPLOAD_DIR, name)
        if res:
            self._json(200, {"ok": True, "saved": os.path.basename(res[0]), "bytes": res[1]})

    def _upload_food(self):
        from urllib.parse import urlparse, parse_qs
        q = parse_qs(urlparse(self.path).query)
        date = q.get('date', [''])[0] or ''
        fid  = q.get('id', [''])[0] or ''
        if not re.match(r'^\d{4}-\d{2}-\d{2}$', date):
            self.send_error(400); return
        # client always re-encodes to JPEG; the name rule is shared with the draft worker (food_common)
        res = self._receive_upload(MAX_FOOD, FOOD_DIR, food_common.food_photo_name(date, fid), reuse_identical=True)
        if res:
            self._json(200, {"ok": True, "saved": "food-photos/" + os.path.basename(res[0]), "bytes": res[1]})
            # the photo is on disk: the queued meal can be counted (or drafted) now, before the phone's next push says so
            snap = food_common.read_json(DEVICE, retries=0)
            self._count_or_draft(snap.get('ls') or {} if isinstance(snap, dict) else {})

    def _upload_car(self):
        """v150: one photo of a gas fill or an odometer, ?id=<dj-car-log entry id>&i=<0-9>, saved as
        private/car-photos/car-<id>-<i>.jpg (no-clobber, idempotent like /upload-food; never served back). A landed
        photo wakes car-log.py once every photo of its entry is on disk."""
        from urllib.parse import urlparse, parse_qs
        q = parse_qs(urlparse(self.path).query)
        cid, i = q.get('id', [''])[0] or '', q.get('i', [''])[0] or ''
        if not car_common.ENTRY_ID_RX.match(cid) or not re.match(r'^[0-9]$', i):
            self.send_error(400); return
        res = self._receive_upload(MAX_FOOD, CAR_DIR, car_common.car_photo_name(cid, int(i)), reuse_identical=True)
        if res:
            self._json(200, {"ok": True, "saved": os.path.basename(res[0]), "bytes": res[1]})
            snap = food_common.read_json(DEVICE, retries=0)
            maybe_spawn_car(snap.get('ls') or {} if isinstance(snap, dict) else {}, 'upload')

    def _serve_money(self):
        """The budget sheet's month summary for the Money tab, proxied from the sheet's web app (the URL +
        key stay here, never in the reply or the access log). 404 not-configured / 502 upstream-error."""
        from urllib.parse import urlparse, parse_qs
        month = (parse_qs(urlparse(self.path).query).get('month') or [time.strftime('%Y-%m')])[0]
        if not re.match(r'^\d{4}-\d{2}$', month):
            self._json(400, {'ok': False, 'state': 'bad-month'}); return
        try:
            cfg = budget_common.load_config(APP_DIR)
        except budget_common.ConfigError as e:
            self._json(500, {'ok': False, 'state': 'config-error', 'error': str(e)}); return
        if cfg is None:
            self._json(404, {'ok': False, 'state': 'not-configured'}); return
        now = time.time()
        with LOCK:
            hit = _money_cache.get(month)
        if hit and now - hit[0] < MONEY_CACHE_S and not car_posted_since(hit[0]):
            self._json(200, hit[1]); return
        summary, why = budget_common.fetch_summary(cfg, month)
        if why:
            self._json(502, {'ok': False, 'state': 'upstream-error', 'error': why}); return
        out = {'ok': True, 'fetchedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(now)), 'summary': summary}
        with LOCK:
            _money_cache[month] = (now, out)
        self._json(200, out)

    def _json(self, code, obj, close=False):
        resp = json.dumps(obj).encode()
        self.send_response(code)
        self.send_header('Content-Type', 'application/json')
        self.send_header('Content-Length', str(len(resp)))
        if close:   # the request body was never read: this connection can't carry another request
            self.send_header('Connection', 'close')
        self.end_headers()
        self.wfile.write(resp)

    def _drain_body(self, limit):
        """Read and drop a request body we don't use, so a kept-alive connection stays in sync. False (and the
        error is sent) when it's too big or the length is missing/bad."""
        try:
            n = int(self.headers.get('Content-Length', '0') or '0')
        except ValueError:
            self.send_error(411); return False
        if n < 0 or n > limit:
            self.send_error(413); return False
        while n > 0:
            chunk = self.rfile.read(min(65536, n))
            if not chunk:
                self.close_connection = True; return False
            n -= len(chunk)
        self._body_pending = False
        return True

    def _post_refusal(self, route):
        """Why this POST is refused (a short reason), or None. See POST_RULES / ALLOWED_ORIGINS."""
        accepted, need_header = POST_RULES[route]
        origin = self.headers.get('Origin')
        if origin is not None:
            if ALLOWED_ORIGINS is not None:
                if origin not in ALLOWED_ORIGINS:
                    return 'origin'
            elif origin not in ('http://%s' % self.headers.get('Host', ''), 'https://%s' % self.headers.get('Host', '')):
                return 'origin'
        if not content_type_ok(self.headers.get('Content-Type'), accepted):
            return 'content-type'
        if need_header and self.headers.get(CLIENT_HEADER) != '1':
            return 'client-header'
        return None

    def _request_fill(self):
        """Start autofill-food.py now (detached). 202 started / 409 running / 429 too soon /
        400 stale snapshot. The app then polls autofill-state.json for the result."""
        global _fill_last
        with LOCK:
            if food_common.lock_live(FILL_LOCK):   # the same RunLock rule the agents use; autofill's own lock is the real guard
                self._json(409, {'ok': False, 'state': 'running'}); return
            wait = FILL_MIN_GAP - (time.time() - _fill_last)
            if wait > 0:
                self._json(429, {'ok': False, 'state': 'rate-limited', 'retryIn': round(wait)}); return
            try:
                age = time.time() - os.path.getmtime(DEVICE)
            except OSError:
                age = None
            if age is None or age > FRESH_PUSH_S:
                self._json(400, {'ok': False, 'state': 'stale-snapshot', 'ageS': None if age is None else round(age)}); return
            subprocess.Popen([sys.executable, AUTOFILL, APP_DIR, '--trigger=request'], cwd=APP_DIR,
                             stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
                             creationflags=getattr(subprocess, 'CREATE_NO_WINDOW', 0) | getattr(subprocess, 'DETACHED_PROCESS', 0))
            _fill_last = time.time()
        self._json(202, {'ok': True, 'state': 'started'})

    def _count_or_draft(self, ls):
        """After a phone push or a meal-photo upload: Claude counts the new meal if it can, else the local
        draft covers it (v138). Never blocks or fails the push/upload itself."""
        if not maybe_spawn_fill(ls):
            self._maybe_spawn_draft(ls)

    def _maybe_spawn_draft(self, ls):
        """Wake draft-food.py if a pending meal needs a draft (a queued photo whose file already landed
        counts). A run in flight gets draft.poke instead, so a meal logged mid-run is picked up before it
        exits (food_common.wake_draft - the rule autofill-food.py's fallback uses too)."""
        try:
            food_common.wake_draft(APP_DIR, ls, 'push')
        except Exception as ex:   # loud in the draft log, but the push already succeeded
            try:
                with open(DRAFT_LOG, 'a', encoding='utf-8') as f:
                    f.write('%s [serve] ERROR: draft spawn failed: %r\n' % (food_common.now_iso(), ex))
            except OSError:
                pass

    def do_POST(self):
        self._body_pending = True   # cleared once the request body has been read in full
        try:
            if self._begin(get=False):
                self._post()
        finally:
            if self._body_pending:      # answered without reading the body: this connection is done
                self.close_connection = True

    LINGER_S, LINGER_MAX = 2.0, 8 * 1024 * 1024

    def finish(self):
        """Lingering close after a POST answered without reading its body. Closing a socket that still holds
        unread data makes the OS send a reset, which can destroy the response before the client reads it
        (the phone would see "network error" instead of our 403/413/507). So: send our FIN, then read and
        drop what the client is still sending for a moment, then close."""
        super().finish()
        if getattr(self, '_body_pending', False):
            try:
                self.connection.shutdown(socket.SHUT_WR)
                self.connection.settimeout(0.25)
                end, got = time.time() + self.LINGER_S, 0
                while time.time() < end and got < self.LINGER_MAX:
                    try:
                        chunk = self.connection.recv(65536)
                    except socket.timeout:
                        continue
                    if not chunk:
                        break
                    got += len(chunk)
            except OSError:
                pass

    def _restore(self):
        """v159: POST /restore {device}. Served once, to the install a PC-side grant names (tools/device-pin.py
        --grant-restore <code>): the mirror's (or the granted day's snapshot's) `ls` plus the mirror's current seq.
        The grant is marked used before the answer is sent; the pin moves on that install's next push of the restored
        store (pin_common.check_push). 403 {state} without a usable grant; nothing is changed then."""
        try:
            n = int(self.headers.get('Content-Length', ''))
        except ValueError:
            self.send_error(411); return
        if n <= 0 or n > RESTORE_BODY_MAX:
            self.send_error(413); return
        body = self.rfile.read(n)
        self._body_pending = len(body) != n
        try:
            device = json.loads(body).get('device')
            if not pin_common.valid_device_id(device):
                raise ValueError
        except Exception:
            self.send_error(400); return
        with LOCK:
            try:
                pin = pin_common.load_pin(APP_DIR)
            except pin_common.PinError as ex:
                server_error('restore refused: %s' % ex)
                self._json(503, {'ok': False, 'state': 'pin-unreadable'}); return
            refusal, grant = pin_common.restore_decision(pin, device)
            if refusal:
                self._json(403, {'ok': False, 'state': refusal}); return
            src = _restore_source(grant)
            stored = food_common.read_json(DEVICE, retries=1)
            seq = stored.get('seq') if isinstance(stored, dict) and is_seq(stored.get('seq')) else None
            if src is None or seq is None:
                server_error('restore for %s: the %s is missing or unreadable - grant kept' % (device, 'snapshot ' + grant['from'] if grant.get('from') else 'mirror'))
                self._json(503, {'ok': False, 'state': 'source-unreadable'}); return
            if not pin_common.save_pin(APP_DIR, pin_common.served_state(pin, device, seq)):
                server_error('restore for %s: marking the grant used failed - not served' % device)
                self._json(503, {'ok': False, 'state': 'pin-write'}); return
            ls, pushed_at, label = src
        self._json(200, {'ok': True, 'source': label, 'pushedAt': pushed_at, 'seq': seq, 'ls': ls})

    def _post(self):
        route = self.path.split('?')[0]
        if route not in POST_RULES:
            self.send_error(404); return
        why = self._post_refusal(route)
        if why:
            self._json(403, {'ok': False, 'state': 'forbidden', 'reason': why}, close=True); return
        if route == '/upload-video':
            self._upload_video(); return
        if route == '/upload-food':
            self._upload_food(); return
        if route == '/upload-car':
            self._upload_car(); return
        if route == '/request-fill':
            if self._drain_body(MAX_BODY):   # no payload is used, but it must leave the connection
                self._request_fill()
            return
        if route == '/restore':
            self._restore(); return
        try:
            n = int(self.headers.get('Content-Length', ''))
        except ValueError:
            self.send_error(411); return
        if n <= 0 or n > MAX_BODY:
            self.send_error(413); return
        body = self.rfile.read(n)
        self._body_pending = len(body) != n
        try:
            data = json.loads(body)
            if not isinstance(data, dict) or 'pushedAt' not in data or 'ls' not in data or not is_seq(data.get('seq')):
                raise ValueError
            if data.get('device') is not None and not pin_common.valid_device_id(data['device']):
                raise ValueError   # v156: an id the app never makes
        except Exception:
            self.send_error(400); return
        device = data.get('device')
        with LOCK:
            # Never let an older snapshot replace a newer one (equal is fine: the same push retried, or the push
            # after a sendBeacon flush, which sends seq+1 without advancing the phone's counter). The client adopts
            # the stored seq and retries once, so this guard orders pushes; it does not tell devices apart.
            try:
                with open(DEVICE, 'rb') as f:
                    stored_raw = f.read()
                stored = json.loads(stored_raw)
            except (OSError, ValueError):
                stored_raw, stored = None, None
            stored_seq = stored.get('seq') if isinstance(stored, dict) and is_seq(stored.get('seq')) else None
            # v156: device pinning (pin_common). The seq guard alone hands any newcomer the number it needs.
            try:
                pin = pin_common.load_pin(APP_DIR)
            except pin_common.PinError as ex:
                server_error('push refused: %s (fix it or run tools/device-pin.py --clear)' % ex)
                self._json(503, {'ok': False, 'state': 'pin-unreadable'}); return
            refusal, pin_new = pin_common.check_push(pin, device, stored_seq is not None and data['seq'] < stored_seq,
                                                     data['ls'], seq=data['seq'])
            if refusal:
                if pin_new is not None and not pin_common.save_pin(APP_DIR, pin_new):
                    server_error('push: recording a stale-seq id in device-pin.json failed')
                if refusal == 'foreign-device':
                    self._json(409, {'ok': False, 'state': 'foreign-device'}); return
                self._json(409, {'ok': False, 'state': 'stale-seq', 'seq': stored_seq}); return
            # v155: the stored mirror becomes .prev (atomically), but not on an equal-seq retry: that would turn .prev
            # into a copy of the current push. An unreadable mirror is never rotated over a good .prev.
            if isinstance(stored, dict) and stored_seq != data['seq']:
                if not food_common.atomic_write_bytes(PREV, stored_raw, prefix='.device-logs-'):
                    server_error('push: rotating device-logs.prev.json failed (seq %s -> %s)' % (stored_seq, data['seq']))
            if not food_common.atomic_write_bytes(DEVICE, body, prefix='.device-logs-'):
                self.send_error(503); return
            if pin_new is not None and not pin_common.save_pin(APP_DIR, pin_new):   # pinned only once the mirror holds it
                server_error('push: pinning device %s failed (the next push tries again)' % device)
            snap = write_snapshot(body)   # v155: the dated PC copy; a failure is logged, the push still succeeds
        self._json(200, {"ok": True, "bytes": n, "snapshot": snap})
        self._count_or_draft(data.get('ls') or {})
        maybe_spawn_summary(data.get('ls') or {})   # v144: never raises (logs to summary.log)
        maybe_spawn_car(data.get('ls') or {})       # v150: never raises (logs to car.log)

RESTORE_BODY_MAX = 4096   # {"device": id} - nothing else is read

def _restore_source(grant):
    """The store a restore serves: the mirror, or that day's snapshot (grant 'from'). -> (ls, pushedAt, label) or
    None when it is missing or unreadable."""
    path = DEVICE if not grant.get('from') else os.path.join(SNAPSHOT_DIR, 'device-logs-%s.json' % grant['from'])
    d = food_common.read_json(path, retries=1)
    if not isinstance(d, dict) or not isinstance(d.get('ls'), dict):
        return None
    return d['ls'], d.get('pushedAt'), ('snapshot-' + grant['from']) if grant.get('from') else 'mirror'

def fill_log(msg):
    try:
        with open(FILL_LOG, 'a', encoding='utf-8') as f:
            f.write('%s [serve] %s\n' % (food_common.now_iso(), msg))
    except OSError:
        pass

def maybe_spawn_fill(ls):
    """v138: Claude counts each meal as it lands. True when Claude has it (a meal run spawned, a live run poked,
    or nothing ready for a count yet), False when the local draft must cover the meals: the per-meal count is
    off or not configured (private/server.json autofill.perMeal), autofill.off is set, the claude CLI is
    missing, or a failed count set a backoff (autofill-state.json autoRetryAt) that has not passed."""
    try:
        cfg = food_common.load_autofill_cfg(APP_DIR)
        if not cfg or not cfg['perMeal'] or os.path.exists(FILL_OFF) or not os.path.exists(AUTOFILL):
            return False
        st = food_common.read_json(FILL_STATE, retries=0)
        if food_common.claude_backed_off(st):
            return False
        if not food_common.find_claude():
            fill_log('claude CLI not found - the local draft covers new meals'); return False
        shared = food_common.read_json(SHARED, retries=0)
        entries = shared.get('entries') if isinstance(shared, dict) and isinstance(shared.get('entries'), list) else []
        ready, _, _ = food_common.fill_work(ls, entries, find_photo=lambda d, e: food_common.uploaded_photo(APP_DIR, d, e))
        if not ready:
            return True
        with open(FILL_POKE, 'a'):
            pass
        os.utime(FILL_POKE, None)   # activity: a waiting or running meal run counts again
        if food_common.lock_live(FILL_LOCK):
            return True
        food_common.spawn_detached(APP_DIR, 'autofill-food.py', 'meal')
        return True
    except food_common.AutofillConfigError as ex:
        fill_log('ERROR: %s - the local draft covers new meals' % ex); return False
    except Exception as ex:
        fill_log('ERROR: meal count spawn failed: %r - the local draft covers it' % ex); return False

def summary_log(msg):
    try:
        with open(SUMMARY_LOG, 'a', encoding='utf-8') as f:
            f.write('%s [serve] %s\n' % (food_common.now_iso(), msg))
    except OSError:
        pass

# v144: ONE re-armable timer for the next moment a workout could become due its summary (lastSetAt + idleMin, or
# a backoff's autoRetryAt). Armed on every push and at server start; a fire re-reads device-logs.json and checks
# again. No polling loop: with nothing coming up, no timer is armed.
_summary_timer = None
_summary_timer_lock = threading.Lock()

def arm_summary_timer(at, now=None, timer=threading.Timer):
    """(Re)arm the timer to fire at `at` (an aware datetime), or cancel it when at is None."""
    global _summary_timer
    with _summary_timer_lock:
        if _summary_timer is not None:
            _summary_timer.cancel(); _summary_timer = None
        if at is None:
            return None
        delay = max(1.0, (at - (now or datetime.now(timezone.utc))).total_seconds() + 1)
        _summary_timer = timer(delay, _summary_timer_fired)
        _summary_timer.daemon = True
        _summary_timer.start()
        return delay

def _summary_timer_fired(trigger='timer'):
    snap = food_common.read_json(DEVICE, retries=1)
    maybe_spawn_summary(snap.get('ls') or {} if isinstance(snap, dict) else {}, trigger=trigger)

def maybe_spawn_summary(ls, now=None, trigger='push', timer=threading.Timer):
    """v144: start workout-summary.py when a workout is due its summary (summary_common.summary_due), else arm the
    timer for the next moment it could be. Off without the "summary" block, with it disabled, with summary.off or
    without the script. -> 'off' | 'spawned' | 'running' | 'not-due:<why>' | 'error'. Never raises: a push never
    fails because of it."""
    try:
        cfg = summary_common.load_summary_cfg(APP_DIR)
        if not cfg or not cfg['enabled'] or os.path.exists(SUMMARY_OFF) or not os.path.exists(SUMMARIZER):
            arm_summary_timer(None); return 'off'
        due, why, next_at = summary_common.summary_due(ls, food_common.read_json(SUMMARY_STATE, retries=0),
                                                       food_common.read_json(FILL_STATE, retries=0), cfg, now,
                                                       summary_common.inbox_view(APP_DIR, ls))   # v175: a lost summary is re-sent
        if not due:
            arm_summary_timer(next_at, now, timer); return 'not-due:' + why
        arm_summary_timer(None)
        if food_common.lock_live(SUMMARY_LOCK):
            return 'running'
        food_common.spawn_detached(APP_DIR, 'workout-summary.py', trigger)
        summary_log('spawned workout-summary.py (%s)' % trigger)
        return 'spawned'
    except summary_common.SummaryConfigError as ex:
        summary_log('ERROR: %s' % ex); return 'error'
    except Exception as ex:
        summary_log('ERROR: summary spawn failed: %r' % ex); return 'error'

def car_log(msg):
    try:
        with open(CAR_LOG, 'a', encoding='utf-8') as f:
            f.write('%s [serve] %s\n' % (food_common.now_iso(), msg))
    except OSError:
        pass

def car_posted_since(t):
    """True when car-log.py posted a row to the budget sheet after epoch second t (car-state.json lastPostAt):
    a cached month summary from before that would show the card without the new fill."""
    st = food_common.read_json(CAR_STATE, retries=0)
    at = food_common.parse_iso(st.get('lastPostAt')) if isinstance(st, dict) else None
    return bool(at and at.timestamp() >= int(t))   # lastPostAt has whole seconds: the same second counts as after

def maybe_spawn_car(ls, trigger='push', popen=None):
    """v150: start car-log.py when the phone's car log has work (car_common.car_work: a read whose photos have
    all landed, or numbers to check and post); a live run gets car.poke instead. Reads are left alone while a
    Claude backoff runs (car-state.json or the meal count's autofill-state.json); posts never wait for it. Off
    without the "car" block, with it disabled, with car.off or without the script.
    -> 'off' | 'none' | 'poked' | 'spawned' | 'error'. Never raises: a push or upload never fails because of it."""
    try:
        cfg = car_common.load_car_cfg(APP_DIR)
        if not cfg or not cfg['enabled'] or os.path.exists(CAR_OFF) or not os.path.exists(CAR_WORKER):
            return 'off'
        st = food_common.read_json(CAR_STATE, retries=0)
        work = car_common.car_work(ls, st, lambda name: os.path.isfile(os.path.join(CAR_DIR, name)))
        reads = work['read']
        if reads and (food_common.claude_backed_off(st) or food_common.claude_backed_off(food_common.read_json(FILL_STATE, retries=0))):
            reads = []
        if not reads and not work['post']:
            return 'none'
        with open(CAR_POKE, 'a'):
            pass
        os.utime(CAR_POKE, None)   # a live run re-scans before it exits
        if food_common.lock_live(CAR_LOCK):
            return 'poked'
        (popen or food_common.spawn_detached)(APP_DIR, 'car-log.py', trigger)
        car_log('spawned car-log.py (%s: %d to read, %d to post)' % (trigger, len(reads), len(work['post'])))
        return 'spawned'
    except car_common.CarConfigError as ex:
        car_log('ERROR: %s' % ex); return 'error'
    except Exception as ex:
        car_log('ERROR: car spawn failed: %r' % ex); return 'error'

def make_server(app_dir=None, port=8000):
    """The app server for app_dir on 127.0.0.1:port. Loopback only, always: Tailscale Serve proxies
    to it, so binding every interface would only expose the unauthenticated app to the LAN."""
    if app_dir is not None:
        set_app_dir(app_dir)
    return ThreadingHTTPServer(('127.0.0.1', port), partial(Handler, directory=APP_DIR))

if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser(description='Serve the training app (loopback only).')
    ap.add_argument('--port', type=int, default=8000)
    ap.add_argument('--dir', default=None, help="app dir to serve (default: this file's folder)")
    a = ap.parse_args()
    srv = make_server(a.dir, a.port)
    _summary_timer_fired('start')   # v144: a workout left idle while the server was down is summarised now (or the timer armed)
    print(f"serving {APP_DIR} on 127.0.0.1:{a.port} (static allowlist + POST /push-logs + /upload)"
          f"{' · private overlay ON' if overlay_active() else ' · demo data'}")
    srv.serve_forever()
