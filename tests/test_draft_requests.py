"""draft-food.py's Ollama requests and its GPU rule (v132: the draft model runs on the configured GPU, full
offload or no draft). Every chat names keep_alive '2m' and num_gpu = all layers; a run that used the model
ends with an explicit unload (keep_alive 0); there is no warm-up. Before loading, the card needs
draftGpu.minFreeMiB free (else the meal gets the transient skip gpu-busy); after an answer, /api/ps must show
the whole model in VRAM (else the answer is discarded, the model unloaded, skip gpu-partial). Never a silent
CPU fallback.

Never talks to a real Ollama or GPU: DRAFT_HOST points at a fake server on an ephemeral loopback port,
nvidia-smi is replaced by fixed rows, and the app dir is a tmp fixture."""
import json

import pytest

from conftest import load_script, fake_ollama, REPO, FAKE_BLOCKS, write_server_json, gpu_rows, DRAFT_GPU


@pytest.fixture
def ollama():
    srv = fake_ollama()
    yield srv
    srv.shutdown()


@pytest.fixture
def draft(tmp_path, ollama, monkeypatch):
    """A fresh draft-food module bound to tmp_path as its app dir, the fake Ollama as its host, the 3090
    configured as the draft GPU with plenty of free VRAM, and no real sleeping between GPU retries."""
    (tmp_path / 'app').mkdir()
    (tmp_path / 'app' / 'config.js').write_text((REPO / 'app' / 'config.js').read_text(encoding='utf-8'), encoding='utf-8')
    (tmp_path / 'private').mkdir()
    (tmp_path / 'private' / 'food-defaults.md').write_text('Milk is 2%.', encoding='utf-8')
    write_server_json(tmp_path)
    monkeypatch.setenv('DRAFT_HOST', ollama.url)
    monkeypatch.setenv('DRAFT_MODEL', 'test-model')
    mod = load_script('draft-food.py', [str(tmp_path), '--trigger=manual'])
    mod.nvidia_gpus = lambda: gpu_rows(free_mib=24000)
    mod.SLEPT = []
    monkeypatch.setattr(mod.time, 'sleep', lambda s: mod.SLEPT.append(s) if s in mod.GPU_RETRY_S else None)   # GPU retry waits recorded, nothing slept
    return mod


def push(app_dir, entries, date='2026-10-26', extra_ls=None):
    ls = {'dj-foodlog-' + date: json.dumps(entries)}
    ls.update(extra_ls or {})
    (app_dir / 'device-logs.json').write_text(json.dumps(
        {'v': 1, 'pushedAt': '2026-10-26T15:00:00Z', 'seq': 1, 'ls': ls}), encoding='utf-8')


def state(app_dir):
    return json.loads((app_dir / 'draft-state.json').read_text(encoding='utf-8'))


TWO_MEALS = [{'id': 'f-1', 'n': 'chicken rice bowl', 'pending': True, 'at': '2026-10-26T14:00:00Z'},
             {'id': 'f-2', 'n': 'protein shake', 'pending': True, 'at': '2026-10-26T14:30:00Z'}]


def test_chat_request_names_keep_alive_2m_and_all_layers_on_the_gpu(draft, ollama):
    obj, reason, _ = draft.ask_model('prompt', None, draft.model_gpu_layers())
    assert reason is None and obj['kcal'] == 500
    body = ollama.bodies('/api/chat')[-1]
    assert body['keep_alive'] == '2m'
    assert body['options']['num_gpu'] == FAKE_BLOCKS + 1, 'all blocks + the output layer, read from the model'
    assert body['model'] == 'test-model' and body['stream'] is False


def test_unload_body_is_keep_alive_zero(draft):
    assert draft.unload_body() == {'model': 'test-model', 'keep_alive': 0}


def test_there_is_no_warm_up(draft):
    assert not hasattr(draft, 'warm_model') and not hasattr(draft, 'KEEP_ALIVE_WARM')


def test_a_run_drafts_on_the_gpu_and_ends_with_an_explicit_unload(draft, ollama, tmp_path):
    push(tmp_path, TWO_MEALS)
    assert draft.main() == 0
    paths = [p for p, _ in ollama.log]
    assert paths.count('/api/chat') == 2
    last_path, last_body = ollama.log[-1]
    assert last_path == '/api/generate' and last_body == {'model': 'test-model', 'keep_alive': 0}, 'the unload comes after the last meal'
    assert all(b['keep_alive'] == '2m' and b['options']['num_gpu'] == FAKE_BLOCKS + 1 for b in ollama.bodies('/api/chat'))
    st = state(tmp_path)
    assert st['lastResult'] == 'drafted' and set(st['drafts']) == {'f-1', 'f-2'}
    assert 'warmed' not in st


def test_a_queued_photo_alone_never_touches_the_model(draft, ollama, tmp_path):
    push(tmp_path, [{'id': 'f-3', 'n': '', 'pending': True, 'photoQueued': True}])
    assert draft.main() == 0
    assert ollama.log == [], 'no warm-up: the upload itself wakes the worker when the photo lands'
    assert state(tmp_path)['lastResult'] == 'nothing-ready'


def test_a_queued_photo_already_on_disk_is_drafted_with_that_path(draft, ollama, tmp_path):
    Image = pytest.importorskip('PIL.Image')   # R1: the Python 3.10 (runtime floor) CI job has no Pillow
    (tmp_path / 'food-photos').mkdir()
    Image.new('RGB', (40, 30), (200, 120, 40)).save(tmp_path / 'food-photos' / '2026-10-26-f-9.jpg', 'JPEG')
    push(tmp_path, [{'id': 'f-9', 'n': 'pasta', 'pending': True, 'photoQueued': True}])
    assert draft.main() == 0
    d = state(tmp_path)['drafts']['f-9']
    assert d['of'] == {'n': 'pasta', 'photo': 'food-photos/2026-10-26-f-9.jpg'}, 'the path the phone will hold once it hears back'
    assert d['src'] == 'both' and ollama.bodies('/api/chat')[-1]['messages'][0].get('images')


def test_an_empty_run_never_touches_the_model(draft, ollama, tmp_path):
    push(tmp_path, [{'id': 'f-4', 'n': 'eggs', 'kcal': 216, 'p': 19, 'c': 1, 'f': 15}])
    assert draft.main() == 0
    assert ollama.log == []


# ---------- VRAM preflight / partial offload ----------

def test_too_little_free_vram_is_gpu_busy_and_the_model_is_never_loaded(draft, ollama, tmp_path):
    draft.nvidia_gpus = lambda: gpu_rows(free_mib=DRAFT_GPU['minFreeMiB'] - 1)
    push(tmp_path, TWO_MEALS)
    assert draft.main() == 1
    assert '/api/chat' not in [p for p, _ in ollama.log], 'never loaded while the GPU is busy (no CPU fallback)'
    assert draft.SLEPT == list(draft.GPU_RETRY_S), 'retried after 60 s, then 180 s, then left to the next push'
    st = state(tmp_path)
    assert st['lastResult'] == 'gpu-busy' and st['drafts'] == {}
    sk = {s['id']: s for s in st['skipped']}
    assert sk['f-2']['reason'] == 'gpu-busy' and sk['f-2']['transient'] is True, 'the meal stays pending and retryable'


def test_busy_then_free_drafts_on_the_retry(draft, ollama, tmp_path):
    frees = iter([1000, 24000, 24000, 24000])
    draft.nvidia_gpus = lambda: gpu_rows(free_mib=next(frees))
    push(tmp_path, TWO_MEALS)
    assert draft.main() == 0
    assert draft.SLEPT == [draft.GPU_RETRY_S[0]]
    st = state(tmp_path)
    assert st['lastResult'] == 'drafted' and set(st['drafts']) == {'f-1', 'f-2'} and st['skipped'] == []


def test_a_partial_offload_discards_the_answer_and_unloads(draft, ollama, tmp_path):
    ollama.placement = 'partial'
    push(tmp_path, TWO_MEALS)
    assert draft.main() == 1
    st = state(tmp_path)
    assert st['drafts'] == {}, 'an answer computed partly on the CPU is never kept'
    assert st['lastResult'] == 'gpu-partial'
    assert {'model': 'test-model', 'keep_alive': 0} in ollama.bodies('/api/generate')
    assert ollama.state['loaded'] is False


def test_an_already_loaded_full_model_needs_no_vram_check(draft, ollama, tmp_path):
    ollama.state['loaded'] = True
    draft.nvidia_gpus = lambda: (_ for _ in ()).throw(AssertionError('nvidia-smi asked while the model already holds the VRAM'))
    assert draft.gpu_gate(DRAFT_GPU) is None


def test_a_missing_gpu_config_fails_loud(draft, tmp_path):
    write_server_json(tmp_path, draft_gpu=None, allowedOrigins=[])
    push(tmp_path, TWO_MEALS)
    assert draft.main() == 1
    st = state(tmp_path)
    assert st['lastResult'] == 'config-error' and 'draftGpu' in st['error']


def test_a_timeout_is_asked_once_more(draft, ollama, tmp_path, monkeypatch):
    real, chats = draft._post, []

    def flaky(path, body, timeout):
        if path == '/api/chat':
            chats.append(1)
            if len(chats) == 1:
                raise TimeoutError('slow cold load')
        return real(path, body, timeout)
    monkeypatch.setattr(draft, '_post', flaky)
    push(tmp_path, [TWO_MEALS[0]])
    assert draft.main() == 0
    assert len(chats) == 2 and 'f-1' in state(tmp_path)['drafts']


# ---------- the guard ----------

def hist(*rows):
    return list(rows)


def test_guard_holds_the_flat_1000_placeholder(draft):
    assert draft.draft_hold(draft.DRAFT_PLACEHOLDER_KCAL, {'n': 'anything'}, []) == 'placeholder'


def test_guard_judges_by_same_name_history_first(draft):
    h = [('oatmeal', 400.0)] * 3 + [('steak dinner', 2000.0)] * 20
    assert draft.draft_hold(1100, {'n': 'Oatmeal'}, h) == 'off-history', '1100 > 2.5 x 400'
    assert draft.draft_hold(500, {'n': 'oatmeal'}, h) is None
    assert draft.draft_hold(150, {'n': 'oatmeal'}, h) == 'off-history', '150 < 400 / 2.5'


def test_guard_falls_back_to_all_meals_then_to_no_check(draft):
    h = [('x%d' % i, 600.0) for i in range(10)]
    assert draft.draft_hold(1600, {'n': 'new thing'}, h) == 'off-history'
    assert draft.draft_hold(1400, {'n': 'new thing'}, h) is None
    assert draft.draft_hold(5000, {'n': 'new thing'}, h[:9]) is None, 'too little history: no check'


def test_history_is_final_meals_of_the_last_30_food_days(draft):
    ls = {'dj-foodlog-2026-10-26': json.dumps([{'id': 'a', 'n': 'Eggs', 'kcal': 300},
                                                {'id': 'p', 'n': 'eggs', 'pending': True, 'kcal': 0},
                                                {'id': 'me', 'n': 'eggs', 'kcal': 999}]),
          'dj-foodlog-2026-09-30': json.dumps([{'id': 'b', 'n': 'eggs', 'kcal': 310}]),
          'dj-foodlog-2026-09-20': json.dumps([{'id': 'old', 'n': 'eggs', 'kcal': 320}]),
          'dj-foodlog-2026-10-27': json.dumps([{'id': 'later', 'n': 'eggs', 'kcal': 330}])}
    assert sorted(draft.final_meal_history(ls, '2026-10-26', 'me')) == [('eggs', 300.0), ('eggs', 310.0)]


def test_a_held_draft_is_stored_with_its_reason(draft, ollama, tmp_path):
    ollama.answer = {'items': [{'name': 'mystery', 'kcal': 1000}], 'kcal': 1000, 'p': 50, 'c': 100, 'f': 44, 'unsure': False}
    push(tmp_path, [TWO_MEALS[0]])
    assert draft.main() == 0
    d = state(tmp_path)['drafts']['f-1']
    assert d['kcal'] == 1000 and d['hold'] == 'placeholder', 'kept (calibration) but marked not-countable'


def test_a_group_member_request_carries_the_shared_description_and_the_only_this_photo_rule(draft, ollama, tmp_path):
    """v140: one photo of a multi-photo meal is still one request with one image; the shared description
    rides along as context and the model is told to estimate only what this photo shows."""
    Image = pytest.importorskip('PIL.Image')   # R1: the Python 3.10 (runtime floor) CI job has no Pillow
    (tmp_path / 'food-photos').mkdir()
    Image.new('RGB', (40, 30), (200, 120, 40)).save(tmp_path / 'food-photos' / '2026-10-26-f-g1.jpg', 'JPEG')
    push(tmp_path, [{'id': 'f-g1', 'n': '', 'pending': True, 'photo': 'food-photos/2026-10-26-f-g1.jpg',
                     'g': 'g-1-abc', 'gi': 1, 'gn': 3, 'gd': 'burger, fries and a shake'}])
    assert draft.main() == 0
    msg = ollama.bodies('/api/chat')[-1]['messages'][0]
    assert len(msg.get('images') or []) == 1
    assert 'one of 3 photos of one meal' in msg['content'] and '"burger, fries and a shake"' in msg['content']
    assert 'Estimate ONLY what is visible in this photo.' in msg['content']
    assert 'DJ typed' not in msg['content']
    # an ungrouped meal keeps the old wording
    p = draft.build_prompt('d', [], '2026-10-26', {'id': 'f-x', 'n': 'pasta'}, False)
    assert 'DJ typed: "pasta"' in p and 'only what is visible' not in p.lower()


def test_prune_keeps_a_draft_after_its_meal_is_counted_until_prune_days(draft):
    """v145: Claude's count can land before the phone copies the draft onto the meal (12/14). The draft must survive
    the meal leaving `pending`, or the estimate-vs-final comparison is lost for good."""
    from datetime import datetime, timezone, timedelta
    fresh = (datetime.now(timezone.utc) - timedelta(days=1)).strftime('%Y-%m-%dT%H:%M:%SZ')
    old = (datetime.now(timezone.utc) - timedelta(days=draft.food_common.INBOX_RETENTION_DEFAULT + 1)).strftime('%Y-%m-%dT%H:%M:%SZ')
    st = {'drafts': {'f-counted': {'kcal': 712, 'at': fresh}, 'f-old': {'kcal': 1, 'at': old}, 'f-pend': {'kcal': 2, 'at': fresh}},
          'skipped': [{'id': 'f-counted', 'at': fresh}, {'id': 'f-pend', 'at': fresh}]}
    draft.prune(st, {'f-pend'})
    assert set(st['drafts']) == {'f-counted', 'f-pend'}, 'counted meal keeps its draft; only age prunes'
    assert [s['id'] for s in st['skipped']] == ['f-pend'], 'skips are still dropped once the meal is not pending'
