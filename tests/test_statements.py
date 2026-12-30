"""v210: GET /statements.json, the statement totals feed (statements_common.py). The file is written by a separate program;
this side reads it on each request, refuses anything outside the closed shape, and never turns a problem into an empty feed.
Also what must not happen: nothing of the feed reaches the mirror, a snapshot, the inbox or a log. Fictional numbers."""
import copy
import http.client
import json

import pytest

from conftest import assert_tmp

import serve
import statements_common as sc
from test_serve_posts import push, start


def month(m, groceries, uncat=0, **kw):
    spending = 90000 + groceries + uncat
    return dict({'month': m, 'status': 'complete', 'accountsMissing': 0, 'income': 210000, 'spending': spending, 'net': 210000 - spending,
                 'savingsRate': 0.4321, 'savedIn': 20000, 'savedOut': 0, 'fixed': 90000, 'variable': groceries,
                 'uncategorised': {'amount': uncat, 'count': 1 if uncat else 0, 'in': 0},
                 'categories': [{'name': 'Rent', 'amount': 90000, 'count': 1, 'fixed': True}, {'name': 'Groceries', 'amount': groceries, 'count': 7, 'fixed': False}]}, **kw)


FEED = {'v': 1, 'generatedAt': '2026-12-02T18:00:00Z', 'currency': 'CAD', 'needsYou': 2, 'categoryNames': ['Rent', 'Groceries', 'Zz Feed Marker'],
        'months': [month('2026-10', 31234), month('2026-11', 29876, 4321), month('2026-12', 100, status='partial', accountsMissing=1, savingsRate=None)],
        'typical': {'months': ['2026-09', '2026-10', '2026-11'], 'categories': [{'name': 'Groceries', 'median': 31234, 'suggested': 32000}]},
        'plan': {'goal': 'A trip', 'target': 300000, 'saved': 0, 'needPerMonth': None, 'typicalSurplus': 50000, 'gap': None, 'reachedMonth': '2027-06'},
        'otherCurrencies': [{'currency': 'USD', 'in': 0, 'out': 1999}]}


@pytest.fixture
def app(tmp_path):
    """A tmp app folder with the feed configured, outside the app folder like the real one."""
    d = assert_tmp(tmp_path) / 'app'
    (d / 'private').mkdir(parents=True)
    feed = tmp_path / 'elsewhere' / 'statements.json'
    feed.parent.mkdir()
    feed.write_text(json.dumps(FEED), encoding='utf-8')
    (d / 'private' / 'server.json').write_text(json.dumps({'allowedOrigins': [], 'statements': {'feed': str(feed)}}), encoding='utf-8')
    return d, feed


def get(srv, path='/statements.json', headers=None, method='GET'):
    c = http.client.HTTPConnection('127.0.0.1', srv.port, timeout=10)
    c.request(method, path, headers=headers or {})
    r = c.getresponse()
    body = r.read().decode()
    c.close()
    return r.status, json.loads(body) if body[:1] == '{' else body, r


@pytest.fixture
def srv(app):
    s = start(app[0])
    yield s
    s.shutdown()
    s.server_close()


def test_the_feed_is_served_whole_and_never_cached(srv, app):
    st, body, r = get(srv)
    assert st == 200 and body == {'ok': True, 'feed': FEED} and r.getheader('Cache-Control') == 'no-store'
    changed = dict(FEED, needsYou=0)
    app[1].write_text(json.dumps(changed), encoding='utf-8')
    assert get(srv)[1]['feed']['needsYou'] == 0, 'read on each request'


def test_every_problem_is_its_own_error_and_never_an_empty_feed(srv, app):
    d, feed = app
    cfg = d / 'private' / 'server.json'
    good = cfg.read_text(encoding='utf-8')
    for text, status, state in (('{}', 404, 'not-configured'), ('{"statements": {}}', 500, 'config-error'), ('{"statements": {"feed": "relative.json"}}', 500, 'config-error'),
                                ('{"statements": {"feed": 5}}', 500, 'config-error'), ('{broken', 500, 'config-error')):
        cfg.write_text(text, encoding='utf-8')
        st, body, r = get(srv)
        assert (st, body['state'], 'feed' in body, r.getheader('Cache-Control')) == (status, state, False, 'no-store'), text
    cfg.unlink()
    assert get(srv)[1]['state'] == 'not-configured'
    cfg.write_text(good, encoding='utf-8')
    feed.unlink()
    assert (get(srv)[0], get(srv)[1]) == (503, {'ok': False, 'state': 'no-feed'})
    feed.write_text('{"v": 1, "secret 9988"', encoding='utf-8')
    st, body, _ = get(srv)
    assert (st, body['state']) == (500, 'bad-feed') and '9988' not in json.dumps(body)


def put(path, value):
    """The feed with one place changed; path is a list of keys and indexes, value DROP removes it."""
    f = copy.deepcopy(FEED)
    x = f
    for k in path[:-1]:
        x = x[k]
    if value is DROP:
        del x[path[-1]]
    else:
        x[path[-1]] = value
    return f


DROP = object()
BAD = [(['merchant'], 'ZZSHOP 9988'), (['months', 0, 'merchant'], 'ZZSHOP 9988'), (['months', 0, 'categories', 0, 'last'], 'ZZSHOP 9988'), (['ZZSHOP 9988'], 1),
       (['typical', 'categories', 0, 'account'], 'ZZSHOP 9988'), (['v'], 2), (['v'], True), (['needsYou'], '2'), (['needsYou'], -1), (['months'], {}), (['months', 0, 'income'], 12.5),
       (['months', 0, 'income'], True), (['months', 0, 'month'], '2026-13'), (['months', 0, 'status'], 'done'), (['months', 0, 'net'], 1), (['months', 1, 'uncategorised', 'amount'], 1),
       (['months', 0, 'categories', 0, 'name'], 'ZZSHOP 9988'), (['months', 0, 'categories', 0, 'name'], 'x' * 41), (['categoryNames', 0], 'x' * 41), (['categoryNames', 0], 'a\nb'),
       (['generatedAt'], 'yesterday'), (['currency'], 'dollars'), (['plan'], DROP), (['plan', 'goal'], 'x' * 61), (['plan', 'reachedMonth'], 5), (['months', 1, 'month'], '2026-10'),
       (['months', 0, 'savingsRate'], 2), (['otherCurrencies', 0, 'in'], None), (['typical', 'categories', 0, 'name'], 'Nowhere')]


@pytest.mark.parametrize('path,value', BAD, ids=lambda x: '.'.join(map(str, x)) if isinstance(x, list) else '')
def test_anything_outside_the_shape_is_refused_by_place_never_by_value(srv, app, path, value):
    app[1].write_text(json.dumps(put(path, value)), encoding='utf-8')
    st, body, _ = get(srv)
    assert (st, body['state']) == (500, 'bad-feed') and body['error']
    assert 'ZZSHOP' not in json.dumps(body) and '9988' not in json.dumps(body)


def test_the_error_names_the_place():
    for path, value, want in ((['months', 1, 'income'], 'x', 'months[1].income: '), (['plan', 'goal'], DROP, 'plan.goal: is missing'), (['months', 0, 'categories', 1, 'x'], 1, 'months[0].categories[1]: ')):
        with pytest.raises(sc.BadFeed, match='^' + want.replace('[', r'\[').replace(']', r'\]')):
            sc.check_feed(put(path, value))
    sc.check_feed(dict(FEED, typical=None, plan=None, months=[], otherCurrencies=[]))


def test_a_file_that_is_far_too_big_is_refused(app):
    app[1].write_text(' ' * (sc.MAX_BYTES + 1), encoding='utf-8')
    with pytest.raises(sc.BadFeed):
        sc.load_feed(str(app[1]))


def test_the_route_has_the_hosts_check_and_takes_no_post(srv):
    assert get(srv, headers={'Host': 'evil.example'})[0] == 421
    c = http.client.HTTPConnection('127.0.0.1', srv.port, timeout=10)
    c.request('POST', '/statements.json', body=b'{}', headers={'Content-Type': 'application/json', 'X-Train-Client': '1'})
    assert c.getresponse().status in (403, 404, 405, 501)
    c.close()
    assert get(srv, method='HEAD')[0] == 404


def test_nothing_of_the_feed_reaches_the_mirror_a_snapshot_the_inbox_or_a_log(srv, app):
    """The phone's next push after a read of the feed: every file the server writes, searched for the feed's own words."""
    d, _ = app
    (d / 'shared-log.json').write_text('{"entries": []}', encoding='utf-8')
    assert get(srv)[0] == 200 and push(srv)[0] == 200
    get(srv, '/statements.json', {'Host': 'evil.example'})
    marks = [b'Zz Feed Marker', b'31234', b'29876', b'4321', b'categoryNames', b'needsYou', b'Groceries']
    files = [p for p in d.rglob('*') if p.is_file()]
    names = {p.name for p in files}
    assert {'device-logs.json', 'shared-log.json', 'serve-access.log', 'serve-error.log'} <= names and any(p.parent.name == 'snapshots' for p in files)
    for p in files:
        data = p.read_bytes()
        assert not [m for m in marks if m in data], p.name
    line = [x for x in (d / 'serve-access.log').read_text(encoding='utf-8').splitlines() if 'statements' in x][0]
    assert line.split(' ', 2)[2].startswith('"GET /statements.json HTTP/1.1" 200'), 'the access log holds the path and the status'
