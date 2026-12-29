"""v188: the worker registry (worker_common.WORKERS) and the plumbing every worker shares.

One entry per background worker; its name is the stem of each of its files, so the script, the state file the phone
reads, the lock, the poke, the off switch and the log follow one rule (WorkerPaths). serve.py walks the registry, and
each worker takes its own paths from it. The ports and the draft model are owner config in private/server.json, with
today's values as defaults. Every test runs in a tmp app dir."""
import importlib.util
import json
import os
import re

import pytest

from conftest import REPO, assert_tmp, load_script, write_server_json

import serve
import worker_common as wc

SW = (REPO / 'sw.js').read_text(encoding='utf-8')


@pytest.mark.parametrize('name', sorted(wc.WORKERS))
def test_every_registered_worker_has_its_script_and_its_state_file_is_served_and_network_only(name):
    p = wc.WorkerPaths.of(str(REPO), name)
    state = os.path.basename(p.state)
    assert os.path.isfile(p.script), 'the registry names a script that exists'
    assert state in serve.STATE_FILES, 'serve.STATE_FILES takes every worker state file from the registry'
    assert serve.public_rel('/' + state) == state, 'served (GET allowlist)'
    shell = re.search(r'const SHELL = \[(.*?)\];', SW, re.S)
    assert shell and state not in shell.group(1), 'never cached by the service worker'


def test_one_naming_rule_and_no_unknown_worker():
    p = wc.WorkerPaths.of('/app', 'car')
    assert [os.path.basename(x) for x in p[1:]] == ['car-log.py', 'car-state.json', 'car.lock', 'car.poke', 'car.off', 'car.log']
    with pytest.raises(KeyError):
        wc.WorkerPaths.of('/app', 'nope')


def test_serve_names_no_worker_file_by_hand():
    src = (REPO / 'serve.py').read_text(encoding='utf-8')
    names = [f for n in wc.WORKERS for f in (n + '-state.json', n + '.lock', n + '.poke', n + '.off', n + '.log')]
    assert [f for f in names if "'%s'" % f in src] == []


@pytest.mark.parametrize('script,name', [('autofill-food.py', 'autofill'), ('draft-food.py', 'draft'),
                                         ('workout-summary.py', 'summary'), ('car-log.py', 'car'),
                                         ('form-check.py', 'form')])
def test_each_worker_takes_its_paths_from_the_registry(tmp_path, script, name):
    assert_tmp(tmp_path)
    mod = load_script(script, [str(tmp_path)])
    p = wc.WorkerPaths.of(str(tmp_path), name)
    assert (mod.STATE, mod.LOCK, mod.OFF, mod.LOG) == (p.state, p.lock, p.off, p.log)


def test_spawn_if_work_pokes_and_spawns_once(tmp_path, monkeypatch):
    assert_tmp(tmp_path)
    p, spawned = wc.WorkerPaths.of(str(tmp_path), 'car'), []
    pop = lambda d, script, trig: spawned.append((script, trig))
    assert wc.spawn_if_work(str(tmp_path), p, 'push', popen=pop) == 'spawned' and os.path.exists(p.poke)
    monkeypatch.setattr(wc.food_common, 'lock_live', lambda path: path == p.lock)
    assert wc.spawn_if_work(str(tmp_path), p, 'push', popen=pop) == 'poked'
    assert wc.spawn_if_work(str(tmp_path), wc.WorkerPaths.of(str(tmp_path), 'summary'), 'push', poke=False, popen=pop) == 'spawned'
    assert wc.spawn_if_work(str(tmp_path), p, 'push', poke=False, popen=pop) == 'running'
    assert spawned == [('car-log.py', 'push'), ('workout-summary.py', 'push')]


def test_make_log_writes_one_tagged_line_and_never_raises(tmp_path):
    assert_tmp(tmp_path)
    log = wc.make_log(str(tmp_path / 'x.log'))
    log('hello')
    assert re.match(r'^\S+ \[serve\] hello\n$', (tmp_path / 'x.log').read_text(encoding='utf-8'))
    wc.make_log(str(tmp_path / 'no' / 'dir' / 'x.log'))('lost')   # an unwritable log is skipped


# ---------- ports and the draft model (private/server.json) ----------

def test_ports_and_model_default_to_todays_values(tmp_path):
    assert_tmp(tmp_path)
    assert wc.load_ports(str(tmp_path)) == {'serve': 8000, 'draft': 11435}
    assert wc.load_draft_model(str(tmp_path)) == 'qwen3.8-27b-local'


def test_ports_and_model_come_from_server_json(tmp_path):
    assert_tmp(tmp_path)
    write_server_json(tmp_path, ports={'draft': 11500}, draftModel='other-model')
    assert wc.load_ports(str(tmp_path)) == {'serve': 8000, 'draft': 11500}
    assert wc.load_draft_model(str(tmp_path)) == 'other-model'


@pytest.mark.parametrize('extra', [{'ports': {'draft': 80}}, {'ports': {'serve': '8000'}}, {'ports': {'web': 9000}},
                                   {'ports': {'serve': 9000, 'draft': 9000}}, {'ports': []}, {'draftModel': ''},
                                   {'draftModel': 5}])
def test_a_bad_entry_is_a_config_error(tmp_path, extra):
    assert_tmp(tmp_path)
    write_server_json(tmp_path, **extra)
    with pytest.raises(wc.WorkerConfigError):
        wc.load_ports(str(tmp_path)) if 'ports' in extra else wc.load_draft_model(str(tmp_path))


def test_the_draft_worker_uses_the_configured_port_and_model(tmp_path, monkeypatch):
    assert_tmp(tmp_path)
    monkeypatch.delenv('DRAFT_HOST', raising=False)
    monkeypatch.delenv('DRAFT_MODEL', raising=False)
    write_server_json(tmp_path, ports={'draft': 11500}, draftModel='other-model')
    df = load_script('draft-food.py', [str(tmp_path)])
    assert df.DRAFT_HOST == 'http://127.0.0.1:11500' and df.DRAFT_MODEL == 'other-model' and df.CFG_ERROR is None


def test_a_bad_draft_port_stops_the_draft_worker_with_a_config_error(tmp_path, monkeypatch):
    assert_tmp(tmp_path)
    write_server_json(tmp_path, ports={'draft': 1})
    (tmp_path / 'app').mkdir()
    (tmp_path / 'app' / 'config.js').write_text((REPO / 'app' / 'config.js').read_text(encoding='utf-8'), encoding='utf-8')
    df = load_script('draft-food.py', [str(tmp_path)])
    assert df.main() == 1
    st = json.loads((tmp_path / 'draft-state.json').read_text(encoding='utf-8'))
    assert st['lastResult'] == 'config-error' and 'ports.draft' in st['error']


@pytest.fixture
def wd(tmp_path, monkeypatch):
    assert_tmp(tmp_path)
    spec = importlib.util.spec_from_file_location('server_watchdog_workers', REPO / 'server-watchdog.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    monkeypatch.setattr(mod, 'APP', str(tmp_path))
    monkeypatch.setattr(mod, 'LOG', str(tmp_path / 'server-watchdog.log'))
    return mod


def test_the_watchdog_supervises_the_configured_ports(wd, tmp_path):
    write_server_json(tmp_path, ports={'serve': 8100, 'draft': 11500})
    svc = {s['name']: s for s in wd.services()}
    assert svc['serve.py']['port'] == 8100 and svc['ollama-draft']['port'] == 11500
    assert svc['ollama-draft']['env']['OLLAMA_HOST'] == '127.0.0.1:11500'


def test_a_bad_ports_entry_is_fault_ports_config_and_nothing_starts(wd, tmp_path, monkeypatch):
    write_server_json(tmp_path, ports={'serve': 'x'})
    started = []
    monkeypatch.setattr(wd.subprocess, 'Popen', lambda *a, **k: started.append(a))
    for s in wd.services():
        wd.start(s)
    log = (tmp_path / 'server-watchdog.log').read_text(encoding='utf-8')
    assert started == [] and log.count('FAULT ports-config') == 2
