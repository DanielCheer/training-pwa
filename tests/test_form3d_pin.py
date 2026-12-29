"""v200: the 3D form demos are vendored code + fetched assets, both pinned. The vendored files (the converted player,
three.js, the licence texts) are exactly what vendor/form3d/pin.json `code` says (a hand edit fails here: change
tools/form3d-vendor.mjs and re-run it); the licences that must ship with the files are there and name their holders,
and Home's credits name the same; the asset pack is never committed. tools/form3d-fetch.py keeps every byte it writes
equal to a pin and refuses anything else (a fake upstream, a tmp app dir)."""
import hashlib
import importlib.util
import json
import re
import shutil
import struct
import subprocess

import pytest

from conftest import REPO, assert_tmp

VENDOR = REPO / 'vendor' / 'form3d'
PIN = json.loads((VENDOR / 'pin.json').read_text(encoding='utf-8'))
HOLDERS = {'LICENSE-talktofit.txt': 'Mustafa Cihat Aykaş', 'LICENSE-gym3d.txt': 'devteamdrew', 'LICENSE-three.txt': 'three.js authors'}


def load_fetch():
    spec = importlib.util.spec_from_file_location('form3d_fetch_under_test', REPO / 'tools' / 'form3d-fetch.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


F = load_fetch()


def sha(b):
    return hashlib.sha256(b).hexdigest()


def vendored_files():
    return sorted(p.relative_to(VENDOR).as_posix() for p in VENDOR.rglob('*')
                  if p.is_file() and p.name not in ('pin.json', 'README.md') and 'data' not in p.relative_to(VENDOR).parts)


def test_the_pin_names_a_full_commit_and_three_from_upstreams_lock():
    assert PIN['repo'] == 'cihataykas/talktofit-3d-exercises'
    assert re.fullmatch(r'[0-9a-f]{40}', PIN['commit'])
    t = PIN['three']
    assert t['version'] == '0.188.0' and t['tarball'].endswith('/three-%s.tgz' % t['version']) and t['integrity'].startswith('sha512-')


def test_every_vendored_file_is_pinned_and_matches():
    files = vendored_files()
    assert files == sorted(PIN['code']), 'vendored files vs pin.code: %s' % sorted(set(files) ^ set(PIN['code']))
    for rel in files:
        b = (VENDOR / rel).read_bytes()
        assert (len(b), sha(b)) == (PIN['code'][rel]['size'], PIN['code'][rel]['sha256']), rel + ' differs from pin.json (re-run tools/form3d-vendor.mjs)'


def test_the_player_files_name_the_pinned_commit_and_import_only_relative_paths():
    for p in sorted((VENDOR / 'player').glob('*.js')):
        src = p.read_text(encoding='utf-8')
        assert src.startswith('/* Vendored from github.com/%s @ %s, web/src/player/%s.ts.' % (PIN['repo'], PIN['commit'], p.stem)), p.name
        specs = re.findall(r"^(?:import|export|\})[^\n]*?from\s*'([^']+)'", src, re.M)
        assert all(s.startswith(('./', '../')) and s.endswith('.js') for s in specs), (p.name, specs)
        assert "from 'three" not in src and 'from "three' not in src, p.name
    assert re.findall(r"^import [^\n]*from '([^']+)'", (VENDOR / 'player' / 'index.js').read_text(encoding='utf-8'), re.M)[:2] == [
        '../three/three.module.js', '../three/OrbitControls.js']
    orbit = (VENDOR / 'three' / 'OrbitControls.js').read_text(encoding='utf-8')
    assert "} from './three.module.js';" in orbit and not re.search(r"^\} from 'three'", orbit, re.M)


@pytest.mark.parametrize('name,holder', sorted(HOLDERS.items()))
def test_the_licences_that_must_ship_are_there_and_name_their_holders(name, holder):
    text = (VENDOR / name).read_text(encoding='utf-8')
    assert 'MIT License' in text and 'Permission is hereby granted' in text and holder in text, name


def test_homes_credits_name_the_same_files_and_holders():
    cfg = (REPO / 'app' / 'config.js').read_text(encoding='utf-8')
    credits = re.findall(r"holder:'([^']+)',year:'[^']+',licence:'MIT',file:'([^']+)'", cfg)
    assert sorted((f, h) for h, f in credits) == sorted(HOLDERS.items())
    assert "base:'vendor/form3d/',sex:'%s'" % F.SEX in cfg, 'FORM3D.sex in app/config.js and SEX in tools/form3d-fetch.py agree'


def test_the_asset_pack_is_never_committed():
    for rel in ('vendor/form3d/data/clips/x-male.bin', 'vendor/form3d/data/index.json', 'vendor/form3d/data/catalog.json'):
        assert subprocess.run(['git', 'check-ignore', '-q', rel], cwd=REPO).returncode == 0, rel + ' is not gitignored'
    tracked = subprocess.run(['git', 'ls-files', 'vendor/form3d/data'], cwd=REPO, capture_output=True, text=True).stdout
    assert tracked.strip() == ''


def test_pinned_asset_lines_have_the_shape_of_a_pin():
    for path, e in PIN['files'].items():
        assert re.fullmatch(r'data/(catalog\.json|skins/[a-z]+\.jpg|clips/[a-z0-9-]+-[a-z]+\.bin|rigs/[A-Za-z0-9_-]+\.(json|bin)|equipment/[A-Za-z0-9_.-]+\.(json|bin))', path), path
        assert isinstance(e['size'], int) and e['size'] > 0 and re.fullmatch(r'[0-9a-f]{64}', e['sha256']), path


# ---------- tools/form3d-fetch.py against a fake upstream ----------

def clip(rig, rig_bin, prop=None):
    h = {'rig': rig, 'rigHash': sha(rig_bin), 'fps': 30, 'camera': {}}
    if prop:
        h['prop'] = prop
    js = json.dumps(h).encode()
    start = (8 + len(js) + 15) // 16 * 16
    return b'TTF1' + struct.pack('<I', start) + js.ljust(start - 8, b' ') + b'\0' * 32


class FakeUpstream(F.Upstream):
    def __init__(self, files, commit='a' * 40):
        super().__init__('o/r', commit, opener=self._get)
        self.files, self.calls = dict(files), []

    def _get(self, url):
        self.calls.append(url)
        if '/git/trees/' in url:
            return json.dumps({'truncated': False, 'tree': [{'path': p, 'type': 'blob', 'sha': F.git_blob_sha1(b), 'size': len(b)}
                                                            for p, b in self.files.items()]}).encode()
        path = url.split('/' + self.commit + '/', 1)[1]
        if path not in self.files:
            raise OSError('404 ' + path)
        return self.served.get(path, self.files[path]) if hasattr(self, 'served') else self.files[path]


RIG = b'rig-bytes'
UPSTREAM = {
    'data/catalog.json': json.dumps([{'id': 'demo-lift', 'name': 'Demo Lift', 'muscles': [{'name': 'Chest', 'share': 1}],
                                      'mistakes': [{'id': 'flare', 'label': 'Elbows flare out', 'region': 'elbows'}], 'frames': 90, 'fps': 30},
                                     {'id': 'owner-lift', 'name': 'Owner Lift', 'muscles': [], 'mistakes': [], 'frames': 60, 'fps': 30}]).encode(),
    'data/skins/male.jpg': b'\xff\xd8skin',
    'data/clips/demo-lift-male.bin': clip('body-grip-male', RIG, prop='bar'),
    'data/clips/owner-lift-male.bin': clip('body-grip-male', RIG),
    'data/rigs/body-grip-male.json': b'{"layout":{}}', 'data/rigs/body-grip-male.bin': RIG,
    'data/equipment/bar.json': b'{"colors":[]}', 'data/equipment/bar.bin': b'bar',
}


@pytest.fixture
def app(tmp_path):
    root = assert_tmp(tmp_path)
    (root / 'app').mkdir()
    shutil.copy(REPO / 'app' / 'config.js', root / 'app' / 'config.js')
    (root / 'data').mkdir()
    (root / 'data' / 'program.js').write_text('const FORM3D_BY_NAME={\n "Demo Bench":"demo-lift"\n};\n', encoding='utf-8')
    (root / 'vendor' / 'form3d').mkdir(parents=True)
    (root / 'vendor' / 'form3d' / 'pin.json').write_text(json.dumps({'repo': 'o/r', 'commit': 'a' * 40, 'code': {}, 'files': {}}), encoding='utf-8')
    return root


def pack(app, up, **kw):
    return F.Pack(app_dir=str(app), upstream=up, log=lambda *_: None, **kw)


def test_an_unpinned_file_is_refused_without_update_pin(app):
    with pytest.raises(F.FetchError, match='not pinned'):
        pack(app, FakeUpstream(UPSTREAM)).run()


def test_update_pin_admits_only_upstreams_git_blob_and_the_demo_pin_stays_public(app):
    (app / 'private' / 'data').mkdir(parents=True)
    (app / 'private' / 'data' / 'program.js').write_text('const FORM3D_BY_NAME={\n "Mine":"owner-lift"\n};\n', encoding='utf-8')
    index = pack(app, FakeUpstream(UPSTREAM), update_pin=True).run()
    pub = json.loads((app / 'vendor' / 'form3d' / 'pin.json').read_text(encoding='utf-8'))['files']
    priv = json.loads((app / 'private' / 'form3d-pin.json').read_text(encoding='utf-8'))['files']
    assert 'data/clips/demo-lift-male.bin' in pub and 'data/equipment/bar.bin' in pub and 'data/catalog.json' in pub
    assert 'data/clips/owner-lift-male.bin' in priv and 'data/clips/owner-lift-male.bin' not in pub, 'the owner\'s ids never reach the public pin'
    assert sorted(index['exercises']) == ['demo-lift', 'owner-lift']
    ex = index['exercises']['demo-lift']
    assert ex['mistakes'][0]['label'] == 'Elbows flare out' and ex['files'][0] == ['data/clips/demo-lift-male.bin', len(UPSTREAM['data/clips/demo-lift-male.bin'])]
    assert [p for p, _ in ex['files']] == ['data/clips/demo-lift-male.bin', 'data/rigs/body-grip-male.json', 'data/rigs/body-grip-male.bin',
                                         'data/equipment/bar.json', 'data/equipment/bar.bin']
    assert index['shared'] == [['data/skins/male.jpg', len(UPSTREAM['data/skins/male.jpg'])]]
    on_disk = json.loads((app / 'vendor' / 'form3d' / 'data' / 'index.json').read_text(encoding='utf-8'))
    assert on_disk == index
    # a second run downloads nothing: every file on disk matches its pin
    up = FakeUpstream(UPSTREAM)
    pack(app, up).run()
    assert up.calls == []


def test_a_file_the_demo_needs_is_pinned_publicly_even_if_an_owner_id_pinned_it_first(app):
    (app / 'private' / 'data').mkdir(parents=True)
    (app / 'private' / 'data' / 'program.js').write_text('const FORM3D_BY_NAME={\n "Mine":"owner-lift"\n};\n', encoding='utf-8')
    (app / 'data' / 'program.js').write_text('const FORM3D_BY_NAME={};\n', encoding='utf-8')
    pack(app, FakeUpstream(UPSTREAM), update_pin=True).run()      # the owner's id pins the shared body privately
    (app / 'data' / 'program.js').write_text('const FORM3D_BY_NAME={\n "Demo Bench":"demo-lift"\n};\n', encoding='utf-8')
    pack(app, FakeUpstream(UPSTREAM), update_pin=True).run()
    pub = json.loads((app / 'vendor' / 'form3d' / 'pin.json').read_text(encoding='utf-8'))['files']
    priv = json.loads((app / 'private' / 'form3d-pin.json').read_text(encoding='utf-8'))['files']
    assert 'data/rigs/body-grip-male.bin' in pub and 'data/rigs/body-grip-male.bin' not in priv, 'a clone without private/ can fetch the demo'
    assert 'data/clips/owner-lift-male.bin' in priv and 'data/clips/owner-lift-male.bin' not in pub


def test_a_custom_exercises_3d_demo_is_fetched_from_the_mirror_and_pinned_privately(app):
    """v203: the phone's custom exercises name their own demo (`form3d`); the tool reads the mirror (never writes it) and
    fetches those ids too, pinned like any owner line (private when there is an overlay)."""
    (app / 'private' / 'data').mkdir(parents=True)
    (app / 'private' / 'data' / 'program.js').write_text('const FORM3D_BY_NAME={};\n', encoding='utf-8')
    mirror = {'v': 3, 'ls': {'dj-user-exercises': json.dumps([{'n': 'Cable Curl', 'ld': 'cable', 'region': 'bi', 'form3d': 'owner-lift', 'at': 'x'},
                                                             {'n': 'No Demo', 'ld': 'bw', 'region': 'core', 'at': 'x'}])}}
    (app / 'device-logs.json').write_text(json.dumps(mirror), encoding='utf-8')
    before = (app / 'device-logs.json').read_bytes()
    index = pack(app, FakeUpstream(UPSTREAM), update_pin=True).run()
    assert sorted(index['exercises']) == ['demo-lift', 'owner-lift']
    priv = json.loads((app / 'private' / 'form3d-pin.json').read_text(encoding='utf-8'))['files']
    assert 'data/clips/owner-lift-male.bin' in priv
    assert (app / 'device-logs.json').read_bytes() == before, 'the mirror is read only'


def test_a_tampered_download_is_refused_and_never_written(app):
    up = FakeUpstream(UPSTREAM)
    up.served = {'data/clips/demo-lift-male.bin': UPSTREAM['data/clips/demo-lift-male.bin'] + b'x'}
    with pytest.raises(F.FetchError, match='not the git blob'):
        pack(app, up, update_pin=True).run()
    assert not (app / 'vendor' / 'form3d' / 'data' / 'clips' / 'demo-lift-male.bin').exists()
    pack(app, FakeUpstream(UPSTREAM), update_pin=True).run()   # now pinned
    (app / 'vendor' / 'form3d' / 'data' / 'clips' / 'demo-lift-male.bin').write_bytes(b'changed on disk')
    with pytest.raises(F.FetchError, match='do not match the pin'):
        pack(app, up).run()


def test_check_verifies_the_disk_and_downloads_nothing(app):
    pack(app, FakeUpstream(UPSTREAM), update_pin=True).run()
    up = FakeUpstream(UPSTREAM)
    pack(app, up, check_only=True).run()
    assert up.calls == []
    (app / 'vendor' / 'form3d' / 'data' / 'rigs' / 'body-grip-male.bin').write_bytes(b'x')
    with pytest.raises(F.FetchError, match='does not match its pin'):
        pack(app, up, check_only=True).run()


def test_a_clip_whose_body_is_not_its_righash_is_refused(app):
    files = dict(UPSTREAM)
    files['data/rigs/body-grip-male.bin'] = b'another body'
    with pytest.raises(F.FetchError, match='rigHash'):
        pack(app, FakeUpstream(files), update_pin=True).run()


def test_ids_come_from_data_and_must_be_catalogue_ids(app):
    (app / 'data' / 'program.js').write_text('const FORM3D_BY_NAME={\n "X":"Not An Id"\n};\n', encoding='utf-8')
    with pytest.raises(F.FetchError, match='not catalogue ids'):
        pack(app, FakeUpstream(UPSTREAM), update_pin=True).run()
    (app / 'data' / 'program.js').write_text('const FORM3D_BY_NAME={\n "X":"no-such-lift"\n};\n', encoding='utf-8')
    with pytest.raises(F.FetchError, match='not in the catalogue'):
        pack(app, FakeUpstream(UPSTREAM), update_pin=True).run()


def test_files_no_longer_wanted_are_removed(app):
    pack(app, FakeUpstream(UPSTREAM), update_pin=True).run()
    stray = app / 'vendor' / 'form3d' / 'data' / 'clips' / 'old-male.bin'
    stray.write_bytes(b'old')
    (app / 'data' / 'program.js').write_text('const FORM3D_BY_NAME={};\n', encoding='utf-8')
    index = pack(app, FakeUpstream(UPSTREAM)).run()
    assert index['exercises'] == {} and not stray.exists()
    assert not (app / 'vendor' / 'form3d' / 'data' / 'clips' / 'demo-lift-male.bin').exists()
    assert (app / 'vendor' / 'form3d' / 'data' / 'catalog.json').exists()


def test_a_branch_or_tag_is_never_a_pin():
    with pytest.raises(F.FetchError, match='full 40-hex'):
        F.Upstream('o/r', 'main')
