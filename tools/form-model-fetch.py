#!/usr/bin/env python3
"""DJ Training - v204: download the form check's pose model once, pinned.

  python tools/form-model-fetch.py            download it (when missing or wrong) and check it
  python tools/form-model-fetch.py --check    check the file on disk against the pin; no network

The pin is tools/form-model-pin.json (committed): the model's URL, SHA-256 and size. The URL must be Google's official
MediaPipe model storage (OFFICIAL_PREFIX); any other is refused before a byte is fetched. The download lands in a temp
file next to the target and replaces it only when its size and SHA-256 equal the pin, so a bad or partial download never
becomes the model. The target folder (models/) is gitignored. Standard library only.

Exit status: 0 the model is in place and matches; 1 it does not (or the download failed); 2 the pin is malformed.
"""
import hashlib
import json
import os
import sys
import tempfile
import urllib.request

APP_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
PIN = os.path.join(APP_DIR, 'tools', 'form-model-pin.json')
OFFICIAL_PREFIX = 'https://storage.googleapis.com/mediapipe-models/'
MAX_BYTES = 64 * 1024 * 1024
TIMEOUT_S = 120


class PinError(ValueError):
    pass


def load_pin(path=PIN):
    try:
        with open(path, 'r', encoding='utf-8') as f:
            pin = json.load(f)
    except (OSError, ValueError) as ex:
        raise PinError('%s could not be read: %s' % (path, ex))
    if not (isinstance(pin, dict) and isinstance(pin.get('url'), str) and pin['url'].startswith(OFFICIAL_PREFIX)
            and '..' not in pin['url'] and pin['url'].endswith('.task')):
        raise PinError('the pin url must be a .task file under %s' % OFFICIAL_PREFIX)
    if not (isinstance(pin.get('sha256'), str) and len(pin['sha256']) == 64 and all(c in '0123456789abcdef' for c in pin['sha256'])):
        raise PinError('the pin sha256 must be 64 lower-case hex digits')
    if not (isinstance(pin.get('bytes'), int) and 0 < pin['bytes'] <= MAX_BYTES):
        raise PinError('the pin bytes must be the file size (at most %d)' % MAX_BYTES)
    f = pin.get('file')
    if not (isinstance(f, str) and f.startswith('models/') and f.count('/') == 1 and f.endswith('.task') and '..' not in f):
        raise PinError('the pin file must be models/<name>.task')
    return pin


def target(pin, app_dir=APP_DIR):
    return os.path.join(app_dir, *pin['file'].split('/'))


def file_ok(path, pin):
    """True when the file exists with exactly the pinned size and SHA-256."""
    try:
        if os.path.getsize(path) != pin['bytes']:
            return False
        h = hashlib.sha256()
        with open(path, 'rb') as f:
            for chunk in iter(lambda: f.read(1 << 20), b''):
                h.update(chunk)
        return h.hexdigest() == pin['sha256']
    except OSError:
        return False


def download(url):
    """The model's bytes from the official URL (the one network seam; tests replace it)."""
    req = urllib.request.Request(url, headers={'User-Agent': 'form-model-fetch'})
    with urllib.request.urlopen(req, timeout=TIMEOUT_S) as r:
        data = r.read(MAX_BYTES + 1)
    if len(data) > MAX_BYTES:
        raise OSError('the download is larger than %d bytes' % MAX_BYTES)
    return data


def fetch(pin, app_dir=APP_DIR, get=None, out=print):
    dest = target(pin, app_dir)
    if file_ok(dest, pin):
        out('the pose model is in place and matches its pin: %s' % pin['file'])
        return 0
    if not pin['url'].startswith(OFFICIAL_PREFIX):
        out('refused: %s is not Google\'s official MediaPipe model storage' % pin['url']); return 1
    try:
        data = (get or download)(pin['url'])
    except Exception as ex:   # noqa: BLE001 - report any network failure, keep the old file
        out('download failed: %s' % ex); return 1
    got = hashlib.sha256(data).hexdigest()
    if len(data) != pin['bytes'] or got != pin['sha256']:
        out('refused: the download (%d bytes, sha256 %s) does not match the pin (%d bytes, %s); nothing written'
            % (len(data), got, pin['bytes'], pin['sha256'])); return 1
    os.makedirs(os.path.dirname(dest), exist_ok=True)
    fd, tmp = tempfile.mkstemp(dir=os.path.dirname(dest), prefix='.model-', suffix='.tmp')
    with os.fdopen(fd, 'wb') as f:
        f.write(data)
        f.flush(); os.fsync(f.fileno())
    os.replace(tmp, dest)
    out('downloaded %s (%d bytes, sha256 matches the pin)' % (pin['file'], len(data)))
    return 0


def main(argv=None, app_dir=APP_DIR, get=None, out=print):
    argv = sys.argv[1:] if argv is None else argv
    try:
        pin = load_pin(os.path.join(app_dir, 'tools', 'form-model-pin.json'))
    except PinError as ex:
        out('pin error: %s' % ex); return 2
    if '--check' in argv:
        ok = file_ok(target(pin, app_dir), pin)
        out('the pose model %s its pin: %s' % ('matches' if ok else 'is missing or does NOT match', pin['file']))
        return 0 if ok else 1
    return fetch(pin, app_dir, get, out)


if __name__ == '__main__':
    sys.exit(main())
