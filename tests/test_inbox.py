"""inbox.py (v158): the one locked writer of shared-log.json. Prunes only what the phone acknowledged, refuses entries
the phone would not apply, survives concurrent writers, and a lock left by a dead process never blocks."""
import json
import re
import subprocess
import sys
import time
from datetime import datetime, timedelta, timezone

import pytest

from conftest import REPO, assert_tmp

import food_common as fc
import inbox

NOW = datetime(2026, 12, 25, 18, 0, tzinfo=timezone.utc)


def app(tmp_path, entries=(), acked=None, server=None):
    """A tmp app dir: app/config.js (the real one), shared-log.json, and a mirror whose ledger is `acked`."""
    d = assert_tmp(tmp_path)
    (d / 'app').mkdir(parents=True, exist_ok=True)
    (d / 'app' / 'config.js').write_text((REPO / 'app' / 'config.js').read_text(encoding='utf-8'), encoding='utf-8')
    (d / 'data').mkdir(exist_ok=True)   # v176: the exercise library (LD_BY_NAME) a set is checked against: the demo program
    (d / 'data' / 'program.js').write_text((REPO / 'data' / 'program.js').read_text(encoding='utf-8'), encoding='utf-8')
    (d / 'shared-log.json').write_text(json.dumps({'v': 1, 'entries': list(entries)}), encoding='utf-8')
    if acked is not None:
        (d / 'device-logs.json').write_text(json.dumps({'v': 3, 'seq': 1, 'pushedAt': 'x',
                                                        'ls': {'dj-shared-imported-ids': json.dumps(sorted(acked))}}), encoding='utf-8')
    if server is not None:
        (d / 'private').mkdir(exist_ok=True)
        (d / 'private' / 'server.json').write_text(json.dumps(server), encoding='utf-8')
    return d


def entries(d):
    return json.loads((d / 'shared-log.json').read_text(encoding='utf-8'))['entries']


def ids(d):
    return [e['id'] for e in entries(d)]


MEAL = {'id': 'c-20261225T180000Z-oats', 'date': '2026-12-25', 'n': 'oats', 'kcal': 400, 'p': 20, 'c': 60, 'f': 8}
OLD = '2026-11-25'   # 30 days before NOW


# ---------- prune: only what the phone acknowledged ----------

def test_an_old_entry_the_phone_never_took_survives(tmp_path):
    d = app(tmp_path, [dict(MEAL, id='c-old', date=OLD)], acked=[])
    assert inbox.add(str(d), [MEAL], now=NOW)[0] == 'ok'
    assert ids(d) == ['c-old', MEAL['id']], 'unacknowledged: kept whatever its age'


def test_an_acknowledged_old_entry_is_pruned_and_a_recent_one_kept(tmp_path):
    old_at = (NOW - timedelta(days=20)).strftime('%Y-%m-%dT%H:%M:%SZ')
    new_at = (NOW - timedelta(days=2)).strftime('%Y-%m-%dT%H:%M:%SZ')
    d = app(tmp_path, [dict(MEAL, id='c-legacy', date=OLD),            # before v158: no `at`, aged by its date
                       dict(MEAL, id='c-old-at', date='2026-12-24', at=old_at),   # aged by `at`, not by its date
                       dict(MEAL, id='c-recent', date=OLD, at=new_at)],
            acked=['c-legacy', 'c-old-at', 'c-recent'])
    assert inbox.add(str(d), [MEAL], now=NOW)[0] == 'ok'
    assert ids(d) == ['c-recent', MEAL['id']]


def test_an_unreadable_mirror_prunes_nothing(tmp_path):
    d = app(tmp_path, [dict(MEAL, id='c-old', date=OLD)])
    (d / 'device-logs.json').write_text('{torn', encoding='utf-8')
    assert inbox.add(str(d), [MEAL], now=NOW)[0] == 'ok'
    assert ids(d) == ['c-old', MEAL['id']]


def test_retention_is_one_setting_with_a_default(tmp_path):
    assert fc.load_inbox_retention_days(str(app(tmp_path))) == fc.INBOX_RETENTION_DEFAULT == 14
    d = app(tmp_path, [dict(MEAL, id='c-5d', date='2026-12-20')], acked=['c-5d'], server={'inboxRetentionDays': 3})
    assert fc.load_inbox_retention_days(str(d)) == 3
    assert inbox.add(str(d), [MEAL], now=NOW)[0] == 'ok' and ids(d) == [MEAL['id']]
    for bad in (0, -2, 1.5, '14', True):
        (d / 'private' / 'server.json').write_text(json.dumps({'inboxRetentionDays': bad}), encoding='utf-8')
        with pytest.raises(fc.InboxConfigError):
            fc.load_inbox_retention_days(str(d))
        assert inbox.add(str(d), [dict(MEAL, id='c-x')], now=NOW)[0] == 'config-error'
    assert 'c-x' not in ids(d)


def test_at_is_stamped_on_write_and_kept_when_given(tmp_path):
    d = app(tmp_path)
    given = dict(MEAL, id='c-given', at='2026-12-25T10:00:00Z')
    assert inbox.add(str(d), [MEAL, given], now=NOW)[0] == 'ok'
    by = {e['id']: e for e in entries(d)}
    assert by[MEAL['id']]['at'] == '2026-12-25T18:00:00Z' and by['c-given']['at'] == '2026-12-25T10:00:00Z'


# ---------- shapes: what app/sync.js accepts ----------

VALID = [
    MEAL,
    {'id': 'c-w1', 'type': 'workout', 'date': '2026-12-24', 'day': 'thu', 'exercise': 'Barbell Back Squat', 'weight': 225,
     'sets': 1, 'reps': 5, 'unit': 'lb', 'ld': 'bar', 'drops': [{'weight': 185, 'reps': 6}]},
    {'id': 'c-w2', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Hollow Hold', 'weight': None, 'sets': 1,
     'reps': None, 'sec': 45, 'wu': True},
    {'id': 'c-w3', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Band Pull-Apart', 'reps': 15},   # defined by c-cs1 below
    {'id': 'c-w4', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Pull-up', 'weight': -40, 'reps': 6, 'unit': 'lb'},   # assisted
    {'id': 'u-w1', 'type': 'workout-update', 'date': '2026-12-24', 'target': 'c-w1', 'reps': 6, 'wu': None},
    {'id': 'c-d1', 'type': 'workout-drops', 'date': '2026-12-24', 'target': 'c-w1', 'drops': [{'weight': None, 'reps': 8}]},
    {'id': 'c-sw1', 'type': 'swap', 'date': '2026-12-24', 'slot': 'main1', 'from': 'Leg Press', 'to': 'Hack Squat'},
    {'id': 'c-cs1', 'type': 'custom-session', 'date': '2026-12-24', 'name': 'Hotel gym', 'mode': 'replace',
     'exercises': [{'n': 'Goblet Squat'}, {'n': 'Band Pull-Apart', 'ld': 'bw', 'region': 'back', 'regions': ['deltR']}]},
    {'id': 'c-de1', 'type': 'day-edit', 'date': '2026-12-24', 'add': [{'n': 'Calf Raise', 'sec': 'main'}],
     'remove': [{'n': 'Leg Curl', 'slot': 'main3'}]},
    {'id': 'c-ca1', 'type': 'cardio', 'date': '2026-12-24', 'activity': 'Stairmaster', 'min': 15},
    {'id': 'c-bw1', 'type': 'weigh', 'date': '2026-12-20', 'w': 171.4},
    {'id': 'mv-1', 'type': 'food-move', 'date': '2026-12-23', 'from': '2026-12-24', 'target': 'f-1', 'why': 'yesterday'},
    {'id': 'u-f1', 'type': 'food-update', 'date': '2026-12-24', 'target': 'f-1', 'kcal': 500, 'p': 30, 'c': 50,
     'f': 20, 'sugar': 4, 'photo': 'food-photos/2026-12-24-f-1.jpg', 'dateNote': 'no day named'},
    {'id': 'c-wd1', 'type': 'workout-delete', 'date': '2026-12-24', 'target': 'c-w1', 'expect': {'reps': 6}},
    {'id': 'c-fd1', 'type': 'food-delete', 'date': '2026-12-24', 'target': 'f-1'},
    {'id': 'c-bu1', 'type': 'weigh-update', 'date': '2026-12-20', 'target': '2026-12-20', 'w': 171.0, 'expect': {'w': 171.4}},
    {'id': 'c-cu1', 'type': 'cardio-update', 'date': '2026-12-24', 'target': 'c-ca1', 'min': 20},
    {'id': 'c-cd1', 'type': 'cardio-delete', 'date': '2026-12-24', 'target': 'c-ca1'},
    {'id': 'c-eu1', 'type': 'exercise-update', 'date': '2026-12-24', 'target': 'Band Pull-Apart', 'renameTo': 'Band Pull Apart',
     'region': 'back', 'expect': {'rows': 1}},
    {'id': 'c-eu2', 'type': 'exercise-update', 'date': '2026-12-24', 'target': 'Band Pull Apart', 'std': 'rearFly'},  # v196
    {'id': 'c-eu3', 'type': 'exercise-update', 'date': '2026-12-24', 'target': 'Band Pull Apart', 'form3d': 'band-pull-apart'},  # v203
    {'id': 'fc-20261224T150501-a1b2c3', 'type': 'form-check', 'date': '2026-12-24', 'exercise': 'Barbell Row',   # v204
     'slot': 'main2', 'state': 'unavailable', 'why': 'form check unavailable: the pose engine is not installed on the PC'},
    {'id': 'ws-2026-12-24-1', 'type': 'workout-summary', 'date': '2026-12-24', 'day': 'thu', 'sess': 'push', 'sets': 12,
     'model': 'default', 'at': '2026-12-24T23:00:00Z',
     'sections': {'headline': 'Solid push day.', 'progress': ['Bench up 5 lb'], 'improve': [], 'add': [], 'goal': 'On track.',
                  'next': ['Add a set of dips'], 'food': {'verdict': 'Protein on target.', 'changes': []}, 'flags': []}},
]


def test_every_type_the_phone_handles_has_a_valid_example_that_passes(tmp_path):
    d = app(tmp_path)
    state, added, problems = inbox.add(str(d), [dict(e) for e in VALID], now=NOW)
    assert (state, problems) == ('ok', []) and len(added) == len(VALID)
    assert {e.get('type') for e in VALID} == set(inbox.VALIDATORS)


@pytest.mark.parametrize('entry,want', [
    ({'id': 'c-x', 'type': 'future-thing', 'date': '2026-12-24'}, 'unknown type'),
    ({'id': 'c-x', 'date': '2026-12-24', 'n': 'oats', 'kcal': '400', 'p': 1, 'c': 1, 'f': 1}, 'kcal must be a number'),
    ({'id': 'c-x', 'date': '2026-02-30', 'n': 'oats', 'kcal': 1, 'p': 1, 'c': 1, 'f': 1}, 'real YYYY-MM-DD'),
    ({'date': '2026-12-24', 'n': 'oats', 'kcal': 1, 'p': 1, 'c': 1, 'f': 1}, 'id is required'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Squat', 'unit': 'kg'}, "unit must be"),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Squat', 'wu': 'yes'}, 'wu must be'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Plank', 'sec': 30,
      'drops': [{'weight': 1, 'reps': 2}]}, 'never on a timed set'),
    ({'id': 'c-x', 'type': 'workout-drops', 'date': '2026-12-24', 'target': 's', 'drops': [{'weight': 1, 'reps': 0}]}, 'drops must be'),
    ({'id': 'c-x', 'type': 'swap', 'date': '2026-12-24', 'slot': 'str0', 'from': 'a', 'to': 'b'}, 'slot must be'),
    ({'id': 'c-x', 'type': 'custom-session', 'date': '2026-12-24', 'exercises': [{'n': 'New', 'ld': 'bar'}]}, 'both ld and region'),
    ({'id': 'c-x', 'type': 'day-edit', 'date': '2026-12-24', 'add': [{'n': 'Calf Raise', 'sec': 'cardio'}]}, 'sec must be one of'),
    ({'id': 'c-x', 'type': 'weigh', 'date': '2026-12-24', 'w': 0}, 'above 0'),
    # v204: a form-check is the worker's result shape (form_common.entry_problems)
    ({'id': 'c-x', 'type': 'form-check', 'date': '2026-12-24', 'exercise': 'Barbell Row', 'state': 'unavailable',
      'why': 'form check unavailable: x'}, 'id must be fc-'),
    ({'id': 'fc-20261224T150501-a1b2c3', 'type': 'form-check', 'date': '2026-12-24', 'exercise': 'Barbell Row',
      'state': 'unreadable', 'why': 'no reps found', 'score': 80}, 'carries no reps, score or cue'),
    ({'id': 'fc-20261224T150501-a1b2c3', 'type': 'form-check', 'date': '2026-12-24', 'exercise': 'Barbell Row',
      'state': 'pending'}, "pending is the phone's own state"),
    # v176: the card's set check (validSetInput), on the PC
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Mystery Press', 'reps': 5}, 'not in the exercise library'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'day': 'mon', 'exercise': 'Barbell Row', 'reps': 5}, 'day must be thu'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Barbell Row', 'sets': 3, 'reps': 5}, 'sets must be 1'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Barbell Row', 'reps': 5.5}, 'reps must be a whole number'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Barbell Row', 'reps': 0}, 'reps must be a whole number'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Barbell Row', 'reps': None}, 'reps must be a whole number'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Barbell Row', 'reps': 5, 'weight': 1350}, 'outside 0-1000 lb'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Barbell Row', 'reps': 5, 'weight': -45}, 'outside 0-1000 lb'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Box Jump', 'reps': 5, 'weight': 24, 'unit': 'lb'}, 'unit must be in'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Barbell Row', 'reps': 5, 'ld': 'db'}, 'ld must be bar'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Hollow Hold', 'sec': 30.5}, 'whole number of seconds'),
    ({'id': 'c-x', 'type': 'workout', 'date': '2026-12-24', 'exercise': 'Hollow Hold', 'sec': 30, 'reps': 3}, 'a timed set has no reps'),
    ({'id': 'c-x', 'type': 'weigh', 'date': '2026-12-24', 'w': 1480}, 'at most 1000 lb'),
    ({'id': 'c-x', 'type': 'weigh', 'date': '2099-01-04', 'w': 170}, 'in the future'),
    # v177 corrections
    ({'id': 'c-x', 'type': 'workout-delete', 'date': '2026-12-24'}, 'target (the record id) is required'),
    ({'id': 'c-x', 'type': 'food-delete', 'date': '2026-12-24', 'target': 'f', 'expect': []}, 'expect must be'),
    ({'id': 'c-x', 'type': 'weigh-update', 'date': '2026-12-24', 'target': '2026-12-20', 'w': 1700}, 'at most 1000 lb'),
    ({'id': 'c-x', 'type': 'weigh-update', 'date': '2026-12-24', 'target': 'sunday', 'w': 170}, "weigh-in's day"),
    ({'id': 'c-x', 'type': 'cardio-update', 'date': '2026-12-24', 'target': 'c'}, 'nothing to change'),
    ({'id': 'c-x', 'type': 'cardio-update', 'date': '2026-12-24', 'target': 'c', 'min': -5}, 'min must be a positive'),
    ({'id': 'c-x', 'type': 'exercise-update', 'date': '2026-12-24', 'target': 'A'}, 'nothing to change'),
    ({'id': 'c-x', 'type': 'exercise-update', 'date': '2026-12-24', 'target': 'A', 'renameTo': 'A'}, 'renameTo must be another'),
    ({'id': 'c-x', 'type': 'exercise-update', 'date': '2026-12-24', 'target': 'A', 'ld': 'rocket'}, 'ld must be one of'),
    ({'id': 'c-x', 'type': 'exercise-update', 'date': '2026-12-24', 'target': 'A', 'std': 5}, 'std must be a strength class'),  # v196
    ({'id': 'c-x', 'type': 'exercise-update', 'date': '2026-12-24', 'target': 'A', 'std': 'bench<b>'}, 'std must be a strength class'),
    ({'id': 'c-x', 'type': 'exercise-update', 'date': '2026-12-24', 'target': 'A', 'form3d': 'Bench Press'}, 'form3d must be a catalogue id'),  # v203
    ({'id': 'c-x', 'type': 'exercise-update', 'date': '2026-12-24', 'target': 'A', 'form3d': 7}, 'form3d must be a catalogue id'),
    ({'id': 'c-x', 'type': 'food-update', 'date': '2026-12-24', 'target': 'f', 'ifPending': 'yes'}, 'ifPending must be'),
    ({'id': 'c-x', 'type': 'food-move', 'date': '2026-12-24', 'from': '2026-12-24', 'target': 'f'}, 'different from date'),
    ({'id': 'c-x', 'type': 'food-update', 'date': '2026-12-24', 'target': 'f', 'photo': '../x.jpg'}, 'photo must be'),
    ({'id': 'ws-x', 'type': 'workout-summary', 'date': '2026-12-24', 'sets': 3, 'sections': {'headline': 'x'}}, 'sections: shape'),
])
def test_add_refuses_what_the_phone_would_not_apply(tmp_path, entry, want):
    d = app(tmp_path, [MEAL])
    before = (d / 'shared-log.json').read_bytes()
    state, _, problems = inbox.add(str(d), [entry, dict(MEAL, id='c-good')], now=NOW)
    assert state == 'invalid' and any(want in p for p in problems), problems
    assert (d / 'shared-log.json').read_bytes() == before, 'nothing written: the good entry in the batch waits too'


def test_a_3d_demo_id_must_be_in_the_fetched_catalogue_and_null_clears_it(tmp_path):
    """v203: with the pack fetched, an exercise-update's form3d must name an id of vendor/form3d/data/catalog.json;
    without it only the shape is checked (the PC's fetch then names an unknown id); null clears it."""
    d = app(tmp_path, [MEAL])
    (d / 'vendor' / 'form3d' / 'data').mkdir(parents=True)
    (d / 'vendor' / 'form3d' / 'data' / 'catalog.json').write_text(json.dumps([{'id': 'band-pull-apart'}]), encoding='utf-8')
    eu = {'id': 'c-3d', 'type': 'exercise-update', 'date': '2026-12-24', 'target': 'Band Pull Apart'}
    state, _, problems = inbox.add(str(d), [dict(eu, form3d='not-in-it')], now=NOW)
    assert state == 'invalid' and any('"not-in-it" is not in the 3D catalogue' in p for p in problems), problems
    state, added, problems = inbox.add(str(d), [dict(eu, form3d='band-pull-apart'), dict(eu, id='c-3e', form3d=None)], now=NOW)
    assert not problems and len(added) == 2, problems


def test_a_repeated_id_is_refused(tmp_path):
    d = app(tmp_path, [MEAL])
    state, _, problems = inbox.add(str(d), [dict(MEAL)], now=NOW)
    assert state == 'invalid' and 'already in the inbox' in problems[0]
    state, _, problems = inbox.add(str(d), [dict(MEAL, id='c-a'), dict(MEAL, id='c-a')], now=NOW)
    assert state == 'invalid'


def test_the_validators_cover_exactly_the_phones_handler_table():
    src = (REPO / 'app' / 'sync.js').read_text(encoding='utf-8')
    table = re.search(r'const INBOX_HANDLERS=\{(.*?)\};', src, re.S).group(1)
    js = set(re.findall(r"'([a-z-]+)':", table))
    assert js == set(inbox.KNOWN_TYPES), 'a type added to the phone needs its validator here (and the reverse)'


def test_an_unreadable_inbox_is_never_regenerated(tmp_path):
    d = app(tmp_path)
    (d / 'shared-log.json').write_text('{"v": 1, "entries": [', encoding='utf-8')
    assert inbox.add(str(d), [MEAL], now=NOW)[0] == 'unreadable'
    assert (d / 'shared-log.json').read_text(encoding='utf-8') == '{"v": 1, "entries": ['


# ---------- the CLI (what a chat session runs) ----------

def test_cli_add_from_an_argument_and_from_stdin(tmp_path):
    import io
    d = app(tmp_path)
    lines = []
    assert inbox.main(['add', json.dumps(MEAL), '--dir', str(d)], out=lines.append) == 0
    assert inbox.main(['add', '--dir', str(d)], stdin=io.StringIO(json.dumps([dict(MEAL, id='c-2'), dict(MEAL, id='c-3')])),
                      out=lines.append) == 0
    assert ids(d) == [MEAL['id'], 'c-2', 'c-3'] and lines[0].startswith('added 1')
    assert all(isinstance(e.get('at'), str) for e in entries(d))


def test_cli_refuses_a_malformed_entry_and_an_unknown_type(tmp_path):
    d = app(tmp_path)
    lines = []
    assert inbox.main(['add', '{"id": "c-1", "date": "2026-12-24", "n": "oats"}', '--dir', str(d)], out=lines.append) == 1
    assert inbox.main(['add', '{"id": "c-2", "type": "meal", "date": "2026-12-24"}', '--dir', str(d)], out=lines.append) == 1
    assert inbox.main(['add', 'not json', '--dir', str(d)], out=lines.append) == 1
    assert ids(d) == []
    assert any('unknown type' in x for x in lines) and any('kcal must be a number' in x for x in lines)


def test_cli_validate_reports_problems_and_old_unacknowledged_entries(tmp_path):
    d = app(tmp_path, [dict(MEAL, id='c-old', date='2026-11-01'), {'id': 'c-bad', 'type': 'weigh', 'date': '2026-12-24'}],
            acked=[])
    lines = []
    assert inbox.main(['validate', '--dir', str(d)], out=lines.append) == 1
    assert any(x.startswith('PROBLEM c-bad') for x in lines) and any(x.startswith('WARN c-old') for x in lines), lines
    d2 = app(tmp_path / 'ok', [MEAL], acked=[MEAL['id']])
    lines = []
    assert inbox.main(['validate', '--dir', str(d2)], out=lines.append) == 0 and lines[-1] == '0 problem(s), 0 warning(s)'


# ---------- the lock ----------

WRITER = r'''
import sys, json
sys.path.insert(0, sys.argv[1])
import inbox
for i in range(50):
    state, _, problems = inbox.add(sys.argv[2], [{"id": "c-%s-%d" % (sys.argv[3], i), "date": "2026-12-24", "n": "x",
                                                  "kcal": 1, "p": 1, "c": 1, "f": 1}], lock_timeout=30)
    assert state == "ok", (state, problems)
'''


def test_two_processes_appending_50_each_leave_100(tmp_path):
    d = app(tmp_path)
    procs = [subprocess.Popen([sys.executable, '-c', WRITER, str(REPO), str(d), tag]) for tag in ('a', 'b')]
    assert [p.wait(timeout=120) for p in procs] == [0, 0]
    got = ids(d)
    assert len(got) == 100 and len(set(got)) == 100


RACER = r'''
import sys, time
sys.path.insert(0, sys.argv[1])
import food_common
while time.time() < float(sys.argv[3]):
    time.sleep(0.001)
try:
    with food_common.file_lock(sys.argv[2], timeout=0):
        print("won", flush=True)
        time.sleep(1.5)
except food_common.LockTimeout:
    print("lost", flush=True)
'''


def test_two_acquires_racing_on_a_stale_lock_exactly_one_wins(tmp_path):
    lock = assert_tmp(tmp_path) / 'shared-log.lock'
    lock.write_text('{"pid": 999999, "startedAt": "2026-01-01T00:00:00Z"}', encoding='utf-8')   # left by a dead process
    start = time.time() + 1.0
    procs = [subprocess.Popen([sys.executable, '-c', RACER, str(REPO), str(lock), str(start)], stdout=subprocess.PIPE, text=True)
             for _ in range(2)]
    outs = sorted(p.communicate(timeout=60)[0].strip() for p in procs)
    assert outs == ['lost', 'won']


def test_a_lock_file_left_by_a_dead_process_never_blocks(tmp_path):
    d = app(tmp_path)
    (d / 'shared-log.lock').write_text('{"pid": 999999}', encoding='utf-8')
    t0 = time.time()
    assert inbox.add(str(d), [MEAL], now=NOW, lock_timeout=0)[0] == 'ok'
    assert time.time() - t0 < 2


def test_a_held_lock_times_out_and_writes_nothing(tmp_path):
    d = app(tmp_path)
    with fc.file_lock(str(d / 'shared-log.lock')):
        assert inbox.add(str(d), [MEAL], now=NOW, lock_timeout=0.2)[0] == 'lock-timeout'
    assert ids(d) == []


# ---------- v175: the acknowledgement channel (inbox.py status) and the {id: day} ledger ----------

def status_app(tmp_path, entries, ledger, status, pushed='2026-12-25T17:00:00Z'):
    d = app(tmp_path, entries)
    (d / 'device-logs.json').write_text(json.dumps({'v': 3, 'seq': 1, 'pushedAt': pushed, 'ls': {
        'dj-shared-imported-ids': json.dumps(ledger), 'dj-inbox-status': json.dumps(status)}}), encoding='utf-8')
    return d


def at(h):
    return '2026-12-25T%02d:00:00Z' % h


def test_ledger_ids_reads_both_shapes_and_nothing_else():
    assert fc.ledger_ids(json.dumps(['a', 'b', 3])) == {'a', 'b'}
    assert fc.ledger_ids(json.dumps({'a': '2026-12-01', 'b': '2026-12-02'})) == {'a', 'b'}
    assert fc.ledger_ids('[not json') == set() and fc.ledger_ids(None) == set() and fc.ledger_ids('7') == set()


def test_an_object_ledger_still_acknowledges_for_pruning(tmp_path):
    old_at = (NOW - timedelta(days=20)).strftime('%Y-%m-%dT%H:%M:%SZ')
    d = app(tmp_path, [dict(MEAL, id='c-old-at', at=old_at)])
    (d / 'device-logs.json').write_text(json.dumps({'v': 3, 'seq': 1, 'pushedAt': 'x',
                                                    'ls': {'dj-shared-imported-ids': json.dumps({'c-old-at': '2026-12-05'})}}), encoding='utf-8')
    assert inbox.add(str(d), [MEAL], now=NOW)[0] == 'ok'
    assert ids(d) == [MEAL['id']], 'acknowledged in the {id: day} ledger: pruned'


def test_status_ranks_what_is_not_applied(tmp_path):
    E = [dict(MEAL, id='e-ok', at=at(10)), dict(MEAL, id='e-old', at=at(9)), dict(MEAL, id='e-rej', at=at(11)),
         dict(MEAL, id='e-wait', at=at(12)), dict(MEAL, id='e-sup', at=at(12)), dict(MEAL, id='e-lost', at=at(13)),
         dict(MEAL, id='e-new', at=at(18))]
    d = status_app(tmp_path, E, {'e-ok': '2026-12-25', 'e-old': '2026-12-25', 'e-rej': '2026-12-25', 'e-sup': '2026-12-25'}, {
        'e-ok': {'state': 'applied', 'at': at(10)}, 'e-rej': {'state': 'rejected', 'why': 'malformed', 'at': at(11)},
        'e-wait': {'state': 'waiting', 'why': 'food day unreadable', 'at': at(12)},
        'e-sup': {'state': 'superseded', 'why': 're-dated on the phone', 'at': at(12)}})
    rows, counts, err = inbox.status_report(str(d))
    assert err is None
    assert [(s, i) for s, i, _, _ in rows] == [('rejected', 'e-rej'), ('unexplained', 'e-lost'), ('waiting', 'e-wait'), ('not-seen', 'e-new')]
    assert counts == {'applied': 2, 'rejected': 1, 'waiting': 1, 'superseded': 1, 'unexplained': 1, 'not-seen': 1}, \
        'e-old: in the ledger with no row (imported before v175) is applied'
    out = []
    assert inbox.main(['status', '--dir', str(d)], out=out.append) == 1, 'a rejected or unexplained entry fails the command'
    assert out[0].startswith('REJECTED e-rej (meal): malformed') and out[-1].startswith('2 applied, 1 superseded, 1 waiting')


def test_status_is_clean_when_everything_is_explained(tmp_path):
    d = status_app(tmp_path, [dict(MEAL, id='e-ok', at=at(10)), dict(MEAL, id='e-new', at=at(18))], {'e-ok': '2026-12-25'}, {})
    out = []
    assert inbox.main(['status', '--dir', str(d)], out=out.append) == 0
    assert out == ['NOT-SEEN e-new (meal): added 2026-12-25T18:00:00+00:00, after the phone\'s last push (2026-12-25T17:00:00Z)',
                   '1 applied, 0 superseded, 0 waiting, 0 rejected, 1 not-seen, 0 unexplained']


def test_status_fails_loud_without_a_mirror(tmp_path):
    d = app(tmp_path, [MEAL])
    out = []
    assert inbox.main(['status', '--dir', str(d)], out=out.append) == 2 and out[0].startswith('FAILED: device-logs.json')


# ---------- v176: the library a set is checked against ----------

SET = {'id': 'c-s1', 'type': 'workout', 'date': '2026-12-24', 'reps': 8}


def test_a_set_under_a_custom_exercise_from_the_mirror_or_the_inbox_is_accepted(tmp_path):
    d = app(tmp_path)
    (d / 'device-logs.json').write_text(json.dumps({'v': 3, 'seq': 1, 'pushedAt': 'x', 'ls': {
        'dj-user-exercises': json.dumps([{'n': 'back extension', 'ld': 'bw', 'region': 'lowback'}])}}), encoding='utf-8')
    assert inbox.add(str(d), [dict(SET, exercise='back extension')], now=NOW)[0] == 'ok', "the phone's own custom exercise"
    defined = {'id': 'c-cs9', 'type': 'custom-session', 'date': '2026-12-24', 'exercises': [{'n': 'Sled Push', 'ld': 'sled', 'region': 'quad'}]}
    assert inbox.add(str(d), [dict(SET, id='c-s2', exercise='Sled Push'), defined], now=NOW)[0] == 'ok', 'defined in the same batch'
    assert inbox.add(str(d), [dict(SET, id='c-s3', exercise='Sled Push', weight=180)], now=NOW)[0] == 'ok', 'defined earlier in the file'
    st, _, problems = inbox.add(str(d), [dict(SET, id='c-s4', exercise='Sled Push', weight=2500)], now=NOW)
    assert st == 'invalid' and 'outside 0-2000 lb' in problems[0], 'and checked against its load type: ' + str(problems)


def test_the_library_follows_the_served_program(tmp_path):
    d = app(tmp_path)
    assert inbox.program_path(str(d)) == str(d / 'data' / 'program.js')
    (d / 'private' / 'data').mkdir(parents=True)
    assert inbox.program_path(str(d)) == str(d / 'private' / 'data' / 'program.js'), 'the overlay, as serve.py serves it'
    st, _, problems = inbox.add(str(d), [dict(SET, exercise='Barbell Row')], now=NOW)
    assert st == 'invalid' and 'could not be read' in problems[0], 'an overlay without a program: fail closed, no fallback'
