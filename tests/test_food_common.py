"""food_common.py — the rules the server and both meal estimators share."""
import json
import os
import time

import pytest

from conftest import REPO

import food_common as fc


# ---------- atomic_write / read_json ----------

def test_atomic_write_replaces_whole_and_leaves_no_temp(tmp_path):
    p = tmp_path / 'state.json'
    p.write_text('{"old": true}', encoding='utf-8')
    assert fc.atomic_write(str(p), {'new': 'ü'}, prefix='.t-') is True
    assert json.loads(p.read_text(encoding='utf-8')) == {'new': 'ü'}
    assert [f.name for f in tmp_path.iterdir()] == ['state.json'], 'no .tmp left behind'


def test_atomic_write_reports_failure_instead_of_raising(tmp_path):
    assert fc.atomic_write(str(tmp_path / 'missing-dir' / 'x.json'), {}) is False
    # unserialisable data: the original file survives and no temp file is left
    p = tmp_path / 'keep.json'
    p.write_text('{"keep": 1}', encoding='utf-8')
    assert fc.atomic_write(str(p), {'bad': object()}) is False
    assert json.loads(p.read_text(encoding='utf-8')) == {'keep': 1}
    assert sorted(f.name for f in tmp_path.iterdir()) == ['keep.json']


def test_atomic_write_never_raises_when_the_replace_fails(tmp_path, monkeypatch):
    """v155: the docstring's promise holds for any OSError from os.replace (a directory in the way, a locked file
    that never frees), not only the retried PermissionError; the temp file is cleaned up and the target kept."""
    p = tmp_path / 'keep.json'
    p.write_text('{"keep": 1}', encoding='utf-8')

    def boom(src, dst):
        raise OSError(5, 'access denied', dst)
    monkeypatch.setattr(fc.os, 'replace', boom)
    assert fc.atomic_write(str(p), {'new': 1}) is False
    assert fc.atomic_write_bytes(str(p), b'{}') is False
    assert json.loads(p.read_text(encoding='utf-8')) == {'keep': 1}
    assert sorted(f.name for f in tmp_path.iterdir()) == ['keep.json'], 'no .tmp left behind'


def test_atomic_write_bytes_writes_the_exact_bytes(tmp_path):
    p = tmp_path / 'mirror.json'
    assert fc.atomic_write_bytes(str(p), b'{"seq": 1}\r\n', prefix='.m-') is True
    assert p.read_bytes() == b'{"seq": 1}\r\n'


def test_read_json_returns_none_for_missing_or_broken(tmp_path):
    assert fc.read_json(str(tmp_path / 'nope.json'), retries=0) is None
    (tmp_path / 'bad.json').write_text('{', encoding='utf-8')
    assert fc.read_json(str(tmp_path / 'bad.json'), retries=0) is None


# ---------- RunLock / lock_live ----------

def test_runlock_is_single_instance_and_carries_stale_after(tmp_path):
    path = str(tmp_path / 'x.lock')
    a, b = fc.RunLock(path, 60, 'push'), fc.RunLock(path, 60, 'manual')
    assert a.acquire() is True
    assert b.acquire() is False, 'a fresh lock is respected'
    lk = json.loads(open(path, encoding='utf-8').read())
    assert lk['pid'] == os.getpid() and lk['trigger'] == 'push' and lk['staleAfter'] > time.time() + 50
    assert fc.lock_live(path) is True
    a.release()
    assert not os.path.exists(path) and fc.lock_live(path) is False


def test_runlock_takes_over_a_stale_lock(tmp_path):
    path = str(tmp_path / 'x.lock')
    logged = []
    fc.RunLock(path, 60, 'crashed').acquire()
    old = time.time() - 3600
    os.utime(path, (old, old))   # the crashed run stopped refreshing an hour ago
    lock = fc.RunLock(path, 60, 'push', log=logged.append)
    assert lock.acquire() is True
    assert json.loads(open(path, encoding='utf-8').read())['trigger'] == 'push'
    assert logged == ['WARN: removed stale lock']


def test_two_runs_that_both_find_the_same_stale_lock_cannot_both_take_it(tmp_path, monkeypatch):
    """v158: B finds the lock stale while A is mid-takeover (both saw the same crashed run's lock). Before, B's unlink
    removed A's fresh lock and both ran."""
    path = str(tmp_path / 'x.lock')
    fc.RunLock(path, 60, 'crashed').acquire()
    old = time.time() - 3600
    b, won = fc.RunLock(path, 60, 'b'), {}

    def stale_for_everyone(p):   # every observer sees the crashed run's hour-old lock; A's check lets B run first
        if 'b' not in won:
            won['b'] = b.acquire()
        return old
    monkeypatch.setattr(os.path, 'getmtime', stale_for_everyone)
    won['a'] = fc.RunLock(path, 60, 'a').acquire()
    monkeypatch.undo()
    assert sorted(won.values()) == [False, True], won
    holder = json.loads(open(path, encoding='utf-8').read())['trigger']
    assert won[holder] is True, 'the lock on disk belongs to the run that won'


def test_file_lock_is_exclusive_and_released(tmp_path):
    path = str(tmp_path / 'y.lock')
    with fc.file_lock(path):
        with pytest.raises(fc.LockTimeout):
            with fc.file_lock(path, timeout=0):
                pass
    with fc.file_lock(path, timeout=0):
        pass


def test_refresh_moves_stale_after_forward(tmp_path):
    path = str(tmp_path / 'x.lock')
    lock = fc.RunLock(path, 60, 'push')
    lock.acquire()
    first = json.loads(open(path, encoding='utf-8').read())['staleAfter']
    time.sleep(0.01)
    lock.refresh()
    assert json.loads(open(path, encoding='utf-8').read())['staleAfter'] > first


@pytest.mark.parametrize('content,live', [
    ({'staleAfter': time.time() + 600}, True),
    ({'staleAfter': time.time() - 1}, False),
    ({'staleAfter': 'soon'}, False),
    ({}, False),
    ([], False),
    (None, False),
])
def test_lock_live(tmp_path, content, live):
    path = tmp_path / 'x.lock'
    if content is not None:
        path.write_text(json.dumps(content), encoding='utf-8')
    assert fc.lock_live(str(path)) is live


# ---------- the phone snapshot: pending meals and draft work ----------

def ls_of(by_date):
    return {'dj-foodlog-' + d: json.dumps(v) for d, v in by_date.items()}


def test_pending_food_entries_across_days_ignores_junk():
    ls = ls_of({'2026-10-25': [{'id': 'a', 'pending': True}, {'id': 'b', 'kcal': 1}],
                '2026-10-26': [{'id': 'c', 'pending': True}, {'pending': True}, {'id': 'd', 'pending': 'yes'}, 'junk']})
    ls['dj-foodlog-2026-10-27'] = '{not json'
    ls['dj-bw-log'] = '[{"pending": true, "id": "x"}]'          # not a food log key
    ls['dj-foodlog-2026-10-28'] = json.dumps({'id': 'e', 'pending': True})   # not a list
    got = sorted((d, e['id']) for d, e in fc.pending_food_entries(ls))
    assert got == [('2026-10-25', 'a'), ('2026-10-26', 'c')]
    assert fc.pending_food_entries(None) == []


def test_draft_work_splits_ready_and_waiting():
    entries = [
        {'id': 'text', 'n': 'rice bowl', 'pending': True},
        {'id': 'queued', 'n': '', 'pending': True, 'photoQueued': True},
        {'id': 'uploaded', 'n': '', 'pending': True, 'photoQueued': True, 'photo': 'food-photos/x.jpg'},
        {'id': 'empty', 'n': '', 'pending': True},
        {'id': 'drafted-on-phone', 'n': 'eggs', 'pending': True, 'draft': {'of': {'n': 'eggs', 'photo': ''}}},
        {'id': 'renamed', 'n': 'eggs x3', 'pending': True, 'draft': {'of': {'n': 'eggs', 'photo': ''}}},
        {'id': 'drafted-on-pc', 'n': 'pho', 'pending': True},
        {'id': 'skipped', 'n': 'mystery', 'pending': True},
        {'id': 'skipped-transient', 'n': 'soup', 'pending': True},
        {'id': 'counted', 'n': 'toast', 'kcal': 80},
    ]
    state = {'drafts': {'drafted-on-pc': {'of': {'n': 'pho', 'photo': ''}}},
             'skipped': [{'id': 'skipped', 'of': {'n': 'mystery', 'photo': ''}, 'transient': False},
                         {'id': 'skipped-transient', 'of': {'n': 'soup', 'photo': ''}, 'transient': True}]}
    ready, waiting = fc.draft_work(ls_of({'2026-10-26': entries}), state)
    assert sorted(e['id'] for _, e in ready) == ['renamed', 'skipped-transient', 'text', 'uploaded']
    assert [e['id'] for _, e in waiting] == ['queued']
    # a malformed state is treated as empty, never as "everything is drafted"
    ready2, _ = fc.draft_work(ls_of({'2026-10-26': entries}), 'garbage')
    assert {'drafted-on-pc', 'skipped'} <= {e['id'] for _, e in ready2}


def test_same_inputs_mirrors_the_app_rule():
    e = {'n': 'eggs', 'photo': 'food-photos/a.jpg'}
    assert fc.same_inputs(e, {'of': {'n': 'eggs', 'photo': 'food-photos/a.jpg'}})
    assert not fc.same_inputs(e, {'of': {'n': 'eggs', 'photo': ''}})
    assert not fc.same_inputs(e, {'of': None}) and not fc.same_inputs(e, None)


@pytest.mark.parametrize('v,ok', [(0, True), (19999.5, True), (20000, False), (-1, False), (True, False),
                                  (float('nan'), False), ('5', False), (None, False)])
def test_valid_num(v, ok):
    assert fc.valid_num(v) is ok


# ---------- NUTRIENTS come from app/config.js ----------

def test_load_nutrients_reads_the_real_config():
    keys = fc.load_nutrients(fc.config_path(str(REPO)))
    src = (REPO / 'app' / 'config.js').read_text(encoding='utf-8')
    block = src[src.index('"NUTRIENTS":['):]
    block = block[:block.index('\n ]')]
    assert keys and all('"k":"%s"' % k in block for k in keys)
    assert len(keys) == block.count('{"k":"'), 'every NUTRIENTS entry is picked up'


def test_load_nutrients_parses_a_given_config(tmp_path):
    cfg = tmp_path / 'config.js'
    cfg.write_text('const SHARED=/*SHARED-BEGIN*/{"NUTRIENTS":[{"k":"zinc","label":"Zinc"},{"k":"iron","label":"Iron"}]}/*SHARED-END*/;\n',
                   encoding='utf-8')
    assert fc.load_nutrients(str(cfg)) == ['zinc', 'iron']
    cfg.write_text('const SHARED=/*SHARED-BEGIN*/{"OTHER":[]}/*SHARED-END*/;', encoding='utf-8')
    assert fc.load_nutrients(str(cfg)) is None, 'no NUTRIENTS -> None (callers fail loud)'
    assert fc.load_nutrients(str(tmp_path / 'missing.js')) is None


def test_defaults_live_in_private(tmp_path):
    assert fc.load_defaults(str(tmp_path)) is None
    (tmp_path / 'private').mkdir()
    (tmp_path / 'private' / 'food-defaults.md').write_text('  \n', encoding='utf-8')
    assert fc.load_defaults(str(tmp_path)) is None, 'empty counts as missing'
    (tmp_path / 'private' / 'food-defaults.md').write_text('Milk is 2%.\n', encoding='utf-8')
    assert fc.load_defaults(str(tmp_path)) == 'Milk is 2%.'


# ---------- v132: the draft GPU config + nvidia-smi parsing + upload-aware draft_work ----------

from conftest import write_server_json, DRAFT_GPU  # noqa: E402


def test_load_draft_gpu_reads_a_valid_entry(tmp_path):
    write_server_json(tmp_path, allowedOrigins=['https://x.example'])
    assert fc.load_draft_gpu(str(tmp_path)) == DRAFT_GPU


@pytest.mark.parametrize('gpu,why', [
    (None, 'no "draftGpu"'),
    ({k: v for k, v in DRAFT_GPU.items() if k != 'minFreeMiB'}, 'exactly'),
    (dict(DRAFT_GPU, extra=1), 'exactly'),
    (dict(DRAFT_GPU, uuid='1'), 'uuid'),
    (dict(DRAFT_GPU, name=' '), 'name'),
    (dict(DRAFT_GPU, pciId='00000000:2B:00.0'), 'pciId'),
    (dict(DRAFT_GPU, minFreeMiB=True), 'minFreeMiB'),
    (dict(DRAFT_GPU, minFreeMiB=-5), 'minFreeMiB'),
])
def test_load_draft_gpu_refuses_anything_else(tmp_path, gpu, why):
    write_server_json(tmp_path, draft_gpu=gpu)
    with pytest.raises(fc.GpuConfigError, match=why):
        fc.load_draft_gpu(str(tmp_path))


def test_load_draft_gpu_without_a_file_or_with_junk(tmp_path):
    with pytest.raises(fc.GpuConfigError, match='missing'):
        fc.load_draft_gpu(str(tmp_path))
    (tmp_path / 'private').mkdir()
    (tmp_path / 'private' / 'server.json').write_text('{nope', encoding='utf-8')
    with pytest.raises(fc.GpuConfigError, match='unreadable'):
        fc.load_draft_gpu(str(tmp_path))


def test_ollama_pci_id_matches_the_ollama_log_form():
    assert fc.ollama_pci_id('00000000:2B:00.0') == '0000:2b:00.0'
    assert fc.ollama_pci_id('0000:04:00.0') == '0000:04:00.0'
    assert fc.ollama_pci_id('junk') is None


def test_parse_nvidia_gpus_and_the_config_match():
    rows = fc.parse_nvidia_gpus('GPU-09280c87-0ac6-1605-604a-74c1f61dcd43, NVIDIA GeForce RTX 3070, 00000000:04:00.0, 8018, 8192\n'
                                'GPU-00000000-1111-2222-3333-444444444444, NVIDIA GeForce RTX 3090, 00000000:2B:00.0, 23883, 24576\n'
                                'garbage line\n')
    assert rows == [
        {'uuid': 'GPU-09280c87-0ac6-1605-604a-74c1f61dcd43', 'name': 'NVIDIA GeForce RTX 3070', 'pciId': '0000:04:00.0', 'freeMiB': 8018, 'totalMiB': 8192},
        {'uuid': DRAFT_GPU['uuid'], 'name': 'NVIDIA GeForce RTX 3090', 'pciId': '0000:2b:00.0', 'freeMiB': 23883, 'totalMiB': 24576}]
    assert fc.configured_gpu_problem(DRAFT_GPU, rows) is None
    assert 'config says NVIDIA GeForce RTX 3070' in fc.configured_gpu_problem(dict(DRAFT_GPU, name='NVIDIA GeForce RTX 3070'), rows)
    assert 'no GPU with uuid' in fc.configured_gpu_problem(dict(DRAFT_GPU, uuid='GPU-00000000-0000-0000-0000-000000000000'), rows)


def test_food_photo_name_is_the_upload_rule():
    assert fc.food_photo_name('2026-10-26', 'f-1/../x') == '2026-10-26-f-1x.jpg'
    assert fc.food_photo_name('2026-10-26', '') == '2026-10-26-meal.jpg'


def test_draft_work_counts_a_landed_upload_as_ready():
    entries = [{'id': 'landed', 'n': 'soup', 'pending': True, 'photoQueued': True},
               {'id': 'still-queued', 'n': '', 'pending': True, 'photoQueued': True}]
    find = lambda d, e: 'food-photos/%s-%s.jpg' % (d, e['id']) if e['id'] == 'landed' else None
    ready, waiting = fc.draft_work(ls_of({'2026-10-26': entries}), {}, find_photo=find)
    assert [(d, e['id'], e['photo']) for d, e in ready] == [('2026-10-26', 'landed', 'food-photos/2026-10-26-landed.jpg')]
    assert [e['id'] for _, e in waiting] == ['still-queued']
    assert 'photo' not in entries[0], 'the snapshot entry itself is never modified'


def test_uploaded_photo_looks_on_disk(tmp_path):
    (tmp_path / 'food-photos').mkdir()
    (tmp_path / 'food-photos' / '2026-10-26-f-1.jpg').write_bytes(b'x')
    assert fc.uploaded_photo(str(tmp_path), '2026-10-26', {'id': 'f-1'}) == 'food-photos/2026-10-26-f-1.jpg'
    assert fc.uploaded_photo(str(tmp_path), '2026-10-26', {'id': 'f-2'}) is None


# ---------- v151: the day a meal's description states (resolve_stated_day) ----------
from datetime import datetime, timezone, timedelta  # noqa: E402

EST = timezone(timedelta(hours=-5))
THU_1305 = '2026-12-24T18:05:00Z'   # Thu Dec 24, 13:05 local: food day Thu Dec 24
FRI_0105 = '2026-12-25T06:05:00Z'   # Fri Dec 25, 01:05 local: before the 4 AM roll, so food day Thu Dec 24


def stated(n, day, quote, at=THU_1305, cur='2026-12-24', today='2026-12-24', **extra):
    e = dict({'id': 'f-1', 'n': n, 'at': at}, **extra)
    ans = {k: v for k, v in (('day', day), ('dayQuote', quote)) if v is not None}
    return fc.resolve_stated_day(e, cur, ans, 4, 7, EST, today)


@pytest.mark.parametrize('case,args,want', [
    ('a weekday', ('leftovers, this was Tuesday', '2026-12-22', 'this was Tuesday'), ('2026-12-22', 'this was Tuesday')),
    ('yesterday', ("yesterday's dinner", '2026-12-23', "yesterday's dinner"), ('2026-12-23', "yesterday's dinner")),
    ('a month and day', ('chili from dec 20', '2026-12-20', 'from dec 20'), ('2026-12-20', 'from dec 20')),
    ('a weekday with one typo', ('forgot to log this one for wenesday', '2026-12-23', 'for wenesday'), ('2026-12-23', 'for wenesday')),
    ('the quote is matched case-insensitively', ('LEFTOVERS THIS WAS TUESDAY', '2026-12-22', 'this was tuesday'), ('2026-12-22', 'this was tuesday')),
    ('no day stated', ('rice and eggs', None, None), (None, None)),
    ('a day already the meal\'s', ('this was Thursday lunch', '2026-12-24', 'this was Thursday'), (None, None)),
    ('post-midnight yesterday', ("yesterday's dinner", '2026-12-23', "yesterday's dinner", FRI_0105),
     (None, '"yesterday\'s dinner" logged at 01:05, before the food day rolls at 04:00, is ambiguous')),
    ('out of bound', ('chili from dec 15', '2026-12-15', 'from dec 15'), (None, 'Tue Dec 15 is more than 7 days before it was logged')),
    ('older than the picker window today', ('leftovers, this was Tuesday', '2026-12-22', 'this was Tuesday', THU_1305, '2026-12-24', '2026-12-31'),
     (None, 'Tue Dec 22 is more than 7 days ago')),
    ('future', ('prep for friday', '2026-12-25', 'for friday'), (None, 'Fri Dec 25 is after the day it was logged')),
    ('quote not in the text', ('leftovers', '2026-12-22', 'this was Tuesday'), (None, 'the counter quoted "this was Tuesday", which is not in your description')),
    ('weekday mismatch', ('leftovers, this was Tuesday', '2026-12-21', 'this was Tuesday'), (None, '"this was Tuesday" is Tue Dec 22, not Mon Dec 21')),
    ('already re-dated', ('leftovers, this was Tuesday', '2026-12-22', 'this was Tuesday', THU_1305, '2026-12-23'), (None, 'you already dated it Wed Dec 23')),
    ('names no day', ('leftovers', '2026-12-22', 'leftovers'), (None, '"leftovers" names no day that can be checked')),
    ('two days named', ('monday or tuesday', '2026-12-22', 'monday or tuesday'), (None, '"monday or tuesday" names more than one day')),
    ('a day without the words', ('this was Tuesday', '2026-12-22', None), (None, 'the counter gave a day without the words that say so')),
    ('not a date', ('this was Tuesday', '2026-13-22', 'this was Tuesday'), (None, 'the counter gave "2026-13-22", which is not a date')),
    ('no real month day', ('from feb 30', '2026-12-22', 'from feb 30'), (None, '"feb 30" is not a real date')),
])
def test_resolve_stated_day(case, args, want):
    assert stated(*args) == want, case


def test_a_stated_day_never_overrides_the_day_dj_picked():
    # logged Thu with the picker on Tue: the meal sits on Tue (not its logged food day), a stated Tue is silent
    assert stated('leftovers, this was Tuesday', '2026-12-22', 'this was Tuesday', cur='2026-12-22') == (None, None)


def test_the_group_description_is_quotable():
    assert stated('', '2026-12-22', 'tuesday', gd='tuesday leftovers, 3 photos') == ('2026-12-22', 'tuesday')


def _member(i, g='g-1'):
    return ('2026-12-24', {'id': i, 'n': '', 'gd': 'sunday leftovers', 'at': THU_1305, 'g': g, 'gi': 0, 'gn': 2})


SUN = {'day': '2026-12-20', 'dayQuote': 'sunday leftovers'}


@pytest.mark.parametrize('answers,members,want', [
    ({'f-a': SUN, 'f-b': SUN}, None, {'f-a': ('2026-12-20', 'sunday leftovers'), 'f-b': ('2026-12-20', 'sunday leftovers')}),
    ({'f-a': SUN, 'f-b': {}}, None, {'f-a': (None, 'the photos of this meal disagree on the day'), 'f-b': (None, 'the photos of this meal disagree on the day')}),
    ({'f-a': SUN, 'f-b': SUN}, {'g-1': {'f-a', 'f-b', 'f-c'}},
     {'f-a': (None, 'not every photo of this meal was counted in this run'), 'f-b': (None, 'not every photo of this meal was counted in this run')}),
    ({'f-a': {}, 'f-b': {}}, None, {'f-a': (None, None), 'f-b': (None, None)}),
])
def test_group_members_move_only_unanimously(answers, members, want):
    assert fc.resolve_stated_days([_member('f-a'), _member('f-b')], answers, 4, 7, EST, members, '2026-12-24') == want


def test_food_day_of_rolls_at_the_roll_hour():
    at = lambda s: datetime.fromisoformat(s.replace('Z', '+00:00'))
    assert fc.food_day_of(at(FRI_0105), 4, EST) == '2026-12-24'
    assert fc.food_day_of(at('2026-12-25T09:00:00Z'), 4, EST) == '2026-12-25'


def test_the_config_numbers_are_read_from_app_config(tmp_path):
    cfg = str(REPO / 'app' / 'config.js')
    assert fc.load_food_roll_hour(cfg) == 4 and fc.load_food_backdate_days(cfg) == 7
    assert fc.load_food_backdate_days(str(tmp_path / 'missing.js')) is None
