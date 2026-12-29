# DJ Training - the PC workers' registry and the plumbing they share (v188).
#
# Every background worker serve.py can start is ONE entry in WORKERS: its name is the stem of each of its files, so
# WorkerPaths gives the script, its state file (served to the phone, network-only), lock, poke, off switch and log by
# one rule. serve.py walks the registry (its STATE_FILES, its spawns, its logs) instead of a hand-kept set of globals
# per worker, and the workers take their own paths from here. A new worker is one line in WORKERS plus its script.
#
# Also here: the ports and the draft model, owner config in private/server.json ("ports": {"serve", "draft"},
# "draftModel"), each with a default that is today's value, so an install without the keys runs as before.
import json, os
from collections import namedtuple

import food_common

WORKERS = {
    'autofill': 'autofill-food.py',      # Claude counts the meals (v116, per meal since v138)
    'draft':    'draft-food.py',         # the local model's draft while a meal waits (v119)
    'summary':  'workout-summary.py',    # the post-workout summary (v144)
    'car':      'car-log.py',            # gas fills and odometer readings by photo (v150)
    'form':     'form-check.py',         # the video form check: pose tracking on the PC, no Claude (v204)
}


class WorkerPaths(namedtuple('WorkerPaths', 'name script state lock poke off log')):
    """The files of one registered worker, by the one naming rule (<name>-state.json, <name>.lock, ...)."""
    __slots__ = ()

    @classmethod
    def of(cls, app_dir, name):
        if name not in WORKERS:
            raise KeyError('no worker %r in worker_common.WORKERS' % name)
        j = lambda f: os.path.join(app_dir, f)
        return cls(name, j(WORKERS[name]), j(name + '-state.json'), j(name + '.lock'), j(name + '.poke'),
                   j(name + '.off'), j(name + '.log'))


def all_paths(app_dir):
    return {n: WorkerPaths.of(app_dir, n) for n in WORKERS}


def state_files():
    """The state file of every registered worker, as served names (serve.STATE_FILES takes them from here)."""
    return {n + '-state.json' for n in WORKERS}


def make_log(path, who='serve'):
    """One log line maker: '<iso> [who] msg' appended to path. A log that cannot be written is skipped: the caller
    is answering a request that must not fail because of it."""
    def log(msg):
        try:
            with open(path, 'a', encoding='utf-8') as f:
                f.write('%s [%s] %s\n' % (food_common.now_iso(), who, msg))
        except OSError:
            pass
    return log


def touch(path):
    with open(path, 'a'):
        pass
    os.utime(path, None)


def spawn_if_work(app_dir, paths, trigger, poke=True, popen=None):
    """Start the worker, or tell the run in flight. With `poke`, the poke file is touched first (a live run re-scans
    before it exits). -> 'poked' (poke and a live run) | 'running' (no poke, a live run) | 'spawned'."""
    if poke:
        touch(paths.poke)
    if food_common.lock_live(paths.lock):
        return 'poked' if poke else 'running'
    (popen or food_common.spawn_detached)(app_dir, os.path.basename(paths.script), trigger)
    return 'spawned'


def wake_draft(app_dir, ls, trigger, popen=None):
    """Wake draft-food.py when a pending meal needs a draft: a run in flight gets draft.poke instead.
    -> 'off' | 'none' | 'poked' | 'spawned'. The one rule serve.py (fallback after a push or upload) and
    autofill-food.py (fallback after a failed count) share."""
    p = WorkerPaths.of(app_dir, 'draft')
    if os.path.exists(p.off) or not os.path.exists(p.script):
        return 'off'
    ready, _ = food_common.draft_work(ls, food_common.read_json(p.state, retries=0),
                                      find_photo=lambda d, e: food_common.uploaded_photo(app_dir, d, e))
    if not ready:
        return 'none'
    if food_common.lock_live(p.lock):
        open(p.poke, 'a').close(); return 'poked'
    (popen or food_common.spawn_detached)(app_dir, os.path.basename(p.script), trigger)
    return 'spawned'


# ---------- ports and the draft model (private/server.json) ----------
DEFAULT_PORTS = {'serve': 8000, 'draft': 11435}
DEFAULT_DRAFT_MODEL = 'qwen3.8-27b-local'


class WorkerConfigError(ValueError):
    """private/server.json "ports" or "draftModel" is malformed."""


def _server_cfg(app_dir):
    path = food_common.server_config_path(app_dir)
    if not os.path.exists(path):
        return {}
    try:
        with open(path, 'r', encoding='utf-8') as f:
            cfg = json.load(f)
    except (OSError, ValueError) as ex:
        raise WorkerConfigError('private/server.json could not be read: %s' % ex)
    if not isinstance(cfg, dict):
        raise WorkerConfigError('private/server.json must be an object')
    return cfg


def load_ports(app_dir):
    """-> {'serve': port, 'draft': port}: private/server.json "ports" over DEFAULT_PORTS. Raises WorkerConfigError."""
    got = _server_cfg(app_dir).get('ports', {})
    if not isinstance(got, dict) or set(got) - set(DEFAULT_PORTS):
        raise WorkerConfigError('private/server.json "ports" may name only %s' % ', '.join(sorted(DEFAULT_PORTS)))
    out = dict(DEFAULT_PORTS, **got)
    for k, v in out.items():
        if not (isinstance(v, int) and not isinstance(v, bool) and 1024 <= v <= 65535):
            raise WorkerConfigError('private/server.json "ports.%s" must be a whole number 1024-65535' % k)
    if out['serve'] == out['draft']:
        raise WorkerConfigError('private/server.json "ports": serve and draft must differ')
    return out


def load_draft_model(app_dir):
    """-> the draft model's name: private/server.json "draftModel", else DEFAULT_DRAFT_MODEL."""
    m = _server_cfg(app_dir).get('draftModel', DEFAULT_DRAFT_MODEL)
    if not (isinstance(m, str) and m.strip() and len(m) <= 200):
        raise WorkerConfigError('private/server.json "draftModel" must be a model name')
    return m.strip()
