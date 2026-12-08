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
    block = src[src.index('const NUTRIENTS=['):]
    block = block[:block.index('];')]
    assert keys and all("k:'%s'" % k in block for k in keys)
    assert len(keys) == block.count("{k:'"), 'every NUTRIENTS entry is picked up'


def test_load_nutrients_parses_a_given_config(tmp_path):
    cfg = tmp_path / 'config.js'
    cfg.write_text("const X=1;\nconst NUTRIENTS=[\n {k:'zinc',label:'Zinc'},\n {k:'iron',label:'Iron'}\n];\n", encoding='utf-8')
    assert fc.load_nutrients(str(cfg)) == ['zinc', 'iron']
    cfg.write_text('const OTHER=[];', encoding='utf-8')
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
