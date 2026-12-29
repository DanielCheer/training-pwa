#!/usr/bin/env python3
# DJ Training - v204 the form check's pose engine. Runs ONLY under the dedicated .venv-form Python (MediaPipe, OpenCV);
# form-check.py (the worker, standard library) starts it and never imports it. Nothing else in the app needs it.
#
#   form-pose.py extract VIDEO MODEL OUT --sample-fps N --max-side N --max-seconds N
#   form-pose.py render VIDEO POSE OVERLAY OUT --max-side N --crf N --ffmpeg PATH        (v205)
#
# Reads the video with OpenCV, samples it at about --sample-fps, scales each sampled frame so its long side is at most
# --max-side, and runs MediaPipe Pose Landmarker (the pinned model file, CPU delegate only: it never touches a GPU)
# in VIDEO mode, one body. Writes OUT (JSON): {v:1, fps, width, height, durationS, truncated, frames:[{t, lm}]}, where
# lm is 33 [x, y, visibility] (x, y normalised to the scaled frame) or null when no body was found in that frame.
# Nothing is sent anywhere; the video is only read.
#
# v205 render: draws the annotated replay - the measured side's bones and joints from POSE (the sampled body points;
# each video frame shows the nearest sample within one sample's time, else nothing is drawn), a panel with the rep
# counter and each finished rep's score, and the cue - from OVERLAY (form_common.overlay_doc), onto the video scaled so
# its long side is at most --max-side, and pipes the frames to ffmpeg (H.264, yuv420p, +faststart, no audio) into OUT.
# Only the video, POSE and OVERLAY are read; OUT is written through OUT.tmp.mp4 and moved into place when complete.
#
# Exit status: 0 written; 2 the engine cannot run (MediaPipe / OpenCV import, the model; render: OpenCV or ffmpeg);
# 3 the video cannot be read (no frames); 1 usage. The one-line reason is the last line on stderr (the worker shows it
# on the card).
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from form_common import rep_at   # noqa: E402 - v205: the replay panel's rule, one copy (pure, tested without OpenCV)


def fail(code, why):
    sys.stderr.write("REASON: " + why.replace('\n', ' ')[:300] + '\n')
    sys.exit(code)


def arg(argv, name, kind):
    try:
        return kind(argv[argv.index(name) + 1])
    except (ValueError, IndexError):
        fail(1, 'usage: missing or bad ' + name)


def extract(video, model, out, sample_fps, max_side, max_seconds):
    try:
        import cv2
        import mediapipe as mp
        from mediapipe.tasks import python as mpt
        from mediapipe.tasks.python import vision
    except Exception as ex:   # noqa: BLE001 - any import failure means the engine cannot run; say which
        fail(2, 'MediaPipe could not be loaded (%s: %s)' % (type(ex).__name__, ex))
    if not os.path.isfile(model):
        fail(2, 'the pose model file is missing')
    cap = cv2.VideoCapture(video)
    if not cap.isOpened():
        fail(3, 'the video could not be opened (not a video OpenCV can read)')
    fps = cap.get(cv2.CAP_PROP_FPS) or 0.0
    if not (1.0 <= fps <= 240.0):
        fps = 30.0
    step = max(1, int(round(fps / sample_fps)))
    try:
        opts = vision.PoseLandmarkerOptions(
            base_options=mpt.BaseOptions(model_asset_path=model, delegate=mpt.BaseOptions.Delegate.CPU),
            running_mode=vision.RunningMode.VIDEO, num_poses=1, min_pose_detection_confidence=0.5,
            min_pose_presence_confidence=0.5, min_tracking_confidence=0.5)
        landmarker = vision.PoseLandmarker.create_from_options(opts)
    except Exception as ex:   # noqa: BLE001
        fail(2, 'the pose model could not be loaded (%s)' % ex)
    frames, i, size, truncated = [], 0, None, False
    with landmarker:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            t = i / fps
            if t > max_seconds:
                truncated = True
                break
            if i % step == 0:
                h, w = frame.shape[:2]
                k = min(1.0, float(max_side) / max(h, w))
                if k < 1.0:
                    frame = cv2.resize(frame, (int(round(w * k)), int(round(h * k))), interpolation=cv2.INTER_AREA)
                size = (frame.shape[1], frame.shape[0])
                img = mp.Image(image_format=mp.ImageFormat.SRGB, data=cv2.cvtColor(frame, cv2.COLOR_BGR2RGB))
                res = landmarker.detect_for_video(img, int(round(t * 1000)))
                lm = res.pose_landmarks[0] if res.pose_landmarks else None
                frames.append({'t': round(t, 4), 'lm': [[round(p.x, 4), round(p.y, 4), round(p.visibility or 0.0, 3)]
                                                        for p in lm] if lm else None})
            i += 1
    cap.release()
    if not frames:
        fail(3, 'no frames could be read from the video')
    doc = {'v': 1, 'fps': round(fps / step, 3), 'width': size[0], 'height': size[1], 'durationS': round(i / fps, 2),
           'truncated': truncated, 'frames': frames}
    tmp = out + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as f:
        json.dump(doc, f, separators=(',', ':'))
    os.replace(tmp, out)


# ---------- v205: the annotated replay ----------

INK, BONE, JOINT, SHADE = (255, 255, 255), (80, 200, 255), (60, 120, 255), (0, 0, 0)
FONT_PER_PX = 1 / 560.0   # font scale per pixel of the frame's short side (0.72 at 404 px, 1.29 at 720 px)


def nearest(times, t):
    """The index of the sample nearest to t (times ascending), or None without samples."""
    import bisect
    if not times:
        return None
    k = bisect.bisect_left(times, t)
    return min((x for x in (k - 1, k) if 0 <= x < len(times)), key=lambda x: abs(times[x] - t))


def _band(img, y0, y1):
    """A see-through dark band across the frame, so white text reads on any gym background."""
    y0, y1 = max(0, y0), min(img.shape[0], y1)
    if y1 > y0:
        img[y0:y1] = (img[y0:y1] * 0.45).astype(img.dtype)


def _wrap(cv2, s, scale, width):
    words, lines, cur = s.split(), [], ''
    for w in words:
        nxt = (cur + ' ' + w).strip()
        if cur and cv2.getTextSize(nxt, cv2.FONT_HERSHEY_SIMPLEX, scale, 1)[0][0] > width:
            lines.append(cur); cur = w
        else:
            cur = nxt
    return lines + ([cur] if cur else [])


def _ascii(s):
    """Hershey fonts draw ASCII only."""
    return s.replace('\u2014', '-').replace('\u2013', '-').replace('\u2019', "'").replace('\u00b0', ' deg').encode('ascii', 'replace').decode()


def draw(cv2, img, lm, ov, t):
    h, w = img.shape[:2]
    sc = max(0.45, min(w, h) * FONT_PER_PX)
    u = max(2, int(round(sc * 3)))            # line weight (px)
    lh = int(round(32 * sc))                  # line height
    if lm:
        P = lambda i: (int(round(lm[i][0] * w)), int(round(lm[i][1] * h)))
        for a, b in ov['bones']:
            cv2.line(img, P(a), P(b), BONE, u, cv2.LINE_AA)
        for i in ov['joint']:
            cv2.circle(img, P(i), 2 * u + 1, JOINT, -1, cv2.LINE_AA)
    done, now, last = rep_at(ov, t)
    head = ('Rep %d of %d' % (now or done, ov['total'])) if (now or done) else '%d reps' % ov['total']
    top = [(head, 1.15, 2)] + ([('last rep %d/100' % last, 0.9, 1)] if last is not None else [])
    _band(img, 0, int(lh * (len(top) + 0.5)))
    for k, (line, f, b) in enumerate(top):
        cv2.putText(img, line, (int(lh / 3), int(lh * (k + 1))), cv2.FONT_HERSHEY_SIMPLEX, sc * f, INK, b, cv2.LINE_AA)
    cue = ov['cue'] if ov['cue'] else ('On hold - numbers only, no cue' if ov['held'] else '')
    lines = _wrap(cv2, _ascii(cue), sc * 0.9, w - lh)
    if lines:
        _band(img, h - int(lh * (len(lines) + 0.5)), h)
        for k, line in enumerate(reversed(lines)):
            cv2.putText(img, line, (int(lh / 3), h - int(lh * (k + 0.4))), cv2.FONT_HERSHEY_SIMPLEX, sc * 0.9, INK, 1, cv2.LINE_AA)


def render(video, pose_file, overlay_file, out, max_side, crf, ffmpeg):
    import subprocess
    try:
        import cv2
    except Exception as ex:   # noqa: BLE001
        fail(2, 'OpenCV could not be loaded (%s: %s)' % (type(ex).__name__, ex))
    try:
        with open(pose_file, encoding='utf-8') as f:
            pose = json.load(f)
        with open(overlay_file, encoding='utf-8') as f:
            ov = json.load(f)
    except (OSError, ValueError) as ex:
        fail(2, 'the body points or the overlay could not be read (%s)' % ex)
    cap = cv2.VideoCapture(video)
    if not cap.isOpened():
        fail(3, 'the video could not be opened (not a video OpenCV can read)')
    fps = cap.get(cv2.CAP_PROP_FPS) or 0.0
    if not (1.0 <= fps <= 240.0):
        fps = 30.0
    frames = pose.get('frames') or []
    times = [f['t'] for f in frames]
    step = 1.0 / float(pose.get('fps') or fps)
    tmp = out + '.tmp.mp4'
    proc, size, i = None, None, 0
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            t = i / fps
            i += 1
            if size is None:
                h, w = frame.shape[:2]
                k = min(1.0, float(max_side) / max(h, w))
                size = (int(w * k) // 2 * 2, int(h * k) // 2 * 2)   # even sides for yuv420p
                cmd = [ffmpeg, '-hide_banner', '-loglevel', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'bgr24',
                       '-s', '%dx%d' % size, '-r', '%.3f' % fps, '-i', '-', '-an', '-c:v', 'libx264', '-preset', 'veryfast',
                       '-crf', str(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart', tmp]
                try:
                    proc = subprocess.Popen(cmd, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
                except OSError as ex:
                    fail(2, 'ffmpeg could not start (%s)' % ex)
            if (frame.shape[1], frame.shape[0]) != size:
                frame = cv2.resize(frame, size, interpolation=cv2.INTER_AREA)
            j = nearest(times, t)
            lm = frames[j]['lm'] if j is not None and abs(frames[j]['t'] - t) <= step else None
            draw(cv2, frame, lm, ov, t)
            try:
                proc.stdin.write(frame.tobytes())
            except (BrokenPipeError, OSError):
                break   # ffmpeg stopped: its exit status and message are read below
    except BaseException:   # a crash mid-render: stop ffmpeg and leave no partial file, then fail loud
        if proc is not None:
            proc.kill()
            proc.wait()
        try: os.unlink(tmp)
        except OSError: pass
        raise
    finally:
        cap.release()
    if proc is None:
        fail(3, 'no frames could be read from the video')
    proc.stdin.close()
    err = proc.stderr.read().decode('utf-8', 'replace').strip()
    if proc.wait() != 0 or not os.path.isfile(tmp) or os.path.getsize(tmp) == 0:
        try: os.unlink(tmp)
        except OSError: pass
        fail(2, 'ffmpeg could not encode the replay (%s)' % (err.splitlines()[-1] if err else 'exit %d' % proc.returncode))
    os.replace(tmp, out)


def main(argv):
    if len(argv) >= 5 and argv[0] == 'render':
        return render(argv[1], argv[2], argv[3], argv[4], arg(argv, '--max-side', int), arg(argv, '--crf', int),
                      argv[argv.index('--ffmpeg') + 1] if '--ffmpeg' in argv[:-1] else fail(1, 'usage: missing --ffmpeg'))
    if len(argv) < 4 or argv[0] != 'extract':
        fail(1, 'usage: form-pose.py extract VIDEO MODEL OUT --sample-fps N --max-side N --max-seconds N | '
                'render VIDEO POSE OVERLAY OUT --max-side N --crf N --ffmpeg PATH')
    extract(argv[1], argv[2], argv[3], arg(argv, '--sample-fps', float), arg(argv, '--max-side', int),
            arg(argv, '--max-seconds', float))


if __name__ == '__main__':
    main(sys.argv[1:])
