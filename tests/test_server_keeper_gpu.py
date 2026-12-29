"""server-keeper.py's draft-GPU rule (v132): the draft Ollama runs on the ONE card named in
private/server.json "draftGpu" - pinned by uuid, checked against nvidia-smi before the start and against the
instance's own `inference compute` lines after it. Missing/bad config or a mismatch is FAULT gpu-config and
nothing starts; any other placement is FAULT gpu-placement and the instance is killed. No default card.

Never starts a real process or reads a real GPU: the app dir is tmp, Popen and nvidia-smi are stand-ins."""
import importlib.util

import pytest

from conftest import REPO, assert_tmp, write_server_json, gpu_rows, DRAFT_GPU, GPU_UUID

LINE_3090 = ('time=2026-12-08T10:00:00.000-05:00 level=INFO source=types.go:32 msg="inference compute" id=0 filter_id=0 '
             'library=CUDA compute=8.6 name=CUDA0 description="NVIDIA GeForce RTX 3090" libdirs=ollama,cuda_v13 '
             'driver=13.4 pci_id=0000:2b:00.0 type=discrete total="24.0 GiB" available="23.0 GiB"')
LINE_3070 = LINE_3090.replace('RTX 3090', 'RTX 3070').replace('0000:2b:00.0', '0000:04:00.0')


@pytest.fixture
def wd(tmp_path, monkeypatch):
    """The keeper module with its app dir + log pointed at tmp_path (never the checkout's own log)."""
    assert_tmp(tmp_path)
    spec = importlib.util.spec_from_file_location('server_keeper_under_test', REPO / 'server-keeper.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    monkeypatch.setattr(mod, 'APP', str(tmp_path))
    monkeypatch.setattr(mod, 'LOG', str(tmp_path / 'server-keeper.log'))
    return mod


def wlog(tmp_path):
    p = tmp_path / 'server-keeper.log'
    return p.read_text(encoding='utf-8') if p.exists() else ''


def draft_svc(wd):
    return next(s for s in wd.services() if s['name'] == 'ollama-draft')


def test_gpu_ok_needs_exactly_the_configured_card(wd):
    assert wd.gpu_ok([LINE_3090], DRAFT_GPU)
    assert not wd.gpu_ok([LINE_3070], DRAFT_GPU), 'the other card'
    assert not wd.gpu_ok([LINE_3090, LINE_3070], DRAFT_GPU), 'two devices = it could split the model'
    assert not wd.gpu_ok([], DRAFT_GPU), 'no device line = CPU only'
    assert not wd.gpu_ok([LINE_3090.replace('0000:2b:00.0', '0000:2c:00.0')], DRAFT_GPU), 'same name, other slot'


def test_env_pins_the_uuid_and_turns_vulkan_off(wd, tmp_path):
    write_server_json(tmp_path)
    svc = draft_svc(wd)
    assert svc['gpu'] == DRAFT_GPU and svc['port'] == 11435 and svc['log'] == 'ollama-draft.log'
    env = svc['env']
    assert env['CUDA_VISIBLE_DEVICES'] == GPU_UUID and env['CUDA_DEVICE_ORDER'] == 'PCI_BUS_ID'
    assert env['OLLAMA_VULKAN'] == '0' and env['GGML_VK_VISIBLE_DEVICES'] == '-1'
    assert env['OLLAMA_HOST'] == '127.0.0.1:11435'


@pytest.mark.parametrize('cfg', [None, {'uuid': GPU_UUID}, dict(DRAFT_GPU, uuid='0'),
                                 dict(DRAFT_GPU, pciId='00000000:2B:00.0'), dict(DRAFT_GPU, minFreeMiB=0)])
def test_bad_config_is_fault_gpu_config_and_nothing_starts(wd, tmp_path, monkeypatch, cfg):
    write_server_json(tmp_path, draft_gpu=cfg)
    started = []
    monkeypatch.setattr(wd.subprocess, 'Popen', lambda *a, **k: started.append(a))
    svc = draft_svc(wd)
    assert 'gpu_error' in svc and 'env' not in svc
    wd.start(svc)
    assert started == [] and 'FAULT gpu-config - ollama-draft not started' in wlog(tmp_path)


def test_no_server_json_at_all_is_fault_gpu_config(wd, tmp_path):
    svc = draft_svc(wd)
    wd.start(svc)
    assert 'FAULT gpu-config' in wlog(tmp_path) and 'missing' in wlog(tmp_path)


def test_a_config_naming_the_wrong_card_is_fault_gpu_config(wd, tmp_path, monkeypatch):
    """The negative test from the plan: the 3070's name on the 3090's uuid."""
    write_server_json(tmp_path, draft_gpu=dict(DRAFT_GPU, name='NVIDIA GeForce RTX 3070'))
    monkeypatch.setattr(wd.food_common, 'nvidia_gpus', lambda: gpu_rows())
    started = []
    monkeypatch.setattr(wd.subprocess, 'Popen', lambda *a, **k: started.append(a))
    exe = tmp_path / 'ollama.exe'
    exe.write_bytes(b'')
    svc = draft_svc(wd)
    svc['cmd'] = [str(exe), 'serve']
    wd.start(svc)
    assert started == [] and 'FAULT gpu-config' in wlog(tmp_path) and 'config says NVIDIA GeForce RTX 3070' in wlog(tmp_path)


class FakeProc:
    killed = False

    def kill(self):
        self.killed = True


def start_with_log_line(wd, tmp_path, monkeypatch, line):
    write_server_json(tmp_path)
    monkeypatch.setattr(wd.food_common, 'nvidia_gpus', lambda: gpu_rows())
    exe = tmp_path / 'ollama.exe'
    exe.write_bytes(b'')
    svc = draft_svc(wd)
    svc['cmd'] = [str(exe), 'serve']
    proc = FakeProc()

    def popen(cmd, cwd, env, creationflags, stdin, stdout, stderr):
        assert env['CUDA_VISIBLE_DEVICES'] == GPU_UUID
        stdout.write((line + '\n').encode())
        stdout.flush()
        return proc
    monkeypatch.setattr(wd.subprocess, 'Popen', popen)
    monkeypatch.setattr(wd.time, 'sleep', lambda s: None)
    monkeypatch.setattr(wd, 'is_up', lambda port: True)
    wd.start(svc)
    return proc


def test_the_configured_card_starts_and_is_logged(wd, tmp_path, monkeypatch):
    proc = start_with_log_line(wd, tmp_path, monkeypatch, LINE_3090)
    log = wlog(tmp_path)
    assert not proc.killed and 'gpu ok - ollama-draft on NVIDIA GeForce RTX 3090 at 0000:2b:00.0' in log and 'FAULT' not in log


def test_any_other_placement_is_killed(wd, tmp_path, monkeypatch):
    proc = start_with_log_line(wd, tmp_path, monkeypatch, LINE_3070)
    assert proc.killed and 'FAULT gpu-placement - ollama-draft saw 1 device(s), expected only NVIDIA GeForce RTX 3090 at 0000:2b:00.0' in wlog(tmp_path)


def test_no_script_is_named_like_a_watchdog():
    """Another project on the PC refuses to start while "watchdog.py" is in any running command line."""
    named = sorted(p.name for p in REPO.glob('*.py') if 'watchdog' in p.name.lower())
    assert not named, 'rename %s: that name blocks another project on this PC' % named
