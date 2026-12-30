"""v209: local_model.py owns the rule that keeps the PC's GPU free, for every program that asks the local model.

- draft-food.py's requests are pinned as BYTES here (body for body, taken from the code before the move), so moving or
  extending the client can never change what the meal drafts send.
- The client itself: the VRAM gate, full offload, the discarded answer, the unload, the reasons for each failure, and
  load_client() reading the owner's config without a guessed card.

Never talks to a real Ollama or GPU (conftest.fake_ollama on an ephemeral loopback port, fixed nvidia-smi rows)."""
import json
import socket
import threading
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler

import pytest

import food_common
import local_model
from conftest import load_script, fake_ollama, assert_tmp, REPO, FAKE_BLOCKS, write_server_json, gpu_rows, DRAFT_GPU


@pytest.fixture
def ollama():
    srv = fake_ollama()
    yield srv
    srv.shutdown()


def client(ollama, free_mib=24000, **kw):
    lines = []
    c = local_model.LocalModel(ollama.url, 'test-model', lines.append, gpus=lambda: gpu_rows(free_mib=free_mib), **kw)
    c.lines = lines
    return c


# ---------- the meal drafts' requests, byte for byte ----------

# One meal ("eggs", food day 2026-10-26, defaults "Milk is 2%.") as draft-food.py sent it before v209.
PROMPT = ('You estimate nutrition for ONE meal DJ ate (food day 2026-10-26).\\n\\n## DJ\'s standing defaults (authoritative - '
          'apply them exactly)\\nMilk is 2%.\\n\\n## The meal\\nDJ typed: \\"eggs\\"\\nThere is no photo.\\n\\n## How to answer\\n- List '
          'every food/drink as its own item with an amount you can see or that DJ stated, then add them up.\\n- Judge portions '
          'from the plate, cup and hand sizes in the photo. Count only what is listed or clearly eaten.\\n- If you cannot tell '
          'what the food is or roughly how much there is, set \\"unsure\\": true. Never output a round placeholder number instead '
          'of an estimate.\\n- \\"basis\\": at most 8 words on how you sized it.\\n- Reply with ONLY this JSON object, numbers in '
          'kcal and grams:\\n{\\"items\\":[{\\"name\\":\\"...\\",\\"kcal\\":0}],\\"kcal\\":0,\\"p\\":0,\\"c\\":0,\\"f\\":0,\\"unsure\\":false,'
          '\\"basis\\":\\"...\\"}\\n')
WIRE = [('/api/show', '{"model": "test-model"}'),
        ('/api/chat', '{"model": "test-model", "messages": [{"role": "user", "content": "' + PROMPT + '"}], "stream": false, '
                      '"think": false, "keep_alive": "2m", "options": {"temperature": 0, "num_ctx": 8192, "num_predict": 900, '
                      '"num_gpu": 65}}'),
        ('/api/generate', '{"model": "test-model", "keep_alive": 0}')]


class RawServer:
    """Answers like conftest.fake_ollama but keeps each POST body as the bytes that arrived."""
    def __init__(self, inner_answer):
        self.raw, state = [], {'loaded': False}
        me = self

        class H(BaseHTTPRequestHandler):
            def log_message(self, *a): pass

            def _send(self, obj):
                b = json.dumps(obj).encode()
                self.send_response(200); self.send_header('Content-Length', str(len(b))); self.end_headers(); self.wfile.write(b)

            def do_GET(self):
                self._send({'models': [{'name': 'test-model:latest', 'size': 10, 'size_vram': 10}] if state['loaded'] else []})

            def do_POST(self):
                me.raw.append((self.path, self.rfile.read(int(self.headers['Content-Length'])).decode('ascii')))
                state['loaded'] = self.path == '/api/chat' or (state['loaded'] and self.path != '/api/generate')
                self._send({'/api/show': {'model_info': {'x.block_count': FAKE_BLOCKS}},
                            '/api/chat': {'message': {'content': json.dumps(inner_answer)}}}.get(self.path, {'done': True}))
        self.srv = ThreadingHTTPServer(('127.0.0.1', 0), H)
        threading.Thread(target=self.srv.serve_forever, daemon=True).start()
        self.url = 'http://127.0.0.1:%d' % self.srv.server_address[1]


def test_the_meal_drafts_requests_are_the_same_bytes_as_before_the_move(tmp_path, monkeypatch):
    assert_tmp(tmp_path)
    (tmp_path / 'app').mkdir()
    (tmp_path / 'app' / 'config.js').write_text((REPO / 'app' / 'config.js').read_text(encoding='utf-8'), encoding='utf-8')
    write_server_json(tmp_path)
    (tmp_path / 'private' / 'food-defaults.md').write_text('Milk is 2%.', encoding='utf-8')
    (tmp_path / 'device-logs.json').write_text(json.dumps({'v': 1, 'pushedAt': 'x', 'seq': 1, 'ls': {
        'dj-foodlog-2026-10-26': json.dumps([{'id': 'f-1', 'n': 'eggs', 'pending': True, 'at': '2026-10-26T14:00:00Z'}])}}), encoding='utf-8')
    srv = RawServer({'items': [{'name': 'eggs', 'kcal': 210}], 'kcal': 210, 'p': 18, 'c': 1, 'f': 15, 'unsure': False, 'basis': 'x'})
    monkeypatch.setenv('DRAFT_HOST', srv.url)
    monkeypatch.setenv('DRAFT_MODEL', 'test-model')
    df = load_script('draft-food.py', [str(tmp_path), '--trigger=manual'])
    df.nvidia_gpus = lambda: gpu_rows(free_mib=24000)
    try:
        assert df.main() == 0
    finally:
        srv.srv.shutdown()
    assert srv.raw == WIRE


def test_a_photo_and_the_format_option_only_add_their_own_field(ollama):
    c = client(ollama)
    plain = c.chat_body({'role': 'user', 'content': 'x'}, 65)
    assert 'format' not in plain, 'a caller that wants no format sends none'
    assert c.chat_body({'role': 'user', 'content': 'x'}, 65, fmt='json') == dict(plain, format='json')


# ---------- the GPU rule ----------

def test_no_chat_while_the_card_is_busy(ollama):
    c = client(ollama, free_mib=DRAFT_GPU['minFreeMiB'] - 1)
    assert c.gate(DRAFT_GPU) == 'gpu-busy' and ollama.log == []
    assert client(ollama, free_mib=DRAFT_GPU['minFreeMiB']).gate(DRAFT_GPU) is None


def test_a_loaded_whole_model_needs_no_free_vram_and_a_partial_one_is_unloaded(ollama):
    ollama.state['loaded'] = True
    assert client(ollama, free_mib=0).gate(DRAFT_GPU) is None
    ollama.placement = 'partial'
    assert client(ollama).gate(DRAFT_GPU) == 'gpu-partial' and ollama.state['loaded'] is False


def test_an_answer_computed_partly_on_the_cpu_is_refused_and_unloaded(ollama):
    c = client(ollama)
    ollama.placement = 'partial'
    assert c.chat({'role': 'user', 'content': 'x'}, c.gpu_layers())[1] is None
    assert c.placement() == 'gpu-partial'
    assert ollama.log[-1] == ('/api/generate', {'model': 'test-model', 'keep_alive': 0})


def test_a_missing_card_is_a_config_error_never_another_card(ollama):
    c = client(ollama)
    with pytest.raises(food_common.GpuConfigError):
        c.gate(dict(DRAFT_GPU, uuid='GPU-99999999-1111-2222-3333-444444444444'))


def test_used_is_set_by_a_chat_only(ollama):
    c = client(ollama)
    c.gpu_layers(); c.gate(DRAFT_GPU)
    assert c.used is False
    c.chat({'role': 'user', 'content': 'x'}, 65)
    assert c.used is True


def test_failures_are_reasons_never_answers(ollama):
    with socket.socket() as s:
        s.bind(('127.0.0.1', 0))
        dead = 'http://127.0.0.1:%d' % s.getsockname()[1]
    c = local_model.LocalModel(dead, 'm', lambda m: None)
    text, reason, _ = c.chat({'role': 'user', 'content': 'x'}, 65)
    assert text is None and reason in ('ollama-down', 'timeout') and reason in local_model.TRANSIENT

    def slow(path, body, timeout):
        raise TimeoutError()
    text, reason, _ = local_model.LocalModel(ollama.url, 'm', lambda m: None, post=slow).chat({'role': 'user', 'content': 'x'}, 65)
    assert text is None and reason == 'timeout'


def test_the_log_never_holds_the_question_or_the_answer(ollama):
    c = client(ollama)
    ollama.answer = {'secret': 'ZZANSWER'}
    ollama.placement = 'partial'
    c.chat({'role': 'user', 'content': 'ZZQUESTION'}, 65)
    c.placement(); c.unload()
    assert c.lines and 'ZZ' not in ' '.join(c.lines)


def test_parse_object():
    assert local_model.parse_object('Sure:\n```json\n{"a": 1}\n```') == {'a': 1}
    assert local_model.parse_object('[1]') is None and local_model.parse_object(None) is None


# ---------- load_client: the owner's config ----------

def test_load_client_reads_the_same_config_as_the_drafts(tmp_path):
    assert_tmp(tmp_path)
    write_server_json(tmp_path, ports={'draft': 11500}, draftModel='other')
    c, gpu = local_model.load_client(str(tmp_path), lambda m: None)
    assert (c.host, c.model, gpu) == ('http://127.0.0.1:11500', 'other', DRAFT_GPU)
    assert local_model.reserved_ports(str(tmp_path)) == {8000, 11500}


@pytest.mark.parametrize('bad', [{'draft_gpu': None}, {'ports': {'draft': 1}}, {'draftModel': ''}])
def test_a_missing_or_malformed_config_asks_nothing(tmp_path, bad):
    assert_tmp(tmp_path)
    write_server_json(tmp_path, **bad)
    with pytest.raises(local_model.LocalModelConfigError):
        local_model.load_client(str(tmp_path), lambda m: None)


def test_a_running_meal_draft_is_seen(tmp_path):
    import time
    assert_tmp(tmp_path)
    assert local_model.meal_drafts_running(str(tmp_path)) is False
    (tmp_path / 'draft.lock').write_text(json.dumps({'staleAfter': time.time() + 60}), encoding='utf-8')
    assert local_model.meal_drafts_running(str(tmp_path)) is True


def test_draft_food_keeps_no_second_copy_of_the_rule():
    src = (REPO / 'draft-food.py').read_text(encoding='utf-8')
    for piece in ("'/api/chat'", "'/api/generate'", "'/api/ps'", "'num_gpu'", "'keep_alive'", 'size_vram'):
        assert piece not in src, '%s belongs to local_model.py' % piece
