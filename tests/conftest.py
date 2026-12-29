"""Shared test helpers. Every test runs against a tmp app dir (never the checkout's own runtime files,
never a live install) and every server binds 127.0.0.1 on an ephemeral port."""
import importlib.util
import json
import os
import sys
import tempfile
import threading
from http.server import ThreadingHTTPServer, BaseHTTPRequestHandler
from pathlib import Path

REPO = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO))
TMP_ROOT = Path(tempfile.gettempdir()).resolve()


def assert_tmp(path):
    """Guard: a test may only point the app code at a directory under the system temp root."""
    p = Path(path).resolve()
    assert TMP_ROOT in p.parents, 'tests must use a tmp app dir, got %s' % p
    return p


def repo_python_files():
    """v204: the repo's own Python files: what git tracks plus new files not yet added, minus everything .gitignore
    excludes (private/, the form check's .venv-form/ with its thousands of third-party files, caches). One rule for every
    test that walks the source, instead of each keeping its own list of folders to skip."""
    import subprocess
    out = subprocess.run(['git', 'ls-files', '--cached', '--others', '--exclude-standard', '-z', '--', '*.py'],
                         cwd=str(REPO), capture_output=True, check=True).stdout.decode('utf-8')
    return sorted(REPO / p for p in out.split('\0') if p and (REPO / p).is_file())


def load_script(filename, argv):
    """Import a hyphenated script (draft-food.py ...) as a fresh module with the given argv[1:].
    argv[0] (the app dir) must be a tmp dir."""
    assert_tmp(argv[0])
    spec = importlib.util.spec_from_file_location(filename.replace('-', '_').replace('.py', '') + '_under_test',
                                                  REPO / filename)
    mod = importlib.util.module_from_spec(spec)
    old = sys.argv
    sys.argv = [str(REPO / filename)] + list(argv)
    try:
        spec.loader.exec_module(mod)
    finally:
        sys.argv = old
    return mod


GOOD_ANSWER = {'items': [{'name': 'bowl', 'kcal': 500}], 'kcal': 500, 'p': 30, 'c': 50, 'f': 20,
               'unsure': False, 'basis': 'one bowl'}


MODEL_BYTES = 17_000_000_000   # what the fake reports in /api/ps for a loaded model
FAKE_BLOCKS = 64                # the fake model's <arch>.block_count (/api/show)


def fake_ollama():
    """A stand-in Ollama on 127.0.0.1:<ephemeral>. Records every POST as (path, json body) in .log.
    /api/show reports FAKE_BLOCKS blocks; a chat loads the model into /api/ps with size_vram per
    .placement ('full' = all of it in VRAM, 'partial' = some on the CPU); keep_alive 0 unloads it."""
    log = []
    state = {'loaded': False}

    class H(BaseHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def _send(self, obj):
            b = json.dumps(obj).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(b)))
            self.end_headers()
            self.wfile.write(b)

        def do_GET(self):
            if self.path == '/api/ps':
                vram = MODEL_BYTES if srv.placement == 'full' else MODEL_BYTES // 2
                self._send({'models': [{'name': srv.model + ':latest', 'model': srv.model + ':latest',
                                        'size': MODEL_BYTES, 'size_vram': vram}] if state['loaded'] else []})
            else:
                self._send({})

        def do_POST(self):
            n = int(self.headers.get('Content-Length') or 0)
            body = json.loads(self.rfile.read(n) or b'{}')
            log.append((self.path, body))
            if self.path == '/api/chat':
                state['loaded'] = True
                self._send({'message': {'content': json.dumps(srv.answer)}, 'eval_count': 10})
            elif self.path == '/api/show':
                self._send({'model_info': {'general.architecture': 'qwen35', 'qwen35.block_count': FAKE_BLOCKS}})
            else:
                if body.get('keep_alive') == 0:
                    state['loaded'] = False
                self._send({'done': True})

    srv = ThreadingHTTPServer(('127.0.0.1', 0), H)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    srv.url = 'http://127.0.0.1:%d' % srv.server_address[1]
    srv.log = log
    srv.state = state
    srv.placement = 'full'
    srv.model = 'test-model'
    srv.answer = dict(GOOD_ANSWER)
    srv.bodies = lambda path: [b for p, b in log if p == path]
    return srv


GPU_UUID = 'GPU-00000000-1111-2222-3333-444444444444'
DRAFT_GPU = {'uuid': GPU_UUID, 'name': 'NVIDIA GeForce RTX 3090', 'pciId': '0000:2b:00.0', 'minFreeMiB': 19000}


def write_server_json(app_dir, draft_gpu=DRAFT_GPU, **extra):
    """private/server.json in a tmp app dir, with the draft GPU entry (None = leave it out)."""
    cfg = dict(extra)
    if draft_gpu is not None:
        cfg['draftGpu'] = draft_gpu
    (Path(app_dir) / 'private').mkdir(exist_ok=True)
    (Path(app_dir) / 'private' / 'server.json').write_text(json.dumps(cfg), encoding='utf-8')


def gpu_rows(free_mib=24000, **override):
    """nvidia_gpus() output: the configured 3090 (with free_mib free) plus a 3070."""
    g = {'uuid': GPU_UUID, 'name': 'NVIDIA GeForce RTX 3090', 'pciId': '0000:2b:00.0', 'freeMiB': free_mib, 'totalMiB': 24576}
    g.update(override)
    return [{'uuid': 'GPU-09280c87-0ac6-1605-604a-74c1f61dcd43', 'name': 'NVIDIA GeForce RTX 3070',
             'pciId': '0000:04:00.0', 'freeMiB': 8000, 'totalMiB': 8192}, g]


def claude_stream(result='', tools=(), mode='dontAsk', mcp_servers=(), init=True, **result_extra):
    """v160: what `claude -p --output-format stream-json --verbose` prints - the init event (the session's tools,
    MCP servers and permission mode), then the result event. init=False leaves the init event out."""
    events = []
    if init:
        events.append({'type': 'system', 'subtype': 'init', 'tools': list(tools), 'permissionMode': mode,
                       'mcp_servers': [{'name': n, 'status': 'connected'} for n in mcp_servers]})
    events.append(dict({'type': 'result', 'subtype': 'success', 'result': result, 'is_error': False,
                        'duration_ms': 1000, 'total_cost_usd': 0.001}, **result_extra))
    return '\n'.join(json.dumps(e) for e in events) + '\n'


class FakeClaudeRun:
    """Stands in for subprocess.run in a run_claude test: records (argv, kwargs), answers with `stdout`."""
    def __init__(self, stdout, returncode=0, stderr=''):
        self.stdout, self.returncode, self.stderr = stdout, returncode, stderr
        self.calls = []

    def __call__(self, cmd, **kw):
        self.calls.append((cmd, kw))
        return self
