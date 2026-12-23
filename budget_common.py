"""Budget sheet web app client (v128 Money tab; v149 the Car card; v150 gas fills and odometer readings).

The budget Google Sheet stays the source of truth; budget-apps-script.gs runs inside it as a web app.
private/budget.json = {"url": "https://script.google.com/macros/s/.../exec", "key": "..."} - gitignored,
never sent to the phone, never logged. No file = the Money feature is off on this install.

Every failure is an error result, never data: a timeout, a non-JSON reply (Google answers an expired or
mis-set deployment with an HTML sign-in page), or {ok:false} from the script all come back as
(None, 'why')."""
import json
import os
import urllib.error
import urllib.parse
import urllib.request

TIMEOUT_S = 15
CONFIG_NAME = 'budget.json'


class ConfigError(ValueError):
    """private/budget.json exists but is unusable. Callers fail loud (serve.py answers 500 config-error)."""


def load_config(app_dir):
    """The web app config, or None when the feature isn't set up. A malformed file raises ConfigError.
    The URL must be https (plain http only to loopback, for tests)."""
    path = os.path.join(app_dir, 'private', CONFIG_NAME)
    try:
        with open(path, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
    except FileNotFoundError:
        return None
    except ValueError as e:
        raise ConfigError('%s is not valid JSON: %s' % (CONFIG_NAME, e))
    url, key = (cfg.get('url'), cfg.get('key')) if isinstance(cfg, dict) else (None, None)
    url_ok = isinstance(url, str) and (url.startswith('https://') or url.startswith('http://127.0.0.1:'))
    if not (url_ok and isinstance(key, str) and len(key) >= 16):
        raise ConfigError('%s needs {"url": "https://...", "key": "<16+ chars>"}' % CONFIG_NAME)
    return {'url': url, 'key': key}


def _call(req):
    try:
        with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:
            body = r.read()
    except urllib.error.HTTPError as e:
        return None, 'http-%d' % e.code
    except (urllib.error.URLError, OSError) as e:
        return None, 'unreachable: %s' % getattr(e, 'reason', e)
    try:
        obj = json.loads(body.decode('utf-8'))
    except (ValueError, UnicodeDecodeError):
        return None, 'not-json (is the web app deployed with access "Anyone"?)'
    if not isinstance(obj, dict) or obj.get('ok') is not True:
        return None, 'sheet: %s' % (obj.get('error') if isinstance(obj, dict) else 'bad reply')
    return obj, None


def fetch_summary(cfg, month):
    """(summary dict, None) or (None, why). month = 'YYYY-MM'."""
    q = urllib.parse.urlencode({'key': cfg['key'], 'month': month})
    return _call(urllib.request.Request(cfg['url'] + '?' + q, headers={'Accept': 'application/json'}))


def post_rows(cfg, rows, dry_run=False):
    """Append rows through the web app (deduped there by Id). (reply, None) or (None, why).
    dry_run: the script plans every row and replies with what it would write, writing nothing (v149)."""
    body = {'key': cfg['key'], 'rows': rows}
    if dry_run:
        body['dryRun'] = True
    data = json.dumps(body).encode('utf-8')
    return _call(urllib.request.Request(cfg['url'], data=data, method='POST',
                                        headers={'Content-Type': 'application/json'}))
