#!/usr/bin/env python
"""Keeper for the DJ training app server (serve.py on 127.0.0.1:8000).

WHY THIS EXISTS: serve.py does NOT survive a PC reboot, and there was no auto-start and no health
monitor. On ~2026-07-30 the server died on a reboot and the phone->Claude sync SILENTLY froze for
8 days (device-logs.json stuck at the last push) before anyone noticed. This is the root-cause fix
(cf. the "any subsystem that can die silently gets a freshness monitor on day one" rule).

A Startup-folder launcher (dj-training-server-keeper.vbs) runs this at login with `--loop`, so it
auto-starts after every reboot with NO admin rights needed. In --loop mode it checks the port every
INTERVAL (5 min) forever and, if the server is down, restarts it detached. Self-healing beats alerting —
the failure fixes itself within one interval (and instantly at login) instead of waiting for someone to
notice. Every FAULT is logged to server-keeper.log, plus one "ok" heartbeat per day so a healthy
log still proves the keeper is alive without spamming.

v119: it supervises a LIST of services (services() below). The second one is the Ollama instance that
draft-food.py uses for instant meal drafts (v132: `ollama-draft`). It runs on the ONE GPU named in
private/server.json "draftGpu" (food_common.load_draft_gpu; v132 moved it from the 3070 to the 3090) -
there is no default card: missing/bad config is FAULT gpu-config and nothing starts. Before a start,
nvidia-smi must show that uuid with the configured name and PCI id (else FAULT gpu-config). The instance
is pinned with CUDA_VISIBLE_DEVICES=<uuid> (Vulkan off), and the pinning is VERIFIED after every start
from the instance's own log by gpu_ok(): exactly one `inference compute` device, with the configured
name and pci_id. Anything else = FAULT gpu-placement, the instance is killed, and it is not retried until
the next check (fails closed, loudly). Its env sets OLLAMA_KEEP_ALIVE=1m, overriding DJ's user-level 0. It
is only a backstop: draft-food.py sends its own keep_alive with every request (2m per meal) and unloads
the model explicitly after its last meal, so the VRAM the 27B model holds goes back to DJ's other GPU work
(ICC, the AI studio) within seconds. DJ's normal Ollama on :11434 is never referenced.
A draft.off file pauses it (not started, no FAULT).

NAME: this was server-watchdog.py until 2026-12-29. Another project on this PC refuses to start while a program
with "watchdog.py" in its command line runs, so no script here may carry that name (tests/test_server_keeper_gpu.py).

Usage:
  python server-keeper.py           one check, then exit (safe for manual/ad-hoc runs)
  pythonw server-keeper.py --loop   run forever, check every INTERVAL (how Startup launches it)
"""
import socket, subprocess, os, re, sys, time
from datetime import datetime

APP      = os.path.dirname(os.path.abspath(__file__))
LOG      = os.path.join(APP, 'server-keeper.log')
INTERVAL = 300   # seconds between checks in --loop mode (5 min; the draft path is interactive)
CREATE_NO_WINDOW = 0x08000000
DETACHED_PROCESS = 0x00000008
BELOW_NORMAL_PRIORITY_CLASS = 0x00004000   # inherited by Ollama's llama-server child: DJ's games/work win
SERVICE_LOG_MAX = 5 * 1024 * 1024
GPU_CHECK_S = 30   # s to wait for the device line: the 3090 took 12 s on 2026-12-08 (the 3070 took 4-8 s)
# Resolve pythonw.exe (no console window) whether we were launched via python or pythonw.
PYW = sys.executable if sys.executable.lower().endswith('pythonw.exe') \
      else os.path.join(os.path.dirname(sys.executable), 'pythonw.exe')
if not os.path.exists(PYW):
    PYW = sys.executable  # fall back to whatever launched us
OLLAMA_EXE = os.path.join(os.environ.get('LOCALAPPDATA', ''), 'Programs', 'Ollama', 'ollama.exe')
sys.path.insert(0, APP)
import food_common   # load_draft_gpu / nvidia_gpus / configured_gpu_problem: one GPU rule for keeper + worker
import worker_common   # v188: the ports (private/server.json "ports", defaults = 8000 / 11435)


def draft_env(gpu, port):
    """The draft Ollama's environment, pinned to the configured card by its uuid, on the configured port."""
    return {'CUDA_DEVICE_ORDER': 'PCI_BUS_ID', 'CUDA_VISIBLE_DEVICES': gpu['uuid'],
            'OLLAMA_VULKAN': '0', 'GGML_VK_VISIBLE_DEVICES': '-1',   # without these Ollama still sees the other card via Vulkan
            'OLLAMA_HOST': '127.0.0.1:%d' % port, 'OLLAMA_KEEP_ALIVE': '1m',   # backstop only; draft-food.py sets keep_alive per request + unloads
            'OLLAMA_MAX_LOADED_MODELS': '1', 'OLLAMA_NUM_PARALLEL': '1'}


def services():
    """The supervised services. The draft one carries its GPU from config (`gpu`), or `gpu_error` when the
    config is missing/bad - then it is never started (FAULT gpu-config), and there is no default card."""
    try:
        ports, port_error = worker_common.load_ports(APP), None
    except worker_common.WorkerConfigError as ex:   # v188: a bad "ports" entry starts nothing (FAULT ports-config)
        ports, port_error = dict(worker_common.DEFAULT_PORTS), str(ex)
    draft = {'name': 'ollama-draft', 'port': ports['draft'], 'cmd': [OLLAMA_EXE, 'serve'],
             'log': 'ollama-draft.log', 'off_file': 'draft.off', 'priority': BELOW_NORMAL_PRIORITY_CLASS}
    try:
        draft['gpu'] = food_common.load_draft_gpu(APP)
        draft['env'] = draft_env(draft['gpu'], ports['draft'])
    except food_common.GpuConfigError as ex:
        draft['gpu_error'] = str(ex)
    out = [{'name': 'serve.py', 'port': ports['serve'], 'cmd': [PYW, 'serve.py']}, draft]
    if port_error:
        for s in out:
            s['port_error'] = port_error
    return out


def is_up(port):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.settimeout(1.5)
    try:
        s.connect(('127.0.0.1', port))
        return True
    except OSError:
        return False
    finally:
        s.close()


def last_log_date():
    try:
        with open(LOG, encoding='utf-8') as f:
            lines = f.readlines()
        return lines[-1][:10] if lines else ''
    except OSError:
        return ''


def log(msg):
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write("%s %s\n" % (datetime.now().isoformat(timespec='seconds'), msg))
    except OSError:
        pass


def gpu_devices(log_path, offset):
    """`inference compute` lines the instance wrote after `offset` (one per device it will use)."""
    try:
        with open(log_path, 'rb') as f:
            f.seek(offset)
            txt = f.read().decode('utf-8', 'replace')
    except OSError:
        return []
    return re.findall(r'msg="inference compute".*', txt)


def gpu_ok(devs, gpu):
    """Pure: the instance's `inference compute` lines prove it uses exactly the configured card."""
    return (len(devs) == 1 and ('description="%s"' % gpu['name']) in devs[0]
            and ('pci_id=%s ' % gpu['pciId']) in devs[0] + ' ')


def start(svc):
    """Start one service detached; for a GPU service, prove it sees only the intended card."""
    if svc.get('port_error'):
        log("FAULT ports-config - %s not started: %s" % (svc['name'], svc['port_error'])); return
    if svc.get('gpu_error'):
        log("FAULT gpu-config - %s not started: %s" % (svc['name'], svc['gpu_error'])); return
    if not os.path.exists(svc['cmd'][0]):
        log("DOWN - %s: executable missing (%s)" % (svc['name'], svc['cmd'][0])); return
    if svc.get('gpu'):
        try:
            why = food_common.configured_gpu_problem(svc['gpu'], food_common.nvidia_gpus())
        except food_common.GpuConfigError as ex:
            why = str(ex)
        if why:
            log("FAULT gpu-config - %s not started: %s" % (svc['name'], why)); return
    out, offset = subprocess.DEVNULL, 0
    if svc.get('log'):
        lp = os.path.join(APP, svc['log'])
        if os.path.exists(lp) and os.path.getsize(lp) > SERVICE_LOG_MAX:
            os.replace(lp, lp + '.prev')
        out = open(lp, 'ab')
        offset = out.tell()
    try:
        proc = subprocess.Popen(
            svc['cmd'], cwd=APP, env={**os.environ, **svc.get('env', {})},
            creationflags=CREATE_NO_WINDOW | DETACHED_PROCESS | svc.get('priority', 0),
            stdin=subprocess.DEVNULL, stdout=out, stderr=out)
    finally:
        if out is not subprocess.DEVNULL:
            out.close()
    if svc.get('gpu'):
        devs = []
        for _ in range(GPU_CHECK_S * 2):
            time.sleep(0.5)
            devs = gpu_devices(os.path.join(APP, svc['log']), offset)
            if devs:
                time.sleep(1.0)   # let every device line land before judging
                devs = gpu_devices(os.path.join(APP, svc['log']), offset)
                break
        if not gpu_ok(devs, svc['gpu']):
            proc.kill()
            log("FAULT gpu-placement - %s saw %d device(s), expected only %s at %s; killed it: %s"
                % (svc['name'], len(devs), svc['gpu']['name'], svc['gpu']['pciId'],
                   ' | '.join(d[-200:] for d in devs) or 'no device line'))
            return
        log("gpu ok - %s on %s at %s: %s" % (svc['name'], svc['gpu']['name'], svc['gpu']['pciId'], devs[0][-200:]))
    time.sleep(1.0)
    log("DOWN - restarted %s; now %s" % (svc['name'], "UP" if is_up(svc['port']) else "STILL DOWN (see its log)"))


def check():
    """One health check per service: restart if down, one daily heartbeat when all is well."""
    up = []
    for svc in services():
        if svc.get('off_file') and os.path.exists(os.path.join(APP, svc['off_file'])):
            continue   # deliberately paused
        if is_up(svc['port']):
            up.append('%s :%d' % (svc['name'], svc['port'])); continue
        try:
            start(svc)
        except Exception as e:  # noqa: BLE001 - keeper must never crash silently
            log("DOWN - %s restart FAILED: %r" % (svc['name'], e))
    if up and last_log_date() != datetime.now().strftime('%Y-%m-%d'):
        log("ok - listening: %s (daily heartbeat)" % ', '.join(up))


def main():
    if '--loop' in sys.argv:
        log("keeper loop started (pid %d, every %d min, services: %s)" % (os.getpid(), INTERVAL // 60, ", ".join(x["name"] for x in services())))
        while True:
            try:
                check()
            except Exception as e:  # noqa: BLE001 - the loop must never die on a transient error
                log("keeper check error: %r" % (e,))
            time.sleep(INTERVAL)
    else:
        check()


if __name__ == '__main__':
    main()
