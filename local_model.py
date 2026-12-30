# DJ Training - the local model client: one owner for the rule that keeps the PC's GPU free (v209).
#
# Moved out of draft-food.py so that every program that asks the local model anything obeys the same rule. A program
# creates one LocalModel (or load_client(), which reads the owner's config) and goes through it:
#   gate(gpu)     before loading: the card named in private/server.json "draftGpu" must have minFreeMiB free, unless the
#                 model already sits there whole. Else a transient reason: the caller skips, it never waits here.
#   chat(...)     one question, every layer on the GPU (num_gpu), with its own short keep_alive.
#   placement()   after the answer: /api/ps must show the whole model in VRAM, else the answer is thrown away and the
#                 model unloaded. Never a silent CPU fallback.
#   unload()      after the last question (keep_alive 0): the VRAM goes back within seconds.
# Nothing here logs a prompt or an answer: only counts, sizes and reasons. The server is 127.0.0.1 only.
import json
import os
import time
import urllib.error
import urllib.request

import food_common
import worker_common

NUM_CTX = 8192              # one context size for every caller: another size would make Ollama reload the model
NUM_PREDICT = 900
HTTP_TIMEOUT_S = 300        # covers a cold 17 GB load (Ollama's own load timeout is 5 min)
KEEP_ALIVE_CHAT = '2m'      # per question: long enough for the next one of the same batch, short when idle
UNLOAD_TIMEOUT_S = 30
API_TIMEOUT_S = 10          # /api/ps and /api/show: metadata, answered at once by a live server
OUTPUT_LAYER = 1            # llama.cpp counts the output layer on top of the model's blocks: all = blocks + 1
GPU_BUSY = ('gpu-busy', 'gpu-partial')
TRANSIENT = frozenset({'ollama-down', 'timeout', 'http-error'} | set(GPU_BUSY))   # not an answer: ask again later


def post_json(url, body, timeout):
    req = urllib.request.Request(url, json.dumps(body).encode(), {'Content-Type': 'application/json'})
    return json.load(urllib.request.urlopen(req, timeout=timeout))


def get_json(url, timeout):
    return json.load(urllib.request.urlopen(url, timeout=timeout))


def url_error_reason(ex):
    """The transient reason for a urllib URLError: nothing listening, or anything else."""
    refused = isinstance(ex.reason, ConnectionRefusedError) or 'refused' in str(ex.reason).lower()
    return 'ollama-down' if refused else 'http-error'


def fully_in_vram(m):
    """Pure: an /api/ps entry with the whole model in VRAM (Ollama reports size and size_vram in bytes)."""
    return isinstance(m, dict) and isinstance(m.get('size'), int) and m['size'] > 0 and m.get('size_vram') == m['size']


def parse_object(txt):
    """The model's JSON object (it may wrap it in prose or fences). None if there is none."""
    txt = (txt or '').strip()
    for cand in (txt, txt[txt.find('{'):txt.rfind('}') + 1] if '{' in txt else ''):
        try:
            obj = json.loads(cand)
        except ValueError:
            continue
        if isinstance(obj, dict):
            return obj
    return None


class LocalModel:
    """One model on one Ollama server. `log(msg)` gets one line per event. `post(path, body, timeout)` and `gpus()`
    can be replaced by the caller (draft-food.py passes its own module functions, which its tests replace)."""

    def __init__(self, host, model, log, num_ctx=NUM_CTX, num_predict=NUM_PREDICT, post=None, gpus=None):
        self.host, self.model, self.log = host, model, log
        self.num_ctx, self.num_predict = num_ctx, num_predict
        self._post = post or (lambda path, body, timeout: post_json(self.host + path, body, timeout))
        self._gpus = gpus or food_common.nvidia_gpus
        self.used = False   # set once a chat request goes out: from then on the model may be loaded

    # ---------- the requests ----------

    def chat_body(self, msg, num_gpu, fmt=None):
        """fmt: Ollama's "format" ('json' or a schema); left out of the request when None."""
        body = {'model': self.model, 'messages': [msg], 'stream': False, 'think': False, 'keep_alive': KEEP_ALIVE_CHAT,
                'options': {'temperature': 0, 'num_ctx': self.num_ctx, 'num_predict': self.num_predict, 'num_gpu': num_gpu}}
        if fmt is not None:
            body['format'] = fmt
        return body

    def unload_body(self):
        return {'model': self.model, 'keep_alive': 0}

    def chat(self, msg, num_gpu, fmt=None, timeout=HTTP_TIMEOUT_S):
        """-> (reply text, None, ms) or (None, transient reason, ms)."""
        self.used = True
        t = time.time()
        spent = lambda: {'total': round((time.time() - t) * 1000)}
        try:
            r = self._post('/api/chat', self.chat_body(msg, num_gpu, fmt), timeout)
        except urllib.error.HTTPError:
            return None, 'http-error', spent()
        except urllib.error.URLError as ex:
            return None, url_error_reason(ex), spent()
        except (TimeoutError, OSError):
            return None, 'timeout', spent()
        ms = dict(spent(), load=round((r.get('load_duration') or 0) / 1e6),
                  eval=round((r.get('eval_duration') or 0) / 1e6), tokens=r.get('eval_count'))
        return (r.get('message') or {}).get('content'), None, ms

    def unload(self):
        """Free the model now (Ollama: /api/generate with keep_alive 0). Never raises: the answers are already
        saved, and the per-request keep_alive / keeper backstop unloads it anyway if this fails."""
        try:
            self._post('/api/generate', self.unload_body(), UNLOAD_TIMEOUT_S)
            self.log('unloaded %s' % self.model)
            return True
        except Exception as ex:
            self.log('unload failed (keep_alive %s will free it): %r' % (KEEP_ALIVE_CHAT, ex))
            return False

    def gpu_layers(self):
        """All of the model's layers (num_gpu for a full offload), read from the model itself."""
        info = self._post('/api/show', {'model': self.model}, API_TIMEOUT_S).get('model_info') or {}
        blocks = [v for k, v in info.items() if k.endswith('.block_count') and isinstance(v, int) and v > 0]
        if len(blocks) != 1:
            raise ValueError('model_info has no single <arch>.block_count: %r' % sorted(k for k in info if 'block' in k))
        return blocks[0] + OUTPUT_LAYER

    def loaded(self):
        """The /api/ps entry for this model, or None when it is not loaded."""
        for m in get_json(self.host + '/api/ps', API_TIMEOUT_S).get('models') or []:
            if (m.get('name') or m.get('model')) in (self.model, self.model + ':latest'):
                return m
        return None

    # ---------- the GPU rule ----------

    def free_mib(self, gpu):
        """Free VRAM on the configured card right now (nvidia-smi). Raises GpuConfigError if it is gone."""
        row = next((g for g in self._gpus() if g['uuid'] == gpu['uuid']), None)
        if row is None:
            raise food_common.GpuConfigError('draft GPU %s not found by nvidia-smi' % gpu['uuid'])
        return row['freeMiB']

    def gate(self, gpu):
        """Before a question: None when the model may run, else the transient skip reason. An already loaded,
        fully resident model needs no VRAM check (it is what holds the VRAM); a partially resident one is
        unloaded (never left to run half on the CPU)."""
        m = self.loaded()
        if m is not None:
            if fully_in_vram(m):
                return None
            self.log('model loaded only partly in VRAM (%s of %s bytes): unloading' % (m.get('size_vram'), m.get('size')))
            self.unload()
            return 'gpu-partial'
        free = self.free_mib(gpu)
        if free < gpu['minFreeMiB']:
            self.log('gpu-busy: %d MiB free on %s, need %d' % (free, gpu['name'], gpu['minFreeMiB']))
            return 'gpu-busy'
        return None

    def placement(self):
        """After an answer: None when the model ran wholly in VRAM, else 'gpu-partial' (model unloaded)."""
        m = self.loaded()
        if fully_in_vram(m):
            return None
        self.log('answer discarded: model not fully in VRAM after load (%s)' % (
            'not loaded' if m is None else '%s of %s bytes' % (m.get('size_vram'), m.get('size'))))
        self.unload()
        return 'gpu-partial'


# ---------- for a program outside this folder ----------

class LocalModelConfigError(ValueError):
    """The owner's model, port or GPU config is missing or malformed: nothing is asked."""


def load_client(app_dir, log, **kw):
    """-> (LocalModel, gpu) from the owner's config (private/server.json "ports".draft, "draftModel", "draftGpu"), the
    same entries draft-food.py uses. Raises LocalModelConfigError, never a guessed card."""
    try:
        port, model = worker_common.load_ports(app_dir)['draft'], worker_common.load_draft_model(app_dir)
        gpu = food_common.load_draft_gpu(app_dir)
    except (worker_common.WorkerConfigError, food_common.GpuConfigError) as ex:
        raise LocalModelConfigError(str(ex))
    return LocalModel('http://127.0.0.1:%d' % port, model, log, **kw), gpu


def meal_drafts_running(app_dir):
    """True while draft-food.py is at work: another caller leaves the model to it (the meals come first)."""
    return food_common.lock_live(worker_common.WorkerPaths.of(app_dir, 'draft').lock)


def reserved_ports(app_dir):
    """The ports the app's own programs use (a program that opens a port of its own keeps off these)."""
    return set(worker_common.load_ports(app_dir).values())
