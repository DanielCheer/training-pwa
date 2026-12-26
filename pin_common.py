#!/usr/bin/env python3
# DJ Training - device pinning (v156): which browser install may replace the PC's mirror of the phone (device-logs.json).
# The pin is server STATE, not config: private/device-pin.json, written only by serve.py (first pin) and
# tools/device-pin.py (show / clear), never hand-edited. One copy of the file's shape and of the rule lives here.
#
# The rule (docs/agent-contracts.md §1):
#   - Each install sends its random id as `device` in the push BODY (sendBeacon cannot set headers).
#   - Pinned: any other id, or no id, is refused with 409 foreign-device and the mirror is untouched. The pinned id
#     still gets the ordinary seq guard (409 stale-seq, which its app adopts).
#   - Not pinned yet: the first id whose push passes the seq guard WITHOUT a stale-seq refusal first, and that carries
#     a non-empty workout or food log, is pinned. An id refused stale-seq while unpinned is remembered (`staleSeen`)
#     and refused foreign-device from then on, so a fresh browser that adopts the server's seq can neither write nor
#     pin. A push with no id (an app older than v156) is still accepted while nothing is pinned.
#   - Re-pinning is PC-side only: `python tools/device-pin.py --clear`, then the phone's next push pins it again.
#   - v159 restore: the refused install shows a restore code (restore_code: the last 6 characters of its id). On the
#     PC, `device-pin.py --grant-restore <code> [--from <date>]` writes a one-time `grant`. POST /restore from the
#     install whose id gives that code is served the mirror's (or that day's snapshot's) `ls` ONCE, with the mirror's
#     current seq. The pin moves to that id on its first push past that seq that carries a log (the push of the
#     restored store), not when the restore is served: a restore that never arrived must not leave an empty install
#     pinned. Until then every push from it is refused foreign-device (never stale-seq, which it would adopt).

import json
import os
import re
from datetime import datetime, timedelta, timezone

import food_common

PIN_V = 1
DEVICE_ID_RX = re.compile(r'^[A-Za-z0-9_-]{8,64}$')   # the app makes 'd-' + 24 base-36 characters
STALE_SEEN_MAX = 50   # ids remembered as "adopted a seq while unpinned"; the oldest drop off past this
_DAY_LOG_RX = re.compile(r'^dj-foodlog-\d{4}-\d{2}-\d{2}$')
RESTORE_CODE_RX = re.compile(r'^[0-9A-Z]{6}$')
DATE_RX = re.compile(r'^\d{4}-\d{2}-\d{2}$')
GRANT_MINUTES_DEFAULT = 60   # how long a restore grant can be used (tools/device-pin.py --minutes)


class PinError(ValueError):
    """device-pin.json exists but is not a valid pin state: every push is refused until it is fixed or cleared."""


def pin_path(app_dir):
    return os.path.join(app_dir, 'private', 'device-pin.json')


def empty_state():
    return {'v': PIN_V, 'device': None, 'pinnedAt': None, 'staleSeen': [], 'grant': None}


def valid_device_id(v):
    return isinstance(v, str) and bool(DEVICE_ID_RX.match(v))


def restore_code(device):
    """v159: the short code an install shows on its refused-device banner: the last 6 characters of its id, upper
    case (app/sync.js restoreCode, the same rule). None for an id whose tail is not 6 letters/digits."""
    if not valid_device_id(device):
        return None
    c = device[-6:].upper()
    return c if RESTORE_CODE_RX.match(c) else None


def normalize_code(text):
    """What the owner typed -> the code (case, spaces and dashes ignored), or None."""
    c = re.sub(r'[\s-]', '', str(text or '')).upper()
    return c if RESTORE_CODE_RX.match(c) else None


def new_grant(code, source_day, minutes, now=None):
    now = now or datetime.now(timezone.utc)
    iso = lambda t: t.strftime('%Y-%m-%dT%H:%M:%SZ')
    return {'code': code, 'from': source_day, 'at': iso(now), 'expiresAt': iso(now + timedelta(minutes=minutes)),
            'servedTo': None, 'servedAt': None, 'seq': None}


def _grant_problem(g):
    if not isinstance(g, dict):
        return 'grant must be an object or null'
    if not (isinstance(g.get('code'), str) and RESTORE_CODE_RX.match(g['code'])):
        return 'grant.code must be 6 letters/digits'
    if g.get('from') is not None and not (isinstance(g['from'], str) and DATE_RX.match(g['from'])):
        return 'grant.from must be null or YYYY-MM-DD'
    if food_common.parse_iso(g.get('expiresAt')) is None:
        return 'grant.expiresAt must be an ISO time'
    if g.get('servedTo') is not None and not valid_device_id(g['servedTo']):
        return 'grant.servedTo must be null or an id'
    if g.get('servedTo') is not None and not (isinstance(g.get('seq'), int) and not isinstance(g.get('seq'), bool) and g['seq'] >= 0):
        return 'grant.seq must be the served seq'
    return None


def grant_expired(g, now=None):
    return (now or datetime.now(timezone.utc)) >= food_common.parse_iso(g['expiresAt'])


def restore_decision(st, device, now=None):
    """POST /restore, pure: -> (refusal, None) or (None, grant). refusal: 'no-grant', 'grant-used', 'grant-expired',
    'wrong-device'."""
    g = st.get('grant')
    if not g:
        return 'no-grant', None
    if g.get('servedTo') is not None:
        return 'grant-used', None
    if grant_expired(g, now):
        return 'grant-expired', None
    if restore_code(device) != g['code']:
        return 'wrong-device', None
    return None, g


def served_state(st, device, seq, now_iso=None):
    """The pin state once a restore was served to `device` with the mirror at `seq` (one use: never served again)."""
    return dict(st, grant=dict(st['grant'], servedTo=device, servedAt=now_iso or food_common.now_iso(), seq=seq))


def load_pin(app_dir):
    """The pin state; a missing file is the empty state. Raises PinError for a file that is unreadable or the wrong
    shape (fail closed: a guess would either lock the phone out or let any browser in)."""
    path = pin_path(app_dir)
    if not os.path.exists(path):
        return empty_state()
    st = food_common.read_json(path, retries=1)
    if not isinstance(st, dict) or st.get('v') != PIN_V:
        raise PinError('%s is unreadable or not a v%d pin state' % (path, PIN_V))
    if st.get('device') is not None and not valid_device_id(st.get('device')):
        raise PinError('%s: device must be null or an id' % path)
    seen = st.get('staleSeen', [])
    if not isinstance(seen, list) or not all(valid_device_id(x) for x in seen):
        raise PinError('%s: staleSeen must be a list of ids' % path)
    if st.get('grant') is not None and _grant_problem(st['grant']):
        raise PinError('%s: %s' % (path, _grant_problem(st['grant'])))
    out = empty_state()
    out.update(st)
    out['staleSeen'] = list(seen)
    return out


def save_pin(app_dir, st):
    """Atomic write of the pin state. -> True / False (never raises)."""
    path = pin_path(app_dir)
    try:
        os.makedirs(os.path.dirname(path), exist_ok=True)
    except OSError:
        return False
    return food_common.atomic_write(path, st, prefix='.pin-')


def push_has_logs(ls):
    """True when the pushed localStorage holds a non-empty workout log or a non-empty food day: the push of an install
    that has really been used, never a fresh, empty browser."""
    if not isinstance(ls, dict):
        return False

    def nonempty_list(raw):
        try:
            v = json.loads(raw) if isinstance(raw, str) else None
        except ValueError:
            return False
        return isinstance(v, list) and len(v) > 0
    if nonempty_list(ls.get('dj-workout-log')):
        return True
    return any(_DAY_LOG_RX.match(k) and nonempty_list(v) for k, v in ls.items())


def check_push(st, device, stale, ls, now_iso=None, seq=None):
    """The pinning decision for one push, pure. st = load_pin()'s state, device = the push's id or None, stale = the
    seq guard would refuse it (its seq is below the stored one), ls = the pushed keys, seq = the push's seq.
    -> (refusal, new_state): refusal is 'foreign-device', 'stale-seq' or None (accept); new_state is the state to save
    (None = unchanged). On an accepted push with a new pin, save it only after the mirror is written."""
    g = st.get('grant')
    if g and device is not None and g.get('servedTo') == device and device != st.get('device'):
        # v159: the install a restore was served to. Its first push past the served seq that carries a log is the
        # restored store: the pin moves to it. Anything else is refused foreign-device, never stale-seq (adopting the
        # stored seq would let the empty store it still had overwrite the mirror).
        if isinstance(seq, int) and seq > g['seq'] and push_has_logs(ls):
            return None, dict(st, device=device, pinnedAt=now_iso or food_common.now_iso(), grant=None,
                              staleSeen=[x for x in st['staleSeen'] if x != device])
        return 'foreign-device', None
    pinned = st.get('device')
    if pinned:
        if device != pinned:
            return 'foreign-device', None
        return ('stale-seq' if stale else None), None
    if device is not None and device in st['staleSeen']:
        return 'foreign-device', None
    if stale:
        if device is None:
            return 'stale-seq', None
        new = dict(st, staleSeen=(st['staleSeen'] + [device])[-STALE_SEEN_MAX:])
        return 'stale-seq', new
    if device is not None and push_has_logs(ls):
        return None, dict(st, device=device, pinnedAt=now_iso or food_common.now_iso())
    return None, None
