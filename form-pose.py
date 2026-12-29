#!/usr/bin/env python3
# DJ Training - v204 the form check's pose engine. Runs ONLY under the dedicated .venv-form Python (MediaPipe, OpenCV);
# form-check.py (the worker, standard library) starts it and never imports it. Nothing else in the app needs it.
#
#   form-pose.py extract VIDEO MODEL OUT --sample-fps N --max-side N --max-seconds N
#
# Reads the video with OpenCV, samples it at about --sample-fps, scales each sampled frame so its long side is at most
# --max-side, and runs MediaPipe Pose Landmarker (the pinned model file, CPU delegate only: it never touches a GPU)
# in VIDEO mode, one body. Writes OUT (JSON): {v:1, fps, width, height, durationS, truncated, frames:[{t, lm}]}, where
# lm is 33 [x, y, visibility] (x, y normalised to the scaled frame) or null when no body was found in that frame.
# Nothing is sent anywhere; the video is only read.
#
# Exit status: 0 written; 2 the engine cannot run (MediaPipe / OpenCV import, the model); 3 the video cannot be read
# (no frames); 1 usage. The one-line reason is the last line on stderr (the worker shows it on the card).
import json
import os
import sys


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


def main(argv):
    if len(argv) < 4 or argv[0] != 'extract':
        fail(1, 'usage: form-pose.py extract VIDEO MODEL OUT --sample-fps N --max-side N --max-seconds N')
    extract(argv[1], argv[2], argv[3], arg(argv, '--sample-fps', float), arg(argv, '--max-side', int),
            arg(argv, '--max-seconds', float))


if __name__ == '__main__':
    main(sys.argv[1:])
