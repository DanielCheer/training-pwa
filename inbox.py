#!/usr/bin/env python3
"""DJ Training - the inbox writer (v158). shared-log.json is written ONLY through this module: the PC scripts call
inbox.add() and a chat session runs the CLI. It takes shared-log.lock around the read-modify-write
(food_common.append_inbox), refuses any entry the phone's app/sync.js would not accept, stamps `at` (UTC) on each
entry, and prunes only what the phone has acknowledged (docs/agent-contracts.md §2).

  python inbox.py add '<json>'            one entry (an object) or several (a list)
  python inbox.py add --file entry.json   ... from a file;  `python inbox.py add -` (or no JSON) reads stdin
  python inbox.py validate                every problem in the current file, plus old unacknowledged entries
  python inbox.py status                  v175: what the phone did with each entry (its push), not-applied first
  options: --dir APP_DIR (default: this file's folder)

Exit status: 0 written / valid; 1 refused or problems found (nothing written); 2 the file could not be read or
written, the lock was busy, or the config is malformed.
"""
import argparse
import json
import os
import re
import sys
from datetime import datetime, timedelta, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import food_common  # noqa: E402
import summary_common  # noqa: E402
import form_common  # noqa: E402

DATE_RX = re.compile(r'^\d{4}-\d{2}-\d{2}$')
PHOTO_RX = re.compile(r'^food-photos/[A-Za-z0-9._-]+$')
MACROS = food_common.MACROS   # v189: one Python copy (pinned to app/config.js SHARED.MACROS)


def _num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and v == v and v not in (float('inf'), float('-inf'))


def _text(v):
    return isinstance(v, str) and v != ''


def _whole(v):
    """A whole number >= 1, as the phone's Number.isInteger(n) && n >= 1 (5.0 is whole; True is not a number)."""
    return _num(v) and float(v).is_integer() and v >= 1


WEEKDAYS = ('mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun')   # date.weekday() order; the phone's WD_KEYS by day


def _real_date(v):
    if not (isinstance(v, str) and DATE_RX.match(v)):
        return False
    try:
        datetime.strptime(v, '%Y-%m-%d')
        return True
    except ValueError:
        return False


def _read(path):
    try:
        with open(path, 'r', encoding='utf-8') as f:
            return f.read()
    except OSError:
        return None


def program_path(app_dir):
    """The program file the app is served (serve.py's overlay rule): private/data/program.js when private/data/
    exists, else the public demo data/program.js. Never a fallback from one to the other."""
    priv = os.path.join(app_dir, 'private', 'data')
    return os.path.join(priv if os.path.isdir(priv) else os.path.join(app_dir, 'data'), 'program.js')


class AppRules:
    """What app/config.js says, read once per call (v187: its SHARED block - one copy, the phone binds the same values).
    v176: plus the exercise library a set is checked against (the phone's ldOf): the program's LD_BY_NAME (sanityCheck
    makes every program exercise carry one) + the phone's custom exercises (the mirror's dj-user-exercises) + any the
    inbox defines (custom-session / day-edit entries, learn()). `today` = the local day (a weigh-in is never after it)."""

    def __init__(self, app_dir, today=None):
        cfg = food_common.config_path(app_dir)
        shared = food_common.load_shared(cfg) or {}   # v187: one strict-JSON block, the phone binds the same values
        self.today = today or datetime.now().strftime('%Y-%m-%d')
        self.nutrients = food_common.load_nutrients(cfg) or []
        self.limits = summary_common.load_limits(cfg)
        lt = shared.get('LOAD_TYPES') if isinstance(shared.get('LOAD_TYPES'), dict) else {}
        self.load_types = set(lt)
        # per type: its unit ('lb' unless it names one), signed (optionalLoad: assisted is negative), wMax, label
        num = lambda v: float(v) if isinstance(v, (int, float)) and not isinstance(v, bool) and v > 0 else None
        self.types = {k: {'unit': t.get('unit') or 'lb', 'signed': t.get('optionalLoad') is True,
                          'wMax': num(t.get('wMax')), 'lbl': t.get('lbl') or k}
                      for k, t in lt.items() if isinstance(t, dict)}
        self.bw_max = num(shared.get('BW_MAX'))
        # v203: what a 3D demo's catalogue id looks like (one copy: the phone's FORM3D_ID_RX), and, when the PC fetched
        # the pack, the catalogue at the pin (an exercise-update's form3d must name one of its ids)
        pat = shared.get('FORM3D_ID_PATTERN')
        self.form3d_rx = re.compile(pat) if isinstance(pat, str) and pat else None
        self.form3d_ids = self._load_form3d_ids(app_dir)
        self.library, self.library_error = self._load_library(app_dir)
        # v204: the form check's config (a form-check entry is checked by form_common.entry_problems, the worker's own rule)
        try:
            self.form_cfg, self.form_cfg_error = form_common.check_form_cfg(shared), None
        except form_common.FormConfigError as ex:
            self.form_cfg, self.form_cfg_error = None, str(ex)
        secs = shared.get('SECTIONS') if isinstance(shared.get('SECTIONS'), list) else []
        # EDIT_SECS (app/schedule.js): every section that is not chkOnly, not special, not custom
        self.edit_secs = [s['k'] for s in secs if isinstance(s, dict) and isinstance(s.get('k'), str)
                          and not (s.get('chkOnly') is True or 'special' in s or s.get('custom') is True)]
        self.ok = bool(self.nutrients and self.limits and self.load_types and self.edit_secs and self.bw_max
                       and all(t['wMax'] for t in self.types.values()))

    @staticmethod
    def _load_form3d_ids(app_dir):
        """The ids in vendor/form3d/data/catalog.json (fetched by tools/form3d-fetch.py), or None when it is not there."""
        cat = food_common.read_json(os.path.join(app_dir, 'vendor', 'form3d', 'data', 'catalog.json'), retries=0)
        return {e['id'] for e in cat if isinstance(e, dict) and isinstance(e.get('id'), str)} if isinstance(cat, list) else None

    @staticmethod
    def _load_library(app_dir):
        """-> ({name: ld}, None) or (None, why)."""
        prog = program_path(app_dir)
        m = re.search(r'const LD_BY_NAME=\{(.*?)\n\};', _read(prog) or '', re.DOTALL)
        if not m:
            return None, 'no LD_BY_NAME in %s' % os.path.relpath(prog, app_dir)
        lib = dict(re.findall(r'"((?:[^"\\]|\\.)+)"\s*:\s*"(\w+)"', m.group(1)))
        dev = food_common.read_json(os.path.join(app_dir, 'device-logs.json'), retries=0)
        ls = dev.get('ls') if isinstance(dev, dict) and isinstance(dev.get('ls'), dict) else {}
        try:
            user = json.loads(ls.get('dj-user-exercises') or '[]')
        except ValueError:
            user = []
        for u in user if isinstance(user, list) else []:
            if isinstance(u, dict) and _text(u.get('n')) and _text(u.get('ld')):
                lib.setdefault(u['n'], u['ld'])
        return lib, None

    def learn(self, entries):
        """Exercises the inbox defines (a custom-session's `exercises`, a day-edit's `add`, with their ld) count as in
        the library for every set in the same file: the phone applies a set that waited for one in the sync that
        brings the definition (app/sync.js, v176)."""
        if self.library is None:
            return
        for e in entries:
            if isinstance(e, dict) and e.get('type') == 'exercise-update' and _text(e.get('renameTo')) \
                    and e.get('target') in self.library:   # v177: a rename makes the new name a library name
                self.library.setdefault(e['renameTo'], e.get('ld') if e.get('ld') in self.load_types else self.library[e['target']])
            if isinstance(e, dict) and e.get('type') in ('custom-session', 'day-edit'):
                for x in e.get('exercises' if e['type'] == 'custom-session' else 'add') or []:
                    if isinstance(x, dict) and _text(x.get('n')) and x.get('ld') in self.load_types:
                        self.library.setdefault(x['n'], x['ld'])


def _drops_ok(d):
    return (isinstance(d, list) and len(d) > 0 and all(isinstance(x, dict) and (x.get('weight') is None or _num(x.get('weight')))
                                                        and isinstance(x.get('reps'), int) and not isinstance(x.get('reps'), bool)
                                                        and x['reps'] >= 1 for x in d))


def _plates_ok(p):
    return isinstance(p, dict) and _num(p.get('base')) and isinstance(p.get('side'), list) and all(_num(n) for n in p['side'])


def _exercise_defs(xs, rules, need_sec=False):
    out = []
    for x in xs:
        if not isinstance(x, dict) or not _text(x.get('n')):
            out.append('every exercise needs a name (n)'); continue
        if need_sec and x.get('sec') not in rules.edit_secs:
            out.append('"%s": sec must be one of %s' % (x['n'], ', '.join(rules.edit_secs)))
        if 'ld' in x and x['ld'] not in rules.load_types:
            out.append('"%s": ld must be one of %s' % (x['n'], ', '.join(sorted(rules.load_types))))
        if ('ld' in x) != ('region' in x):
            out.append('"%s": a new exercise needs both ld and region' % x['n'])
        if 'region' in x and not _text(x['region']):
            out.append('"%s": region must be a muscle-group key' % x['n'])
        if 'regions' in x and not (isinstance(x['regions'], list) and all(_text(r) for r in x['regions'])):
            out.append('"%s": regions must be a list of muscle-group keys' % x['n'])
        if 'rx' in x and not (isinstance(x['rx'], list) and all(isinstance(r, str) for r in x['rx'])):
            out.append('"%s": rx must be a list of texts' % x['n'])
    return out


def _v_meal(e, r):
    p = []
    if not _text(e.get('n')):
        p.append('n (the meal name) is required')
    p += ['%s must be a number' % k for k in MACROS if not _num(e.get(k))]
    p += ['%s must be a number' % k for k in r.nutrients if k in e and not _num(e[k])]
    if 'photo' in e and not (isinstance(e['photo'], str) and PHOTO_RX.match(e['photo'])):
        p.append('photo must be food-photos/<safe name>')
    return p


def _v_workout(e, r):
    """v176: the phone's validSetInput / validWorkoutEntry (app/plan.js), the same rules in the same order."""
    p, name = [], e.get('exercise')
    if not _text(name):
        p.append('exercise is required')
    if 'wu' in e and not isinstance(e['wu'], bool):
        p.append('wu must be true or false')
    ld = None
    if _text(name):
        if r.library is None:
            p.append('the exercise library could not be read (%s)' % r.library_error)
        else:
            ld = r.library.get(name)
            if ld is None:
                p.append('"%s" is not in the exercise library: the program (LD_BY_NAME), the phone\'s custom exercises, '
                         'or one a custom-session / day-edit entry in the inbox defines (send that first)' % name)
    c = r.types.get(ld) if ld else None
    if _real_date(e.get('date')) and e.get('day') is not None:
        wd = WEEKDAYS[datetime.strptime(e['date'], '%Y-%m-%d').weekday()]
        if e['day'] != wd:
            p.append('day must be %s (the weekday of %s; leave it out and it is derived)' % (wd, e['date']))
    if 'sets' in e and (e['sets'] is True or e['sets'] != 1):
        p.append('one entry per set: sets must be 1 (send N entries for N sets)')
    timed = e.get('sec') is not None
    if timed:
        if not _whole(e['sec']):
            p.append('sec must be a whole number of seconds >= 1')
        if e.get('reps') is not None:
            p.append('a timed set has no reps')
    elif not _whole(e.get('reps')):
        p.append('reps must be a whole number >= 1')
    w = e.get('weight')
    if w is not None:
        if not _num(w):
            p.append('weight must be a number or null')
        elif c:
            lo = -c['wMax'] if c['signed'] else 0
            if w < lo or w > c['wMax']:
                p.append('weight %s %s is outside %g-%g %s for a %s set' % (w, c['unit'], lo, c['wMax'], c['unit'], c['lbl']))
            if 'unit' in e and e['unit'] != c['unit']:
                p.append('unit must be %s (the %s load type\'s)' % (c['unit'], ld))
    if 'unit' in e and e['unit'] not in ('lb', 'in'):
        p.append("unit must be 'lb' or 'in'")
    if 'ld' in e and e['ld'] not in r.load_types:
        p.append('ld must be one of %s' % ', '.join(sorted(r.load_types)))
    elif 'ld' in e and ld and e['ld'] != ld:
        p.append('ld must be %s (the exercise\'s load type; leave it out and it is derived)' % ld)
    if 'plates' in e and not _plates_ok(e['plates']):
        p.append('plates must be {base: number, side: [numbers]}')
    if 'note' in e and not isinstance(e['note'], str):
        p.append('note must be text')
    if 'drops' in e:
        if not _drops_ok(e['drops']):
            p.append('drops must be a non-empty list of {weight: number|null, reps: whole number >= 1}')
        elif timed or e.get('wu') is True:
            p.append('drops are never on a timed set or a warm-up')
    return p


def _v_workout_update(e, r):
    p = [] if _text(e.get('target')) else ['target (the set id) is required']
    if 'wu' in e and e['wu'] is not None and not isinstance(e['wu'], bool):
        p.append('wu must be true, false or null')
    for k in ('weight', 'reps'):
        if k in e and not (e[k] is None or _num(e[k])):
            p.append('%s must be a number or null' % k)
    if 'sec' in e and not (e['sec'] is None or (_num(e['sec']) and e['sec'] > 0)):
        p.append('sec must be a positive number or null')
    for k in ('unit', 'ld', 'note', 'exercise'):
        if k in e and not isinstance(e[k], str):
            p.append('%s must be text' % k)
    if 'plates' in e and not _plates_ok(e['plates']):
        p.append('plates must be {base: number, side: [numbers]}')
    return p


def _v_workout_drops(e, r):
    p = [] if _text(e.get('target')) else ['target (the set id) is required']
    if not _drops_ok(e.get('drops')):
        p.append('drops must be a non-empty list of {weight: number|null, reps: whole number >= 1}')
    return p


def _v_swap(e, r):
    p = []
    if not (isinstance(e.get('slot'), str) and re.match(r'^(%s)[0-9]+$' % '|'.join(r.edit_secs), e['slot'])):
        p.append('slot must be a section key + index (%s)' % ', '.join(s + '0' for s in r.edit_secs))
    if not _text(e.get('from')) or not _text(e.get('to')) or e.get('from') == e.get('to'):
        p.append('from and to must be two different exercise names')
    if 'sess' in e and not isinstance(e['sess'], str):
        p.append('sess must be text')
    return p


def _v_custom_session(e, r):
    p = []
    if not isinstance(e.get('exercises'), list) or not e['exercises']:
        return ['exercises must be a non-empty list']
    if 'mode' in e and e['mode'] not in ('replace', 'add'):
        p.append("mode must be 'replace' or 'add'")
    if 'name' in e and not isinstance(e['name'], str):
        p.append('name must be text')
    return p + _exercise_defs(e['exercises'], r)


def _v_day_edit(e, r):
    add, rm = e.get('add', []), e.get('remove', [])
    if not isinstance(add, list) or not isinstance(rm, list):
        return ['add and remove must be lists']
    if not add and not rm:
        return ['nothing to add or remove']
    p = _exercise_defs(add, r, need_sec=True)
    for x in rm:
        if not isinstance(x, dict) or not _text(x.get('n')):
            p.append('every removal needs a name (n)')
        elif 'slot' in x and not (isinstance(x['slot'], str) and re.match(r'^(%s)[0-9]+$' % '|'.join(r.edit_secs), x['slot'])):
            p.append('slot %r is not a section key + index' % x['slot'])
    return p


def _v_cardio(e, r):
    return [m for ok, m in ((_text(e.get('activity')), 'activity is required'),
                            (_num(e.get('min')), 'min must be a number')) if not ok]


def _v_weigh(e, r):
    """v176: the phone's validWeighIn (app/food.js): above 0, at most BW_MAX lb, not after today."""
    p = [] if _num(e.get('w')) and 0 < e['w'] <= r.bw_max else ['w must be above 0 and at most %g lb' % r.bw_max]
    if _real_date(e.get('date')) and e['date'] > r.today:
        p.append('%s is in the future' % e['date'])
    return p


def _v_food_move(e, r):
    p = [] if _text(e.get('target')) else ['target (the meal id) is required']
    if not _real_date(e.get('from')) or e.get('from') == e.get('date'):
        p.append('from must be a real YYYY-MM-DD different from date')
    if 'why' in e and not (isinstance(e['why'], str) and len(e['why']) <= 200):
        p.append('why must be text of at most 200 characters')
    return p


def _v_food_update(e, r):
    p = [] if _text(e.get('target')) else ['target (the meal id) is required']
    p += ['%s must be a number' % k for k in MACROS + tuple(r.nutrients) if k in e and not _num(e[k])]
    if 'n' in e and not isinstance(e['n'], str):
        p.append('n must be text')
    if 'photo' in e and not (isinstance(e['photo'], str) and PHOTO_RX.match(e['photo'])):
        p.append('photo must be food-photos/<safe name>')
    if 'dateNote' in e and not (isinstance(e['dateNote'], str) and len(e['dateNote']) <= 200):
        p.append('dateNote must be text of at most 200 characters')
    if 'ifPending' in e and not isinstance(e['ifPending'], bool):
        p.append('ifPending must be true or false')
    return p


# ---------- v177 corrections: a patch or a delete by target, with an optional expect guard ----------

def _target_expect(e, what='the record id'):
    p = [] if _text(e.get('target')) else ['target (%s) is required' % what]
    if 'expect' in e and not (isinstance(e['expect'], dict) and e['expect']):
        p.append('expect must be a non-empty object {field: the value it has now}')
    return p


def _v_delete(e, r):
    return _target_expect(e)


def _v_weigh_update(e, r):
    p = [] if _real_date(e.get('target')) else ['target must be the weigh-in\'s day, a real YYYY-MM-DD']
    if 'expect' in e and not (isinstance(e['expect'], dict) and e['expect']):
        p.append('expect must be a non-empty object {field: the value it has now}')
    p += _v_weigh({'w': e.get('w'), 'date': e.get('target')}, r)
    return p


def _v_cardio_update(e, r):
    p = _target_expect(e, 'the cardio entry id')
    if 'activity' not in e and 'min' not in e:
        p.append('nothing to change (activity and/or min)')
    if 'activity' in e and not _text(e['activity']):
        p.append('activity must be text')
    if 'min' in e and not (_num(e['min']) and e['min'] > 0):
        p.append('min must be a positive number')
    return p


def _v_exercise_update(e, r):
    p = _target_expect(e, 'the exercise name')
    fields = [k for k in ('ld', 'region', 'regions', 'rx', 'std', 'form3d') if k in e]
    if not fields and 'renameTo' not in e:
        p.append('nothing to change (renameTo, ld, region, regions, rx, std, form3d)')
    if 'renameTo' in e and (not _text(e['renameTo']) or e['renameTo'] == e.get('target')):
        p.append('renameTo must be another name')
    if 'ld' in e and e['ld'] not in r.load_types:
        p.append('ld must be one of %s' % ', '.join(sorted(r.load_types)))
    if 'region' in e and not _text(e['region']):
        p.append('region must be a muscle-group key')
    if 'regions' in e and not (isinstance(e['regions'], list) and all(_text(x) for x in e['regions'])):
        p.append('regions must be a list of muscle-group keys')
    if 'rx' in e and not isinstance(e['rx'], str):
        p.append('rx must be text')
    # v196: a strength class key (STRENGTH_CLASSES in app/config.js; the phone checks the key), or null to clear it
    if 'std' in e and not (e['std'] is None or (_text(e['std']) and re.fullmatch(r'[A-Za-z]+', e['std']))):
        p.append('std must be a strength class key (letters) or null')
    # v203: a 3D demo's catalogue id (SHARED.FORM3D_ID_PATTERN; in the fetched catalogue when there is one), or null
    if 'form3d' in e and e['form3d'] is not None:
        if r.form3d_rx is None:
            p.append('form3d cannot be checked: no FORM3D_ID_PATTERN in app/config.js')
        elif not (isinstance(e['form3d'], str) and r.form3d_rx.fullmatch(e['form3d'])):
            p.append('form3d must be a catalogue id (lower-case words joined by "-") or null')
        elif r.form3d_ids is not None and e['form3d'] not in r.form3d_ids:
            p.append('form3d "%s" is not in the 3D catalogue at the pinned commit' % e['form3d'])
    return p


def _v_workout_summary(e, r):
    p = [] if isinstance(e.get('id'), str) and e['id'].startswith('ws-') else ["id must start with 'ws-'"]
    if not (isinstance(e.get('sets'), int) and not isinstance(e.get('sets'), bool) and e['sets'] >= 0):
        p.append('sets must be a whole number >= 0')
    _, why = summary_common.validate_summary(e.get('sections'), r.limits)
    if why:
        p.append('sections: ' + why)
    return p


def _v_form_check(e, r):
    """v204: form-check.py's result for one uploaded set video (form_common.entry_problems: the same rule the worker
    checks before it sends)."""
    if r.form_cfg is None:
        return ['app/config.js form check config: %s' % r.form_cfg_error]
    return form_common.entry_problems(e, r.form_cfg)


# One validator per type the phone handles (INBOX_HANDLERS in app/sync.js; tests keep the two key sets equal).
# None = a plain counted meal (no `type`).
VALIDATORS = {None: _v_meal, 'workout': _v_workout, 'workout-update': _v_workout_update,
              'workout-drops': _v_workout_drops, 'swap': _v_swap, 'custom-session': _v_custom_session,
              'day-edit': _v_day_edit, 'cardio': _v_cardio, 'weigh': _v_weigh, 'food-move': _v_food_move,
              'food-update': _v_food_update, 'workout-summary': _v_workout_summary,
              'workout-delete': _v_delete, 'food-delete': _v_delete, 'weigh-update': _v_weigh_update,
              'cardio-update': _v_cardio_update, 'cardio-delete': _v_delete, 'exercise-update': _v_exercise_update,
              'form-check': _v_form_check}
KNOWN_TYPES = sorted(k for k in VALIDATORS if k)


def validate_entry(e, rules):
    """-> the problems with one entry (empty = the phone will apply it). The checks the phone makes, plus the ones it
    makes silently (a wrong-typed optional field it would drop): a session gets told instead of losing the field."""
    if not isinstance(e, dict):
        return ['an entry must be a JSON object']
    p = []
    if not _text(e.get('id')):
        p.append('id is required (c-<UTC stamp>-<slug> for chat, u-... for updates)')
    if 'type' in e and e['type'] not in VALIDATORS:
        return p + ['unknown type %r (known: %s; a plain meal has no type)' % (e['type'], ', '.join(KNOWN_TYPES))]
    if not _real_date(e.get('date')):
        p.append('date must be a real YYYY-MM-DD')
    if 'at' in e and not (isinstance(e['at'], str) and food_common.parse_iso(e['at'])):
        p.append('at must be an ISO time (leave it out: it is stamped on write)')
    return p + VALIDATORS[e.get('type')](e, rules)


def check(entries, existing, rules):
    """Every problem with a batch, as 'id: problem' lines: each entry's shape, plus a repeated id (in the batch or
    already in the file)."""
    if not rules.ok:
        return ['app/config.js: NUTRIENTS / SUMMARY_LIMITS / LOAD_TYPES (with wMax) / SECTIONS / BW_MAX not found - cannot check entries']
    have = {x.get('id') for x in existing if isinstance(x, dict)}
    rules.learn(list(existing) + list(entries))
    out, seen = [], set()
    for i, e in enumerate(entries):
        eid = e.get('id') if isinstance(e, dict) else None
        label = eid if isinstance(eid, str) and eid else '#%d' % i
        out += ['%s: %s' % (label, m) for m in validate_entry(e, rules)]
        if isinstance(eid, str) and eid:
            if eid in have or eid in seen:
                out.append('%s: id already in the inbox (send a new id; fix a sent entry with an update)' % eid)
            seen.add(eid)
    return out


def add(app_dir, entries, now=None, lock_timeout=10.0):
    """Append entries (a list, or a function of the file's current entries returning one) to <app_dir>/shared-log.json
    through food_common.append_inbox: locked, checked, `at`-stamped, pruned by acknowledgement.
    -> (state, added, problems): state as append_inbox's ('ok', 'invalid', 'unreadable', 'nothing', 'config-error',
    'lock-timeout', 'write-error', 'write-lost'); problems = the 'id: problem' lines when 'invalid'."""
    rules, problems = AppRules(app_dir), []

    def validate(batch, existing):
        problems.extend(check(batch, existing, rules))
        return problems
    state, added = food_common.append_inbox(app_dir, entries, now=now, validate=validate, lock_timeout=lock_timeout)
    return state, added, problems


def validate_file(app_dir, now=None):
    """Read-only report on the current inbox -> (problems, warnings). Problems: an unreadable file, malformed
    entries, repeated ids. Warnings: entries older than the retention that the phone has not acknowledged (never
    pruned: an update whose target is gone, an unknown type, a phone that has not synced)."""
    shared_path, _ = food_common.inbox_paths(app_dir)
    shared = food_common.read_json(shared_path)
    if not isinstance(shared, dict) or not isinstance(shared.get('entries'), list):
        return ['%s is unreadable or has no entries list' % shared_path], []
    rules, entries, problems, seen = AppRules(app_dir), shared['entries'], [], set()
    if not rules.ok:
        return ['app/config.js: NUTRIENTS / SUMMARY_LIMITS / LOAD_TYPES (with wMax) / SECTIONS / BW_MAX not found - cannot check entries'], []
    rules.learn(entries)
    for i, e in enumerate(entries):
        eid = e.get('id') if isinstance(e, dict) else None
        label = eid if isinstance(eid, str) and eid else '#%d' % i
        problems += ['%s: %s' % (label, m) for m in validate_entry(e, rules)]
        if isinstance(eid, str) and eid:
            if eid in seen:
                problems.append('%s: id appears more than once' % eid)
            seen.add(eid)
    warnings = []
    try:
        retention = food_common.load_inbox_retention_days(app_dir)
    except food_common.InboxConfigError as ex:
        return problems + [str(ex)], warnings
    acked = food_common.inbox_acked_ids(app_dir)
    cutoff = (now or datetime.now(timezone.utc)) - timedelta(days=retention)
    for e in entries:
        if isinstance(e, dict) and e.get('id') not in acked:
            age = food_common.inbox_entry_age_key(e)
            if age is not None and age < cutoff:
                warnings.append('%s: not acknowledged by the phone after %d+ days (%s)' % (e.get('id'), retention, e.get('type') or 'meal'))
    return problems, warnings


# v175: the phone's acknowledgement channel (dj-inbox-status in device-logs.json), joined with the inbox. Ranked: what
# needs a look first (rejected, then unexplained), then what is waiting (oldest first), then what the phone simply
# has not seen yet (added after its last push), then the counts of what is done.
STATUS_RANK = ('rejected', 'unexplained', 'waiting', 'not-seen')


def status_report(app_dir):
    """-> (rows, counts, error). rows = [(rank, id, type, text)] for every inbox entry not applied, ranked; counts =
    {state: n} over every entry; error = why nothing could be read (None when fine). An entry with no status row is
    'applied' when the ledger has it (imported before v175, or by a phone older than v175), 'not-seen' when it was
    added after the phone's last push, else 'unexplained' (the phone pushed after it was added and said nothing)."""
    shared_path, _ = food_common.inbox_paths(app_dir)
    shared = food_common.read_json(shared_path)
    if not isinstance(shared, dict) or not isinstance(shared.get('entries'), list):
        return [], {}, '%s is unreadable or has no entries list' % shared_path
    dev = food_common.read_json(os.path.join(app_dir, 'device-logs.json'))
    ls = dev.get('ls') if isinstance(dev, dict) and isinstance(dev.get('ls'), dict) else None
    if ls is None:
        return [], {}, 'device-logs.json is unreadable (no push yet?)'
    lkey, skey = food_common.imported_key(app_dir), food_common.inbox_status_key(app_dir)
    if not lkey or not skey:
        return [], {}, 'app/config.js: IMPORTED_KEY / INBOX_STATUS_KEY not found'
    acked = food_common.ledger_ids(ls.get(lkey))
    try:
        st = json.loads(ls.get(skey) or '{}')
    except ValueError:
        st = None
    if not isinstance(st, dict):
        return [], {}, '%s in device-logs.json is unreadable' % skey
    pushed = food_common.parse_iso(dev.get('pushedAt')) if isinstance(dev.get('pushedAt'), str) else None
    rows, counts = [], {}
    for e in shared['entries']:
        if not isinstance(e, dict) or not isinstance(e.get('id'), str):
            continue
        eid, typ, row = e['id'], e.get('type') or 'meal', st.get(e['id'])
        if isinstance(row, dict) and row.get('state') in ('applied', 'superseded', 'waiting', 'rejected'):
            state, text = row['state'], '%s%s' % (row.get('why') or '', (' (since %s)' % row['at']) if row.get('at') else '')
        elif eid in acked:
            state, text = 'applied', ''
        else:
            at = food_common.inbox_entry_age_key(e)
            if pushed and at and at > pushed:
                state, text = 'not-seen', 'added %s, after the phone\'s last push (%s)' % (at.isoformat(), dev.get('pushedAt'))
            else:
                state, text = 'unexplained', 'in the inbox since %s, the phone pushed after that and has no record of it' % (
                    at.isoformat() if at else 'an unknown time')
        counts[state] = counts.get(state, 0) + 1
        if state in STATUS_RANK:
            rows.append((STATUS_RANK.index(state), (row or {}).get('at') or '', eid, typ, state, text))
    rows.sort(key=lambda r: (r[0], r[1], r[2]))
    return [(r[4], r[2], r[3], r[5]) for r in rows], counts, None


def main(argv=None, stdin=None, out=print):
    ap = argparse.ArgumentParser(description='Write to or check the inbox (shared-log.json).')
    sub = ap.add_subparsers(dest='cmd', required=True)
    a_add = sub.add_parser('add', help='append one entry (object) or several (list)')
    a_add.add_argument('json', nargs='?', default='-', help="the entry as JSON, or '-' for stdin")
    a_add.add_argument('--file')
    sub.add_parser('validate', help='report problems in the current file')
    sub.add_parser('status', help="what the phone did with each entry (its last push), not-applied first")
    for p in (a_add, sub.choices['validate'], sub.choices['status']):
        p.add_argument('--dir', default=os.path.dirname(os.path.abspath(__file__)))
    a = ap.parse_args(argv)
    app = os.path.abspath(a.dir)
    if a.cmd == 'validate':
        problems, warnings = validate_file(app)
        for m in problems:
            out('PROBLEM ' + m)
        for m in warnings:
            out('WARN ' + m)
        out('%d problem(s), %d warning(s)' % (len(problems), len(warnings)))
        return 1 if problems else 0
    if a.cmd == 'status':
        rows, counts, err = status_report(app)
        if err:
            out('FAILED: ' + err); return 2
        for state, eid, typ, text in rows:
            out('%s %s (%s)%s' % (state.upper(), eid, typ, (': ' + text) if text else ''))
        out(', '.join('%d %s' % (counts.get(s, 0), s) for s in ('applied', 'superseded', 'waiting', 'rejected', 'not-seen', 'unexplained')))
        return 1 if counts.get('rejected') or counts.get('unexplained') else 0
    try:
        if a.file:
            with open(a.file, 'r', encoding='utf-8') as f:
                raw = f.read()
        else:
            raw = (stdin or sys.stdin).read() if a.json == '-' else a.json
        data = json.loads(raw)
    except (OSError, ValueError) as ex:
        out('REFUSED: not JSON (%s)' % ex); return 1
    entries = data if isinstance(data, list) else [data]
    state, added, problems = add(app, entries)
    if state == 'ok':
        out('added %d: %s' % (len(added), ', '.join(str(x.get('id')) for x in added))); return 0
    for m in problems:
        out('PROBLEM ' + m)
    out('REFUSED: %s, nothing written' % state if state in ('invalid', 'nothing') else 'FAILED: %s, nothing written' % state)
    return 1 if state in ('invalid', 'nothing') else 2


if __name__ == '__main__':
    sys.exit(main())
