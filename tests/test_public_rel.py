"""serve.py's GET allowlist (public_rel) and the private data overlay. The allowlist is what keeps
device-logs.json (it embeds the Sheet credential), logs, sources and private/ off the network; the
overlay is all-or-nothing, so a real install can never be handed a demo data file."""
import http.client
import threading

import pytest

from conftest import assert_tmp

import serve

ALLOWED = ['/', '/index.html', '/?v=1', '/index.html#x', '/sw.js', '/manifest.json', '/styles.css',
           '/shared-log.json', '/autofill-state.json', '/draft-state.json', '/summary-state.json', '/upload',
           '/car-state.json', '/money.json', '/statements.json',
           '/app/main.js', '/data/profile.js', '/icons/icon-192.png',
           '/food-photos/2026-10-26-f-1.jpg', '/videos/clip.mp4', '/videos/my%20clip.mp4']

REFUSED = [
    '/server-synced.json',   # v185: the retired Sheet sync's channel
    # the device-logs mirror, however it is spelled
    '/device-logs.json', '/./device-logs.json', '/a/../device-logs.json', '/app/../device-logs.json',
    '/%64evice-logs.json', '/device%2Dlogs.json', '/device-logs.json%00', '/app\\..\\device-logs.json',
    '/..\\device-logs.json', '/app%5C..%5Cdevice-logs.json', '//device-logs.json/../device-logs.json',
    '/device-logs.prev.json',
    # dotfiles and dot-dirs
    '/.git/config', '/.gitignore', '/app/.secret.js', '/food-photos/.up-123.tmp', '/videos/.up-1.tmp',
    # folder listings
    '/app/', '/app', '/data/', '/icons/', '/food-photos/', '/videos/', '/private/', '/harness/',
    # sources and logs
    '/serve.py', '/food_common.py', '/local_model.py', '/statements_common.py', '/draft-food.py', '/autofill-food.py', '/server-keeper.py',
    '/serve-access.log', '/draft.log', '/server-keeper.log', '/autofill.lock',
    '/workout-summary.py', '/summary_common.py', '/summary.log', '/summary.lock',
    '/car-log.py', '/car_common.py', '/car.log', '/car.lock', '/car.poke', '/car.off',
    '/private/car-photos/car-c-1-abc-0.jpg', '/car-photos/car-c-1-abc-0.jpg', '/private/car-photos/',
    # nested paths and the private overlay itself
    '/app/sub/x.js', '/food-photos/a/b.jpg', '/private/data/profile.js', '/private/server.json',
    '/harness/harness.js', '/tests/conftest.py', '/README.md', '/../index.html/../device-logs.json',
]


@pytest.mark.parametrize('path', ALLOWED)
def test_allowlisted_paths_are_servable(path):
    assert serve.public_rel(path) is not None, path


@pytest.mark.parametrize('path', REFUSED)
def test_everything_else_is_refused(path):
    assert serve.public_rel(path) is None, path


def test_normalised_paths_resolve_to_the_file_they_name():
    assert serve.public_rel('/app/./main.js') == 'app/main.js'
    assert serve.public_rel('/x/../index.html') == 'index.html'
    assert serve.public_rel('/') == ''


# ---------- served over HTTP: 404s and the all-or-nothing overlay ----------

def serve_dir(app_dir):
    srv = serve.make_server(str(assert_tmp(app_dir)), 0)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def get(srv, path):
    c = http.client.HTTPConnection('127.0.0.1', srv.server_address[1], timeout=5)
    c.request('GET', path)
    r = c.getresponse()
    body = r.read()
    c.close()
    return r.status, body


@pytest.fixture
def app(tmp_path):
    for rel, text in {'index.html': '<title>app</title>', 'device-logs.json': '{"secret": 1}', 'serve-access.log': 'log',
                      'data/profile.js': 'const DEMO=1;', 'data/seed.js': 'const SEED={};', 'manifest.json': '{"name":"demo"}',
                      'app/main.js': '/* main */', 'icons/icon-192.png': 'png'}.items():
        f = tmp_path / rel
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(text, encoding='utf-8')
    return tmp_path


def test_refused_paths_are_404_over_http(app):
    srv = serve_dir(app)
    try:
        for path in ['/device-logs.json', '/./device-logs.json', '/a/../device-logs.json', '/%64evice-logs.json',
                     '/serve-access.log', '/app/', '/serve.py']:
            status, body = get(srv, path)
            assert status == 404 and b'secret' not in body, path
        assert get(srv, '/app/main.js') == (200, b'/* main */')
    finally:
        srv.shutdown(); srv.server_close()


def test_no_overlay_serves_the_demo_data(app):
    srv = serve_dir(app)
    try:
        assert get(srv, '/data/profile.js') == (200, b'const DEMO=1;')
        assert get(srv, '/manifest.json') == (200, b'{"name":"demo"}')
    finally:
        srv.shutdown(); srv.server_close()


def test_overlay_is_all_or_nothing(app):
    (app / 'private' / 'data').mkdir(parents=True)
    (app / 'private' / 'data' / 'profile.js').write_text('const REAL=1;', encoding='utf-8')
    srv = serve_dir(app)
    try:
        assert get(srv, '/data/profile.js') == (200, b'const REAL=1;')
        # present in the demo, missing from the overlay -> 404, never the demo copy
        assert get(srv, '/data/seed.js')[0] == 404
        assert get(srv, '/manifest.json')[0] == 404
        # the overlay folder itself is never reachable directly
        assert get(srv, '/private/data/profile.js')[0] == 404
        # engine files are not overlayable
        assert get(srv, '/app/main.js') == (200, b'/* main */')
    finally:
        srv.shutdown(); srv.server_close()


def test_overlay_never_answers_304_for_the_other_copy(app):
    """An If-Modified-Since from a demo-era fetch must not confirm a cached copy of the other file."""
    (app / 'private' / 'data').mkdir(parents=True)
    (app / 'private' / 'data' / 'profile.js').write_text('const REAL=1;', encoding='utf-8')
    srv = serve_dir(app)
    try:
        c = http.client.HTTPConnection('127.0.0.1', srv.server_address[1], timeout=5)
        c.request('GET', '/data/profile.js', headers={'If-Modified-Since': 'Fri, 01 Jan 2100 00:00:00 GMT'})
        r = c.getresponse()
        assert r.status == 200 and r.read() == b'const REAL=1;'
        c.close()
    finally:
        srv.shutdown(); srv.server_close()


# ---------- v178: one parse per request; nosniff; a live folder never serves a page ----------

def get_full(srv, path, host=None):
    c = http.client.HTTPConnection('127.0.0.1', srv.server_address[1], timeout=5)
    c.putrequest('GET', path, skip_host=host is not None)
    if host is not None and host != '':
        c.putheader('Host', host)
    c.endheaders()
    r = c.getresponse()
    body = r.read()
    c.close()
    return r.status, r.headers, body   # case-insensitive (the stock handler sends "Content-type")


@pytest.mark.parametrize('path', ['/videos/a.html', '/%76ideos/a.html', '//videos/a.html', '/./videos/a.html',
                                  '/food-photos/a.html', '/%66ood-photos/a.html', '//food-photos/a.html'])
def test_a_page_in_a_live_folder_is_never_served_as_html(app, path):
    """Before v178 the routes read the raw path: /%76ideos/a.html passed the allowlist as videos/a.html, skipped the
    video route and the stock handler served it as text/html (an uploaded page would run on the app's origin)."""
    for d in ('videos', 'food-photos'):
        (app / d).mkdir(exist_ok=True)
        (app / d / 'a.html').write_text('<script>alert(1)</script>', encoding='utf-8')
    srv = serve_dir(app)
    try:
        status, h, _ = get_full(srv, path)
        assert status == 200 and h['Content-Type'] == 'application/octet-stream' and h['X-Content-Type-Options'] == 'nosniff', (path, h)
    finally:
        srv.shutdown(); srv.server_close()


def test_live_folders_serve_their_own_types_and_every_answer_says_nosniff(app):
    (app / 'videos').mkdir()
    (app / 'videos' / 'clip.MOV').write_bytes(b'0123456789')
    (app / 'food-photos').mkdir()
    (app / 'food-photos' / '2026-10-26-f-1.jpg').write_bytes(b'\xff\xd8jpg')
    srv = serve_dir(app)
    try:
        assert get_full(srv, '/videos/clip.MOV')[1]['Content-Type'] == 'video/quicktime'
        assert get_full(srv, '/food-photos/2026-10-26-f-1.jpg')[1]['Content-Type'] == 'image/jpeg'
        for path in ('/', '/app/main.js', '/device-logs.json'):
            assert get_full(srv, path)[1].get('X-Content-Type-Options') == 'nosniff', path
        # the cache rules read the parsed path too: an encoded spelling of the shell is still revalidated
        assert get_full(srv, '/%61pp/main.js')[1].get('Cache-Control') == 'no-cache, must-revalidate'
    finally:
        srv.shutdown(); srv.server_close()


@pytest.mark.parametrize('host,want', [('127.0.0.1:8000', 200), ('localhost', 200), ('[::1]:8000', 200),
                                       ('evil.example', 421), ('evil.example:8000', 421), ('127.0.0.1.evil.example', 421),
                                       ('', 421)])
def test_a_foreign_host_is_421(app, host, want):
    """DNS rebinding: a page on another site whose name resolves to this PC sends its own Host. Only loopback and the
    allowed origins' hosts are answered."""
    srv = serve_dir(app)
    try:
        assert get_full(srv, '/index.html', host=host)[0] == want, host
    finally:
        srv.shutdown(); srv.server_close()


def test_the_phones_host_from_server_json_passes(app):
    (app / 'private').mkdir()
    (app / 'private' / 'server.json').write_text('{"allowedOrigins": ["https://phone.example:8444"]}', encoding='utf-8')
    srv = serve_dir(app)
    try:
        assert get_full(srv, '/index.html', host='phone.example:8444')[0] == 200, 'as Tailscale Serve passes it'
        assert get_full(srv, '/index.html', host='PHONE.example')[0] == 200, 'by name, any case, any port'
        assert get_full(srv, '/index.html', host='other.example')[0] == 421
        assert "421 for Host 'other.example'" in (app / 'serve-error.log').read_text(encoding='utf-8'), 'a refusal says which name'
    finally:
        srv.shutdown(); srv.server_close()


def test_host_name_parses_every_spelling():
    assert serve.host_name('a.b:1') == 'a.b' and serve.host_name('[::1]:80') == '::1' and serve.host_name('A.B') == 'a.b'
    assert serve.host_name(None) is None and serve.host_name('') is None and serve.host_name('a b') is None
    assert serve.host_name('a:b:c') is None and serve.host_name('[zz]') is None


# ---------- v200: the 3D form demos' tree (vendor/form3d/) ----------

FORM3D_OK = ['/vendor/form3d/data/clips/x-male.bin', '/vendor/form3d/data/index.json', '/vendor/form3d/player/index.js',
             '/vendor/form3d/three/three.module.js', '/vendor/form3d/LICENSE-gym3d.txt', '/vendor/form3d/data/skins/male.jpg',
             '/vendor/form3d/data/rigs/body-grip-male.json', '/vendor/form3d/data/equipment/gym-bench_flat.bin',
             '/vendor/%66orm3d/player/index.js']
FORM3D_REFUSED = ['/vendor/form3d/../../device-logs.json', '/vendor/form3d/data/../../../serve.py',
                  '/vendor/form3d/data/clips/../../../../device-logs.json', '/vendor/form3d/.hidden.js',
                  '/vendor/form3d/data/.up.bin', '/vendor/form3d/data/clips/.x.bin', '/vendor/form3d/data/a/b/c.bin',
                  '/vendor/form3d/x.html', '/vendor/form3d/data/clips/x.html', '/vendor/form3d/README.md',
                  '/vendor/form3d/data/x.py', '/vendor/form3d/data/clips/x.BIN', '/vendor/form3d/', '/vendor/form3d',
                  '/vendor/form3d/data/', '/vendor/form3d/data', '/vendor/form3d/player', '/vendor/', '/vendor/x.js',
                  '/vendor/other/x.js', '/vendor/form3d/data/clips/x y.bin', '/vendor/form3d/data/clips/x%20y.bin']


@pytest.mark.parametrize('path', FORM3D_OK)
def test_the_form3d_tree_serves_its_kinds_three_levels_deep(path):
    assert serve.public_rel(path) is not None, path


@pytest.mark.parametrize('path', FORM3D_REFUSED)
def test_the_form3d_tree_refuses_everything_else(path):
    assert serve.public_rel(path) is None, path


def test_form3d_files_are_served_with_their_one_type_and_revalidated(app):
    files = {'vendor/form3d/data/clips/x-male.bin': b'TTF1', 'vendor/form3d/data/index.json': b'{}',
             'vendor/form3d/player/index.js': b'export {}', 'vendor/form3d/LICENSE-three.txt': b'MIT',
             'vendor/form3d/data/skins/male.jpg': b'\xff\xd8', 'vendor/form3d/x.html': b'<script>alert(1)</script>'}
    for rel, b in files.items():
        f = app / rel
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_bytes(b)
    srv = serve_dir(app)
    try:
        want = {'vendor/form3d/data/clips/x-male.bin': 'application/octet-stream', 'vendor/form3d/data/index.json': 'application/json',
                'vendor/form3d/player/index.js': 'text/javascript; charset=utf-8', 'vendor/form3d/LICENSE-three.txt': 'text/plain; charset=utf-8',
                'vendor/form3d/data/skins/male.jpg': 'image/jpeg'}
        for rel, ctype in want.items():
            status, h, body = get_full(srv, '/' + rel)
            assert (status, h['Content-Type'], body) == (200, ctype, files[rel]), rel
            assert h.get('Cache-Control') == 'no-cache, must-revalidate', rel   # paths do not carry the commit: never immutable
        assert get_full(srv, '/vendor/form3d/x.html')[0] == 404
        assert get_full(srv, '/vendor/form3d/data/')[0] == 404, 'no folder listing'
    finally:
        srv.shutdown(); srv.server_close()
