"""The 3D form demos' assets (v200): fetch exactly the clips the program maps, plus the bodies, skin and equipment those
clips name, from the pinned upstream commit, and verify every byte against a SHA-256 pin before it is kept.

    python tools/form3d-fetch.py                 fetch / verify the pack into vendor/form3d/data/ (gitignored)
    python tools/form3d-fetch.py --update-pin    also admit a file the pin does not list yet (a reviewed diff)
    python tools/form3d-fetch.py --check         verify what is on disk; download nothing
    python tools/form3d-fetch.py --sources DIR   download the player's TypeScript sources and three.js into DIR,
                                                 verified, for tools/form3d-vendor.mjs (only when re-vendoring)

Standard library only. The upstream is github.com/<pin.repo> at the full commit SHA in vendor/form3d/pin.json; nothing
is ever taken from a branch or a release tag. What is wanted comes from data, never a list in this file: the program
the app is served (serve.py's overlay rule: private/data/program.js when private/data/ exists) names a catalogue id per
exercise in FORM3D_BY_NAME, and (v203) a custom exercise on the phone's mirror may name one in `form3d`.

Two pins, one format {path: {size, sha256}}: vendor/form3d/pin.json (public) holds the files the demo program needs;
private/form3d-pin.json holds the rest of an owner's subset, so the public repo never lists which exercises the owner
does. A file in neither pin is refused, unless --update-pin is given: then it is admitted only when its bytes equal the
git blob upstream committed at the pinned commit (git's SHA-1 of "blob <size>\\0<bytes>", from the commit's tree), and
the new pin line shows up in `git diff` / the private pin for review. A clip's header also names the SHA-256 of its
body (rigHash); a mismatch is refused.

Output: vendor/form3d/data/{catalog.json, clips/, rigs/, skins/, equipment/} and data/index.json, which tells the app
what is installed: {commit, sex, exercises: {id: {name, muscles, mistakes, frames, fps, files: [[path, bytes], …]}},
shared: [[path, bytes], …], code: [[path, bytes], …]} (paths relative to vendor/form3d/). A file in data/ that the
current wants do not need is removed, so the folder never grows past the mapped subset.
"""
import argparse
import base64
import hashlib
import io
import json
import os
import re
import struct
import sys
import tarfile
import urllib.request

APP_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, APP_DIR)
import food_common  # noqa: E402  (SHARED block reader: the id pattern is one copy, in app/config.js)

VENDOR = os.path.join(APP_DIR, 'vendor', 'form3d')
DATA = os.path.join(VENDOR, 'data')
PIN = os.path.join(VENDOR, 'pin.json')
PRIVATE_PIN = os.path.join(APP_DIR, 'private', 'form3d-pin.json')
UA = {'User-Agent': 'form3d-fetch (stdlib urllib)'}
SEX = 'male'   # the owner's decision 12/29: the male body only (FORM3D.sex in app/config.js says the same; pinned by a test)
SHARED_ASSETS = ['data/catalog.json', 'data/skins/%s.jpg' % SEX]
# the player's sources at the pinned commit (re-vendoring only) and the licence texts that ship with the assets
SOURCES = ['web/src/player/index.ts', 'web/src/player/asset.ts', 'web/src/player/skin.ts', 'web/src/player/paint.ts',
           'LICENSE', 'data/equipment/gym3d-LICENSE.txt', 'package-lock.json']
THREE_FILES = {'package/build/three.core.js': 'three.core.js', 'package/build/three.module.js': 'three.module.js',   # 0.188 ships no minified build
               'package/examples/jsm/controls/OrbitControls.js': 'OrbitControls.js', 'package/LICENSE': 'LICENSE'}


class FetchError(Exception):
    pass


def sha256(b):
    return hashlib.sha256(b).hexdigest()


def git_blob_sha1(b):
    return hashlib.sha1(b'blob %d\0' % len(b) + b).hexdigest()


def read_json(path):
    try:
        with open(path, 'r', encoding='utf-8') as f:
            return json.load(f)
    except FileNotFoundError:
        return None


def write_json(path, obj):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp = path + '.tmp'
    with open(tmp, 'w', encoding='utf-8', newline='\n') as f:
        json.dump(obj, f, indent=1, sort_keys=True, ensure_ascii=False)
        f.write('\n')
    os.replace(tmp, path)


def id_pattern():
    shared = food_common.load_shared(food_common.config_path(APP_DIR))
    pat = (shared or {}).get('FORM3D_ID_PATTERN')
    if not isinstance(pat, str):
        raise FetchError('app/config.js SHARED has no FORM3D_ID_PATTERN')
    return re.compile(pat)


def program_path(app_dir, demo=False):
    """serve.py's overlay rule (inbox.program_path): the private program when private/data/ exists."""
    priv = os.path.join(app_dir, 'private', 'data')
    return os.path.join(app_dir, 'data', 'program.js') if demo or not os.path.isdir(priv) else os.path.join(priv, 'program.js')


def program_map(path):
    """FORM3D_BY_NAME {exerciseName: catalogueId} from a program file ({} when the file leaves the optional global out)."""
    try:
        with open(path, 'r', encoding='utf-8') as f:
            src = f.read()
    except FileNotFoundError:
        return {}
    m = re.search(r'const FORM3D_BY_NAME=\{(.*?)\n?\};', src, re.DOTALL)
    return dict(re.findall(r'"((?:[^"\\]|\\.)+)"\s*:\s*"([^"]*)"', m.group(1))) if m else {}


def custom_map(app_dir):
    """v203: the phone's custom exercises that name a catalogue id (`form3d`), from the mirror (read only)."""
    try:
        with open(os.path.join(app_dir, 'device-logs.json'), 'r', encoding='utf-8') as f:
            dev = json.load(f)
        user = json.loads((dev.get('ls') or {}).get('dj-user-exercises') or '[]')
    except (OSError, ValueError, AttributeError):
        return {}
    return {u['n']: u['form3d'] for u in user if isinstance(u, dict) and isinstance(u.get('n'), str)
            and isinstance(u.get('form3d'), str)} if isinstance(user, list) else {}


class Upstream:
    """raw files at the pinned commit, and (lazily, once) the commit's tree for the git-blob check of a new pin line."""

    def __init__(self, repo, commit, opener=None):
        if not re.fullmatch(r'[0-9a-f]{40}', commit or ''):
            raise FetchError('pin.commit must be a full 40-hex commit SHA, got %r' % commit)
        self.repo, self.commit, self._tree = repo, commit, None
        self.open = opener or (lambda url: urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60).read())

    def raw(self, path):
        return self.open('https://raw.githubusercontent.com/%s/%s/%s' % (self.repo, self.commit, path))

    def tree(self):
        if self._tree is None:
            t = json.loads(self.open('https://api.github.com/repos/%s/git/trees/%s?recursive=1' % (self.repo, self.commit)))
            if t.get('truncated'):
                raise FetchError('the upstream tree listing is truncated; cannot verify new files')
            self._tree = {e['path']: (e['sha'], e.get('size')) for e in t.get('tree', []) if e.get('type') == 'blob'}
        return self._tree

    def blob_ok(self, path, b):
        want = self.tree().get(path)
        return bool(want) and want[0] == git_blob_sha1(b) and want[1] == len(b)


def clip_header(b):
    """The JSON header of a TTF1 clip (docs/FORMAT.md upstream): 'TTF1', uint32 LE payload offset, JSON, payload."""
    if len(b) < 16 or b[:4] != b'TTF1':
        raise FetchError('not a TTF1 clip')
    start = struct.unpack('<I', b[4:8])[0]
    if start < 16 or start % 16 or start >= len(b):
        raise FetchError('damaged TTF1 clip')
    return json.loads(b[8:start].decode('utf-8'))


def clip_needs(header):
    """The upstream paths a clip's header names: its body (rig) and every piece of equipment, each a .json + .bin."""
    names = [header.get('prop'), header.get('stationary')] + [p[0] for p in header.get('pieces') or []] + list(header.get('rigid') or [])
    out = ['data/rigs/%s.json' % header['rig'], 'data/rigs/%s.bin' % header['rig']]
    for n in names:
        if n:
            out += ['data/equipment/%s.json' % n, 'data/equipment/%s.bin' % n]
    return out


class Pack:
    def __init__(self, app_dir=APP_DIR, update_pin=False, check_only=False, upstream=None, log=print):
        self.app_dir, self.update_pin, self.check_only, self.log = app_dir, update_pin, check_only, log
        self.vendor = os.path.join(app_dir, 'vendor', 'form3d')
        self.data = os.path.join(self.vendor, 'data')
        self.pin_path = os.path.join(self.vendor, 'pin.json')
        self.priv_path = os.path.join(app_dir, 'private', 'form3d-pin.json')
        self.pin = read_json(self.pin_path)
        if not isinstance(self.pin, dict) or not isinstance(self.pin.get('files'), dict):
            raise FetchError('%s missing or has no files table' % self.pin_path)
        self.private = os.path.isdir(os.path.join(app_dir, 'private', 'data'))
        self.priv = (read_json(self.priv_path) or {'files': {}}) if self.private else {'files': {}}
        self.up = upstream or Upstream(self.pin['repo'], self.pin['commit'])
        self.admitted = []
        self.demo_paths = set()

    def pinned(self, path):
        return self.pin['files'].get(path) or self.priv['files'].get(path)

    def get(self, path, demo):
        """The bytes of upstream `path`, verified: from disk when its pinned hash matches, else downloaded."""
        local = os.path.join(self.vendor, *path.split('/'))
        want = self.pinned(path)
        if demo:
            self.demo_paths.add(path)
        if want and os.path.isfile(local):
            with open(local, 'rb') as f:
                b = f.read()
            if len(b) == want['size'] and sha256(b) == want['sha256']:
                return b
            if self.check_only:
                raise FetchError('%s on disk does not match its pin' % path)
        if self.check_only:
            raise FetchError('%s is %s' % (path, 'not on disk' if want else 'not pinned'))
        b = self.up.raw(path)
        if want:
            if len(b) != want['size'] or sha256(b) != want['sha256']:
                raise FetchError('%s: downloaded bytes do not match the pin (size %d, sha256 %s)' % (path, len(b), sha256(b)))
        elif not self.update_pin:
            raise FetchError('%s is not pinned: run with --update-pin and review the new pin line' % path)
        elif not self.up.blob_ok(path, b):
            raise FetchError('%s: the bytes are not the git blob upstream committed at %s' % (path, self.up.commit))
        else:
            entry = {'size': len(b), 'sha256': sha256(b)}
            (self.pin if demo or not self.private else self.priv)['files'][path] = entry
            self.admitted.append(path)
        os.makedirs(os.path.dirname(local), exist_ok=True)
        with open(local + '.tmp', 'wb') as f:
            f.write(b)
        os.replace(local + '.tmp', local)
        return b

    def wants(self):
        """{catalogueId: is it needed by the demo program} for every id the served program (and the phone) maps."""
        demo_ids = set(program_map(program_path(self.app_dir, demo=True)).values())
        ids = set(program_map(program_path(self.app_dir)).values()) | set(custom_map(self.app_dir).values())
        return {i: i in demo_ids for i in sorted(ids | demo_ids, key=lambda i: (i not in demo_ids, i))}   # the demo's first

    def run(self):
        rx = id_pattern()
        wants = self.wants()
        bad = [i for i in wants if not rx.fullmatch(i)]
        if bad:
            raise FetchError('ids that are not catalogue ids: %s' % bad)
        catalog = {e['id']: e for e in json.loads(self.get('data/catalog.json', True))}
        self.get('data/skins/%s.jpg' % SEX, True)
        unknown = [i for i in wants if i not in catalog]
        if unknown:
            raise FetchError('not in the catalogue at %s: %s' % (self.up.commit[:12], unknown))
        exercises = {}
        for cid, demo in wants.items():
            clip = 'data/clips/%s-%s.bin' % (cid, SEX)
            b = self.get(clip, demo)
            h = clip_header(b)
            files = [clip] + clip_needs(h)
            got = {p: self.get(p, demo) for p in files[1:]}
            rig_bin = 'data/rigs/%s.bin' % h['rig']
            if h.get('rigHash') and sha256(got[rig_bin]) != h['rigHash']:
                raise FetchError('%s: its body %s does not match the clip\'s rigHash' % (clip, rig_bin))
            e = catalog[cid]
            exercises[cid] = {'name': e['name'], 'muscles': e.get('muscles') or [], 'mistakes': e.get('mistakes') or [],
                              'frames': e.get('frames'), 'fps': e.get('fps'),
                              'files': [[p, len(b if p == clip else got[p])] for p in files]}
        keep = set(SHARED_ASSETS) | {p for x in exercises.values() for p, _ in x['files']}
        self.prune(keep)
        size = lambda p: os.path.getsize(os.path.join(self.vendor, *p.split('/')))
        code = sorted(p for p in self.pin.get('code', {}) if p.endswith('.js'))
        index = {'commit': self.up.commit, 'sex': SEX, 'exercises': exercises,
                 'shared': [[p, size(p)] for p in SHARED_ASSETS if p != 'data/catalog.json'],
                 'code': [[p, self.pin['code'][p]['size']] for p in code]}
        if self.update_pin:   # a file the demo program needs is pinned publicly, even when an owner-only id pinned it first
            for p in sorted(self.demo_paths):
                if p in self.priv['files'] and p not in self.pin['files']:
                    self.pin['files'][p] = self.priv['files'].pop(p)
                    self.admitted.append(p)
        if not self.check_only:
            write_json(os.path.join(self.data, 'index.json'), index)
            if self.admitted:
                write_json(self.pin_path, self.pin)
                if self.private:
                    write_json(self.priv_path, self.priv)
        total = sum(size(p) for p in keep)
        self.log('form3d: %d exercises, %d files, %.1f MB in vendor/form3d/data (commit %s)%s' % (
            len(exercises), len(keep), total / 1e6, self.up.commit[:12],
            '; %d new pin lines (review them)' % len(self.admitted) if self.admitted else ''))
        return index

    def prune(self, keep):
        if self.check_only or not os.path.isdir(self.data):
            return
        for root, _, names in os.walk(self.data):
            for n in names:
                full = os.path.join(root, n)
                rel = os.path.relpath(full, self.vendor).replace(os.sep, '/')
                if rel not in keep and rel != 'data/index.json':
                    os.remove(full)


def fetch_sources(dest, pin, upstream=None, log=print):
    """Re-vendoring: the player's sources and licence texts at the pinned commit (each its upstream git blob) and three.js
    from the npm registry tarball whose sha512 is the one upstream's package-lock.json records at that commit."""
    up = upstream or Upstream(pin['repo'], pin['commit'])
    os.makedirs(dest, exist_ok=True)
    for p in SOURCES:
        b = up.raw(p)
        if not up.blob_ok(p, b):
            raise FetchError('%s is not the git blob at %s' % (p, up.commit))
        out = os.path.join(dest, *p.split('/'))
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, 'wb') as f:
            f.write(b)
    with open(os.path.join(dest, 'package-lock.json'), 'r', encoding='utf-8') as f:
        lock = json.load(f)['packages']['node_modules/three']
    three = pin['three']
    if lock['version'] != three['version'] or lock['integrity'] != three['integrity'] or lock['resolved'] != three['tarball']:
        raise FetchError('pin.three %s does not match upstream package-lock.json (%s)' % (three, lock))
    cached = os.path.join(dest, 'three-%s.tgz' % three['version'])   # kept in the scratch dir; verified on every use
    tgz = open(cached, 'rb').read() if os.path.isfile(cached) else up.open(three['tarball'])
    algo, digest = three['integrity'].split('-', 1)
    if algo != 'sha512' or base64.b64encode(hashlib.sha512(tgz).digest()).decode() != digest:
        raise FetchError('the three.js tarball does not match its sha512 integrity')
    with open(cached, 'wb') as f:
        f.write(tgz)
    os.makedirs(os.path.join(dest, 'three'), exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(tgz), mode='r:gz') as t:   # read named members only; nothing is extracted by path
        for member, name in THREE_FILES.items():
            f = t.extractfile(member)
            if f is None:
                raise FetchError('%s not in the three.js tarball' % member)
            with open(os.path.join(dest, 'three', name), 'wb') as out:
                out.write(f.read())
    log('form3d sources: %d upstream files + three %s in %s' % (len(SOURCES), three['version'], dest))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('--update-pin', action='store_true')
    ap.add_argument('--check', action='store_true')
    ap.add_argument('--sources', metavar='DIR')
    a = ap.parse_args(argv)
    try:
        if a.sources:
            dest = os.path.abspath(a.sources)
            if os.path.splitdrive(dest)[0].lower() == os.path.splitdrive(APP_DIR)[0].lower() and \
                    os.path.commonpath([dest, APP_DIR]) == APP_DIR:
                raise FetchError('--sources must be outside the app folder (a scratch directory)')
            fetch_sources(dest, read_json(PIN))
        else:
            Pack(update_pin=a.update_pin, check_only=a.check).run()
    except (FetchError, OSError, ValueError, KeyError) as e:
        print('form3d-fetch: FAILED: %s' % e, file=sys.stderr)
        return 1
    return 0


if __name__ == '__main__':
    sys.exit(main())
