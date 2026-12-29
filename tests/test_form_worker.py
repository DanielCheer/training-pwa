"""v204: form-check.py (the worker) in a tmp app dir with a FAKE pose engine, and the model fetch tool with a fake
download. The engine's real run (MediaPipe in .venv-form) is tools/form-selftest.py: the last test runs it when that
Python exists here and is skipped otherwise (CI, a fresh clone). No test uses a real video."""
import hashlib
import json
import os
import subprocess
import sys
from datetime import datetime, timedelta, timezone

import pytest

from conftest import REPO, assert_tmp, load_script

import form_common as fc
import test_form as tf

JOB = 'fc-20261229T150501-a1b2c3'
MODEL = b'not a real model, a test stand-in'


def app(tmp_path, job=True, engine=True, model=True, at='2026-12-29T20:05:01Z'):
    d = assert_tmp(tmp_path)
    (d / 'app').mkdir(exist_ok=True)
    (d / 'app' / 'config.js').write_bytes((REPO / 'app' / 'config.js').read_bytes())
    (d / 'data').mkdir(exist_ok=True)
    (d / 'data' / 'program.js').write_bytes((REPO / 'data' / 'program.js').read_bytes())
    (d / 'shared-log.json').write_text(json.dumps({'v': 1, 'entries': []}), encoding='utf-8')
    (d / 'tools').mkdir(exist_ok=True)
    (d / 'tools' / 'form-model-pin.json').write_text(json.dumps({'file': 'models/m.task', 'sha256': hashlib.sha256(MODEL).hexdigest(),
                                                                'bytes': len(MODEL), 'url': 'x'}), encoding='utf-8')
    if model:
        (d / 'models').mkdir(exist_ok=True)
        (d / 'models' / 'm.task').write_bytes(MODEL)
    if engine:
        py = fc.engine_python(str(d))
        os.makedirs(os.path.dirname(py), exist_ok=True)
        open(py, 'w').close()
    jd = d / 'private' / 'form-videos'
    jd.mkdir(parents=True, exist_ok=True)
    if job:
        (jd / (JOB + '.mp4')).write_bytes(b'video bytes')
        (jd / (JOB + '.job.json')).write_text(json.dumps({'v': 1, 'id': JOB, 'ex': 'Barbell Row', 'date': '2026-12-29',
                                                          'slot': 'main2', 'pattern': 'row', 'held': False, 'heightCm': 168,
                                                          'video': JOB + '.mp4', 'bytes': 11, 'at': at}), encoding='utf-8')
    return d


def worker(d, engine=None, render=None, ffmpeg=True):
    """The worker with a fake engine: `extract` writes a synthetic good set (or `engine(cmd)` answers); v205 `render`
    writes a stand-in replay (or `render(cmd)` answers). ffmpeg False = not found."""
    w = load_script('form-check.py', [str(d), '--trigger=upload'])
    calls = []

    def fake(cmd, timeout):
        calls.append((cmd, timeout))
        if cmd[2] == 'render':
            if render is not None:
                return render(cmd)
            with open(cmd[6], 'wb') as f:
                f.write(b'replay bytes')
            return 0, 'ok'
        if engine is None:   # a good set: write synthetic body points where the worker asked
            pose = tf.pose(tf.linear_set(top=75))
            with open(cmd[5], 'w', encoding='utf-8') as f:
                json.dump(pose, f)
            return 0, 'ok'
        return engine(cmd)
    w.run_engine = fake
    w.calls = calls
    ff = str(d / 'ffmpeg.exe')
    if ffmpeg:
        open(ff, 'w').close()
    w.shutil.which = lambda name: ff if ffmpeg and name == 'ffmpeg' else None
    return w


def sent(d):
    return json.loads((d / 'shared-log.json').read_text(encoding='utf-8'))['entries']


def state(d):
    return json.loads((d / 'form-state.json').read_text(encoding='utf-8'))


def test_a_job_is_measured_and_sent_once(tmp_path):
    d = app(tmp_path)
    w = worker(d)
    assert w.main() == 0
    (e,) = sent(d)
    assert e['id'] == JOB and e['type'] == 'form-check' and e['state'] == 'done' and e['exercise'] == 'Barbell Row'
    assert e['slot'] == 'main2' and len(e['reps']) == 5 and e['cm'] is True and isinstance(e['tookS'], float)
    assert state(d)['jobs'][JOB]['state'] == 'done' and state(d)['jobs'][JOB]['reps'] == 5 and state(d)['lastResult'] == 'sent'
    cmd, timeout = w.calls[0]
    cfg = fc.load_form_cfg(str(REPO / 'app' / 'config.js'))['check']
    assert cmd[0] == fc.engine_python(str(d)) and cmd[2] == 'extract' and cmd[4].endswith('m.task')
    assert cmd[cmd.index('--sample-fps') + 1] == str(cfg['sampleFps']) and timeout == cfg['timeoutS']
    w2 = worker(d)
    assert w2.main() == 0 and len(sent(d)) == 1 and not w2.calls, 'an answered job is never measured or sent again'
    assert state(d)['lastResult'] == 'nothing-to-do'


@pytest.mark.parametrize('setup,want', [
    (dict(engine=False), 'form check unavailable: the pose engine is not installed'),
    (dict(model=False), 'form check unavailable: the pose model is not on the PC'),
])
def test_no_engine_or_no_model_is_unavailable_never_a_score(tmp_path, setup, want):
    d = app(tmp_path, **setup)
    w = worker(d)
    assert w.main() == 0
    (e,) = sent(d)
    assert e['state'] == 'unavailable' and e['why'].startswith(want) and 'score' not in e and not w.calls


def test_a_model_that_does_not_match_its_pin_is_unavailable(tmp_path):
    d = app(tmp_path)
    (d / 'models' / 'm.task').write_bytes(MODEL + b'!')
    worker(d).main()
    assert sent(d)[0]['why'] == 'form check unavailable: the pose model does not match its pin (run python tools/form-model-fetch.py)'


@pytest.mark.parametrize('code,why,state_,start', [
    (3, 'the video could not be opened (not a video OpenCV can read)', 'unreadable', 'the video could not be opened'),
    (2, 'MediaPipe could not be loaded (ImportError: x)', 'unavailable', 'form check unavailable: MediaPipe could not be loaded'),
    ('timeout', 'the pose engine took longer than 900 s', 'unavailable', 'form check unavailable: the pose engine took longer'),
])
def test_engine_failures_say_why(tmp_path, code, why, state_, start):
    d = app(tmp_path)
    worker(d, engine=lambda cmd: (code, why)).main()
    (e,) = sent(d)
    assert e['state'] == state_ and e['why'].startswith(start) and 'reps' not in e


def test_a_crash_in_the_analysis_is_that_jobs_unavailable(tmp_path, monkeypatch):
    d = app(tmp_path)
    w = worker(d)
    monkeypatch.setattr(w.fc, 'analyse', lambda *a, **k: 1 / 0)
    assert w.main() == 0
    assert sent(d)[0]['why'] == 'form check unavailable: the analysis crashed (ZeroDivisionError)'


def test_a_result_the_validator_refuses_is_never_sent_as_a_score(tmp_path, monkeypatch):
    d = app(tmp_path)
    w = worker(d)
    real = w.fc.analyse
    def bad(*a, **k):
        r = real(*a, **k); r['score'] = 140; return r
    monkeypatch.setattr(w.fc, 'analyse', bad)
    w.main()
    (e,) = sent(d)
    assert e['state'] == 'unavailable' and e['why'].startswith('form check unavailable: the analysis gave an invalid result (score')


def test_a_failed_inbox_write_leaves_the_job_for_the_next_run(tmp_path):
    d = app(tmp_path)
    (d / 'shared-log.json').write_text('{broken', encoding='utf-8')
    assert worker(d).main() == 1
    assert state(d)['jobs'][JOB]['state'] == 'write-error' and state(d)['lastResult'] == 'write-error'
    (d / 'shared-log.json').write_text(json.dumps({'v': 1, 'entries': []}), encoding='utf-8')
    assert worker(d).main() == 0 and [e['id'] for e in sent(d)] == [JOB]


def test_retention_deletes_a_jobs_files_after_keep_days(tmp_path):
    d = app(tmp_path)
    w = worker(d)
    w.main()
    jd = d / 'private' / 'form-videos'
    (jd / (JOB + '.pose.json')).write_text('{}', encoding='utf-8')
    keep = fc.load_form_cfg(str(REPO / 'app' / 'config.js'))['check']['keepDays']
    at = datetime(2026, 12, 29, 20, 5, 1, tzinfo=timezone.utc)
    assert worker(d).main(now=at + timedelta(days=keep) - timedelta(minutes=1)) == 0 and (jd / (JOB + '.mp4')).exists()
    assert worker(d).main(now=at + timedelta(days=keep, minutes=1)) == 0
    assert sorted(os.listdir(jd)) == [] and JOB not in state(d)['jobs'], 'video, body points and job file all gone'


def test_form_off_pauses_it(tmp_path):
    d = app(tmp_path)
    (d / 'form.off').write_text('', encoding='utf-8')
    w = worker(d)
    assert w.main() == 0 and sent(d) == [] and not (d / 'form-state.json').exists()


def test_the_worker_takes_its_paths_from_the_registry(tmp_path):
    d = app(tmp_path, job=False)
    w = worker(d)
    p = w.worker_common.WorkerPaths.of(str(d), 'form')
    assert (w.STATE, w.LOCK, w.OFF, w.LOG, w.POKE) == (p.state, p.lock, p.off, p.log, p.poke)
    assert w.JOB_DIR == str(d / 'private' / 'form-videos')


# ---------- the model fetch tool ----------

def fetch_tool():
    import importlib.util
    spec = importlib.util.spec_from_file_location('form_model_fetch_t', REPO / 'tools' / 'form-model-fetch.py')
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m


def tool_app(tmp_path, url=None):
    d = assert_tmp(tmp_path)
    (d / 'tools').mkdir(exist_ok=True)
    pin = json.loads((REPO / 'tools' / 'form-model-pin.json').read_text(encoding='utf-8'))
    pin.update(sha256=hashlib.sha256(MODEL).hexdigest(), bytes=len(MODEL), **({'url': url} if url else {}))
    (d / 'tools' / 'form-model-pin.json').write_text(json.dumps(pin), encoding='utf-8')
    return d


def test_the_committed_pin_is_googles_official_model_storage():
    m = fetch_tool()
    pin = m.load_pin(str(REPO / 'tools' / 'form-model-pin.json'))
    assert pin['url'].startswith('https://storage.googleapis.com/mediapipe-models/pose_landmarker/')
    assert pin['file'] == 'models/pose_landmarker_full.task' and pin['bytes'] > 1_000_000 and len(pin['sha256']) == 64
    out = subprocess.run(['git', 'check-ignore', '-q', 'models/x.task'], cwd=str(REPO))
    assert out.returncode == 0, 'models/ is gitignored: the model is never committed'


def test_the_fetch_writes_only_bytes_that_match_the_pin(tmp_path):
    m, d, said = fetch_tool(), tool_app(tmp_path), []
    assert m.main([], app_dir=str(d), get=lambda u: MODEL + b'x', out=said.append) == 1
    assert not (d / 'models').exists() or not any((d / 'models').iterdir()), 'a wrong download is never written'
    assert m.main([], app_dir=str(d), get=lambda u: MODEL, out=said.append) == 0
    assert (d / 'models' / 'pose_landmarker_full.task').read_bytes() == MODEL
    assert m.main(['--check'], app_dir=str(d), get=lambda u: 1 / 0, out=said.append) == 0, '--check never downloads'
    assert m.main([], app_dir=str(d), get=lambda u: 1 / 0, out=said.append) == 0, 'in place: nothing fetched'


def test_the_fetch_refuses_any_other_url(tmp_path):
    m, said = fetch_tool(), []
    d = tool_app(tmp_path, url='https://example.com/pose_landmarker_full.task')
    assert m.main([], app_dir=str(d), get=lambda u: MODEL, out=said.append) == 2
    assert said[-1] == 'pin error: the pin url must be a .task file under https://storage.googleapis.com/mediapipe-models/'
    assert not (d / 'models').exists()


# ---------- the real engine (only where .venv-form exists) ----------

VENV_PY = fc.engine_python(str(REPO))


@pytest.mark.skipif(not os.path.isfile(VENV_PY), reason='.venv-form is not installed here (the optional form check engine)')
def test_the_real_engine_self_test_passes():
    p = subprocess.run([VENV_PY, str(REPO / 'tools' / 'form-selftest.py')], cwd=str(REPO), capture_output=True, text=True,
                       timeout=600, env=dict(os.environ, GLOG_minloglevel='2'))
    assert p.returncode == 0 and 'all passed' in p.stdout, p.stdout[-2000:] + p.stderr[-2000:]


# ---------- v205: the annotated replay ----------

def test_a_done_check_gets_its_replay_drawn_from_the_measured_reps(tmp_path):
    d = app(tmp_path)
    w = worker(d)
    assert w.main() == 0
    (e,) = sent(d)
    assert e['state'] == 'done' and e['video'] == 'form-replay/%s.mp4' % JOB
    jd = d / 'private' / 'form-videos'
    assert (jd / (JOB + '.replay.mp4')).read_bytes() == b'replay bytes'
    cmd, timeout = w.calls[1]
    cfg = fc.load_form_cfg(str(REPO / 'app' / 'config.js'))['check']
    assert cmd[2:8] == ['render', str(jd / (JOB + '.mp4')), str(jd / (JOB + '.pose.json')), str(jd / (JOB + '.overlay.json')),
                        str(jd / (JOB + '.replay.mp4')), '--max-side']
    assert cmd[cmd.index('--max-side') + 1] == str(cfg['replayMaxSide']) and cmd[cmd.index('--crf') + 1] == str(cfg['replayCrf'])
    assert cmd[cmd.index('--ffmpeg') + 1] == str(d / 'ffmpeg.exe') and timeout == cfg['timeoutS']
    ov = json.loads((jd / (JOB + '.overlay.json')).read_text(encoding='utf-8'))
    assert ov['total'] == 5 and [r['n'] for r in ov['reps']] == [1, 2, 3, 4, 5] and ov['cue'] == e['cue']
    assert all(r['t0'] < r['t1'] for r in ov['reps']) and [r['score'] for r in ov['reps']] == [m['score'] for m in e['reps']]
    assert state(d)['jobs'][JOB]['replay'] is True and 'replayWhy' not in state(d)['jobs'][JOB]


@pytest.mark.parametrize('setup,why', [
    (dict(ffmpeg=False), 'ffmpeg not found'),
    (dict(render=lambda cmd: (2, 'ffmpeg could not encode the replay (x)')), 'render failed: ffmpeg could not encode'),
    (dict(render=lambda cmd: (0, 'ok')), 'render wrote no file'),
    (dict(render=lambda cmd: 1 / 0), 'render crashed (ZeroDivisionError)'),
])
def test_no_replay_never_costs_the_numbers(tmp_path, setup, why):
    d = app(tmp_path)
    assert worker(d, **setup).main() == 0
    (e,) = sent(d)
    assert e['state'] == 'done' and len(e['reps']) == 5 and 'video' not in e
    row = state(d)['jobs'][JOB]
    assert row['replay'] is False and row['replayWhy'].startswith(why)
    assert ('no replay: ' + why) in (d / 'form.log').read_text(encoding='utf-8')


def test_an_unreadable_video_gets_no_replay(tmp_path):
    d = app(tmp_path)
    w = worker(d, engine=lambda cmd: (3, 'the video could not be opened'))
    w.main()
    assert 'video' not in sent(d)[0] and [c[0][2] for c in w.calls] == ['extract']


def test_retention_deletes_the_replay_too(tmp_path):
    d = app(tmp_path)
    worker(d).main()
    jd = d / 'private' / 'form-videos'
    assert (jd / (JOB + '.replay.mp4')).exists() and (jd / (JOB + '.overlay.json')).exists()
    keep = fc.load_form_cfg(str(REPO / 'app' / 'config.js'))['check']['keepDays']
    worker(d).main(now=datetime(2026, 12, 29, 20, 6, tzinfo=timezone.utc) + timedelta(days=keep))
    assert os.listdir(jd) == []
