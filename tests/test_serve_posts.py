"""serve.py's POST surface against a tmp app dir on an ephemeral loopback port: Content-Type / client
header / Origin rejections, the push-logs seq rule, the upload budget and free-disk floor, and HTTP/1.1
keep-alive (including after an error)."""
import http.client
import json
import os
import re
import socket
import threading

import pytest

from conftest import REPO, assert_tmp

import serve

PUSH = {'v': 1, 'pushedAt': '2026-10-26T15:00:00Z', 'seq': 5, 'ls': {'dj-bw-log': '[]'}}
JSON_HDRS = {'Content-Type': 'application/json'}
CLIENT = {'X-Train-Client': '1'}


def start(app_dir, origins=None):
    app_dir = assert_tmp(app_dir)
    (app_dir / 'index.html').write_text('<!doctype html><title>t</title>', encoding='utf-8')
    if origins is not None:
        (app_dir / 'private').mkdir(exist_ok=True)
        (app_dir / 'private' / 'server.json').write_text(json.dumps({'allowedOrigins': origins}), encoding='utf-8')
    srv = serve.make_server(str(app_dir), 0)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    srv.port = srv.server_address[1]
    return srv


@pytest.fixture
def server(tmp_path):
    srv = start(tmp_path)
    yield srv
    srv.shutdown()
    srv.server_close()


@pytest.fixture
def server_with_origins(tmp_path):
    srv = start(tmp_path, ['https://phone.example:8444'])
    yield srv
    srv.shutdown()
    srv.server_close()


def test_a_burst_of_connections_waits_instead_of_being_refused(tmp_path):
    """Opening a 3D demo asks for many files at once. Nothing accepts here, so only the queue can hold them."""
    srv = serve.make_server(str(assert_tmp(tmp_path)), 0)
    held = []
    try:
        for _ in range(40):
            held.append(socket.create_connection(srv.server_address, timeout=5))
    finally:
        for s in held:
            s.close()
        srv.server_close()
    assert len(held) == 40


def post(srv, path, body=b'', headers=None):
    c = http.client.HTTPConnection('127.0.0.1', srv.port, timeout=10)
    c.request('POST', path, body=body, headers=headers or {})
    r = c.getresponse()
    data = r.read()
    c.close()
    try:
        return r.status, json.loads(data or b'null')
    except ValueError:
        return r.status, data


def push(srv, payload=PUSH, headers=JSON_HDRS):
    return post(srv, '/push-logs', json.dumps(payload).encode(), headers)


# ---------- Content-Type / X-Train-Client / Origin ----------

def test_push_logs_accepts_json_alone_like_sendbeacon(server):
    assert push(server)[0] == 200


@pytest.mark.parametrize('ctype', [None, 'text/plain', 'application/x-www-form-urlencoded', 'multipart/form-data; boundary=x'])
def test_push_logs_refuses_a_non_json_content_type(server, ctype):
    status, body = push(server, headers={'Content-Type': ctype} if ctype else {})
    assert status == 403 and body['reason'] == 'content-type'


def test_request_fill_needs_the_client_header(server):
    status, body = post(server, '/request-fill', b'{}', JSON_HDRS)
    assert status == 403 and body['reason'] == 'client-header'
    status, body = post(server, '/request-fill', b'{}', {**JSON_HDRS, 'X-Train-Client': '0'})
    assert status == 403
    # with the header it gets past the guard (here: no snapshot pushed yet -> 400 stale-snapshot)
    status, body = post(server, '/request-fill', b'{}', {**JSON_HDRS, **CLIENT})
    assert status == 400 and body['state'] == 'stale-snapshot'


@pytest.mark.parametrize('path', ['/upload-food?date=2026-10-26&id=f-1', '/upload-video?name=a.mp4', '/upload-car?id=c-1-abc&i=0'])
def test_uploads_need_a_media_type_and_the_client_header(server, path):
    assert post(server, path, b'x' * 10, {'Content-Type': 'image/jpeg'})[1]['reason'] == 'client-header'
    assert post(server, path, b'x' * 10, {'Content-Type': 'text/plain', **CLIENT})[1]['reason'] == 'content-type'
    for ctype in ('image/jpeg', 'video/quicktime', 'application/octet-stream'):
        assert post(server, path, b'x' * 10, {'Content-Type': ctype, **CLIENT})[0] == 200, ctype


def test_same_host_origin_only_without_server_json(server):
    host = '127.0.0.1:%d' % server.port
    assert push(server, headers={**JSON_HDRS, 'Origin': 'http://' + host})[0] == 200
    status, body = push(server, headers={**JSON_HDRS, 'Origin': 'https://evil.example'})
    assert status == 403 and body['reason'] == 'origin'
    assert push(server, headers={**JSON_HDRS, 'Origin': 'null'})[0] == 403


def test_origin_allowlist_from_private_server_json(server_with_origins):
    srv = server_with_origins
    assert push(srv, headers={**JSON_HDRS, 'Origin': 'https://phone.example:8444'})[0] == 200
    # the file replaces same-host: only listed origins
    assert push(srv, headers={**JSON_HDRS, 'Origin': 'http://127.0.0.1:%d' % srv.port})[0] == 403
    assert push(srv, headers={**JSON_HDRS, 'Origin': 'https://phone.example'})[0] == 403
    assert push(srv)[0] == 200, 'no Origin header (curl, the PC) is not an origin check'


def test_malformed_server_json_stops_the_server(tmp_path):
    (tmp_path / 'private').mkdir()
    (tmp_path / 'private' / 'server.json').write_text('{"allowedOrigins": "https://x"}', encoding='utf-8')
    with pytest.raises(SystemExit):
        serve.set_app_dir(str(tmp_path))


def test_unknown_post_route_is_404(server):
    assert post(server, '/push-logs-x', b'{}', {**JSON_HDRS, **CLIENT})[0] == 404


# ---------- push-logs seq rule ----------

def test_an_older_seq_is_refused_with_the_stored_seq(server, tmp_path):
    assert push(server, {**PUSH, 'seq': 40})[0] == 200
    status, body = push(server, {**PUSH, 'seq': 3, 'ls': {'dj-bw-log': '["older"]'}})
    assert status == 409 and body == {'ok': False, 'state': 'stale-seq', 'seq': 40}
    stored = json.loads((tmp_path / 'device-logs.json').read_text(encoding='utf-8'))
    assert stored['seq'] == 40 and stored['ls'] == PUSH['ls'], 'the newer snapshot is untouched'


def test_equal_and_newer_seqs_are_accepted(server, tmp_path):
    assert push(server, {**PUSH, 'seq': 40})[0] == 200
    assert push(server, {**PUSH, 'seq': 40})[0] == 200, 'the same push retried'
    assert push(server, {**PUSH, 'seq': 41})[0] == 200
    assert json.loads((tmp_path / 'device-logs.json').read_text(encoding='utf-8'))['seq'] == 41


@pytest.mark.parametrize('seq', [None, '7', -1, 1.5, True])
def test_a_missing_or_malformed_seq_is_a_400(server, seq):
    payload = {k: v for k, v in PUSH.items() if k != 'seq'}
    if seq is not None:
        payload['seq'] = seq
    assert push(server, payload)[0] == 400


# ---------- upload caps: per request (413), per day + free-disk floor (507) ----------

UP = {'Content-Type': 'image/jpeg', **CLIENT}


def test_per_request_cap_is_413(server, monkeypatch):
    monkeypatch.setattr(serve, 'MAX_FOOD', 10)
    assert post(server, '/upload-food?date=2026-10-26&id=f-1', b'x' * 11, UP)[0] == 413


def test_day_budget_refuses_with_507_and_counts_in_private(server, tmp_path, monkeypatch):
    monkeypatch.setattr(serve, 'UPLOAD_DAY_BUDGET', 25)
    assert post(server, '/upload-food?date=2026-10-26&id=f-1', b'x' * 10, UP)[0] == 200
    assert post(server, '/upload-video?name=a.mp4', b'x' * 10, {**UP, 'Content-Type': 'video/mp4'})[0] == 200
    status, body = post(server, '/upload-food?date=2026-10-26&id=f-2', b'x' * 10, UP)
    assert status == 507 and body['state'] == 'day-budget'
    budget = json.loads((tmp_path / 'private' / 'upload-budget.json').read_text(encoding='utf-8'))
    assert budget['bytes'] == 20 and len(budget['date']) == 10
    assert not (tmp_path / 'food-photos' / '2026-10-26-f-2.jpg').exists()


def test_budget_resets_on_a_new_day(server, tmp_path, monkeypatch):
    monkeypatch.setattr(serve, 'UPLOAD_DAY_BUDGET', 25)
    (tmp_path / 'private').mkdir(exist_ok=True)
    (tmp_path / 'private' / 'upload-budget.json').write_text(json.dumps({'date': '2000-01-01', 'bytes': 25}), encoding='utf-8')
    assert post(server, '/upload-food?date=2026-10-26&id=f-1', b'x' * 10, UP)[0] == 200


def test_free_disk_floor_refuses_with_507(server, monkeypatch):
    class Usage:
        free = serve.DISK_FLOOR + 5
    monkeypatch.setattr(serve.shutil, 'disk_usage', lambda p: Usage)
    status, body = post(server, '/upload-video?name=a.mp4', b'x' * 10, {**UP, 'Content-Type': 'video/mp4'})
    assert status == 507 and body['state'] == 'disk-floor'
    assert post(server, '/upload-video?name=b.mp4', b'x' * 5, {**UP, 'Content-Type': 'video/mp4'})[0] == 200


def test_an_upload_that_fails_gives_its_bytes_back(server, tmp_path, monkeypatch):
    monkeypatch.setattr(serve, 'UPLOAD_DAY_BUDGET', 100)
    # announce 50 bytes, send 10, hang up: the server gets a short body -> 400, refund
    s = socket.create_connection(('127.0.0.1', server.port), timeout=10)
    s.sendall(b'POST /upload-food?date=2026-10-26&id=f-9 HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: image/jpeg\r\n'
              b'X-Train-Client: 1\r\nContent-Length: 50\r\n\r\n' + b'x' * 10)
    s.shutdown(socket.SHUT_WR)
    assert b' 400 ' in s.recv(4096).split(b'\r\n', 1)[0] + b' '
    s.close()
    budget = json.loads((tmp_path / 'private' / 'upload-budget.json').read_text(encoding='utf-8'))
    assert budget['bytes'] == 0


# ---------- HTTP/1.1 keep-alive ----------

def raw(srv, data, reads=2):
    """Send raw bytes on ONE socket and collect every response until the server closes or `reads` arrive."""
    s = socket.create_connection(('127.0.0.1', srv.port), timeout=5)
    s.sendall(data)
    buf = b''
    try:
        while buf.count(b'HTTP/1.') < reads:
            chunk = s.recv(65536)
            if not chunk:
                break
            buf += chunk
        s.settimeout(0.5)
        while True:   # anything after that (there should be nothing)
            chunk = s.recv(65536)
            if not chunk:
                break
            buf += chunk
    except socket.timeout:
        pass
    s.close()
    return buf


def statuses(buf):
    return [int(m) for m in re.findall(rb'HTTP/1\.[01] (\d{3}) ', buf)]   # a body has no trailing CRLF: match anywhere


def test_two_requests_share_one_socket(server):
    c = http.client.HTTPConnection('127.0.0.1', server.port, timeout=5)
    c.request('GET', '/')
    r1 = c.getresponse(); r1.read()
    sock = c.sock
    assert r1.status == 200 and r1.version == 11 and not r1.will_close and r1.getheader('Content-Length')
    c.request('GET', '/index.html')
    r2 = c.getresponse(); r2.read()
    assert r2.status == 200 and c.sock is sock, 'the second request reused the first socket'
    c.close()


def test_an_error_then_another_request(server):
    c = http.client.HTTPConnection('127.0.0.1', server.port, timeout=5)
    c.request('GET', '/device-logs.json')
    r = c.getresponse(); r.read()
    assert r.status == 404 and r.getheader('Content-Length')
    c.request('GET', '/index.html')   # works whether or not the 404 kept the socket
    r = c.getresponse()
    assert r.status == 200 and b'<title>t</title>' in r.read()
    c.close()


def test_pipelined_after_a_body_the_server_read(server):
    body = json.dumps(PUSH).encode()
    buf = raw(server, b'POST /push-logs HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nContent-Length: %d\r\n\r\n' % len(body)
              + body + b'GET /index.html HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n')
    assert statuses(buf) == [200, 200]


def test_pipelined_after_an_unused_request_fill_body(server):
    buf = raw(server, b'POST /request-fill HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: application/json\r\nX-Train-Client: 1\r\n'
                      b'Content-Length: 2\r\n\r\n{}GET /index.html HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n')
    assert statuses(buf) == [400, 200], 'the drained {} body was not parsed as the next request'


def test_a_refused_post_closes_instead_of_parsing_its_body(server):
    junk = b'GET /device-logs.json HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n'   # a "request" smuggled in the unread body
    buf = raw(server, b'POST /request-fill HTTP/1.1\r\nHost: 127.0.0.1\r\nContent-Type: text/plain\r\nContent-Length: %d\r\n\r\n' % len(junk)
              + junk, reads=2)
    assert statuses(buf) == [403] and b'Connection: close' in buf


def test_video_ranges_keep_the_connection_in_sync(server, tmp_path):
    (tmp_path / 'videos').mkdir()
    (tmp_path / 'videos' / 'clip.mp4').write_bytes(b'0123456789')
    buf = raw(server, b'GET /videos/clip.mp4 HTTP/1.1\r\nHost: 127.0.0.1\r\nRange: bytes=2-5\r\n\r\n'
                      b'GET /videos/clip.mp4 HTTP/1.1\r\nHost: 127.0.0.1\r\nRange: bytes=50-\r\n\r\n'
                      b'GET /index.html HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n', reads=3)
    assert statuses(buf) == [206, 416, 200]
    assert b'Content-Range: bytes 2-5/10' in buf and b'\r\n\r\n2345HTTP/1.1 416' in buf


# ---------- /request-fill reads autofill's RunLock through food_common.lock_live ----------

@pytest.mark.parametrize('stale_after,expect', [(+600, 409), (-600, 400), (None, 400)])
def test_request_fill_respects_a_live_autofill_lock(server, tmp_path, stale_after, expect):
    import time
    if stale_after is not None:
        (tmp_path / 'autofill.lock').write_text(json.dumps({'pid': 1, 'staleAfter': time.time() + stale_after}), encoding='utf-8')
    status, body = post(server, '/request-fill', b'{}', {**JSON_HDRS, **CLIENT})
    assert status == expect
    if expect == 409:
        assert body['state'] == 'running'
    else:
        assert body['state'] == 'stale-snapshot', 'a stale or missing lock does not block (no snapshot pushed -> 400)'


def test_a_big_refused_upload_still_gets_its_answer(server):
    """The client is still sending megabytes we refuse to read: a lingering close makes sure it reads our
    403/507 instead of a connection reset."""
    body = b'x' * (3 * 1024 * 1024)
    s = socket.create_connection(('127.0.0.1', server.port), timeout=10)
    sender = threading.Thread(target=lambda: _send_quietly(s, b'POST /upload-video?name=a.mp4 HTTP/1.1\r\nHost: 127.0.0.1\r\n'
                              b'Content-Type: video/mp4\r\nContent-Length: %d\r\n\r\n' % len(body) + body))
    sender.start()
    buf = b''
    while b'\r\n\r\n' not in buf:
        chunk = s.recv(65536)
        if not chunk:
            break
        buf += chunk
    sender.join(10)
    s.close()
    assert statuses(buf) == [403] and b'Connection: close' in buf


def _send_quietly(s, data):
    try:
        s.sendall(data)
    except OSError:
        pass   # the server may stop reading after its linger window - the answer is what matters


# ---------- v132: idempotent meal-photo upload; a landed photo wakes the draft worker ----------

def test_the_same_photo_again_reuses_its_name_and_refunds(server, tmp_path):
    q = '/upload-food?date=2026-10-26&id=f-1'
    assert post(server, q, b'jpegbytes', UP) == (200, {'ok': True, 'saved': 'food-photos/2026-10-26-f-1.jpg', 'bytes': 9})
    assert post(server, q, b'jpegbytes', UP) == (200, {'ok': True, 'saved': 'food-photos/2026-10-26-f-1.jpg', 'bytes': 9}), \
        'a retry whose answer the phone never saw is the same file, not a "-1.jpg"'
    assert sorted(p.name for p in (tmp_path / 'food-photos').iterdir()) == ['2026-10-26-f-1.jpg']
    budget = json.loads((tmp_path / 'private' / 'upload-budget.json').read_text(encoding='utf-8'))
    assert budget['bytes'] == 9, 'the duplicate bytes are given back'
    status, body = post(server, q, b'other-bytes', UP)
    assert status == 200 and body['saved'] == 'food-photos/2026-10-26-f-1-1.jpg', 'different bytes never clobber'


def test_videos_are_not_deduplicated(server, tmp_path):
    hv = {**UP, 'Content-Type': 'video/mp4'}
    assert post(server, '/upload-video?name=a.mp4', b'vid', hv)[1]['saved'] == 'a.mp4'
    assert post(server, '/upload-video?name=a.mp4', b'vid', hv)[1]['saved'] == 'a-1.mp4'


def _with_drafter(tmp_path, monkeypatch, entries):
    (tmp_path / 'draft-food.py').write_text('# stand-in', encoding='utf-8')
    (tmp_path / 'device-logs.json').write_text(json.dumps(
        {'v': 1, 'pushedAt': '2026-10-26T15:00:00Z', 'seq': 1, 'ls': {'dj-foodlog-2026-10-26': json.dumps(entries)}}), encoding='utf-8')
    spawned = []
    monkeypatch.setattr(serve.subprocess, 'Popen', lambda cmd, **k: spawned.append(cmd))
    return spawned


def settled(spawned, want):
    """The spawn runs after the answer is sent: give the handler thread a moment."""
    import time
    for _ in range(50):
        if len(spawned) >= want:
            break
        time.sleep(0.02)
    time.sleep(0.1)
    return spawned


def test_a_landed_meal_photo_spawns_a_draft(server, tmp_path, monkeypatch):
    spawned = _with_drafter(tmp_path, monkeypatch, [{'id': 'f-1', 'n': '', 'pending': True, 'photoQueued': True}])
    assert post(server, '/upload-food?date=2026-10-26&id=f-1', b'jpeg', UP)[0] == 200
    assert len(settled(spawned, 1)) == 1 and spawned[0][1].endswith('draft-food.py') and spawned[0][-1] == '--trigger=push'


def test_an_upload_for_a_meal_that_needs_no_draft_spawns_nothing(server, tmp_path, monkeypatch):
    spawned = _with_drafter(tmp_path, monkeypatch, [{'id': 'f-1', 'n': 'eggs', 'kcal': 200, 'p': 1, 'c': 1, 'f': 1}])
    assert post(server, '/upload-food?date=2026-10-26&id=f-1', b'jpeg', UP)[0] == 200
    assert settled(spawned, 1) == []


def test_a_push_with_only_a_queued_photo_no_longer_spawns_a_warm_up(server, tmp_path, monkeypatch):
    spawned = _with_drafter(tmp_path, monkeypatch, [])
    payload = dict(PUSH, ls={'dj-foodlog-2026-10-26': json.dumps([{'id': 'f-2', 'n': '', 'pending': True, 'photoQueued': True}])})
    assert push(server, payload)[0] == 200
    assert settled(spawned, 1) == [], 'the upload itself wakes the worker when the photo lands'


# ---------- v150: car photos (private/car-photos, never served) and the car-log.py spawn ----------

CAR_CFG = {'model': None, 'enabled': True, 'fullTankHintTotal': 60, 'fullTankHintFrac': 0.75, 'maxKmPerDay': 800,
           'priceCentsRange': [80, 300], 'totalTolAbs': 0.05, 'totalTolFrac': 0.005, 'tripTolKm': 25, 'oilSoonKm': 1000,
           'litresOverTankFrac': 1.05}


def car_entry(eid='c-1-abc', photos=2, **kw):
    e = {'id': eid, 'v': 1, 'at': '2026-12-18T23:00:00Z', 'kind': 'fill', 'date': '2026-12-18', 'dateSrc': 'exif',
         'paidBy': 'other', 'full': True, 'text': '', 'photos': [{'i': i, 'queued': True} for i in range(photos)]}
    e.update(kw)
    return e


def _with_car(tmp_path, monkeypatch, entries, cfg=CAR_CFG):
    (tmp_path / 'car-log.py').write_text('# stand-in', encoding='utf-8')
    (tmp_path / 'private').mkdir(exist_ok=True)
    (tmp_path / 'private' / 'server.json').write_text(json.dumps({'car': cfg} if cfg else {}), encoding='utf-8')
    (tmp_path / 'device-logs.json').write_text(json.dumps(
        {'v': 2, 'pushedAt': '2026-12-18T23:00:00Z', 'seq': 1, 'ls': {'dj-car-log': json.dumps(entries)}}), encoding='utf-8')
    spawned = []
    monkeypatch.setattr(serve.subprocess, 'Popen', lambda cmd, **k: spawned.append(cmd))
    return spawned


@pytest.mark.parametrize('q', ['id=c-1-ABC&i=0', 'id=x-1-abc&i=0', 'id=c-1-abc&i=10', 'id=c-1-abc&i=-1', 'id=c-1-abc',
                               'id=c-1-abc/../x&i=0', 'i=0'])
def test_upload_car_refuses_a_bad_id_or_index(server, tmp_path, q):
    assert post(server, '/upload-car?' + q, b'jpeg', UP)[0] == 400
    assert not (tmp_path / 'private' / 'car-photos').exists() or not list((tmp_path / 'private' / 'car-photos').iterdir())


def test_a_car_photo_lands_in_private_and_a_retry_reuses_its_name(server, tmp_path):
    q = '/upload-car?id=c-1-abc&i=1'
    assert post(server, q, b'jpegbytes', UP) == (200, {'ok': True, 'saved': 'car-c-1-abc-1.jpg', 'bytes': 9})
    assert post(server, q, b'jpegbytes', UP)[1]['saved'] == 'car-c-1-abc-1.jpg', 'the same bytes again are the same file'
    assert sorted(p.name for p in (tmp_path / 'private' / 'car-photos').iterdir()) == ['car-c-1-abc-1.jpg']
    assert get_status(server, '/private/car-photos/car-c-1-abc-1.jpg') == 404
    assert get_status(server, '/car-photos/car-c-1-abc-1.jpg') == 404


def get_status(srv, path):
    c = http.client.HTTPConnection('127.0.0.1', srv.port, timeout=10)
    c.request('GET', path)
    r = c.getresponse(); r.read(); c.close()
    return r.status


def test_the_worker_starts_once_every_photo_of_the_entry_has_landed(server, tmp_path, monkeypatch):
    spawned = _with_car(tmp_path, monkeypatch, [car_entry()])
    assert post(server, '/upload-car?id=c-1-abc&i=0', b'pump', UP)[0] == 200
    assert settled(spawned, 1) == [], 'photo 1 is still on the phone: nothing to read yet'
    assert post(server, '/upload-car?id=c-1-abc&i=1', b'dash', UP)[0] == 200
    assert len(settled(spawned, 1)) == 1 and spawned[0][1].endswith('car-log.py') and spawned[0][-1] == '--trigger=upload'
    assert (tmp_path / 'car.poke').exists()


def test_a_push_with_typed_numbers_spawns_and_a_live_run_is_poked(server, tmp_path, monkeypatch):
    typed = car_entry(photos=0, confirmed={'date': '2026-12-18', 'pumpTotal': 58.14, 'paid': 0, 'litres': 44.076})
    spawned = _with_car(tmp_path, monkeypatch, [typed])
    payload = dict(PUSH, ls={'dj-car-log': json.dumps([typed])})
    assert push(server, payload)[0] == 200
    assert len(settled(spawned, 1)) == 1
    (tmp_path / 'car.lock').write_text(json.dumps({'staleAfter': 9e12}), encoding='utf-8')
    assert serve.maybe_spawn_car({'dj-car-log': json.dumps([typed])}, popen=lambda *a: spawned.append(a)) == 'poked'
    assert len(spawned) == 1


def test_maybe_spawn_car_is_off_without_the_block_and_never_breaks_a_push(server, tmp_path, monkeypatch):
    spawned = _with_car(tmp_path, monkeypatch, [car_entry(photos=0, confirmed={'paid': 1})], cfg=None)
    assert serve.maybe_spawn_car({'dj-car-log': json.dumps([car_entry(photos=0, confirmed={'paid': 1})])}) == 'off'
    (tmp_path / 'private' / 'server.json').write_text(json.dumps({'car': {'enabled': True}}), encoding='utf-8')
    assert serve.maybe_spawn_car({}) == 'error', 'a malformed block is logged, never raised'
    assert 'ERROR' in (tmp_path / 'car.log').read_text(encoding='utf-8')
    assert push(server, dict(PUSH, ls={'dj-car-log': '{not json'}))[0] == 200, 'the push itself still succeeds'
    assert settled(spawned, 1) == []


def test_reads_wait_for_a_claude_backoff_but_posts_do_not(server, tmp_path, monkeypatch):
    for n in range(2):
        (tmp_path / 'private' / 'car-photos').mkdir(parents=True, exist_ok=True)
        (tmp_path / 'private' / 'car-photos' / ('car-c-1-abc-%d.jpg' % n)).write_bytes(b'x')
    spawned = _with_car(tmp_path, monkeypatch, [car_entry()])
    (tmp_path / 'car-state.json').write_text(json.dumps({'entries': {}, 'autoRetryAt': '2999-01-01T00:00:00Z'}), encoding='utf-8')
    ls = {'dj-car-log': json.dumps([car_entry()])}
    assert serve.maybe_spawn_car(ls, popen=lambda *a: spawned.append(a)) == 'none'
    ls = {'dj-car-log': json.dumps([car_entry(photos=0, confirmed={'paid': 0, 'pumpTotal': 5, 'litres': 4})])}
    assert serve.maybe_spawn_car(ls, popen=lambda *a: spawned.append(a)) == 'spawned'


# ---------- v155: dated PC snapshots of the mirror; atomic .prev ----------

def snapshots(app_dir):
    d = app_dir / 'private' / 'snapshots'
    return sorted(p.name for p in d.iterdir() if p.name.startswith('device-logs-')) if d.exists() else []


def test_a_push_keeps_todays_snapshot_and_a_second_push_replaces_it(server, tmp_path, monkeypatch):
    monkeypatch.setattr(serve, 'local_day', lambda: '2026-12-25')
    status, body = push(server, {**PUSH, 'seq': 40})
    assert status == 200 and body['snapshot'] is True
    assert snapshots(tmp_path) == ['device-logs-2026-12-25.json']
    assert push(server, {**PUSH, 'seq': 41, 'ls': {'dj-bw-log': '["later"]'}})[0] == 200
    assert snapshots(tmp_path) == ['device-logs-2026-12-25.json'], 'one file per PC day'
    snap = (tmp_path / 'private' / 'snapshots' / 'device-logs-2026-12-25.json').read_bytes()
    assert snap == (tmp_path / 'device-logs.json').read_bytes(), "the day's last push, byte for byte"
    assert json.loads(snap)['seq'] == 41


def test_snapshots_are_pruned_by_count_to_snapshot_days(server, tmp_path, monkeypatch):
    import datetime as dt
    (tmp_path / 'private' / 'snapshots' / 'manual-2026-12-25').mkdir(parents=True)
    (tmp_path / 'private' / 'snapshots' / 'notes.txt').write_text('kept', encoding='utf-8')
    day0 = dt.date(2026, 1, 1)
    for i in range(91):
        monkeypatch.setattr(serve, 'local_day', lambda d=day0 + dt.timedelta(days=i): d.isoformat())
        assert push(server, {**PUSH, 'seq': 100 + i})[0] == 200
    names = snapshots(tmp_path)
    assert len(names) == serve.SNAPSHOT_DAYS == 90
    assert names[0] == 'device-logs-2026-01-02.json' and names[-1] == 'device-logs-2026-04-01.json', 'the oldest went'
    assert (tmp_path / 'private' / 'snapshots' / 'manual-2026-12-25').is_dir(), 'a hand-made folder is never pruned'
    assert (tmp_path / 'private' / 'snapshots' / 'notes.txt').exists()


def test_snapshot_days_comes_from_server_json(tmp_path):
    (tmp_path / 'private').mkdir()
    cfg = tmp_path / 'private' / 'server.json'
    assert serve.load_snapshot_days(str(cfg)) == serve.SNAPSHOT_DAYS_DEFAULT == 90
    cfg.write_text(json.dumps({'allowedOrigins': []}), encoding='utf-8')
    assert serve.load_snapshot_days(str(cfg)) == 90
    cfg.write_text(json.dumps({'snapshotDays': 7}), encoding='utf-8')
    assert serve.load_snapshot_days(str(cfg)) == 7
    for bad in (0, -1, 1.5, '30', True, None):
        cfg.write_text(json.dumps({'snapshotDays': bad}), encoding='utf-8')
        with pytest.raises(SystemExit):
            serve.load_snapshot_days(str(cfg))


def test_an_equal_seq_retry_leaves_prev_byte_identical(server, tmp_path):
    assert push(server, {**PUSH, 'seq': 40, 'ls': {'dj-bw-log': '["A"]'}})[0] == 200
    assert not (tmp_path / 'device-logs.prev.json').exists(), 'nothing to rotate on the first push'
    assert push(server, {**PUSH, 'seq': 41, 'ls': {'dj-bw-log': '["B"]'}})[0] == 200
    prev = (tmp_path / 'device-logs.prev.json').read_bytes()
    assert json.loads(prev)['ls'] == {'dj-bw-log': '["A"]'}
    assert push(server, {**PUSH, 'seq': 41, 'ls': {'dj-bw-log': '["C"]'}})[0] == 200, 'equal seq (a retry, or after a beacon)'
    assert (tmp_path / 'device-logs.prev.json').read_bytes() == prev, '.prev is not turned into a copy of the current push'
    assert json.loads((tmp_path / 'device-logs.json').read_text(encoding='utf-8'))['ls'] == {'dj-bw-log': '["C"]'}
    assert push(server, {**PUSH, 'seq': 42, 'ls': {'dj-bw-log': '["D"]'}})[0] == 200
    assert json.loads((tmp_path / 'device-logs.prev.json').read_text(encoding='utf-8'))['ls'] == {'dj-bw-log': '["C"]'}


def test_an_unreadable_mirror_is_never_rotated_over_a_good_prev(server, tmp_path):
    assert push(server, {**PUSH, 'seq': 40})[0] == 200
    assert push(server, {**PUSH, 'seq': 41})[0] == 200
    good = (tmp_path / 'device-logs.prev.json').read_bytes()
    (tmp_path / 'device-logs.json').write_text('{torn', encoding='utf-8')
    assert push(server, {**PUSH, 'seq': 42})[0] == 200
    assert (tmp_path / 'device-logs.prev.json').read_bytes() == good


def test_a_failed_snapshot_is_logged_and_the_push_still_succeeds(server, tmp_path, monkeypatch):
    import food_common
    real = food_common.os.replace

    def refuse_snapshots(src, dst):
        if 'snapshots' in str(dst):
            raise PermissionError(13, 'held open', str(dst))
        return real(src, dst)
    monkeypatch.setattr(food_common.os, 'replace', refuse_snapshots)
    status, body = push(server, {**PUSH, 'seq': 40})
    assert status == 200 and body['ok'] is True and body['snapshot'] is False
    assert json.loads((tmp_path / 'device-logs.json').read_text(encoding='utf-8'))['seq'] == 40, 'the mirror was written'
    assert snapshots(tmp_path) == []
    assert not [p for p in (tmp_path / 'private' / 'snapshots').iterdir() if p.suffix == '.tmp'], 'no temp file left behind'
    log = (tmp_path / 'serve-error.log').read_text(encoding='utf-8')
    assert 'snapshot' in log and 'failed' in log


def test_snapshots_are_never_served(server, tmp_path, monkeypatch):
    monkeypatch.setattr(serve, 'local_day', lambda: '2026-12-25')
    assert push(server, {**PUSH, 'seq': 40})[0] == 200
    for path in ('/private/snapshots/device-logs-2026-12-25.json', '/snapshots/device-logs-2026-12-25.json',
                 '/device-logs.prev.json', '/serve-error.log', '/private/device-pin.json', '/pin_common.py',
                 '/tools/device-pin.py'):
        assert get_status(server, path) == 404, path


# ---------- v156: device pinning ----------

PHONE, OTHER = 'd-phone0000000000000000000', 'd-other0000000000000000000'
LOGS = {'dj-workout-log': json.dumps([{'id': 's1', 'date': '2026-12-24', 'exercise': 'Squat', 'weight': 225, 'reps': 5}])}


def device_pin_tool():
    import importlib.util
    from conftest import REPO
    spec = importlib.util.spec_from_file_location('device_pin_under_test', REPO / 'tools' / 'device-pin.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


def pinned_to(app_dir):
    p = app_dir / 'private' / 'device-pin.json'
    return json.loads(p.read_text(encoding='utf-8')).get('device') if p.exists() else None


def pin_phone(srv, app_dir, seq=40):
    assert push(srv, {**PUSH, 'v': 3, 'seq': seq, 'device': PHONE, 'ls': LOGS})[0] == 200
    assert pinned_to(app_dir) == PHONE


def test_a_foreign_install_with_an_adopted_seq_and_empty_storage_is_refused(server, tmp_path):
    pin_phone(server, tmp_path)
    before = (tmp_path / 'device-logs.json').read_bytes()
    # an empty browser that adopted the stored seq (the old client's retry): seq is in step, the id is not the pin
    status, body = push(server, {**PUSH, 'v': 3, 'seq': 41, 'device': OTHER, 'ls': {}})
    assert status == 409 and body == {'ok': False, 'state': 'foreign-device'}
    assert (tmp_path / 'device-logs.json').read_bytes() == before, 'the mirror is byte-identical'
    status, body = push(server, {**PUSH, 'seq': 41, 'ls': {}})
    assert status == 409 and body['state'] == 'foreign-device', 'no device field once a pin exists: the same refusal'
    assert (tmp_path / 'device-logs.json').read_bytes() == before


def test_the_pinned_install_keeps_the_seq_rule(server, tmp_path):
    pin_phone(server, tmp_path)
    status, body = push(server, {**PUSH, 'v': 3, 'seq': 39, 'device': PHONE, 'ls': LOGS})
    assert status == 409 and body == {'ok': False, 'state': 'stale-seq', 'seq': 40}, 'same id, stale seq: adopt and retry'
    assert push(server, {**PUSH, 'v': 3, 'seq': 40, 'device': PHONE, 'ls': LOGS})[0] == 200, 'same id, equal seq (beacon)'
    assert push(server, {**PUSH, 'v': 3, 'seq': 41, 'device': PHONE, 'ls': {}})[0] == 200, 'the pinned phone may empty its own log'


def test_an_id_refused_stale_seq_while_unpinned_is_never_pinned(server, tmp_path):
    assert push(server, {**PUSH, 'seq': 40, 'ls': LOGS})[0] == 200, 'an app older than v156: no id, nothing pinned'
    assert pinned_to(tmp_path) is None
    status, body = push(server, {**PUSH, 'v': 3, 'seq': 1, 'device': OTHER, 'ls': LOGS})
    assert status == 409 and body['state'] == 'stale-seq'
    before = (tmp_path / 'device-logs.json').read_bytes()
    status, body = push(server, {**PUSH, 'v': 3, 'seq': 41, 'device': OTHER, 'ls': LOGS})
    assert status == 409 and body['state'] == 'foreign-device', 'the adopted retry neither writes nor pins'
    assert (tmp_path / 'device-logs.json').read_bytes() == before and pinned_to(tmp_path) is None
    pin_phone(server, tmp_path, seq=40)


def test_an_empty_install_is_accepted_but_not_pinned_while_unpinned(server, tmp_path):
    assert push(server, {**PUSH, 'v': 3, 'seq': 1, 'device': OTHER, 'ls': {'dj-workout-log': '[]', 'dj-foodlog-2026-12-24': '[]'}})[0] == 200
    assert pinned_to(tmp_path) is None
    pin_phone(server, tmp_path, seq=2)


def test_a_food_day_alone_is_enough_to_pin(server, tmp_path):
    ls = {'dj-foodlog-2026-12-24': json.dumps([{'id': 'f1', 'n': 'eggs'}])}
    assert push(server, {**PUSH, 'v': 3, 'seq': 1, 'device': PHONE, 'ls': ls})[0] == 200
    assert pinned_to(tmp_path) == PHONE


@pytest.mark.parametrize('dev', ['', 'short', 'x' * 65, 'd-has space-000000', 12345678, ['d-phone0000000000000000000']])
def test_a_malformed_device_id_is_a_400(server, dev):
    assert push(server, {**PUSH, 'v': 3, 'device': dev})[0] == 400


def test_an_unreadable_pin_file_refuses_every_push(server, tmp_path):
    pin_phone(server, tmp_path)
    before = (tmp_path / 'device-logs.json').read_bytes()
    (tmp_path / 'private' / 'device-pin.json').write_text('{torn', encoding='utf-8')
    status, body = push(server, {**PUSH, 'v': 3, 'seq': 41, 'device': PHONE, 'ls': LOGS})
    assert status == 503 and body['state'] == 'pin-unreadable'
    assert (tmp_path / 'device-logs.json').read_bytes() == before
    assert 'device-pin' in (tmp_path / 'serve-error.log').read_text(encoding='utf-8')


def test_clear_then_a_push_re_pins(server, tmp_path):
    tool = device_pin_tool()
    pin_phone(server, tmp_path)
    assert push(server, {**PUSH, 'v': 3, 'seq': 41, 'device': OTHER, 'ls': LOGS})[0] == 409
    lines = []
    assert tool.main(['--show', '--dir', str(tmp_path)], out=lines.append) == 0
    assert PHONE in lines[0]
    assert tool.main(['--clear', '--dir', str(tmp_path)], out=lines.append) == 0
    assert pinned_to(tmp_path) is None
    assert push(server, {**PUSH, 'v': 3, 'seq': 41, 'device': OTHER, 'ls': LOGS})[0] == 200
    assert pinned_to(tmp_path) == OTHER, 're-pinned by the next push with a log'
    (tmp_path / 'private' / 'device-pin.json').write_text('{torn', encoding='utf-8')
    assert tool.main(['--show', '--dir', str(tmp_path)], out=lines.append) == 1
    assert tool.main(['--clear', '--dir', str(tmp_path)], out=lines.append) == 0, '--clear also repairs an unreadable file'
    assert pinned_to(tmp_path) is None


# ---------- v159: restore the phone from the PC ----------

NEW = 'd-newinstall00000000k3x9qz'   # its banner shows K3X9QZ


def restore(srv, device=NEW, headers=None):
    return post(srv, '/restore', json.dumps({'device': device}).encode(), headers or {**JSON_HDRS, **CLIENT})


def grant(app_dir, code='k3x-9qz', *extra):
    lines = []
    rc = device_pin_tool().main(['--grant-restore', code, '--dir', str(app_dir), *extra], out=lines.append)
    return rc, lines


def test_restore_needs_a_grant(server, tmp_path):
    pin_phone(server, tmp_path)
    before = (tmp_path / 'private' / 'device-pin.json').read_bytes()
    assert restore(server) == (403, {'ok': False, 'state': 'no-grant'})
    assert (tmp_path / 'private' / 'device-pin.json').read_bytes() == before


def test_restore_refuses_another_install_and_needs_the_client_header(server, tmp_path):
    pin_phone(server, tmp_path)
    assert grant(tmp_path)[0] == 0
    assert restore(server, OTHER) == (403, {'ok': False, 'state': 'wrong-device'})
    assert restore(server, headers=JSON_HDRS)[0] == 403, 'POST hardening: X-Train-Client required'
    assert restore(server, 'bad id')[0] == 400
    assert json.loads((tmp_path / 'private' / 'device-pin.json').read_text(encoding='utf-8'))['grant']['servedTo'] is None


def test_a_granted_restore_is_served_once_and_the_pin_moves_on_its_restored_push(server, tmp_path):
    pin_phone(server, tmp_path, seq=40)
    mirror = json.loads((tmp_path / 'device-logs.json').read_text(encoding='utf-8'))
    rc, lines = grant(tmp_path)
    assert rc == 0 and 'K3X9QZ' in lines[0]
    status, body = restore(server)
    assert status == 200 and body['ok'] and body['seq'] == 40 and body['ls'] == mirror['ls'] and body['source'] == 'mirror'
    assert restore(server) == (403, {'ok': False, 'state': 'grant-used'}), 'once'
    assert pinned_to(tmp_path) == PHONE, 'not moved before the restored store arrives'
    before = (tmp_path / 'device-logs.json').read_bytes()
    # the empty store the install had before (or after a lost answer): never stale-seq (it would adopt), never pinned
    for seq in (1, 40):
        status, body = push(server, {**PUSH, 'v': 3, 'seq': seq, 'device': NEW, 'ls': {}})
        assert (status, body['state']) == (409, 'foreign-device')
    assert push(server, {**PUSH, 'v': 3, 'seq': 41, 'device': NEW, 'ls': {}})[0] == 409, 'past the seq but no log'
    assert (tmp_path / 'device-logs.json').read_bytes() == before
    assert push(server, {**PUSH, 'v': 3, 'seq': 41, 'device': NEW, 'ls': dict(mirror['ls'])})[0] == 200, 'the restored store'
    st = json.loads((tmp_path / 'private' / 'device-pin.json').read_text(encoding='utf-8'))
    assert st['device'] == NEW and st['grant'] is None, 'the pin moved; the grant is spent'
    assert push(server, {**PUSH, 'v': 3, 'seq': 42, 'device': PHONE, 'ls': LOGS})[0] == 409, 'the old install is foreign now'


def test_restore_from_a_dated_snapshot(server, tmp_path):
    pin_phone(server, tmp_path, seq=40)
    snap = tmp_path / 'private' / 'snapshots' / 'device-logs-2026-12-20.json'
    snap.write_text(json.dumps({'v': 3, 'seq': 12, 'pushedAt': '2026-12-20T20:00:00Z', 'ls': {'dj-workout-log': '[]', 'dj-x': 'old'}}), encoding='utf-8')
    assert grant(tmp_path, 'K3X9QZ', '--from', '2026-12-01')[0] == 1, 'no such snapshot: refused at grant time'
    assert grant(tmp_path, 'K3X9QZ', '--from', '2026-12-20')[0] == 0
    status, body = restore(server)
    assert status == 200 and body['source'] == 'snapshot-2026-12-20' and body['ls']['dj-x'] == 'old'
    assert body['seq'] == 40, "the seq is the mirror's, so the restored push replaces it"


def test_an_expired_grant_is_refused(server, tmp_path):
    pin_phone(server, tmp_path)
    assert grant(tmp_path)[0] == 0
    p = tmp_path / 'private' / 'device-pin.json'
    st = json.loads(p.read_text(encoding='utf-8'))
    st['grant']['expiresAt'] = '2026-01-01T00:00:00Z'
    p.write_text(json.dumps(st), encoding='utf-8')
    assert restore(server) == (403, {'ok': False, 'state': 'grant-expired'})


def test_grant_restore_refuses_a_bad_code_and_show_reports_the_grant(tmp_path):
    assert grant(tmp_path, 'K3X9')[0] == 1 and grant(tmp_path, 'K3X9Q!')[0] == 1
    assert grant(tmp_path, ' k3x 9qz ')[0] == 0
    lines = []
    assert device_pin_tool().main(['--show', '--dir', str(tmp_path)], out=lines.append) == 0
    assert any('restore grant: code K3X9QZ from the mirror, open until' in x for x in lines), lines
    assert device_pin_tool().main(['--from', '2026-12-20', '--show', '--dir', str(tmp_path)], out=lines.append) == 1


def test_a_restore_is_never_served_from_an_unreadable_mirror_and_the_grant_is_kept(server, tmp_path):
    pin_phone(server, tmp_path)
    assert grant(tmp_path)[0] == 0
    (tmp_path / 'device-logs.json').write_text('{torn', encoding='utf-8')
    assert restore(server) == (503, {'ok': False, 'state': 'source-unreadable'})
    assert json.loads((tmp_path / 'private' / 'device-pin.json').read_text(encoding='utf-8'))['grant']['servedTo'] is None


# ---------- v178 ----------

def test_a_post_with_a_foreign_host_is_421_and_writes_nothing(server, tmp_path):
    c = http.client.HTTPConnection('127.0.0.1', server.port, timeout=10)
    c.putrequest('POST', '/push-logs', skip_host=True)
    body = json.dumps(PUSH).encode()
    for k, v in (('Host', 'evil.example'), ('Content-Type', 'application/json'), ('Content-Length', str(len(body)))):
        c.putheader(k, v)
    c.endheaders(body)
    r = c.getresponse(); r.read(); c.close()
    assert r.status == 421 and not (tmp_path / 'device-logs.json').exists()


@pytest.mark.parametrize('name,want', [('clip.mp4', 200), ('clip.MOV', 200), ('clip.m4v', 200),
                                       ('page.html', 415), ('x.svg', 415), ('clip', 415), ('.mp4', 415)])
def test_only_video_files_are_accepted_as_videos(server, tmp_path, name, want):
    status, _ = post(server, '/upload-video?name=' + name, b'0123', {'Content-Type': 'video/mp4', **CLIENT})
    assert status == want, name
    assert ((tmp_path / 'videos').exists() and any((tmp_path / 'videos').iterdir())) == (want == 200)


def test_a_failed_access_log_write_lands_in_the_error_log(server, tmp_path):
    (tmp_path / 'serve-access.log').mkdir()   # the log cannot be opened as a file
    c = http.client.HTTPConnection('127.0.0.1', server.port, timeout=5)
    c.request('GET', '/index.html'); r = c.getresponse(); r.read(); c.close()
    assert r.status == 200, 'logging never breaks a response'
    assert 'access log write failed' in (tmp_path / 'serve-error.log').read_text(encoding='utf-8')


# ---------- v204: a form-check upload ----------

FORM_Q = '/upload-video?name=IMG_0001.MOV&ex=Barbell%20Row&date=2026-12-29&slot=main2&pattern=row&held=0&h=168'
FORM_HDRS = {'Content-Type': 'video/quicktime', **CLIENT}


def form_server(tmp_path):
    (tmp_path / 'app').mkdir(exist_ok=True)
    (tmp_path / 'app' / 'config.js').write_bytes((REPO / 'app' / 'config.js').read_bytes())
    return start(tmp_path)


@pytest.fixture
def fserver(tmp_path, monkeypatch):
    spawned = []
    monkeypatch.setattr(serve.worker_common, 'spawn_if_work', lambda app, p, trig, **k: spawned.append((p.name, trig)) or 'spawned')
    srv = form_server(tmp_path)
    srv.spawned = spawned
    yield srv
    srv.shutdown()
    srv.server_close()


def test_a_form_check_upload_lands_in_private_with_its_job_and_starts_the_worker(fserver, tmp_path):
    status, body = post(fserver, FORM_Q, b'0123456789', FORM_HDRS)
    assert status == 200 and body['ok'] and re.match(r'^fc-\d{8}T\d{6}-[0-9a-f]{6}$', body['job']) and body['bytes'] == 10
    jd = tmp_path / 'private' / 'form-videos'
    assert sorted(os.listdir(jd)) == [body['job'] + '.job.json', body['job'] + '.mov']
    job = json.loads((jd / (body['job'] + '.job.json')).read_text(encoding='utf-8'))
    assert {k: job[k] for k in ('id', 'ex', 'date', 'slot', 'pattern', 'held', 'heightCm', 'video', 'bytes')} == {
        'id': body['job'], 'ex': 'Barbell Row', 'date': '2026-12-29', 'slot': 'main2', 'pattern': 'row', 'held': False,
        'heightCm': 168.0, 'video': body['job'] + '.mov', 'bytes': 10}
    assert not (tmp_path / 'videos').exists(), 'a form-check video never lands in the served videos/ folder'
    assert fserver.spawned == [('form', 'upload')]
    assert serve.public_rel('/private/form-videos/' + body['job'] + '.mov') is None, 'never served'


@pytest.mark.parametrize('bad', ['date=2026-02-30', 'pattern=squat', 'held=yes', 'h=20', 'h=tall', 'ex=a%22b', 'slot=Main%202', 'ex='])
def test_a_bad_form_field_is_a_400_and_nothing_is_written(fserver, tmp_path, bad):
    k = bad.split('=')[0]
    q = re.sub(r'([?&])%s=[^&]*' % k, r'\g<1>' + bad, FORM_Q)
    status, body = post(fserver, q, b'0123456789', FORM_HDRS)
    assert status == 400 and body['state'] == 'bad-form-fields' and body['problems'], (bad, body)
    assert not (tmp_path / 'private' / 'form-videos').exists() and fserver.spawned == []


def test_form_off_refuses_the_upload(fserver, tmp_path):
    (tmp_path / 'form.off').write_text('', encoding='utf-8')
    status, body = post(fserver, FORM_Q, b'0123456789', FORM_HDRS)
    assert status == 503 and body['state'] == 'form-off' and not (tmp_path / 'private' / 'form-videos').exists()


def test_a_plain_video_upload_is_unchanged(fserver, tmp_path):
    status, body = post(fserver, '/upload-video?name=clip.mp4', b'0123', {'Content-Type': 'video/mp4', **CLIENT})
    assert status == 200 and body['saved'] == 'clip.mp4' and 'job' not in body and fserver.spawned == []


# ---------- v205: GET form-replay/<job id>.mp4 ----------

def test_a_form_replay_is_served_with_ranges_and_never_cached(fserver, tmp_path):
    jd = tmp_path / 'private' / 'form-videos'
    jd.mkdir(parents=True)
    jid = 'fc-20261229T152603-3b90bd'
    (jd / (jid + '.replay.mp4')).write_bytes(b'0123456789')
    (jd / (jid + '.mp4')).write_bytes(b'the upload')
    buf = raw(fserver, b'GET /form-replay/%s.mp4 HTTP/1.1\r\nHost: 127.0.0.1\r\nRange: bytes=2-5\r\n\r\n' % jid.encode()
                       + b'GET /form-replay/%s.mp4 HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n' % jid.encode(), reads=2)
    assert statuses(buf) == [206, 200]
    assert b'Content-Range: bytes 2-5/10' in buf and b'\r\n\r\n2345HTTP/1.1 200' in buf and buf.endswith(b'0123456789')
    assert buf.count(b'Content-Type: video/mp4') == 2 and buf.count(b'Cache-Control: no-store') == 2
    # only the replay: never the upload, the job file or the body points, by any spelling
    for path in ('/private/form-videos/%s.mp4' % jid, '/form-replay/%s.replay.mp4' % jid, '/form-replay/%s.job.mp4' % jid,
                 '/form-replay/../private/form-videos/%s.mp4' % jid, '/form-replay/', '/form-replay/x.mp4',
                 '/form-replay/fc-20261229T152603-000000.mp4'):
        assert get_status(fserver, path) == 404, path
