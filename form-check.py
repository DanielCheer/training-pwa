#!/usr/bin/env python3
# DJ Training - v204 video form check (the worker).
#
# serve.py starts this after a form-check upload (POST /upload-video with ex/date/pattern/...: the video and its job
# file land in private/form-videos/, never served), and pokes a live run instead (form.poke: the run re-scans before
# it exits). For each job not answered yet: the pose engine (form-pose.py, run by the dedicated .venv-form Python, CPU
# only, below-normal priority) writes the body points of every sampled frame, form_common turns them into reps, times,
# range, a score and one cue, and ONE `form-check` entry goes to the inbox (inbox.py: locked, validated) for the
# phone's card. Zero Claude calls: nothing leaves the PC.
#
# Fail closed: no engine, a model that does not match its pin, a timeout or a crash is an `unavailable` entry with the
# reason ("form check unavailable: ..."); a video the engine cannot read, or too few usable frames, or no reps, is
# `unreadable` with the reason. Never a score from either. An inbox write that fails leaves the job unanswered (the next
# run sends it). Retention (FORM_CHECK.keepDays): a job's video, its body points and its job file are deleted that many
# days after the upload, at the start of every run.
#
# v205: a `done` check also gets an annotated replay (form-pose.py render: the measured bones, a rep counter and the
# cue drawn on the video, H.264 by ffmpeg) as <job id>.replay.mp4 beside the upload; the entry then carries
# video: 'form-replay/<id>.mp4', which serve.py serves (only that file). The replay is an extra: when ffmpeg is missing
# or the render fails, the entry goes without it (the reason in form.log and the job's state row), never instead of
# the numbers.
#
# State: form-state.json (single writer: this script; served network-only to the phone).
# Usage: form-check.py [APP_DIR] [--trigger=upload|manual]   Pause: form.off in the app dir.

import json, os, shutil, subprocess, sys, time
from datetime import datetime, timezone

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import food_common
import form_common as fc
import inbox   # the one locked writer of shared-log.json
import worker_common
from food_common import now_iso, read_json, RunLock

ARGS     = [a for a in sys.argv[1:] if not a.startswith('--')]
FLAGS    = dict(a[2:].split('=', 1) for a in sys.argv[1:] if a.startswith('--') and '=' in a)
APP_DIR  = (ARGS[0] if ARGS else None) or os.path.dirname(os.path.abspath(__file__))
TRIGGER  = FLAGS.get('trigger', 'manual')
_P       = worker_common.WorkerPaths.of(APP_DIR, 'form')
STATE, LOG, LOCK, OFF, POKE = _P.state, _P.log, _P.lock, _P.off, _P.poke
JOB_DIR  = os.path.join(APP_DIR, *fc.JOB_DIR_REL.split('/'))
CONFIG   = food_common.config_path(APP_DIR)
ENGINE   = os.path.join(APP_DIR, 'form-pose.py')
MAX_PASSES = 3
LOCK_STALE_S = 2 * 3600 + 300   # FORM_CHECK.timeoutS is at most 2 h (form_common.CFG_NUM); refreshed per job
BELOW_NORMAL = 0x00004000   # Windows BELOW_NORMAL_PRIORITY_CLASS: the engine never competes with the PC's own work
T0 = time.time()
_locker = None


def log(msg):
    try:
        with open(LOG, 'a', encoding='utf-8') as f:
            f.write(now_iso() + ' [' + TRIGGER + '] ' + msg + '\n')
    except OSError:
        pass


def load_state():
    st = read_json(STATE, retries=0)
    return st if isinstance(st, dict) and isinstance(st.get('jobs'), dict) else {'jobs': {}}


def write_state(state, result, error=None, running=None, list_max=50):
    """form-state.json: {v, lastRun, startedBy, lastResult, error, running: job id | null, durationS,
    jobs: {id: {state, at, doneAt, exercise, date, reps?, score?, why?}}} - the newest list_max jobs."""
    jobs = state.get('jobs') or {}
    keep = sorted(jobs, key=lambda k: str(jobs[k].get('at') or ''), reverse=True)[:int(list_max)]
    out = {'v': 1, 'lastRun': now_iso(), 'startedBy': TRIGGER, 'lastResult': result, 'error': error,
           'running': running, 'durationS': round(time.time() - T0), 'jobs': {k: jobs[k] for k in sorted(keep)}}
    if not fc.write_json(STATE, out):
        log('ERROR: form-state.json write failed')
    return out


def server_form_cfg():
    """private/server.json "form": {"python": path, "ffmpeg": path} (optional): the engine's Python when not
    .venv-form, and ffmpeg when it is not on PATH (v205)."""
    cfg = read_json(food_common.server_config_path(APP_DIR), retries=0)
    f = cfg.get('form') if isinstance(cfg, dict) else None
    return f if isinstance(f, dict) else {}


def run_engine(cmd, timeout):
    """Run the pose engine. -> (exit code | 'timeout', reason). The one seam tests replace."""
    env = dict(os.environ, GLOG_minloglevel='2', TF_CPP_MIN_LOG_LEVEL='2', CUDA_VISIBLE_DEVICES='')
    flags = (BELOW_NORMAL | getattr(subprocess, 'CREATE_NO_WINDOW', 0)) if os.name == 'nt' else 0
    try:
        p = subprocess.run(cmd, cwd=APP_DIR, env=env, capture_output=True, text=True, timeout=timeout,
                           stdin=subprocess.DEVNULL, creationflags=flags)
    except subprocess.TimeoutExpired:
        return 'timeout', 'the pose engine took longer than %d s' % timeout
    except OSError as ex:
        return 2, 'the pose engine could not start (%s)' % ex
    reasons = [l[len('REASON: '):] for l in (p.stderr or '').splitlines() if l.startswith('REASON: ')]
    return p.returncode, (reasons[-1] if reasons else 'exit %d' % p.returncode)


def analyse_job(job, cfg, detail=None):
    """One job -> its result (done | unreadable | unavailable). Never raises for a known failure. `detail` (v205)
    receives what the replay is drawn from (form_common.analyse)."""
    video = fc.job_video(JOB_DIR, job['id'])
    if not video:
        return fc.unavailable('the uploaded video is missing on the PC')
    py = fc.engine_python(APP_DIR, server_form_cfg().get('python'))
    if not os.path.isfile(py):
        return fc.unavailable('the pose engine is not installed on the PC (.venv-form; see docs/operations.md)')
    model, why = fc.model_ok(APP_DIR)
    if why:
        return fc.unavailable(why)
    fcfg = cfg['check']
    pose_file = os.path.join(JOB_DIR, job['id'] + '.pose.json')
    code, why = run_engine([py, ENGINE, 'extract', video, model, pose_file, '--sample-fps', str(fcfg['sampleFps']),
                            '--max-side', str(fcfg['maxSide']), '--max-seconds', str(fcfg['maxSeconds'])], fcfg['timeoutS'])
    if code == 3:
        return fc.unreadable(why, pattern=job['pattern'])
    if code != 0:
        return fc.unavailable(why)
    pose = read_json(pose_file, retries=0)
    return fc.analyse(pose, job['pattern'], cfg, job.get('heightCm'), job['held'], detail=detail)


def render_replay(job, result, detail, cfg):
    """v205: draw the replay of a done check. -> (the entry's `video`, None) or (None, why not)."""
    video = fc.job_video(JOB_DIR, job['id'])
    pose_file = os.path.join(JOB_DIR, job['id'] + '.pose.json')
    ffmpeg = server_form_cfg().get('ffmpeg') or shutil.which('ffmpeg')
    if not ffmpeg or not os.path.isfile(ffmpeg):
        return None, 'ffmpeg not found (install it, or set private/server.json form.ffmpeg)'
    if not (video and os.path.isfile(pose_file) and detail.get('repTimes') is not None):
        return None, 'the video or its body points are gone'
    overlay = os.path.join(JOB_DIR, job['id'] + '.overlay.json')
    if not fc.write_json(overlay, fc.overlay_doc(result, detail, cfg)):
        return None, 'the overlay could not be written'
    out = os.path.join(JOB_DIR, job['id'] + '.replay.mp4')
    fcfg = cfg['check']
    code, why = run_engine([fc.engine_python(APP_DIR, server_form_cfg().get('python')), ENGINE, 'render', video, pose_file,
                            overlay, out, '--max-side', str(fcfg['replayMaxSide']), '--crf', str(fcfg['replayCrf']),
                            '--ffmpeg', ffmpeg], fcfg['timeoutS'])
    if code != 0:
        return None, 'render failed: %s' % why
    if not (os.path.isfile(out) and os.path.getsize(out) > 0):
        return None, 'render wrote no file'
    return fc.replay_url(job['id']), None


def entry_for(job, result, took):
    e = {'id': job['id'], 'type': 'form-check', 'date': job['date'], 'exercise': job['ex'], 'at': now_iso()}
    if job.get('slot'):
        e['slot'] = job['slot']
    e.update(result)
    e['tookS'] = round(took, 1)
    return e


def answer(state, job, cfg):
    """Analyse one job and send its entry. -> True when the entry is in the inbox."""
    t0, detail, replay_why = time.time(), {}, None
    try:
        result = analyse_job(job, cfg, detail)
    except Exception as ex:   # noqa: BLE001 - a crash in one job is that job's `unavailable`, never a silent drop
        log('ERROR: %s crashed: %r' % (job['id'], ex))
        result = fc.unavailable('the analysis crashed (%s)' % type(ex).__name__)
    if result.get('state') == 'done':
        try:
            video, replay_why = render_replay(job, result, detail, cfg)
        except Exception as ex:   # noqa: BLE001 - the replay is an extra: its crash never costs the numbers
            video, replay_why = None, 'render crashed (%s)' % type(ex).__name__
        if video:
            result = dict(result, video=video)
        else:
            log('%s: no replay: %s' % (job['id'], replay_why))
    entry = entry_for(job, result, time.time() - t0)
    probs = fc.entry_problems(entry, cfg)
    if probs:   # never send what the phone would refuse; say why instead
        log('ERROR: %s result refused by the validator: %s' % (job['id'], '; '.join(probs)[:400]))
        entry = entry_for(job, fc.unavailable('the analysis gave an invalid result (%s)' % probs[0][:120]), time.time() - t0)
    how, _, problems = inbox.add(APP_DIR, [entry])
    if how != 'ok':
        log('ERROR: %s: shared-log %s%s' % (job['id'], how, (': ' + '; '.join(problems)[:400]) if problems else ''))
        state['jobs'][job['id']] = {'state': 'write-error', 'at': job.get('at'), 'exercise': job['ex'], 'date': job['date']}
        return False
    row = {'state': entry['state'], 'at': job.get('at'), 'doneAt': entry['at'], 'exercise': job['ex'], 'date': job['date']}
    if entry['state'] == 'done':
        row.update(reps=len(entry['reps']), score=entry['score'], replay=bool(entry.get('video')))
        if replay_why:
            row['replayWhy'] = replay_why[:200]
    else:
        row['why'] = entry['why']
    state['jobs'][job['id']] = row
    log('%s %s %s: %s' % (job['id'], job['ex'], entry['state'],
                          ('%d reps, score %d' % (len(entry['reps']), entry['score'])) if entry['state'] == 'done' else entry['why']))
    return True


def main(now=None):
    if os.path.exists(OFF):
        return 0
    state = load_state()
    try:
        cfg = fc.load_form_cfg(CONFIG)
    except fc.FormConfigError as ex:
        log('ERROR: ' + str(ex)); write_state(state, 'config-error', error=str(ex)); return 1
    now = now or datetime.now(timezone.utc)
    gone = fc.prune_jobs(JOB_DIR, now, cfg['check']['keepDays'])
    for jid in gone:
        state['jobs'].pop(jid, None)
    if gone:
        log('retention: deleted %d job(s) older than %d days' % (len(gone), cfg['check']['keepDays']))
    sent, failed = 0, 0
    for _ in range(MAX_PASSES):
        if os.path.exists(POKE):
            try: os.unlink(POKE)
            except OSError: pass
        work = [j for j in fc.list_jobs(JOB_DIR) if (state['jobs'].get(j['id']) or {}).get('state') not in fc.STATES[1:]]
        for job in work:
            if _locker:
                _locker.refresh()
            write_state(state, 'running', running=job['id'], list_max=cfg['check']['listMax'])
            if answer(state, job, cfg):
                sent += 1
            else:
                failed += 1
        if not os.path.exists(POKE):
            break
    write_state(state, 'write-error' if failed else ('sent' if sent else 'nothing-to-do'),
                error='%d entr%s could not be written to the inbox' % (failed, 'y' if failed == 1 else 'ies') if failed else None,
                list_max=cfg['check']['listMax'])
    return 1 if failed else 0


if __name__ == '__main__':
    _locker = RunLock(LOCK, LOCK_STALE_S, TRIGGER, log)
    if not _locker.acquire():
        sys.exit(0)   # a run is in flight; the poke makes it re-scan
    try:
        sys.exit(main())
    except Exception as ex:   # never let a crash go unlogged
        log('FATAL: %r' % ex); write_state(load_state(), 'crash', error=repr(ex)[:200]); sys.exit(1)
    finally:
        _locker.release()
