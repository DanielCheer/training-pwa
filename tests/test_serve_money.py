"""v128 Money tab: budget_common against a fake sheet web app on loopback, and serve.py's GET /money.json
(404 not-configured, 502 upstream-error, 200 + cache, the URL/key never leak, no-store)."""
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
SUMMARY = {'ok': True, 'v': 1, 'month': '2026-11', 'income': 100, 'spent': 40, 'leftOver': 60,
           'categories': [], 'eatingOut': {'days': ['tue']}, 'debts': [], 'expenseCategories': [], 'errors': []}


class FakeApp:
    """mode: 'ok' | 'html' | 'notok' | '500'. Counts GETs."""
    def __init__(self):
        self.mode, self.hits = 'ok', 0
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
