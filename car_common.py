#!/usr/bin/env python3
# DJ Training - v150 gas fills and odometer readings by photo: the rules shared by serve.py (when to wake the
# worker, the photo-name rule) and car-log.py (what needs doing, the checks, the row the sheet gets).
# Pure: no I/O except load_car_cfg. One copy of each rule, so the server and the worker can't drift apart.
#
# The four rules this module exists to keep (each was broken by hand once):
#   1. Spend is what DJ paid: a fill someone else paid for is written with Total $ 0 (never blank: the sheet
#      would compute a cost) and its litres are mandatory (with 0 and no litres the sheet records 0 L).
#   2. "Full tank" is only ever DJ's word (the chip or the confirm form); a missed full widens a stretch, a false
#      one corrupts L/100 km, so "not full" is the default and the gauge in a photo is a hint, never written.
#   3. A trip meter is never the odometer: it is its own read, a cross-check, and lives only in the Notes.
#   4. A fill dated before the sheet's last fill is never appended (km since last fill and L/100 km are positional).

import hashlib, json, os, re
from datetime import date as _date

CAR_KEYS = ('model', 'enabled', 'fullTankHintTotal', 'fullTankHintFrac', 'maxKmPerDay', 'priceCentsRange',
            'totalTolAbs', 'totalTolFrac', 'tripTolKm', 'oilSoonKm', 'litresOverTankFrac')
# key -> (low, high, whole number?): every threshold the checks use comes from the block; nothing here is a default
CAR_RANGES = {'fullTankHintTotal': (1, 1000, False), 'fullTankHintFrac': (0.05, 1, False),
              'maxKmPerDay': (1, 5000, True), 'totalTolAbs': (0, 5, False), 'totalTolFrac': (0, 0.2, False),
              'tripTolKm': (0, 1000, False), 'oilSoonKm': (0, 50000, True), 'litresOverTankFrac': (1, 2, False)}
ENTRY_ID_RX = re.compile(r'^c-[0-9]+-[a-z0-9]+$')
DATE_RX = re.compile(r'^\d{4}-\d{2}-\d{2}$')
MAX_PHOTOS = 10            # photo index 0-9 (the upload route's own bound)
MAX_TEXT = 500
KINDS = ('fill', 'odometer')
PHOTO_KINDS = ('pump', 'receipt', 'odometer', 'trip', 'other')
CONF = ('high', 'low')
DONE_STATES = ('logged', 'duplicate')                     # the row is in the sheet
TERMINAL = DONE_STATES + ('out-of-order',)                # nothing more the worker can do with these inputs
ASK_STATES = ('needs-confirm', 'manual-match', 'read-failed', 'out-of-order')   # the phone has to act
STATE_KEEP = 40            # car-state.json keeps the newest N entries (by count, not by clock)
WEEKDAYS = ('Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday')


class CarConfigError(ValueError):
    """The "car" block in private/server.json is malformed. Never guessed: the caller fails loud."""


def server_config_path(app_dir):
    return os.path.join(app_dir, 'private', 'server.json')


def _num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and abs(v) != float('inf')


def load_car_cfg(app_dir):
    """-> the "car" block, or None when server.json or the block is absent (the feature is off). Exact key set,
    every value typed and ranged; anything else raises CarConfigError."""
    path = server_config_path(app_dir)
    try:
        with open(path, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
    except FileNotFoundError:
        return None
    except (OSError, ValueError) as ex:
        raise CarConfigError('%s is unreadable: %s' % (path, ex))
    c = cfg.get('car') if isinstance(cfg, dict) else None
    if c is None:
        return None
    if not isinstance(c, dict) or set(c) != set(CAR_KEYS):
        raise CarConfigError('"car" needs exactly %s' % ', '.join(CAR_KEYS))
    if not (c['model'] is None or (isinstance(c['model'], str) and c['model'].strip())):
        raise CarConfigError('car.model must be null (the claude CLI default) or a model name')
    if not isinstance(c['enabled'], bool):
        raise CarConfigError('car.enabled must be true or false')
    for k, (lo, hi, whole) in CAR_RANGES.items():
        v = c[k]
        if not (_num(v) and lo <= v <= hi and (not whole or isinstance(v, int))):
            raise CarConfigError('car.%s must be a %s %g-%g' % (k, 'whole number' if whole else 'number', lo, hi))
    pr = c['priceCentsRange']
    if not (isinstance(pr, list) and len(pr) == 2 and all(_num(x) for x in pr) and 0 < pr[0] < pr[1] <= 1000):
        raise CarConfigError('car.priceCentsRange must be [low, high] cents per litre, 0 < low < high <= 1000')
    return dict(c)


def car_photo_name(entry_id, i):
    """The one file-name rule for a car photo (serve.py saves it, the worker reads it)."""
    if not (isinstance(entry_id, str) and ENTRY_ID_RX.match(entry_id)) or not (isinstance(i, int) and 0 <= i < MAX_PHOTOS):
        raise ValueError('bad car photo id/index')
    return 'car-%s-%d.jpg' % (entry_id, i)


# ---------- the phone's request channel: dj-car-log ----------

def _entry_problem(e):
    """Why a dj-car-log entry is unusable, or None. Never repaired or guessed."""
    if not isinstance(e, dict):
        return 'not an object'
    if not (isinstance(e.get('id'), str) and ENTRY_ID_RX.match(e['id'])):
        return 'bad id'
    if e.get('v') != 1:
        return 'unknown version'
    if e.get('kind') not in KINDS:
        return 'bad kind'
    if not (isinstance(e.get('date'), str) and DATE_RX.match(e['date'])):
        return 'bad date'
    if e.get('dateSrc') not in ('exif', 'today', 'typed'):
        return 'bad dateSrc'
    if e['kind'] == 'fill':
        if e.get('paidBy') not in ('me', 'other'):
            return 'fill without who paid'
        if e.get('full') not in (True, False, None):
            return 'bad full'
    if not isinstance(e.get('text', ''), str) or len(e.get('text', '')) > MAX_TEXT:
        return 'bad text'
    ph = e.get('photos')
    if not isinstance(ph, list) or len(ph) > MAX_PHOTOS:
        return 'bad photos'
    seen = set()
    for p in ph:
        if not (isinstance(p, dict) and isinstance(p.get('i'), int) and not isinstance(p.get('i'), bool)
                and 0 <= p['i'] < MAX_PHOTOS and p['i'] not in seen):
            return 'bad photo index'
        seen.add(p['i'])
        if 'saved' in p and not (isinstance(p['saved'], str)
                                 and re.match(r'^car-%s-%d(-\d+)?\.jpg$' % (re.escape(e['id']), p['i']), p['saved'])):
            return 'bad saved photo name'
    if 'confirmed' in e and not isinstance(e['confirmed'], dict):
        return 'bad confirmed'
    if not ph and not isinstance(e.get('confirmed'), dict):
        return 'no photos and nothing typed'
    return None


def parse_car_log(ls):
    """-> (entries, invalid): the usable dj-car-log entries and [(id or '?', reason)] for the rest."""
    raw = ls.get('dj-car-log') if isinstance(ls, dict) else None
    if not raw:
        return [], []
    try:
        arr = json.loads(raw) if isinstance(raw, str) else raw
    except ValueError:
        return [], [('?', 'dj-car-log is not JSON')]
    if not isinstance(arr, list):
        return [], [('?', 'dj-car-log is not a list')]
    good, bad = [], []
    for e in arr:
        why = _entry_problem(e)
        if why:
            bad.append((e.get('id') if isinstance(e, dict) and isinstance(e.get('id'), str) else '?', why))
        else:
            good.append(e)
    return good, bad


def is_open(e):
    return not e.get('cancelled') and not isinstance(e.get('done'), dict)


def photo_file(e, p):
    return p.get('saved') or car_photo_name(e['id'], p['i'])


def photo_sig(e):
    return '|'.join(photo_file(e, p) for p in sorted(e.get('photos') or [], key=lambda p: p['i']))


def input_sig(e):
    """What the worker's answer for this entry depends on. A change (a confirm, a new photo) = look again."""
    keep = {k: e.get(k) for k in ('kind', 'date', 'paidBy', 'full', 'text', 'confirmed')}
    keep['photos'] = photo_sig(e)
    return hashlib.sha1(json.dumps(keep, sort_keys=True, ensure_ascii=False).encode('utf-8')).hexdigest()[:16]


def car_work(ls, state, photo_exists):
    """The one "what needs doing" rule (serve.py and the worker share it). photo_exists(file name) -> bool.
    -> {'read': [entry], 'post': [entry], 'waiting': [entry], 'invalid': [(id, why)]}:
       read    = Claude must look at its photos (new, the photos changed, or the last read failed);
       post    = the numbers are known (a kept read, or DJ's typed / confirmed values): check and send them;
       waiting = a photo has not landed on the PC yet.
    An entry the worker already answered (logged, duplicate, out-of-order, or waiting on DJ) is skipped until it
    changes on the phone."""
    entries, invalid = parse_car_log(ls)
    prev = state.get('entries') if isinstance(state, dict) else None
    prev = prev if isinstance(prev, dict) else {}
    out = {'read': [], 'post': [], 'waiting': [], 'invalid': invalid}
    for e in entries:
        if not is_open(e):
            continue
        s = prev.get(e['id']) if isinstance(prev.get(e['id']), dict) else {}
        if s.get('sig') == input_sig(e) and s.get('state') in TERMINAL + ('needs-confirm', 'manual-match'):
            continue
        if isinstance(e.get('confirmed'), dict):
            out['post'].append(e)
        elif not all(photo_exists(photo_file(e, p)) for p in e['photos']):
            out['waiting'].append(e)
        elif s.get('photoSig') == photo_sig(e) and isinstance(s.get('read'), dict):
            out['post'].append(e)                          # a re-run never re-pays Claude for the same photos
        else:
            out['read'].append(e)
    return out


# ---------- Claude's answer ----------

def _opt_num(o, k, lo, hi):
    v = o.get(k)
    return v is None or (_num(v) and lo <= v <= hi)


def validate_read(obj, entry):
    """Claude's JSON answer for one entry -> (read, None) or (None, why). Shape only; never repaired."""
    if not isinstance(obj, dict):
        return None, 'not a JSON object'
    if obj.get('id') != entry['id']:
        return None, 'wrong id'
    ph = obj.get('photos')
    if not (isinstance(ph, list) and all(isinstance(p, dict) and isinstance(p.get('i'), int) and p.get('kind') in PHOTO_KINDS for p in ph)):
        return None, 'photos must be [{i, kind}]'
    out = {'photos': [{'i': p['i'], 'kind': p['kind']} for p in ph]}
    pump = obj.get('pump')
    if pump is not None:
        others = pump.get('otherPricesSeen', []) if isinstance(pump, dict) else None
        if not (isinstance(pump, dict) and pump.get('confidence') in CONF and _opt_num(pump, 'total', 0, 1000)
                and _opt_num(pump, 'litres', 0, 500) and _opt_num(pump, 'centsPerL', 1, 2000)
                and (pump.get('grade') is None or isinstance(pump.get('grade'), str))
                and isinstance(others, list) and all(_num(x) for x in others)):
            return None, 'pump must be {total, litres, centsPerL, grade, otherPricesSeen[], confidence}'
        pump = {k: pump.get(k) for k in ('total', 'litres', 'centsPerL', 'grade', 'confidence')}
        pump['otherPricesSeen'] = list(others)
    out['pump'] = pump
    odo = obj.get('odometer')
    if odo is not None:
        if not (isinstance(odo, dict) and odo.get('confidence') in CONF and odo.get('unit') in ('km', 'mi') and _num(odo.get('km'))):
            return None, 'odometer must be {km, unit, confidence}'
        if odo['km'] != int(odo['km']) or odo['km'] < 0:
            return None, 'odometer km must be a whole number (a reading with a decimal is the trip meter)'
        odo = {'km': int(odo['km']), 'unit': odo['unit'], 'confidence': odo['confidence']}
    out['odometer'] = odo
    trip = obj.get('trip')
    if trip is not None:
        if not (isinstance(trip, dict) and trip.get('confidence') in CONF and _num(trip.get('km')) and trip['km'] >= 0
                and (trip.get('label') is None or isinstance(trip.get('label'), str))):
            return None, 'trip must be {km, label, confidence}'
        trip = {'km': trip['km'], 'label': trip.get('label') if trip.get('label') not in ('', 'null') else None,
                'confidence': trip['confidence']}
    out['trip'] = trip
    g = obj.get('gauge')
    if g is not None:
        if not (isinstance(g, dict) and g.get('confidence') in CONF and _num(g.get('level')) and 0 <= g['level'] <= 1):
            return None, 'gauge must be {level 0-1, confidence}'
        g = {'level': g['level'], 'confidence': g['confidence']}
    out['gauge'] = g
    rd = obj.get('receiptDate')
    if rd is not None and not (isinstance(rd, str) and DATE_RX.match(rd)):
        return None, 'receiptDate must be YYYY-MM-DD or null'
    out['receiptDate'] = rd
    return out, None


def parse_answer(text):
    """The model's JSON object (it may wrap it in prose or fences), or None."""
    text = (text or '').strip()
    for cand in (text, text[text.find('{'):text.rfind('}') + 1] if '{' in text else ''):
        try:
            obj = json.loads(cand)
            if isinstance(obj, dict):
                return obj
        except ValueError:
            pass
    return None


def build_prompt(entry, photo_paths):
    """One entry's read request. photo_paths: [(i, absolute path of the photo)] (v160: the call runs in the photo folder)."""
    kind = 'a fuel fill-up' if entry['kind'] == 'fill' else 'an odometer reading'
    lines = '\n'.join('- photo %d: %s' % (i, p) for i, p in photo_paths)
    return (
        "Read the photos of %s and report ONLY what they show. Open each photo with the Read tool.\n\n"
        "Entry id: %s\nPhotos:\n%s\n\n"
        "Rules:\n"
        "- Report only what is displayed for THIS sale or reading. Never compute or infer a missing number "
        "(no litres from total / price, no total from litres x price).\n"
        "- A number that is unreadable, blurred or cut off is null. Say confidence \"low\" when any reported number "
        "might be misread.\n"
        "- pump.centsPerL is the unit price of THIS sale in cents per litre (e.g. 131.9). Prices of other grades or "
        "diesel shown on the pump go in pump.otherPricesSeen, never in centsPerL.\n"
        "- The odometer is the car's total distance: a whole number (unit \"mi\" if the display says miles). A "
        "reading labelled TRIP, A, B or range, or one with a decimal digit, is the trip meter: put it in trip, never "
        "in odometer.\n"
        "- gauge.level is the fuel gauge needle as a fraction (0 = empty, 1 = full), only if a gauge is visible.\n"
        "- receiptDate only if a receipt or the pump prints the date.\n"
        "- Answer with JSON only, exactly this shape (each of pump, odometer, trip, gauge, receiptDate is null when "
        "not shown):\n"
        '{"id":"%s","photos":[{"i":0,"kind":"pump|receipt|odometer|trip|other"}],'
        '"pump":{"total":58.14,"litres":44.076,"centsPerL":131.9,"grade":"Regular 87","otherPricesSeen":[200.9],"confidence":"high|low"},'
        '"odometer":{"km":244359,"unit":"km|mi","confidence":"high|low"},'
        '"trip":{"km":374.2,"label":"A|B|null","confidence":"high|low"},'
        '"gauge":{"level":1.0,"confidence":"high|low"},"receiptDate":"YYYY-MM-DD"}\n'
        % (kind, entry['id'], lines, entry['id']))


# ---------- DJ's words ----------

_FRAC = {'empty': 0.0, 'e': 0.0, 'quarter': 0.25, 'a quarter': 0.25, '1/4': 0.25, '¼': 0.25, 'half': 0.5, '1/2': 0.5,
         '½': 0.5, 'three quarters': 0.75, 'three quarter': 0.75, '3/4': 0.75, '¾': 0.75, 'full': 1.0, 'f': 1.0}
_FRAC_RX = r'(three quarters?|a quarter|quarter|half|empty|full|1/4|1/2|3/4|[¼½¾]|e\b|f\b)'
_FROM_RX = re.compile(r'\bfrom (?:about |around |~)?(?:a )?' + _FRAC_RX, re.I)
_TO_RX = re.compile(r'\b(?:filled|fill|filling|topped|top) (?:it )?(?:up )?to (?:about |around |~)?(?:a )?' + _FRAC_RX, re.I)


def parse_fill_text(text):
    """DJ's note -> {gaugeBefore, filledTo}, each a 0-1 fraction or None. Deterministic; never guesses."""
    t = text or ''
    m1, m2 = _FROM_RX.search(t), _TO_RX.search(t)
    f = lambda m: _FRAC.get(m.group(1).lower().strip()) if m else None
    return {'gaugeBefore': f(m1), 'filledTo': f(m2)}


def full_hint(read, entry, tank_l, cfg):
    """True when DJ didn't say (full is None) and the fill looks like a full tank: the PUMP total (paid or not)
    at least fullTankHintTotal, or the litres at least fullTankHintFrac of the tank. Only ever a question."""
    if entry.get('full') is not None:
        return False
    pump = (read or {}).get('pump') or {}
    total, litres = pump.get('total'), pump.get('litres')
    return bool((_num(total) and total >= cfg['fullTankHintTotal'])
                or (_num(litres) and _num(tank_l) and litres >= cfg['fullTankHintFrac'] * tank_l))


# ---------- the checks ----------

def _p(field, code, msg, hard, **extra):
    d = {'field': field, 'code': code, 'msg': msg, 'hard': hard}
    d.update(extra)
    return d


def md(d):
    """'2026-12-18' -> 'Dec 18'."""
    return _date.fromisoformat(d).strftime('%b ') + str(int(d[8:10]))


def fill_values(read, entry):
    """The numbers a fill would be written with: DJ's confirmed values when he confirmed, else the read plus his
    capture choices. src says, per number, whether it is the photo's ('photo') or DJ's ('typed')."""
    read = read or {}
    pump, odo = read.get('pump') or {}, read.get('odometer')
    words = parse_fill_text(entry.get('text'))
    photo = {'pumpTotal': pump.get('total'), 'litres': pump.get('litres'), 'centsPerL': pump.get('centsPerL'),
             'odometer': odo['km'] if odo and odo.get('unit') == 'km' else None}
    c = entry.get('confirmed') if isinstance(entry.get('confirmed'), dict) else None
    if c is None:
        v = dict(photo)
        if odo and odo.get('unit') == 'mi':
            v['odometer'] = odo['km']   # kept only so the hard odometer-unit check names it; never written
        v['paid'] = 0 if entry['paidBy'] == 'other' else v['pumpTotal']   # rule 1: unpaid is 0 even with no total read
        v.update(date=entry['date'], full=entry.get('full'), gaugeBefore=words['gaugeBefore'],
                 filledTo=words['filledTo'], noOdometer=False, force=False, litresCalc=False,
                 src={k: 'photo' for k in photo})
        return v
    num = lambda k: c.get(k) if _num(c.get(k)) else None
    v = {'pumpTotal': num('pumpTotal'), 'litres': num('litres'), 'centsPerL': num('centsPerL'),
         'odometer': int(c['odometer']) if _num(c.get('odometer')) else None, 'paid': num('paid'),
         'date': c['date'] if isinstance(c.get('date'), str) and DATE_RX.match(c['date']) else entry['date'],
         'full': c['full'] if c.get('full') in (True, False) else entry.get('full'),
         'gaugeBefore': num('gaugeBefore'), 'filledTo': num('filledTo'), 'noOdometer': c.get('noOdometer') is True,
         'force': c.get('force') is True, 'litresCalc': c.get('litresCalc') is True}
    if v['paid'] is None:
        v['paid'] = 0 if entry.get('paidBy') == 'other' else v['pumpTotal']
    raw_odo = odo['km'] if odo else None
    v['src'] = {k: ('photo' if (raw_odo if k == 'odometer' else photo[k]) is not None
                    and v[k] == (raw_odo if k == 'odometer' else photo[k]) else 'typed') for k in photo}
    return v


def form_values(read, entry):
    """What the phone's confirm form starts from (car-state.json entries[id].values): the numbers the worker would
    write, with DJ's words already parsed (one copy of that rule, here). A miles reading is never offered as km."""
    odo = (read or {}).get('odometer')
    km = odo['km'] if odo and odo.get('unit') == 'km' else None
    if entry['kind'] == 'odometer':
        c = entry.get('confirmed') if isinstance(entry.get('confirmed'), dict) else {}
        return {'date': c.get('date') or entry['date'], 'odometer': c.get('odometer') if _num(c.get('odometer')) else km,
                'fillDate': c.get('fillDate')}
    v = fill_values(read, entry)
    out = {k: v[k] for k in ('date', 'pumpTotal', 'paid', 'litres', 'centsPerL', 'full', 'gaugeBefore', 'filledTo',
                             'noOdometer', 'litresCalc')}
    out['odometer'] = v['odometer'] if v['src'].get('odometer') == 'typed' else km
    return out


def _reading_before(car, d):
    """The latest sheet odometer reading dated on or before d, or None."""
    best = None
    for r in (car or {}).get('readings') or []:
        if isinstance(r, dict) and isinstance(r.get('date'), str) and _num(r.get('km')) and r['date'] <= d:
            if best is None or (r['date'], r['km']) > (best['date'], best['km']):
                best = r
    return best


def _odometer_checks(km, v_date, read, from_photo, car, cfg, probs):
    odo = (read or {}).get('odometer')
    if from_photo and odo and odo.get('unit') == 'mi':
        probs.append(_p('odometer', 'odometer-unit', 'The odometer reads in miles: type the km.', True))
        return
    last = _reading_before(car, v_date)
    if last is None:
        probs.append(_p('odometer', 'odometer-first', 'First odometer reading in the sheet: check it.', False))
        return
    if km < last['km']:
        probs.append(_p('odometer', 'odometer-low', '%s km is below the sheet\'s %s km on %s.' % (
            format(km, ','), format(int(last['km']), ','), md(last['date'])), True))
        return
    days = (_date.fromisoformat(v_date) - _date.fromisoformat(last['date'])).days
    if km - last['km'] > cfg['maxKmPerDay'] * max(days, 1):
        probs.append(_p('odometer', 'odometer-jump', '%s km since %s (%s km): more than %d km a day.' % (
            format(int(km - last['km']), ','), md(last['date']), format(int(last['km']), ','), cfg['maxKmPerDay']), False))


def validate_fill(read, entry, car, cfg, today):
    """-> (row | None, problems [{field, code, msg, hard, suggest?}], hint). Soft checks are skipped once DJ
    confirmed; hard ones always run. A row is built only when no problem is left."""
    v = fill_values(read, entry)
    read = read or {}
    pump = read.get('pump') or {}
    confirmed = isinstance(entry.get('confirmed'), dict)
    probs = []
    tank = (car or {}).get('tankL')
    lf = (car or {}).get('lastFill')
    if v['litres'] is None and v['pumpTotal'] is None and not (_num(v['paid']) and v['paid'] > 0):
        probs.append(_p('pumpTotal', 'no-amount', 'No pump total or litres: type at least one.', True))
    elif v['paid'] == 0 and v['litres'] is None:
        sug = (round(v['pumpTotal'] / v['centsPerL'] * 100, 3)
               if _num(v['pumpTotal']) and _num(v['centsPerL']) and v['centsPerL'] > 0 else None)
        probs.append(_p('litres', 'unpaid-no-litres', 'Someone else paid, so the litres must be written (the sheet '
                        'would record 0 L).', True, **({'suggest': sug} if sug is not None else {})))
    if v['date'] > today:
        probs.append(_p('date', 'date-future', 'The date is in the future.', True))
    if isinstance(lf, dict) and isinstance(lf.get('date'), str) and v['date'] < lf['date']:
        probs.append(_p('date', 'out-of-order', 'Older than the last fill in the sheet (%s): add this one by hand.'
                        % md(lf['date']), True))
    if v['odometer'] is not None:
        _odometer_checks(v['odometer'], v['date'], read, v['src']['odometer'] == 'photo', car, cfg, probs)
    if not confirmed:
        if all(_num(v[k]) for k in ('pumpTotal', 'litres', 'centsPerL')):
            tol = max(cfg['totalTolAbs'], cfg['totalTolFrac'] * v['pumpTotal'])
            if abs(v['pumpTotal'] - v['litres'] * v['centsPerL'] / 100) > tol:
                other = next((p for p in pump.get('otherPricesSeen') or []
                              if abs(v['pumpTotal'] - v['litres'] * p / 100) <= tol), None)
                if other is not None:
                    probs.append(_p('centsPerL', 'price-label', '%g¢/L doesn\'t match $%.2f for %g L; %g¢/L does '
                                    '(another grade\'s price?).' % (v['centsPerL'], v['pumpTotal'], v['litres'], other),
                                    False, suggest=other))
                else:
                    probs.append(_p('pumpTotal', 'total-mismatch', '$%.2f isn\'t %g L × %g¢/L ($%.2f): check the numbers.'
                                    % (v['pumpTotal'], v['litres'], v['centsPerL'], v['litres'] * v['centsPerL'] / 100), False))
        lo, hi = cfg['priceCentsRange']
        if _num(v['centsPerL']) and not lo <= v['centsPerL'] <= hi:
            probs.append(_p('centsPerL', 'price-range', '%g¢/L is outside %g-%g¢/L.' % (v['centsPerL'], lo, hi), False))
        if _num(v['litres']) and _num(tank) and v['litres'] > tank * cfg['litresOverTankFrac']:
            probs.append(_p('litres', 'litres-over-tank', '%g L is more than the %g L tank.' % (v['litres'], tank), False))
        if pump.get('confidence') == 'low' and any(v[k] is not None for k in ('pumpTotal', 'litres', 'centsPerL')):
            probs.append(_p('pumpTotal', 'low-confidence', 'The pump numbers were hard to read: check them.', False))
        if (read.get('odometer') or {}).get('confidence') == 'low' and v['odometer'] is not None:
            probs.append(_p('odometer', 'low-confidence', 'The odometer was hard to read: check it.', False))
        if read.get('receiptDate') and read['receiptDate'] != v['date']:
            probs.append(_p('date', 'receipt-date', 'The receipt says %s.' % md(read['receiptDate']), False,
                            suggest=read['receiptDate']))
        if v['odometer'] is None:
            probs.append(_p('odometer', 'odometer-missing', 'No odometer in the photos%s: type it, or log without it.'
                            % (' (only the trip meter)' if read.get('trip') else ''), False))
        trip = read.get('trip')
        if trip and v['odometer'] is not None and isinstance(lf, dict) and _num(lf.get('odometer')):
            since = v['odometer'] - lf['odometer']
            if abs(trip['km'] - since) > cfg['tripTolKm']:
                probs.append(_p('odometer', 'trip-mismatch', 'Trip %g km vs %s km since the last fill: check the odometer.'
                                % (trip['km'], format(int(since), ',')), False))
        if full_hint(read, entry, tank, cfg):
            probs.append(_p('full', 'full-hint', 'Looks like a full tank: was it?', False))
        if v['pumpTotal'] is None and v['litres'] is not None:
            probs.append(_p('pumpTotal', 'total-missing', ('No pump total in the photos (cut off?): type it for the Notes, '
                            'or confirm without it.') if v['paid'] == 0 else ('No pump total in the photos (cut off?): type '
                            'what you paid (blank = the sheet computes litres × price).'), False))
        if _num(v['paid']) and v['paid'] > 0 and v['litres'] is None:
            probs.append(_p('litres', 'litres-missing', 'No litres: mileage for this tank will be understated.', False))
    if confirmed:                                      # DJ answered the soft questions; the hard ones still stand
        probs = [p for p in probs if p['hard']]
    hint = full_hint(read, entry, tank, cfg)
    if probs:
        return None, probs, hint
    return fill_row(v, entry, read, car), [], hint


def validate_odometer(read, entry, car, cfg, today):
    """An odometer-only entry -> (row | None, problems, hint=False)."""
    read = read or {}
    odo = read.get('odometer')
    c = entry.get('confirmed') if isinstance(entry.get('confirmed'), dict) else None
    km = int(c['odometer']) if c and _num(c.get('odometer')) else (odo['km'] if odo else None)
    d = c['date'] if c and isinstance(c.get('date'), str) and DATE_RX.match(c['date']) else entry['date']
    from_photo = bool(odo) and km == odo['km']
    probs = []
    if km is None:
        probs.append(_p('odometer', 'odometer-missing', 'No odometer in the photos%s: type it.'
                        % (' (only the trip meter)' if read.get('trip') else ''), True))
    if d > today:
        probs.append(_p('date', 'date-future', 'The date is in the future.', True))
    if km is not None:
        _odometer_checks(km, d, read, from_photo, car, cfg, probs)
    if not c and odo and odo.get('confidence') == 'low':
        probs.append(_p('odometer', 'low-confidence', 'The odometer was hard to read: check it.', False))
    if c:
        probs = [p for p in probs if p['hard']]
    if probs:
        return None, probs, False
    return odometer_row(km, d, entry, read, from_photo, c), [], False


def validate_entry(read, entry, car, cfg, today):
    return (validate_fill if entry['kind'] == 'fill' else validate_odometer)(read, entry, car, cfg, today)


# ---------- rows ----------

def _frac_txt(f):
    return {0: 'empty', 0.25: '1/4', 0.5: '1/2', 0.75: '3/4', 1: 'full'}.get(f, '%g' % f)


def fill_notes(v, entry, read=None, car=None):
    """The Notes cell, deterministic: every value says where it came from; the rule-1 phrase verbatim
    ("paid by someone else"); the trip reading lives only here."""
    read = read or {}
    wd = WEEKDAYS[_date.fromisoformat(v['date']).weekday()]
    src = 'pump photo' if 'photo' in (v['src'].get('litres'), v['src'].get('pumpTotal'), v['src'].get('centsPerL')) else 'typed'
    nums = []
    if v['litres'] is not None:
        nums.append('%s L' % format(v['litres'], 'g'))
    if v['centsPerL'] is not None:
        nums.append('at %g¢/L' % v['centsPerL'])
    parts = ['%s, %s: %s.' % (wd, src, ' '.join(nums) if nums else 'no litres or price')]
    if v['litresCalc']:
        parts.append('Litres from pump total ÷ price.')
    if v['paid'] == 0:
        parts.append('Pump total $%.2f, paid by someone else.' % v['pumpTotal'] if v['pumpTotal'] is not None
                     else 'Paid by someone else.')
    elif v['pumpTotal'] is not None and v['paid'] is not None and abs(v['paid'] - v['pumpTotal']) > 0.005:
        parts.append('Pump total $%.2f, DJ paid $%.2f.' % (v['pumpTotal'], v['paid']))
    elif v['paid'] is not None:
        parts.append('$%.2f, paid by DJ.' % v['paid'])
    tank = 'Full tank' if v['full'] is True else 'Not full'
    if v['gaugeBefore'] is not None:
        tank += ', from about %s' % _frac_txt(v['gaugeBefore'])
    if v['full'] is not True and v['filledTo'] is not None and v['filledTo'] < 1:
        tank += ', filled to %s' % _frac_txt(v['filledTo'])
    parts.append(tank + ' (DJ).')
    if v['odometer'] is not None:
        parts.append('Odometer %s km (%s).' % (format(v['odometer'], ','), v['src']['odometer']))
    elif v['noOdometer']:
        parts.append('No odometer (DJ).')
    trip, lf = read.get('trip'), (car or {}).get('lastFill')
    if trip:
        t = 'Trip%s %s km' % (' ' + trip['label'] if trip.get('label') else '', format(round(trip['km']), ','))
        if v['odometer'] is not None and isinstance(lf, dict) and _num(lf.get('odometer')):
            since = int(v['odometer'] - lf['odometer'])
            t += ' vs %s km since the last fill (%+d)' % (format(since, ','), round(trip['km']) - since)
        parts.append(t + ' (photo).')
    if (entry.get('text') or '').strip():
        parts.append('DJ: "%s"' % entry['text'].strip())
    return ' '.join(parts) + ' · app'


def fill_row(v, entry, read=None, car=None):
    """The POST row for the Gas Log (budget-apps-script.gs rowCells). total = what DJ paid (0 when someone else
    paid). filledTo = 1 only when DJ said full; a partial "filled to" from his note; else left blank."""
    row = {'tab': 'Gas Log', 'id': entry['id'], 'date': v['date'], 'notes': fill_notes(v, entry, read, car)}
    if v['paid'] is not None:
        row['total'] = v['paid']
    for k in ('litres', 'centsPerL', 'odometer', 'gaugeBefore'):
        if v[k] is not None:
            row[k] = v[k]
    ft = 1 if v['full'] is True else (v['filledTo'] if v['filledTo'] is not None and v['filledTo'] < 1 else None)
    if ft is not None:
        row['filledTo'] = ft
    if v['force']:
        row['force'] = True
    return row


def odometer_row(km, d, entry, read, from_photo, confirmed):
    """The POST row for the Odometer tab. fillDate only when DJ said "this is the reading at that fill-up"."""
    wd = WEEKDAYS[_date.fromisoformat(d).weekday()]
    notes = '%s, odometer %s km (%s).' % (wd, format(km, ','), 'photo' if from_photo else 'typed')
    trip = (read or {}).get('trip')
    if trip:
        notes += ' Trip%s %s km (photo).' % (' ' + trip['label'] if trip.get('label') else '', format(round(trip['km']), ','))
    if (entry.get('text') or '').strip():
        notes += ' DJ: "%s"' % entry['text'].strip()
    row = {'tab': 'Odometer', 'id': entry['id'], 'date': d, 'odometer': km, 'notes': notes + ' · app'}
    fd = (confirmed or {}).get('fillDate')
    if isinstance(fd, str) and DATE_RX.match(fd):
        row['fillDate'] = fd
    if (confirmed or {}).get('force') is True:
        row['force'] = True
    return row


def trim_entries(entries, keep=STATE_KEEP):
    """car-state.json's entries: the newest `keep` by their `at` (count, not clock)."""
    items = sorted(entries.items(), key=lambda kv: str(kv[1].get('at') or ''), reverse=True)
    return dict(items[:keep])
