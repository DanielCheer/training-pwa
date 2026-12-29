#!/usr/bin/env python3
"""DJ Training - v204: the form check's engine self-test. Run it with the dedicated Python:

  .venv-form/Scripts/python.exe tools/form-selftest.py
  .venv-form/Scripts/python.exe tools/form-selftest.py --clip CLIP.mp4 --pattern curl --reps N   (+ a clip you made)

Checks, in a new temp folder (deleted after): MediaPipe and OpenCV load; the pose model on disk equals its pin; the
engine (form-pose.py extract) reads a SYNTHETIC clip it draws itself (a stick figure, no real person), writes one frame
per sample and finds no body in it, so the analysis says `unreadable` (fail closed, never a score); a file that is
not a video exits 3 with a reason; a missing model exits 2 with a reason. With --clip it also runs a clip made for the
test (never a personal video) end to end and checks the rep count. No network, no GPU (the CPU delegate only).
"""
import json
import os
import shutil
import subprocess
import sys
import tempfile

APP_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, APP_DIR)
FAILS = []


def check(cond, what):
    print(('PASS ' if cond else 'FAIL ') + what)
    if not cond:
        FAILS.append(what)


def engine(args, cfg):
    fcfg = cfg['check']
    cmd = [sys.executable, os.path.join(APP_DIR, 'form-pose.py'), 'extract'] + args + [
        '--sample-fps', str(fcfg['sampleFps']), '--max-side', str(fcfg['maxSide']), '--max-seconds', str(fcfg['maxSeconds'])]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    return p.returncode, (p.stderr.strip().splitlines() or [''])[-1]


def render(args, cfg, ffmpeg):
    """v205: form-pose.py render with the config's replay size and quality."""
    fcfg = cfg['check']
    cmd = [sys.executable, os.path.join(APP_DIR, 'form-pose.py'), 'render'] + args + [
        '--max-side', str(fcfg['replayMaxSide']), '--crf', str(fcfg['replayCrf']), '--ffmpeg', ffmpeg]
    p = subprocess.run(cmd, capture_output=True, text=True, timeout=600)
    return p.returncode, (p.stderr.strip().splitlines() or [''])[-1]


def fake_overlay(fc, cfg):
    """An overlay for the drawn clip: two made-up reps, so the panel and the cue are drawn (form_common.overlay_doc)."""
    result = {'pattern': 'curl', 'reps': [{'n': 1, 'score': 90}, {'n': 2, 'score': 70}], 'cut': 0, 'score': 80,
              'cue': 'Lower slower: 0.9 s down, aim for 1.5 s', 'held': False}
    return fc.overlay_doc(result, {'side': 'right', 'repTimes': [[0.2, 1.2], [1.4, 2.6]]}, cfg)


def stick_clip(path, seconds=3, fps=30):
    import cv2
    import numpy as np
    w, h = 360, 640
    vw = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*'mp4v'), fps, (w, h))
    for i in range(seconds * fps):
        img = np.full((h, w, 3), 235, np.uint8)
        y = 200 + int(40 * np.sin(i / fps * 2 * np.pi))
        cv2.circle(img, (180, 120), 30, (40, 40, 40), 4)
        cv2.line(img, (180, 150), (180, 400), (40, 40, 40), 5)
        cv2.line(img, (180, 200), (260, y), (40, 40, 40), 5)
        cv2.line(img, (180, 400), (140, 600), (40, 40, 40), 5)
        cv2.line(img, (180, 400), (220, 600), (40, 40, 40), 5)
        vw.write(img)
    vw.release()


def main(argv):
    try:
        import cv2  # noqa: F401
        import mediapipe  # noqa: F401
    except ImportError as ex:
        print('FAIL run this with the form check\'s own Python (.venv-form): %s' % ex)
        return 2
    import form_common as fc
    import importlib.util
    spec = importlib.util.spec_from_file_location('form_model_fetch', os.path.join(APP_DIR, 'tools', 'form-model-fetch.py'))
    mf = importlib.util.module_from_spec(spec); spec.loader.exec_module(mf)
    cfg = fc.load_form_cfg(os.path.join(APP_DIR, 'app', 'config.js'))
    pin = mf.load_pin(os.path.join(APP_DIR, 'tools', 'form-model-pin.json'))
    model = mf.target(pin, APP_DIR)
    check(mf.file_ok(model, pin), 'the pose model matches its pin (%s)' % pin['file'])
    print('mediapipe %s, opencv %s, python %s' % (mediapipe.__version__, cv2.__version__, sys.version.split()[0]))
    tmp = tempfile.mkdtemp(prefix='form-selftest-')
    try:
        clip, out = os.path.join(tmp, 'stick.mp4'), os.path.join(tmp, 'stick.pose.json')
        stick_clip(clip)
        code, why = engine([clip, model, out], cfg)
        check(code == 0 and os.path.isfile(out), 'the engine reads a synthetic clip (exit %d %s)' % (code, why))
        if code == 0:
            with open(out, encoding='utf-8') as f:
                doc = json.load(f)
            fr = doc['frames']
            check(len(fr) == 90 and doc['fps'] == 30 and all(x['lm'] is None or len(x['lm']) == 33 for x in fr),
                  'one frame per sample, each null or 33 points (%d frames at %s fps)' % (len(fr), doc['fps']))
            r = fc.analyse(doc, 'curl', cfg)
            check(r['state'] == 'unreadable' and 'score' not in r and fc.result_problems(r, cfg) == [],
                  'a clip with no real body is unreadable, never a score: %s' % r.get('why'))
        bad = os.path.join(tmp, 'notes.mp4')
        with open(bad, 'w') as f:
            f.write('not a video')
        code, why = engine([bad, model, out + '2'], cfg)
        check(code == 3 and why and not os.path.exists(out + '2'), 'a file that is not a video exits 3: %s' % why)
        code, why = engine([clip, os.path.join(tmp, 'none.task'), out + '3'], cfg)
        check(code == 2 and 'model' in why, 'a missing model exits 2: %s' % why)
        # v205: the annotated replay
        ffmpeg = shutil.which('ffmpeg')
        if not ffmpeg:
            check(False, 'ffmpeg is on PATH (the replay needs it)')
        elif os.path.isfile(out):
            ov, rp = os.path.join(tmp, 'stick.overlay.json'), os.path.join(tmp, 'stick.replay.mp4')
            with open(ov, 'w', encoding='utf-8') as f:
                json.dump(fake_overlay(fc, cfg), f)
            code, why = render([clip, out, ov, rp], cfg, ffmpeg)
            cap = cv2.VideoCapture(rp)
            n, w, h = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)), int(cap.get(cv2.CAP_PROP_FRAME_WIDTH)), int(cap.get(cv2.CAP_PROP_FRAME_HEIGHT))
            cap.release()
            check(code == 0 and n == 90 and (w, h) == (360, 640) and not os.path.exists(rp + '.tmp.mp4'),
                  'the replay is drawn and encoded: %d frames %dx%d (exit %d %s)' % (n, w, h, code, why))
            with open(rp, 'rb') as f:
                head = f.read(4096)
            check(b'moov' in head and (b'mdat' not in head or head.find(b'moov') < head.find(b'mdat')),
                  'the replay is fast-start (moov before mdat), so the phone can play it while it loads')
            code, why = render([clip, out, ov, rp + '2'], cfg, os.path.join(tmp, 'no-ffmpeg.exe'))
            check(code == 2 and 'ffmpeg' in why and not os.path.exists(rp + '2'), 'no ffmpeg exits 2: %s' % why)
        if '--clip' in argv:
            c = argv[argv.index('--clip') + 1]
            pattern = argv[argv.index('--pattern') + 1] if '--pattern' in argv else 'curl'
            want = int(argv[argv.index('--reps') + 1]) if '--reps' in argv else None
            out4 = os.path.join(tmp, 'clip.pose.json')
            code, why = engine([c, model, out4], cfg)
            check(code == 0, 'the engine reads %s (exit %d %s)' % (os.path.basename(c), code, why))
            if code == 0:
                with open(out4, encoding='utf-8') as f:
                    doc = json.load(f)
                r = fc.analyse(doc, pattern, cfg, 168)
                print(json.dumps({k: v for k, v in r.items() if k != 'reps'}))
                for m in r.get('reps', []):
                    print('  ', json.dumps(m))
                check(r['state'] == 'done' and fc.result_problems(r, cfg) == [] and (want is None or len(r['reps']) == want),
                      'the clip is scored: %s, %d reps%s' % (r['state'], len(r.get('reps', [])), '' if want is None else ' (want %d)' % want))
    finally:
        shutil.rmtree(tmp, ignore_errors=True)
    print('%d failed' % len(FAILS) if FAILS else 'all passed')
    return 1 if FAILS else 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
