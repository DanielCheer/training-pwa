"""v128 Money tab: budget_common against a fake sheet web app on loopback, and serve.py's GET /money.json
(404 not-configured, 502 upstream-error, 200 + cache, the URL/key never leak, no-store).
v149: the summary's `car` block passes through untouched; post_rows(dry_run=True) sends dryRun."""
import http.client
import json
import threading
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

import pytest

from conftest import assert_tmp

import budget_common
import serve
from test_serve_posts import start

KEY = 'k' * 24
CAR = {'ok': True, 'month': '2026-11', 'thisMonth': {'fills': 2, 'litres': 50.5, 'spend': 30.0, 'km': None, 'costPerKm': None,
                                                    'unpaidFills': 1},
       'prevMonth': None, 'avgCentsPerL': 131.2, 'odometer': {'km': 1000, 'date': '2026-11-05', 'src': 'fill'},
       'kmPerDay': None, 'readings': [], 'l100': {'last': None, 'avg': None, 'check': None, 'stretches': 0}, 'tankL': 50,
       'oil': None, 'lastFill': None, 'lastFullFill': None, 'recent': [], 'errors': ['x']}
SUMMARY = {'ok': True, 'v': 2, 'month': '2026-11', 'income': 100, 'spent': 40, 'leftOver': 60,
           'categories': [], 'eatingOut': {'days': ['tue']}, 'debts': [], 'expenseCategories': [], 'errors': [],
           'car': CAR}


class FakeApp:
    """mode: 'ok' | 'html' | 'notok' | '500'. Counts GETs."""
    def __init__(self):
        self.mode, self.hits, self.posts = 'ok', 0, []
        fake = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a): pass

            def do_GET(self):
                fake.hits += 1
                from urllib.parse import urlparse, parse_qs
                q = parse_qs(urlparse(self.path).query)
                if fake.mode == '500':
                    self.send_response(500); self.send_header('Content-Length', '0'); self.end_headers(); return
                if fake.mode == 'html':
                    body = b'<html>Sign in</html>'
                elif q.get('key') != [KEY] or fake.mode == 'notok':
                    body = json.dumps({'ok': False, 'error': 'forbidden'}).encode()
                else:
                    body = json.dumps(dict(SUMMARY, month=q['month'][0])).encode()
                self.send_response(200); self.send_header('Content-Length', str(len(body))); self.end_headers()
                self.wfile.write(body)

            def do_POST(self):
                got = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                fake.posts.append(got)
                body = json.dumps({'ok': got.get('key') == KEY, 'v': 2, 'dryRun': got.get('dryRun') is True,
                                   'results': [{'id': r['id'], 'state': 'added'} for r in got.get('rows', [])]}).encode()
                self.send_response(200); self.send_header('Content-Length', str(len(body))); self.end_headers()
                self.wfile.write(body)

        self.srv = ThreadingHTTPServer(('127.0.0.1', 0), H)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = 'http://127.0.0.1:%d/exec' % self.srv.server_address[1]


@pytest.fixture
def fake():
    f = FakeApp()
    yield f
    f.srv.shutdown(); f.srv.server_close()


def test_fetch_summary_ok_and_errors(fake):
    cfg = {'url': fake.url, 'key': KEY}
    s, why = budget_common.fetch_summary(cfg, '2026-11')
    assert why is None and s['leftOver'] == 60
    for mode, expect in (('html', 'not-json'), ('notok', 'sheet: forbidden'), ('500', 'http-500')):
        fake.mode = mode
        s, why = budget_common.fetch_summary(cfg, '2026-11')
        assert s is None and why.startswith(expect)
    fake.mode = 'ok'
    s, why = budget_common.fetch_summary({'url': fake.url, 'key': 'x' * 20}, '2026-11')
    assert s is None and 'forbidden' in why


def test_post_rows_dry_run_flag(fake):
    cfg = {'url': fake.url, 'key': KEY}
    rows = [{'tab': 'Gas Log', 'id': 'c-1', 'date': '2026-11-05', 'total': 0, 'litres': 40.0}]
    r, why = budget_common.post_rows(cfg, rows, dry_run=True)
    assert why is None and r['dryRun'] is True and fake.posts[-1]['dryRun'] is True and fake.posts[-1]['rows'] == rows
    r, why = budget_common.post_rows(cfg, rows)
    assert why is None and r['dryRun'] is False and 'dryRun' not in fake.posts[-1], 'a real post never carries the flag'


def test_load_config(tmp_path):
    d = assert_tmp(tmp_path)
    assert budget_common.load_config(str(d)) is None
    (d / 'private').mkdir()
    (d / 'private' / 'budget.json').write_text('{"url": "http://x", "key": "short"}', encoding='utf-8')
    with pytest.raises(budget_common.ConfigError):
        budget_common.load_config(str(d))


def get(srv, path):
    c = http.client.HTTPConnection('127.0.0.1', srv.port, timeout=10)
    c.request('GET', path)
    r = c.getresponse()
    body = r.read().decode()
    c.close()
    return r.status, body, r


def test_money_endpoint(tmp_path, fake):
    serve._money_cache.clear()
    srv = start(tmp_path)
    try:
        st, body, _ = get(srv, '/money.json?month=2026-11')
        assert st == 404 and json.loads(body)['state'] == 'not-configured'
        (tmp_path / 'private').mkdir(exist_ok=True)
        (tmp_path / 'private' / 'budget.json').write_text(json.dumps({'url': fake.url, 'key': KEY}), encoding='utf-8')
        st, body, r = get(srv, '/money.json?month=2026-11')
        assert st == 200 and json.loads(body)['summary']['month'] == '2026-11'
        assert json.loads(body)['summary']['car'] == CAR, 'the car block passes through untouched'
        assert r.getheader('Cache-Control') == 'no-store'
        assert KEY not in body and fake.url not in body
        get(srv, '/money.json?month=2026-11')
        assert fake.hits == 1, 'second read inside the cache window must not hit the sheet'
        fake.mode = 'html'
        st, body, _ = get(srv, '/money.json?month=2026-12')
        assert st == 502 and json.loads(body)['state'] == 'upstream-error' and KEY not in body
        st, _, _ = get(srv, '/money.json?month=nov')
        assert st == 400
        log = (tmp_path / 'serve-access.log').read_text(encoding='utf-8')
        assert KEY not in log and fake.url not in log
    finally:
        srv.shutdown(); srv.server_close(); serve._money_cache.clear()


def test_a_car_post_drops_the_cached_month(tmp_path, fake):
    """v150: car-log.py posts a fill and sets car-state.json lastPostAt; the next /money.json must re-read the sheet
    (the card would miss the new fill for up to the cache window otherwise). An older lastPostAt keeps the cache."""
    import time
    serve._money_cache.clear()
    srv = start(tmp_path)
    try:
        (tmp_path / 'private').mkdir(exist_ok=True)
        (tmp_path / 'private' / 'budget.json').write_text(json.dumps({'url': fake.url, 'key': KEY}), encoding='utf-8')
        get(srv, '/money.json?month=2026-11')
        stamp = lambda t: time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime(t))
        (tmp_path / 'car-state.json').write_text(json.dumps({'lastPostAt': stamp(time.time() - 3600), 'entries': {}}), encoding='utf-8')
        get(srv, '/money.json?month=2026-11')
        assert fake.hits == 1, 'a post from before the cached fetch keeps the cache'
        (tmp_path / 'car-state.json').write_text(json.dumps({'lastPostAt': stamp(time.time() + 1), 'entries': {}}), encoding='utf-8')
        get(srv, '/money.json?month=2026-11')
        assert fake.hits == 2, 'a post after the cached fetch drops it'
    finally:
        srv.shutdown(); srv.server_close(); serve._money_cache.clear()
