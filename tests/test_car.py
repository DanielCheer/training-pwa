"""v150 gas fills and odometer readings by photo: car_common's rules (config, DJ's words, the full-tank hint, every
check, the rows) and car-log.py end to end with a stand-in Claude and a fake budget-sheet web app on loopback.
Every clock is pinned: `today` is passed in, the worker's now_utc() is monkeypatched. Fixture numbers are fictional."""
import json
import os
import threading
from datetime import datetime, timezone
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

import pytest

from conftest import assert_tmp, load_script

import car_common as cc

CFG = {'model': None, 'enabled': True, 'fullTankHintTotal': 60, 'fullTankHintFrac': 0.75, 'maxKmPerDay': 800,
       'priceCentsRange': [80, 300], 'totalTolAbs': 0.05, 'totalTolFrac': 0.005, 'tripTolKm': 25, 'oilSoonKm': 1000,
       'litresOverTankFrac': 1.05}
TODAY = '2026-12-20'
CAR = {'ok': True, 'month': '2026-12', 'tankL': 55,
       'lastFill': {'date': '2026-12-13', 'total': 0, 'litres': 42.3, 'centsPerL': 133.9, 'odometer': 244000, 'filledTo': 1},
       'readings': [{'date': '2026-12-09', 'km': 243747, 'src': 'fill'}, {'date': '2026-12-13', 'km': 244000, 'src': 'fill'}]}
PUMP = {'total': 58.14, 'litres': 44.076, 'centsPerL': 131.9, 'grade': 'Regular 87', 'otherPricesSeen': [200.9], 'confidence': 'high'}
READ = {'photos': [{'i': 0, 'kind': 'pump'}, {'i': 1, 'kind': 'odometer'}], 'pump': dict(PUMP),
        'odometer': {'km': 244359, 'unit': 'km', 'confidence': 'high'}, 'trip': {'km': 374.2, 'label': 'A', 'confidence': 'high'},
        'gauge': {'level': 1.0, 'confidence': 'high'}, 'receiptDate': None}


def entry(**kw):
    e = {'id': 'c-1766100000000-ab12cd', 'v': 1, 'at': '2026-12-18T23:05:00Z', 'kind': 'fill', 'date': '2026-12-18',
         'dateSrc': 'exif', 'shotAt': '23:01', 'paidBy': 'other', 'full': True, 'text': 'from a quarter',
         'photos': [{'i': 0, 'saved': 'car-c-1766100000000-ab12cd-0.jpg'}, {'i': 1, 'saved': 'car-c-1766100000000-ab12cd-1.jpg'}]}
    e.update(kw)
    return e


def read(**kw):
    r = json.loads(json.dumps(READ))
    for k, v in kw.items():
        if isinstance(v, dict) and isinstance(r.get(k), dict):
            r[k].update(v)
        else:
            r[k] = v
    return r


def codes(probs):
    return sorted(p['code'] for p in probs)


# ---------- config ----------

def write_cfg(d, block):
    (d / 'private').mkdir(exist_ok=True)
    (d / 'private' / 'server.json').write_text(json.dumps({'allowedOrigins': [], **({'car': block} if block is not None else {})}), encoding='utf-8')


def test_config_exact_keys_and_no_block_means_off(tmp_path):
    d = assert_tmp(tmp_path)
    assert cc.load_car_cfg(str(d)) is None, 'no server.json = off'
    write_cfg(d, None)
    assert cc.load_car_cfg(str(d)) is None, 'no "car" block = off, never a default'
    write_cfg(d, CFG)
    assert cc.load_car_cfg(str(d)) == CFG
    for bad in ({k: v for k, v in CFG.items() if k != 'tripTolKm'}, dict(CFG, extra=1)):
        write_cfg(d, bad)
        with pytest.raises(cc.CarConfigError):
            cc.load_car_cfg(str(d))


@pytest.mark.parametrize('k,v', [('model', ''), ('enabled', 1), ('fullTankHintTotal', 0), ('fullTankHintFrac', 1.5),
                                 ('maxKmPerDay', 800.5), ('maxKmPerDay', True), ('totalTolAbs', -1), ('totalTolFrac', 0.5),
                                 ('tripTolKm', '25'), ('oilSoonKm', -5), ('litresOverTankFrac', 0.9),
                                 ('priceCentsRange', [300, 80]), ('priceCentsRange', [80]), ('priceCentsRange', 'x')])
def test_config_every_value_is_typed_and_ranged(tmp_path, k, v):
    d = assert_tmp(tmp_path)
    write_cfg(d, dict(CFG, **{k: v}))
    with pytest.raises(cc.CarConfigError):
        cc.load_car_cfg(str(d))


def test_malformed_server_json_raises(tmp_path):
    d = assert_tmp(tmp_path)
    (d / 'private').mkdir()
    (d / 'private' / 'server.json').write_text('{nope', encoding='utf-8')
    with pytest.raises(cc.CarConfigError):
        cc.load_car_cfg(str(d))


# ---------- DJ's words, the full-tank hint ----------

@pytest.mark.parametrize('text,before,to', [
    ('from a quarter', 0.25, None), ('from 1/4, filled to 3/4', 0.25, 0.75), ('from about half', 0.5, None),
    ('from empty', 0.0, None), ('from E', 0.0, None), ('filled to 3/4', None, 0.75), ('topped up to half', None, 0.5),
    ('from ¾', 0.75, None), ('', None, None), ('cheap gas today', None, None), ('from the station', None, None)])
def test_parse_fill_text(text, before, to):
    assert cc.parse_fill_text(text) == {'gaugeBefore': before, 'filledTo': to}


def test_full_hint():
    e = entry(full=None)
    assert cc.full_hint(read(), e, 55, CFG), 'pump total 58.14 >= 60? no - but 44.076 L >= 0.75 x 55 = 41.25'
    assert cc.full_hint(read(pump={'total': 61, 'litres': None}), e, 55, CFG), 'by the pump total alone'
    assert not cc.full_hint(read(pump={'total': 30, 'litres': 22}), e, 55, CFG), 'below both'
    assert not cc.full_hint(read(), entry(full=False), 55, CFG) and not cc.full_hint(read(), entry(full=True), 55, CFG), \
        'DJ said: never a hint'
    assert cc.full_hint(read(pump={'total': 61, 'litres': None}), entry(full=None, paidBy='other'), 55, CFG), \
        'an unpaid fill hints by the PUMP total (what was put in, not what DJ paid)'


# ---------- validate_fill ----------

def test_a_clean_unpaid_full_fill_posts_total_0_with_the_rule_1_phrase():
    row, probs, hint = cc.validate_fill(read(), entry(), CAR, CFG, TODAY)
    assert probs == [] and not hint
    assert row['tab'] == 'Gas Log' and row['total'] == 0 and row['litres'] == 44.076 and row['centsPerL'] == 131.9
    assert row['odometer'] == 244359 and row['filledTo'] == 1 and row['gaugeBefore'] == 0.25 and row['date'] == '2026-12-18'
    n = row['notes']
    assert 'Pump total $58.14, paid by someone else.' in n and n.startswith('Friday, pump photo: 44.076 L at 131.9¢/L.')
    assert 'Full tank, from about 1/4 (DJ).' in n and 'Odometer 244,359 km (photo).' in n
    assert 'Trip A 374 km vs 359 km since the last fill (+15) (photo).' in n and n.endswith('DJ: "from a quarter" · app')


def test_a_paid_fill_writes_the_pump_total():
    row, probs, _ = cc.validate_fill(read(), entry(paidBy='me'), CAR, CFG, TODAY)
    assert probs == [] and row['total'] == 58.14 and '$58.14, paid by DJ.' in row['notes']


def test_unpaid_without_litres_is_hard_and_offers_total_over_price():
    row, probs, _ = cc.validate_fill(read(pump={'litres': None}), entry(), CAR, CFG, TODAY)
    p = next(p for p in probs if p['code'] == 'unpaid-no-litres')
    assert row is None and p['hard'] and p['suggest'] == round(58.14 / 131.9 * 100, 3)
    c = {'date': '2026-12-18', 'pumpTotal': 58.14, 'paid': 0, 'litres': p['suggest'], 'centsPerL': 131.9,
         'odometer': 244359, 'full': True, 'litresCalc': True, 'at': '2026-12-18T23:10:00Z'}
    row, probs, _ = cc.validate_fill(read(pump={'litres': None}), entry(confirmed=c), CAR, CFG, TODAY)
    assert probs == [] and row['litres'] == p['suggest'] and 'Litres from pump total ÷ price.' in row['notes']
    row, probs, _ = cc.validate_fill(read(pump={'litres': None}), entry(confirmed=dict(c, litres=None)), CAR, CFG, TODAY)
    assert codes(probs) == ['unpaid-no-litres'], 'confirming without litres is still refused (hard)'


@pytest.mark.parametrize('total,expect', [(58.18, []), (58.20, ['total-mismatch']), (80.0, ['total-mismatch'])])
def test_total_tolerance(total, expect):
    # in or out of tol = max(totalTolAbs, totalTolFrac x total) of litres x price (58.136)
    _, probs, _ = cc.validate_fill(read(pump={'total': total}), entry(paidBy='me'), CAR, CFG, TODAY)
    got = [c for c in codes(probs) if c in ('total-mismatch', 'price-label')]
    tol = max(CFG['totalTolAbs'], CFG['totalTolFrac'] * total)
    assert got == (['total-mismatch'] if abs(total - 44.076 * 1.319) > tol else [])


def test_the_diesel_price_trap_is_a_price_label_with_the_right_price():
    r = read(pump={'centsPerL': 200.9, 'otherPricesSeen': [131.9]})
    _, probs, _ = cc.validate_fill(r, entry(), CAR, CFG, TODAY)
    p = next(p for p in probs if p['code'] == 'price-label')
    assert p['suggest'] == 131.9 and not p['hard'] and 'total-mismatch' not in codes(probs)


def test_a_cut_off_total_still_writes_0_for_an_unpaid_fill_and_asks():
    _, probs, _ = cc.validate_fill(read(pump={'total': None}), entry(), CAR, CFG, TODAY)
    assert codes(probs) == ['total-missing'] and 'for the Notes' in probs[0]['msg']
    assert cc.fill_values(read(pump={'total': None}), entry())['paid'] == 0, 'rule 1: never blank (the sheet would compute a cost)'
    c = {'date': '2026-12-18', 'litres': 44.076, 'centsPerL': 131.9, 'odometer': 244359, 'full': True}
    row, probs, _ = cc.validate_fill(read(pump={'total': None}), entry(confirmed=c), CAR, CFG, TODAY)
    assert probs == [] and row['total'] == 0 and 'Paid by someone else.' in row['notes']
    _, probs, _ = cc.validate_fill(read(pump={'total': None}), entry(paidBy='me'), CAR, CFG, TODAY)
    assert codes(probs) == ['total-missing'] and 'what you paid' in probs[0]['msg']


def test_soft_checks():
    assert 'price-range' in codes(cc.validate_fill(read(pump={'centsPerL': 31.9, 'total': 14.06}), entry(), CAR, CFG, TODAY)[1])
    assert 'litres-over-tank' in codes(cc.validate_fill(read(pump={'litres': 60, 'total': 79.14}), entry(), CAR, CFG, TODAY)[1])
    assert 'low-confidence' in codes(cc.validate_fill(read(pump={'confidence': 'low'}), entry(), CAR, CFG, TODAY)[1])
    assert 'receipt-date' in codes(cc.validate_fill(read(receiptDate='2026-12-17'), entry(), CAR, CFG, TODAY)[1])
    assert 'litres-missing' in codes(cc.validate_fill(read(pump={'litres': None}), entry(paidBy='me'), CAR, CFG, TODAY)[1])
    _, probs, hint = cc.validate_fill(read(), entry(full=None), CAR, CFG, TODAY)
    assert codes(probs) == ['full-hint'] and hint


def test_hard_checks_date_future_and_out_of_order_even_when_confirmed():
    c = {'date': '2026-12-21', 'pumpTotal': 58.14, 'paid': 0, 'litres': 44.076, 'centsPerL': 131.9, 'odometer': 244359, 'full': True}
    assert codes(cc.validate_fill(read(), entry(confirmed=c), CAR, CFG, TODAY)[1]) == ['date-future'], 'today is injected'
    old = dict(c, date='2026-12-12', odometer=None, noOdometer=True)
    _, probs, _ = cc.validate_fill(read(), entry(confirmed=old), CAR, CFG, TODAY)
    assert codes(probs) == ['out-of-order'] and 'Dec 13' in probs[0]['msg'] and probs[0]['hard']


def test_odometer_checks():
    assert 'odometer-low' in codes(cc.validate_fill(read(odometer={'km': 243999}), entry(), CAR, CFG, TODAY)[1])
    assert 'odometer-jump' in codes(cc.validate_fill(read(odometer={'km': 248100}, trip=None), entry(), CAR, CFG, TODAY)[1]), \
        '4,100 km in 5 days > 800/day'
    p = cc.validate_fill(read(odometer={'unit': 'mi'}), entry(), CAR, CFG, TODAY)[1]
    assert 'odometer-unit' in codes(p) and next(x for x in p if x['code'] == 'odometer-unit')['hard']
    assert 'odometer-first' in codes(cc.validate_fill(read(trip=None), entry(), dict(CAR, readings=[], lastFill=None), CFG, TODAY)[1])


def test_trip_only_leaves_the_odometer_blank_and_asks():
    row, probs, _ = cc.validate_fill(read(odometer=None), entry(), CAR, CFG, TODAY)
    p = next(p for p in probs if p['code'] == 'odometer-missing')
    assert row is None and not p['hard'] and 'only the trip meter' in p['msg']
    c = {'date': '2026-12-18', 'pumpTotal': 58.14, 'paid': 0, 'litres': 44.076, 'centsPerL': 131.9, 'full': True, 'noOdometer': True}
    row, probs, _ = cc.validate_fill(read(odometer=None), entry(confirmed=c), CAR, CFG, TODAY)
    assert probs == [] and 'odometer' not in row and 'No odometer (DJ).' in row['notes'] and 'Trip A 374 km (photo).' in row['notes']


@pytest.mark.parametrize('trip_km,ok', [(380, True), (384, True), (385, False), (334, True), (333, False)])
def test_trip_tolerance(trip_km, ok):
    _, probs, _ = cc.validate_fill(read(trip={'km': trip_km}), entry(), CAR, CFG, TODAY)
    assert ('trip-mismatch' not in codes(probs)) is ok


@pytest.mark.parametrize('shape', [None, {'km': 374.2, 'label': 'A', 'confidence': 'high'}, {'km': 244359, 'label': None, 'confidence': 'high'},
                                   {'km': 12, 'label': 'B', 'confidence': 'low'}])
@pytest.mark.parametrize('odo', [None, {'km': 244359, 'unit': 'km', 'confidence': 'high'}])
@pytest.mark.parametrize('confirmed', [False, True])
def test_the_trip_reading_never_lands_in_the_odometer(shape, odo, confirmed):
    c = {'date': '2026-12-18', 'pumpTotal': 58.14, 'paid': 0, 'litres': 44.076, 'centsPerL': 131.9, 'full': True,
         'odometer': odo['km'] if odo else None, 'noOdometer': odo is None} if confirmed else None   # the form is prefilled from the read
    e = entry(confirmed=c) if c else entry()
    row, _, _ = cc.validate_fill(read(odometer=odo, trip=shape), e, CAR, CFG, TODAY)
    if row is not None:
        assert row.get('odometer') == (odo['km'] if odo else None), 'only an odometer read (or DJ) fills the odometer'
    v = cc.fill_values(read(odometer=odo, trip=shape), e)
    assert v['odometer'] == (odo['km'] if odo else None)


def test_confirmed_skips_soft_checks_and_keeps_hard_ones():
    c = {'date': '2026-12-18', 'pumpTotal': 90.0, 'paid': 0, 'litres': 44.076, 'centsPerL': 131.9, 'odometer': 244359, 'full': None}
    row, probs, _ = cc.validate_fill(read(pump={'confidence': 'low'}), entry(full=None, confirmed=c), CAR, CFG, TODAY)
    assert probs == [] and row['total'] == 0 and 'filledTo' not in row, 'mismatch / low-confidence / full-hint are soft'
    row, probs, _ = cc.validate_fill(read(), entry(confirmed=dict(c, odometer=243000)), CAR, CFG, TODAY)
    assert codes(probs) == ['odometer-low']
    row, probs, _ = cc.validate_fill(read(), entry(confirmed=dict(c, odometer=247000)), CAR, CFG, TODAY)
    assert probs == [] and row['odometer'] == 247000, 'a confirmed odometer jump is DJ\'s answer, not asked again'
    row, probs, _ = cc.validate_fill(read(), entry(confirmed=c), dict(CAR, readings=[], lastFill=None), CFG, TODAY)
    assert probs == [], 'the first reading, confirmed'


def test_a_late_report_carries_the_fills_date():
    row, probs, _ = cc.validate_fill(read(), entry(date='2026-12-18', dateSrc='typed'), CAR, CFG, '2026-12-19')
    assert probs == [] and row['date'] == '2026-12-18' and row['notes'].startswith('Friday')


def test_not_full_is_the_default_and_full_only_from_dj():
    row, probs, _ = cc.validate_fill(read(pump={'total': 20, 'litres': 15.163}, trip=None), entry(full=False, text='filled to 3/4'),
                                     CAR, CFG, TODAY)
    assert probs == [] and row['filledTo'] == 0.75
    row, _, _ = cc.validate_fill(read(pump={'total': 20, 'litres': 15.163}, trip=None), entry(full=False, text='filled to full'),
                                 CAR, CFG, TODAY)
    assert 'filledTo' not in row, 'a note never makes a full tank: only the chip or the form does'


# ---------- odometer-only ----------

def test_form_values_never_offer_miles_as_km():
    v = cc.form_values(read(odometer={'unit': 'mi', 'km': 151838}), entry())
    assert v['odometer'] is None and v['paid'] == 0 and v['gaugeBefore'] == 0.25
    assert cc.form_values(None, entry(text='filled to 3/4'))['filledTo'] == 0.75, 'read-failed: DJ\'s words still parsed'
    e = entry(kind='odometer', paidBy=None, full=None)
    assert cc.form_values(read(pump=None), e) == {'date': '2026-12-18', 'odometer': 244359, 'fillDate': None}


def test_odometer_entry():
    e = entry(kind='odometer', paidBy=None, full=None, text='', date='2026-12-20')
    row, probs, _ = cc.validate_odometer(read(pump=None, trip=None, odometer={'km': 244539}), e, CAR, CFG, TODAY)
    assert probs == [] and row == {'tab': 'Odometer', 'id': e['id'], 'date': '2026-12-20', 'odometer': 244539,
                                   'notes': 'Sunday, odometer 244,539 km (photo). · app'}
    row, probs, _ = cc.validate_odometer(read(pump=None, odometer=None), e, CAR, CFG, TODAY)
    assert row is None and codes(probs) == ['odometer-missing'] and probs[0]['hard']
    c = {'date': '2026-12-18', 'odometer': 244359, 'fillDate': '2026-12-18'}
    row, probs, _ = cc.validate_odometer(read(pump=None, odometer=None), dict(e, confirmed=c), CAR, CFG, TODAY)
    assert probs == [] and row['fillDate'] == '2026-12-18' and '(typed)' in row['notes']


# ---------- the request channel ----------

def ls_of(*entries):
    return {'dj-car-log': json.dumps(list(entries))}


def test_parse_car_log_skips_malformed_entries_with_a_reason():
    good = entry()
    bad = [dict(good, id='x'), dict(good, id='c-2-a', kind='wash'), dict(good, id='c-3-a', paidBy=None),
           dict(good, id='c-4-a', photos=[]), dict(good, id='c-5-a', photos=[{'i': 0, 'saved': '../x.jpg'}]), 'str']
    ok, skipped = cc.parse_car_log(ls_of(good, *bad))
    assert [e['id'] for e in ok] == [good['id']] and len(skipped) == len(bad)
    assert dict(skipped)['c-3-a'] == 'fill without who paid'


def test_car_work():
    e = entry(photos=[{'i': 0, 'queued': True}, {'i': 1, 'queued': True}])
    have = set()
    exists = lambda n: n in have
    assert [x['id'] for x in cc.car_work(ls_of(e), {}, exists)['waiting']] == [e['id']], 'waiting until every photo landed'
    have.update({cc.car_photo_name(e['id'], 0)})
    assert cc.car_work(ls_of(e), {}, exists)['waiting']
    have.update({cc.car_photo_name(e['id'], 1)})
    assert [x['id'] for x in cc.car_work(ls_of(e), {}, exists)['read']] == [e['id']]
    st = {'entries': {e['id']: {'state': 'post-failed', 'sig': cc.input_sig(e), 'photoSig': cc.photo_sig(e), 'read': READ}}}
    w = cc.car_work(ls_of(e), st, exists)
    assert not w['read'] and [x['id'] for x in w['post']] == [e['id']], 'an unchanged photoSig is never re-read'
    st['entries'][e['id']]['state'] = 'needs-confirm'
    assert not any(cc.car_work(ls_of(e), st, exists)[k] for k in ('read', 'post')), 'waits for DJ'
    conf = dict(e, confirmed={'date': e['date'], 'paid': 0, 'pumpTotal': 58.14, 'litres': 44.076})
    assert [x['id'] for x in cc.car_work(ls_of(conf), st, exists)['post']] == [e['id']], 'confirmed -> post'
    assert not any(cc.car_work(ls_of(dict(e, cancelled=True)), {}, exists).values()), 'cancelled is dropped'
    assert not cc.car_work(ls_of(dict(e, done={'state': 'logged', 'at': 'x'})), {}, exists)['read']


# ---------- e2e: car-log.py with a stand-in Claude and a fake budget sheet ----------

class FakeSheet:
    """GET -> {ok, v, car}; POST -> Id dedupe + manual-match on (date, total, litres) of `hand` rows + out-of-order."""
    def __init__(self):
        self.v, self.mode, self.posts, self.ids, self.hand, self.rows = 2, 'ok', [], set(), [], []
        self.car = json.loads(json.dumps(CAR))
        fake = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a): pass

            def _send(self, obj, code=200):
                b = json.dumps(obj).encode()
                self.send_response(code); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)

            def do_GET(self):
                if fake.mode == 'down':
                    return self._send({}, 500)
                out = {'ok': True, 'v': fake.v, 'month': '2026-12'}
                if fake.v >= 2:
                    out['car'] = fake.car
                self._send(out)

            def do_POST(self):
                body = json.loads(self.rfile.read(int(self.headers['Content-Length'])))
                if fake.mode == 'down':
                    return self._send({}, 500)
                fake.posts.append(body)
                res = []
                for r in body['rows']:
                    if r['id'] in fake.ids:
                        res.append({'id': r['id'], 'state': 'duplicate'}); continue
                    if not r.get('force') and any(h['date'] == r['date'] and h['total'] == r.get('total') for h in fake.hand):
                        res.append({'id': r['id'], 'state': 'manual-match', 'row': 14}); continue
                    if r['tab'] == 'Gas Log' and r['date'] < fake.car['lastFill']['date']:
                        res.append({'id': r['id'], 'state': 'out-of-order', 'lastDate': fake.car['lastFill']['date']}); continue
                    fake.ids.add(r['id']); fake.rows.append(r)
                    res.append({'id': r['id'], 'state': 'added', 'row': 15})
                self._send({'ok': True, 'v': 2, 'dryRun': False, 'results': res})

        self.srv = ThreadingHTTPServer(('127.0.0.1', 0), H)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = 'http://127.0.0.1:%d/exec' % self.srv.server_address[1]


NOW = datetime(2026, 12, 19, 17, 0, tzinfo=timezone.utc)   # noon in the Americas: the same local day on any CI zone


@pytest.fixture
def world(tmp_path, monkeypatch):
    d = assert_tmp(tmp_path)
    sheet = FakeSheet()
    write_cfg(d, CFG)
    (d / 'private' / 'budget.json').write_text(json.dumps({'url': sheet.url, 'key': 'k' * 24}), encoding='utf-8')
    (d / 'private' / 'car-photos').mkdir()
    mod = load_script('car-log.py', [str(d), '--trigger=push'])
    monkeypatch.setattr(mod, 'now_utc', lambda: NOW)
    calls = []
    answer = {'value': None}

    def fake_claude(prompt, model):
        calls.append(prompt)
        a = answer['value']
        if callable(a):
            return a(len(calls))
        return a

    monkeypatch.setattr(mod, 'run_claude', fake_claude)

    class W:
        pass
    w = W()
    w.d, w.sheet, w.mod, w.calls, w.answer = d, sheet, mod, calls, answer

    def push(*entries):
        (d / 'device-logs.json').write_text(json.dumps({'v': 2, 'pushedAt': '2026-12-19T16:59:00Z', 'seq': 1,
                                                        'ls': ls_of(*entries)}), encoding='utf-8')
        for e in entries:
            for p in e.get('photos', []):
                (d / 'private' / 'car-photos' / cc.photo_file(e, p)).write_bytes(b'jpeg')
    w.push = push
    w.run = lambda: mod.main(now=NOW)
    w.state = lambda: json.loads((d / 'car-state.json').read_text(encoding='utf-8'))
    yield w
    sheet.srv.shutdown(); sheet.srv.server_close()


def good_answer(e, **kw):
    a = {'id': e['id'], 'photos': READ['photos'], 'pump': dict(PUMP), 'odometer': READ['odometer'], 'trip': READ['trip'],
         'gauge': READ['gauge'], 'receiptDate': None}
    a.update(kw)
    return json.dumps(a), None


def test_e2e_logged_then_duplicate(world):
    e = entry()
    world.push(e)
    world.answer['value'] = good_answer(e)
    assert world.run() == 0
    st = world.state()
    s = st['entries'][e['id']]
    assert s['state'] == 'logged' and s['posted']['row'] == 15 and st['lastPostAt'] == '2026-12-19T17:00:00Z'
    row = world.sheet.rows[0]
    assert row['total'] == 0 and row['litres'] == 44.076 and 'paid by someone else' in row['notes']
    assert len(world.calls) == 1 and os.path.join(str(world.d), 'private', 'car-photos', 'car-') in world.calls[0] and 'Read tool' in world.calls[0]
    assert st['cfg'] == {'oilSoonKm': 1000} and st['scriptV'] == 2
    # the phone re-confirms the same entry (say after a lost answer): the sheet dedups by Id, Claude is not asked again
    world.push(dict(e, confirmed={'date': e['date'], 'pumpTotal': 58.14, 'paid': 0, 'litres': 44.076, 'centsPerL': 131.9,
                                  'odometer': 244359, 'full': True}))
    assert world.run() == 0 and world.state()['entries'][e['id']]['state'] == 'duplicate' and len(world.calls) == 1


def test_e2e_manual_match_then_force(world):
    e = entry()
    world.sheet.hand.append({'date': '2026-12-18', 'total': 0})
    world.push(e)
    world.answer['value'] = good_answer(e)
    world.run()
    assert world.state()['entries'][e['id']]['state'] == 'manual-match' and not world.sheet.rows
    c = {'date': e['date'], 'pumpTotal': 58.14, 'paid': 0, 'litres': 44.076, 'centsPerL': 131.9, 'odometer': 244359,
         'full': True, 'force': True}
    world.push(dict(e, confirmed=c))
    world.run()
    assert world.state()['entries'][e['id']]['state'] == 'logged' and world.sheet.rows[0]['force'] is True


def test_e2e_limit_backs_off_and_posts_nothing(world):
    e = entry()
    world.push(e)
    world.answer['value'] = (None, "claude error: You've hit your session limit · resets 7am (America/Toronto)")
    assert world.run() == 1
    st = world.state()
    assert st['entries'][e['id']]['state'] == 'read-failed' and st['limit'] is True and st['autoRetryAt'] > '2026-12-19T17:00:00Z'
    assert not world.sheet.posts
    world.run()
    assert len(world.calls) == 1, 'backed off: no second call'


def test_e2e_sheet_down_keeps_the_read_and_retries_only_the_post(world):
    e = entry()
    world.push(e)
    world.answer['value'] = good_answer(e)
    world.sheet.mode = 'down'
    world.run()
    s = world.state()['entries'][e['id']]
    assert s['state'] == 'post-failed' and s['read']['pump']['litres'] == 44.076
    world.sheet.mode = 'ok'
    world.run()
    assert world.state()['entries'][e['id']]['state'] == 'logged' and len(world.calls) == 1, 'the post retried alone'


def test_e2e_old_script_waits(world):
    e = entry()
    world.push(e)
    world.answer['value'] = good_answer(e)
    world.sheet.v = 1
    world.run()
    assert world.state()['entries'][e['id']]['state'] == 'script-old' and not world.sheet.posts


def test_e2e_malformed_answer_is_asked_once_then_read_failed(world):
    e = entry()
    world.push(e)
    world.answer['value'] = ('Sure! The pump says about 58 dollars.', None)
    world.run()
    s = world.state()['entries'][e['id']]
    assert len(world.calls) == 2 and 'previous answer was rejected' in world.calls[1]
    assert s['state'] == 'read-failed' and s['error'].startswith('invalid-output')


def test_e2e_a_decimal_odometer_is_rejected_as_a_trip(world):
    e = entry()
    world.push(e)
    world.answer['value'] = lambda n: good_answer(e, odometer={'km': 374.2, 'unit': 'km', 'confidence': 'high'}) if n == 1 else good_answer(e, odometer=None)
    world.run()
    s = world.state()['entries'][e['id']]
    assert len(world.calls) == 2 and s['state'] == 'needs-confirm' and 'odometer-missing' in [p['code'] for p in s['problems']]


def test_e2e_a_late_report_carries_the_fills_date(world):
    e = entry(date='2026-12-18', dateSrc='typed', at='2026-12-19T16:00:00Z')
    world.push(e)
    world.answer['value'] = good_answer(e)
    world.run()
    assert world.sheet.rows[0]['date'] == '2026-12-18'


def test_e2e_needs_confirm_and_out_of_order(world):
    e = entry(full=None)
    world.push(e)
    world.answer['value'] = good_answer(e)
    world.run()
    s = world.state()['entries'][e['id']]
    assert s['state'] == 'needs-confirm' and s['hint'] is True and not world.sheet.posts
    assert s['values'] == {'date': '2026-12-18', 'pumpTotal': 58.14, 'paid': 0, 'litres': 44.076, 'centsPerL': 131.9,
                           'full': None, 'gaugeBefore': 0.25, 'filledTo': None, 'noOdometer': False, 'litresCalc': False,
                           'odometer': 244359}, 'the form starts from the read, with "from a quarter" already parsed'
    old = entry(id='c-2-old', date='2026-12-12', photos=[], confirmed={'date': '2026-12-12', 'pumpTotal': 20, 'paid': 20,
                                                                         'litres': 15, 'centsPerL': 133.3, 'noOdometer': True})
    world.push(e, old)
    world.run()
    s = world.state()['entries']['c-2-old']
    assert s['state'] == 'needs-confirm' and [p['code'] for p in s['problems']] == ['out-of-order']


def test_the_phone_and_the_pc_share_the_entry_limits():
    """app/config.js CAR_LIMITS is the phone's copy of MAX_PHOTOS / MAX_TEXT (and the upload route's one-digit index)."""
    import os, re
    src = open(os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'app', 'config.js'), encoding='utf-8').read()
    m = re.search(r'CAR_LIMITS=\{photos:(\d+),text:(\d+)\}', src)
    assert m and (int(m.group(1)), int(m.group(2))) == (cc.MAX_PHOTOS, cc.MAX_TEXT) and cc.MAX_PHOTOS <= 10
