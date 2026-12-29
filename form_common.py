# DJ Training - v204 video form check: the pure rules (no MediaPipe, no OpenCV, standard library only).
#
# form-check.py (the worker) asks the pose engine (form-pose.py, run by the dedicated .venv-form Python) for the body
# points of every sampled frame of one uploaded set video, then everything after that is here: which side of the body
# the camera sees, the pattern's joint angle per frame, frames left out (and why, counted), rep segmentation, the
# lifting / pause / lowering time and range of every rep, the score against the pattern's checklist, the one cue, and
# the validator every result passes before it is sent (inbox.py runs the same one on a `form-check` entry).
#
# Every threshold, weight and wording is config (app/config.js SHARED: FORM_CHECK, FORM_PATTERNS, FORM_SCORE,
# FORM_CUES), checked at load by load_form_cfg: a bad value is a FormConfigError, never a guess. Nothing here invents
# a number: a frame the model could not see is left out, a video with too few usable frames or no reps is
# `unreadable` with the reason, and centimetres / speed exist only when the owner's height is known.
import json
import math
import os
import re
from datetime import datetime

import food_common

STATES = ('pending', 'done', 'unreadable', 'unavailable')   # 'pending' is the phone's own record until the PC answers
JOB_ID_RX = re.compile(r'^fc-\d{8}T\d{6}-[0-9a-f]{6}$')
SLOT_RX = re.compile(r'^[a-z]{2,8}\d{1,2}$')
# an exercise name the card may send: the phone's exNameProblem rule (2-60 chars, no quotes, backslashes or < > &)
EX_NAME_RX = re.compile(r'^[^"\'\\<>&\x00-\x1f]{2,60}$')
VIDEO_EXTS = ('.mp4', '.m4v', '.mov')
LANDMARKS = 33   # MediaPipe Pose: 33 body points per frame
# MediaPipe Pose landmark indices, (left, right)
POINTS = {'shoulder': (11, 12), 'elbow': (13, 14), 'wrist': (15, 16), 'hip': (23, 24), 'knee': (25, 26), 'ankle': (27, 28)}
# check key -> (the rep metric it reads, 'min' | 'max', the unit the cue prints). A pattern names the checks it has.
CHECKS = {'romMinDeg': ('romDeg', 'min', 'deg'), 'eccMinS': ('lowerS', 'min', 's'),
          'torsoMaxDeg': ('torsoDeg', 'max', 'deg'), 'upperArmMaxDeg': ('upperArmDeg', 'max', 'deg')}
BODY_SEGMENTS = {'trunk': ('shoulder', 'hip'), 'upperArm': ('shoulder', 'elbow'), 'forearm': ('elbow', 'wrist')}
CFG_NUM = {   # FORM_CHECK key -> (low, high) inclusive; every key is required
    'keepDays': (1, 365), 'maxSeconds': (5, 600), 'sampleFps': (5, 60), 'maxSide': (240, 1920),
    'minVisibility': (0.05, 0.99), 'minTrackedFrac': (0.1, 1.0), 'minTrackedFrames': (10, 10000),
    'maxGapS': (0.0, 2.0), 'smoothS': (0.0, 1.0), 'settleS': (0.0, 2.0), 'maxDriftFrac': (0.02, 1.0), 'minRepRomDeg': (5, 150),
    'zoneFrac': (0.05, 0.45), 'bandFrac': (0.01, 0.2), 'partialMinFrac': (0.3, 0.95), 'maxReps': (1, 200),
    'cueBelow': (0.0, 1.0), 'timeoutS': (30, 7200), 'listMax': (1, 500),
    'replayMaxSide': (240, 1920), 'replayCrf': (16, 40)}   # v205: the annotated replay's size and H.264 quality
RESULT_KEYS = {'state', 'why', 'pattern', 'side', 'frames', 'held', 'reps', 'partials', 'cut', 'score', 'cue', 'cueKey',
               'fade', 'cm', 'video', 'tookS'}


class FormConfigError(ValueError):
    """app/config.js FORM_CHECK / FORM_PATTERNS / FORM_SCORE / FORM_CUES is missing or malformed."""


def _num(v):
    return isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)


# ---------- config ----------

def load_form_cfg(config_file):
    """-> {'check': FORM_CHECK, 'patterns': FORM_PATTERNS, 'score': FORM_SCORE, 'cues': FORM_CUES}, all checked.
    Raises FormConfigError naming the first bad value."""
    shared = food_common.load_shared(config_file)
    if shared is None:
        raise FormConfigError('app/config.js SHARED block could not be read')
    return check_form_cfg(shared)


def check_form_cfg(shared):
    fc, pats, score, cues = (shared.get(k) for k in ('FORM_CHECK', 'FORM_PATTERNS', 'FORM_SCORE', 'FORM_CUES'))
    if not isinstance(fc, dict):
        raise FormConfigError('FORM_CHECK must be an object')
    for k, (lo, hi) in CFG_NUM.items():
        if not (_num(fc.get(k)) and lo <= fc[k] <= hi):
            raise FormConfigError('FORM_CHECK.%s must be a number %s..%s' % (k, lo, hi))
    for k in ('keepDays', 'maxSeconds', 'sampleFps', 'maxSide', 'minTrackedFrames', 'maxReps', 'timeoutS', 'listMax',
              'replayMaxSide', 'replayCrf'):
        if not float(fc[k]).is_integer():
            raise FormConfigError('FORM_CHECK.%s must be a whole number' % k)
    hr = fc.get('heightCmRange')
    if not (isinstance(hr, list) and len(hr) == 2 and all(_num(x) for x in hr) and 50 <= hr[0] < hr[1] <= 280):
        raise FormConfigError('FORM_CHECK.heightCmRange must be [low, high] cm, 50..280')
    br = fc.get('bodyRatios')
    if not (isinstance(br, dict) and br and set(br) <= set(BODY_SEGMENTS)
            and all(_num(v) and 0.01 <= v <= 0.6 for v in br.values())):
        raise FormConfigError('FORM_CHECK.bodyRatios must map %s to a fraction of height' % ', '.join(sorted(BODY_SEGMENTS)))
    if not (isinstance(fc.get('limits'), str) and 10 <= len(fc['limits']) <= 400):
        raise FormConfigError('FORM_CHECK.limits must be the limits line (10-400 characters)')
    if not (isinstance(pats, dict) and pats):
        raise FormConfigError('FORM_PATTERNS must be a non-empty object')
    for key, p in pats.items():
        w = 'FORM_PATTERNS.%s' % key
        if not re.match(r'^[a-z][a-zA-Z]{1,19}$', key) or not isinstance(p, dict):
            raise FormConfigError('%s: a pattern key is 2-20 letters and its value an object' % w)
        j = p.get('joint')
        if not (isinstance(j, list) and len(j) == 3 and all(x in POINTS for x in j) and len(set(j)) == 3):
            raise FormConfigError('%s.joint must be three different body points of %s' % (w, ', '.join(sorted(POINTS))))
        if p.get('lift') not in ('close', 'open'):
            raise FormConfigError('%s.lift must be "close" (the lift bends the joint) or "open"' % w)
        if p.get('view') != 'side':
            raise FormConfigError('%s.view must be "side" (the only view measured)' % w)
        if not (isinstance(p.get('label'), str) and 2 <= len(p['label']) <= 30):
            raise FormConfigError('%s.label must be a short name' % w)
        ch = p.get('checks')
        if not (isinstance(ch, dict) and ch and set(ch) <= set(CHECKS)):
            raise FormConfigError('%s.checks must name some of %s' % (w, ', '.join(sorted(CHECKS))))
        for ck, v in ch.items():
            if not (_num(v) and v > 0 and v <= (60 if CHECKS[ck][2] == 's' else 180)):
                raise FormConfigError('%s.checks.%s must be a positive number' % (w, ck))
    if not (isinstance(score, dict) and set(score) == set(CHECKS) and all(_num(v) and v >= 0 for v in score.values())
            and sum(score.values()) > 0):
        raise FormConfigError('FORM_SCORE must give every check (%s) a weight >= 0' % ', '.join(sorted(CHECKS)))
    for key, p in pats.items():
        if sum(score[c] for c in p['checks']) <= 0:
            raise FormConfigError('FORM_PATTERNS.%s: its checks all weigh 0 in FORM_SCORE' % key)
    if not (isinstance(cues, dict) and set(cues) == set(CHECKS) | {'ok'} and all(isinstance(v, str) and 5 <= len(v) <= 120 for v in cues.values())):
        raise FormConfigError('FORM_CUES must word every check (%s) and "ok"' % ', '.join(sorted(CHECKS)))
    for ck in CHECKS:
        if '{got}' not in cues[ck] or '{want}' not in cues[ck]:
            raise FormConfigError('FORM_CUES.%s must contain {got} and {want}' % ck)
    return {'check': fc, 'patterns': pats, 'score': score, 'cues': cues}


# ---------- jobs (the upload's sidecar) ----------

def job_problems(job, cfg):
    """What is wrong with an upload's form-check fields (serve.py refuses the upload with a 400 when anything is)."""
    p = []
    if not (isinstance(job.get('ex'), str) and EX_NAME_RX.match(job['ex']) and job['ex'].strip() == job['ex']):
        p.append('ex must be an exercise name (2-60 characters, no quotes or < > &)')
    if not _real_date(job.get('date')):
        p.append('date must be a real YYYY-MM-DD')
    if job.get('slot') is not None and not (isinstance(job['slot'], str) and SLOT_RX.match(job['slot'])):
        p.append('slot must be a card slot like main2')
    if job.get('pattern') not in cfg['patterns']:
        p.append('pattern must be one of %s' % ', '.join(sorted(cfg['patterns'])))
    if not isinstance(job.get('held'), bool):
        p.append('held must be true or false')
    h = job.get('heightCm')
    lo, hi = cfg['check']['heightCmRange']
    if h is not None and not (_num(h) and lo <= h <= hi):
        p.append('heightCm must be %s..%s' % (lo, hi))
    return p


def _real_date(v):
    if not (isinstance(v, str) and re.match(r'^\d{4}-\d{2}-\d{2}$', v)):
        return False
    try:
        datetime.strptime(v, '%Y-%m-%d')
        return True
    except ValueError:
        return False


def new_job_id(now, rand_hex):
    """fc-<local YYYYMMDDTHHMMSS>-<6 hex>: the video's file stem, the sidecar's, the inbox entry's id."""
    return 'fc-%s-%s' % (now.strftime('%Y%m%dT%H%M%S'), rand_hex[:6])


# ---------- body points -> per-frame series ----------

def _pt(lm, name, side, w, h):
    x, y, v = lm[POINTS[name][side]]
    return x * w, y * h, v


def joint_series(pose, pattern, fcfg):
    """Per sampled frame: the pattern's joint angle and the torso / upper-arm angles on the side the camera sees best,
    or None for a frame left out. -> (side, rows, excluded) where rows[i] = None | {t, ang, torso, upperArm, wrist,
    seg}, excluded = {'noBody', 'hidden', 'drift'} counts (each left-out frame counted once)."""
    w, h, frames = pose['width'], pose['height'], pose['frames']
    need = list(dict.fromkeys(pattern['joint'] + ['shoulder', 'hip']))
    def vis(lm, side):
        return min(lm[POINTS[n][side]][2] for n in need)
    seen = [f['lm'] for f in frames if f.get('lm')]
    side = 0
    if seen:
        side = max((0, 1), key=lambda s: sum(vis(lm, s) for lm in seen) / len(seen))
    a, b, c = pattern['joint']
    excluded = {'noBody': 0, 'hidden': 0, 'drift': 0}
    rows = []
    for f in frames:
        lm = f.get('lm')
        if not lm:
            excluded['noBody'] += 1; rows.append(None); continue
        if vis(lm, side) < fcfg['minVisibility']:
            excluded['hidden'] += 1; rows.append(None); continue
        P = {n: _pt(lm, n, side, w, h)[:2] for n in set(need) | {'elbow', 'wrist'}}
        rows.append({'t': f['t'], 'ang': _angle(P[a], P[b], P[c]),
                     'torso': math.degrees(math.atan2(P['shoulder'][0] - P['hip'][0], P['hip'][1] - P['shoulder'][1])),
                     'upperArm': _signed(P['hip'], P['shoulder'], P['elbow']),
                     'wrist': P['wrist'], 'shoulder': P['shoulder'],
                     'seg': {k: _dist(P[s], P[e]) for k, (s, e) in BODY_SEGMENTS.items()}})
    # drift: a frame whose shoulder is far from where the lifter's shoulder usually is is someone else, or a slip
    kept = [r for r in rows if r]
    if kept:
        mx, my = median([r['shoulder'][0] for r in kept]), median([r['shoulder'][1] for r in kept])
        lim = fcfg['maxDriftFrac'] * max(w, h)
        for i, r in enumerate(rows):
            if r and _dist(r['shoulder'], (mx, my)) > lim:
                rows[i] = None; excluded['drift'] += 1
    return ('left', 'right')[side], rows, excluded


def _angle(a, b, c):
    """The angle at b between b->a and b->c, degrees 0..180."""
    v1, v2 = (a[0] - b[0], a[1] - b[1]), (c[0] - b[0], c[1] - b[1])
    n = math.hypot(*v1) * math.hypot(*v2)
    if n == 0:
        return 0.0
    return math.degrees(math.acos(max(-1.0, min(1.0, (v1[0] * v2[0] + v1[1] * v2[1]) / n))))


def _signed(a, b, c):
    """The signed angle at b from b->a to b->c, degrees -180..180 (its swing is what is measured)."""
    v1, v2 = (a[0] - b[0], a[1] - b[1]), (c[0] - b[0], c[1] - b[1])
    return math.degrees(math.atan2(v1[0] * v2[1] - v1[1] * v2[0], v1[0] * v2[0] + v1[1] * v2[1]))


def _dist(p, q):
    return math.hypot(p[0] - q[0], p[1] - q[1])


def median(xs):
    """The median of a non-empty list (the middle value, or the mean of the two middle ones)."""
    s = sorted(xs); n = len(s)
    return s[n // 2] if n % 2 else (s[n // 2 - 1] + s[n // 2]) / 2


def _pct(xs, q):
    s = sorted(xs)
    if not s:
        return None
    k = (len(s) - 1) * q
    f = math.floor(k)
    return s[f] if f == k else s[f] + (s[min(f + 1, len(s) - 1)] - s[f]) * (k - f)


# ---------- the angle series -> reps ----------

def angle_series(times, values, max_gap_s, smooth_s):
    """Fill gaps no longer than max_gap_s by straight lines, then smooth each run of frames with a centred moving
    average over smooth_s. A longer gap stays None and splits the series (a rep across it is never counted)."""
    out = list(values)
    n, i = len(out), 0
    while i < n:
        if out[i] is None:
            j = i
            while j < n and out[j] is None:
                j += 1
            if 0 < i and j < n and times[j] - times[i - 1] <= max_gap_s + 1e-9:
                for k in range(i, j):
                    u = (times[k] - times[i - 1]) / (times[j] - times[i - 1])
                    out[k] = out[i - 1] + (out[j] - out[i - 1]) * u
            i = j
        else:
            i += 1
    if smooth_s <= 0 or n < 2:
        return out
    dt = median([times[k + 1] - times[k] for k in range(n - 1)]) or 1.0
    half = int(round(smooth_s / dt / 2))
    if half < 1:
        return out
    sm = list(out)
    for k in range(n):
        if out[k] is None:
            continue
        win = []
        for m in range(k - half, k + half + 1):
            if 0 <= m < n and out[m] is not None:
                # a window never reaches across a gap
                lo, hi = min(m, k), max(m, k)
                if all(out[q] is not None for q in range(lo, hi + 1)):
                    win.append(out[m])
        sm[k] = sum(win) / len(win)
    return sm


def _cross(times, p, lo, hi, thr, upward, last):
    """The time p crosses thr between frame indices lo..hi (linear between frames): the first (or `last`) crossing,
    upward or downward. None when it never does."""
    hit = None
    for k in range(lo, hi):
        a, b = p[k], p[k + 1]
        if a is None or b is None:
            continue
        if (upward and a < thr <= b) or (not upward and a > thr >= b):
            t = times[k] + (thr - a) / (b - a) * (times[k + 1] - times[k])
            if not last:
                return t
            hit = t
    return hit


def segment_reps(times, angles, fcfg, lift='close'):
    """Find every rep in a smoothed joint-angle series. -> (reps, partials, cut, span_deg): each rep {startIdx, peakIdx,
    endIdx, liftS, pauseS, lowerS, romDeg}. Progress p is 0 at the rest end of the movement and 1 at the lifted end
    (lift 'close': the joint bends as it lifts); a rep leaves the rest zone (p <= zoneFrac), reaches the top zone
    (p >= 1 - zoneFrac) and comes back. An excursion that turns back before the top zone but past partialMinFrac is a
    partial. Phase times are measured between bandFrac of the rep's own range from each end, so the still frames
    at either end never count as moving.
    `cut` counts reps that reached the top but whose start or end was not seen: a gap (frames left out for longer
    than maxGapS) or the video's edge fell inside the rep, or less than settleS of its rest before / after was in view,
    so its turning point may be hidden. A cut rep is counted, never measured or scored."""
    vals = [a for a in angles if a is not None]
    if len(vals) < 3:
        return [], 0, 0, 0.0
    lo_a, hi_a = _pct(vals, 0.05), _pct(vals, 0.95)
    span = hi_a - lo_a
    if span < fcfg['minRepRomDeg']:
        return [], 0, 0, span
    p = [None if a is None else ((hi_a - a) / span if lift == 'close' else (a - lo_a) / span) for a in angles]
    z, band, n = fcfg['zoneFrac'], fcfg['bandFrac'], len(p)
    # the state machine: None (not known: the start, or after a gap) | 'rest' | 'up' (left rest, not at the top yet) |
    # 'top' | 'topUnseen' (at the top, its start not seen); a gap resets it
    events, state, left_at, top_at, ex_max, partials, cut = [], None, None, None, 0.0, 0, 0
    last_rest = None
    for k in range(n):
        v = p[k]
        if v is None:
            if state in ('top', 'topUnseen'):
                cut += 1   # the rep reached the top and its end went out of view
            state = None; continue
        if state is None:
            if v <= z:
                state, last_rest = 'rest', k
            elif v >= 1 - z:
                state = 'topUnseen'
            continue
        if state == 'topUnseen':
            if v <= z:
                cut += 1; state, last_rest = 'rest', k
            continue
        if state == 'rest':
            if v <= z:
                last_rest = k
            else:
                state, left_at, ex_max = 'up', last_rest, v
                if v >= 1 - z:
                    state, top_at = 'top', k
        elif state == 'up':
            ex_max = max(ex_max, v)
            if v >= 1 - z:
                state, top_at = 'top', k
            elif v <= z:
                if ex_max >= fcfg['partialMinFrac']:
                    partials += 1
                state, last_rest = 'rest', k
        elif state == 'top':
            if v <= z:
                events.append((left_at, top_at, k))
                state, last_rest = 'rest', k
    if state in ('top', 'topUnseen'):
        cut += 1   # the video ended before the last rep came back down
    run_lo, run_hi = _runs(p)
    reps = []
    for i, (s0, t0, e0) in enumerate(events):
        # the rep's own extremes: its start = the lowest p in the rest stay before it, its peak = the highest p before it
        # comes back down, its end = the lowest p in the rest stay after it
        prev_end = events[i - 1][2] if i else 0
        nxt = events[i + 1][0] if i + 1 < len(events) else n - 1
        s_idx = min((k for k in range(prev_end, s0 + 1) if p[k] is not None and _run_ok(p, k, t0)), key=lambda k: (p[k], -k), default=s0)
        pk_idx = max((k for k in range(t0, e0 + 1) if p[k] is not None), key=lambda k: p[k])
        e_idx = min((k for k in range(e0, nxt + 1) if p[k] is not None and _run_ok(p, e0, k)), key=lambda k: (p[k], k), default=e0)
        if times[s_idx] - times[run_lo[s_idx]] < fcfg['settleS'] or times[run_hi[e_idx]] - times[e_idx] < fcfg['settleS']:
            cut += 1; continue   # its rest before or after was not in view long enough: the turning point may be hidden
        ps, pp, pe = p[s_idx], p[pk_idx], p[e_idx]
        r_up, r_dn = pp - ps, pp - pe
        if r_up <= 0 or r_dn <= 0:
            continue
        t_start = _cross(times, p, s_idx, pk_idx, ps + band * r_up, True, True)
        t_in = _cross(times, p, s_idx, pk_idx, pp - band * r_up, True, False)
        t_out = _cross(times, p, pk_idx, e_idx, pp - band * r_dn, False, True)
        t_end = _cross(times, p, pk_idx, e_idx, pe + band * r_dn, False, False)
        if None in (t_start, t_in, t_out, t_end):
            continue
        rom = abs(angles[pk_idx] - angles[s_idx])
        if rom < fcfg['minRepRomDeg']:
            partials += 1; continue
        reps.append({'startIdx': s_idx, 'peakIdx': pk_idx, 'endIdx': e_idx, 'liftS': t_in - t_start,
                     'pauseS': max(0.0, t_out - t_in), 'lowerS': t_end - t_out, 'romDeg': rom})
    return reps[:int(fcfg['maxReps'])], partials, cut, span


def _runs(p):
    """For each frame index, the first and the last index of the run of known frames it belongs to."""
    n = len(p)
    lo, hi = [0] * n, [0] * n
    k = 0
    while k < n:
        j = k
        while j + 1 < n and p[j + 1] is not None and p[k] is not None:
            j += 1
        for m in range(k, j + 1):
            lo[m], hi[m] = k, j
        k = j + 1
    return lo, hi


def _run_ok(p, a, b):
    return all(p[k] is not None for k in range(min(a, b), max(a, b) + 1))


# ---------- reps -> metrics, score, cue ----------

def rep_metrics(rows, reps, height_cm, fcfg):
    """Each rep's numbers: times (s), range (deg), torso and upper-arm swing (deg), and with a height the wrist's
    travel (cm) and mean lifting speed (m/s). -> (list, cm_ok): cm_ok False when there is no height or the frames do
    not show the body segments the scale is taken from (then no rep carries cm / mps)."""
    scale = _px_per_cm(rows, height_cm, fcfg) if height_cm else None
    out = []
    for n, r in enumerate(reps, 1):
        span = [x for x in rows[r['startIdx']:r['endIdx'] + 1] if x]
        m = {'n': n, 'liftS': round(r['liftS'], 2), 'pauseS': round(r['pauseS'], 2), 'lowerS': round(r['lowerS'], 2),
             'romDeg': round(r['romDeg']), 'torsoDeg': round(_swing([x['torso'] for x in span])),
             'upperArmDeg': round(_swing([x['upperArm'] for x in span]))}
        a, b = rows[r['startIdx']], rows[r['peakIdx']]
        if scale and a and b:
            cm = _dist(a['wrist'], b['wrist']) / scale
            m['cm'] = round(cm)
            m['mps'] = round(cm / 100 / r['liftS'], 2) if r['liftS'] > 0 else None
            if m['mps'] is None:
                del m['mps']
        out.append(m)
    return out, bool(scale)


def _swing(xs):
    return (max(xs) - min(xs)) if xs else 0.0


def _px_per_cm(rows, height_cm, fcfg):
    """Pixels per cm from the owner's height: the 90th percentile (foreshortening only shortens) of the summed body
    segments in FORM_CHECK.bodyRatios, over their share of height. None when no frame shows them."""
    ratios = fcfg['bodyRatios']
    sums = [sum(r['seg'][k] for k in ratios) for r in rows if r]
    if not sums:
        return None
    px = _pct(sums, 0.9)
    return px / (sum(ratios.values()) * height_cm) if px > 0 else None


def check_score(value, bound, kind):
    """0..1: a 'min' check scores value / bound (capped at 1); a 'max' check scores 1 up to the bound, then falls to 0
    at twice the bound."""
    if kind == 'min':
        return max(0.0, min(1.0, value / bound))
    return 1.0 if value <= bound else max(0.0, 1.0 - (value - bound) / bound)


def score_reps(metrics, pattern, weights):
    """Each rep gets `score` 0..100 (the weighted checks of its pattern) and `fails` (the check keys under their
    bound); -> the set's score (the mean, rounded) or None with no reps."""
    checks = pattern['checks']
    tot = sum(weights[c] for c in checks)
    for m in metrics:
        s = sum(weights[c] * check_score(m[CHECKS[c][0]], b, CHECKS[c][1]) for c, b in checks.items())
        m['score'] = int(round(100 * s / tot))
    return int(round(sum(m['score'] for m in metrics) / len(metrics))) if metrics else None


def pick_cue(metrics, pattern, cues, cue_below, held):
    """One line: the check with the lowest mean score over the reps, worded from FORM_CUES with the set's median
    and the bound; FORM_CUES.ok when every check scores cue_below or better. A held (rehab) exercise gets no cue:
    -> (None, None). -> (text, check key | 'ok')."""
    if held or not metrics:
        return None, None
    worst, worst_s = None, None
    for c, b in pattern['checks'].items():
        s = sum(check_score(m[CHECKS[c][0]], b, CHECKS[c][1]) for m in metrics) / len(metrics)
        if worst_s is None or s < worst_s - 1e-9:
            worst, worst_s = c, s
    if worst_s >= cue_below:
        return cues['ok'], 'ok'
    got = median([m[CHECKS[worst][0]] for m in metrics])
    fmt = (lambda v: ('%.1f' % v)) if CHECKS[worst][2] == 's' else (lambda v: '%d' % round(v))
    return cues[worst].replace('{got}', fmt(got)).replace('{want}', fmt(pattern['checks'][worst])), worst


def fade(metrics):
    """How the set held up, first rep to last: range change % and lifting-time change % (None under 2 reps)."""
    if len(metrics) < 2:
        return None
    a, b = metrics[0], metrics[-1]
    pct = lambda x, y: int(round(100 * (y - x) / x)) if x else 0
    return {'romPct': pct(a['romDeg'], b['romDeg']), 'liftPct': pct(a['liftS'], b['liftS'])}


# ---------- the whole analysis ----------

def unreadable(why, frames=None, pattern=None):
    return {'state': 'unreadable', 'why': why, **({'frames': frames} if frames else {}), **({'pattern': pattern} if pattern else {})}


def unavailable(why):
    return {'state': 'unavailable', 'why': 'form check unavailable: ' + why}


def analyse(pose, pattern_key, cfg, height_cm=None, held=False, detail=None):
    """One set video's body points -> its result (state done | unreadable). Never a score from too little.
    v205: `detail` (a dict, optional) receives what the replay is drawn from and the entry does not carry: the side and
    each measured rep's start and end time (s)."""
    fcfg, pattern = cfg['check'], cfg['patterns'][pattern_key]
    if not (isinstance(pose, dict) and isinstance(pose.get('frames'), list) and _num(pose.get('width')) and _num(pose.get('height'))):
        return unreadable('the pose engine returned no frames')
    total = len(pose['frames'])
    if total == 0:
        return unreadable('the video has no frames', pattern=pattern_key)
    side, rows, excluded = joint_series(pose, pattern, fcfg)
    used = sum(1 for r in rows if r)
    frames = {'total': total, 'used': used, **excluded}
    joint = pattern['joint'][1]
    if used < fcfg['minTrackedFrames'] or used / total < fcfg['minTrackedFrac']:
        why = 'only %d of %d frames showed the %s clearly (%d%%; needs %d%%)' % (
            used, total, joint, round(100 * used / total), round(100 * fcfg['minTrackedFrac']))
        if excluded['noBody'] > total / 2:
            why += ' - no body was found in most frames: keep the whole body in the picture'
        elif excluded['drift'] > excluded['hidden']:
            why += ' - someone else or something moving was tracked: film with no one passing in front'
        else:
            why += ' - film from the side with the %s in view' % joint
        return unreadable(why, frames, pattern_key)
    times = [f['t'] for f in pose['frames']]
    ang = angle_series(times, [r['ang'] if r else None for r in rows], fcfg['maxGapS'], fcfg['smoothS'])
    reps, partials, cut, span = segment_reps(times, ang, fcfg, pattern['lift'])
    if not reps:
        if span < fcfg['minRepRomDeg']:
            why = 'no reps found: the %s moved through %d degrees at most (a rep needs %d)' % (joint, round(span), round(fcfg['minRepRomDeg']))
        elif cut:
            why = 'no rep was fully in view (%d partly hidden): keep the %s visible for the whole set' % (cut, joint)
        else:
            why = 'no complete reps found (%d partial)' % partials
        return unreadable(why, frames, pattern_key)
    metrics, cm_ok = rep_metrics(rows, reps, height_cm, fcfg)
    for m in metrics:
        if 'upperArmMaxDeg' not in pattern['checks']:
            m.pop('upperArmDeg')
    score = score_reps(metrics, pattern, cfg['score'])
    cue, cue_key = pick_cue(metrics, pattern, cfg['cues'], fcfg['cueBelow'], held)
    if isinstance(detail, dict):
        detail.update(side=side, repTimes=[[round(times[r['startIdx']], 3), round(times[r['endIdx']], 3)] for r in reps])
    return {'state': 'done', 'pattern': pattern_key, 'side': side, 'frames': frames, 'held': bool(held),
            'reps': metrics, 'partials': partials, 'cut': cut, 'score': score, 'cue': cue, 'cueKey': cue_key,
            'fade': fade(metrics), 'cm': cm_ok}


# ---------- the one validator (the worker before sending; inbox.py on a form-check entry) ----------

def result_problems(r, cfg):
    """Everything wrong with a result (or an inbox entry's result fields). Empty = it may be sent."""
    if not isinstance(r, dict):
        return ['a result must be an object']
    p = []
    st = r.get('state')
    if st not in STATES[1:]:
        return ['state must be one of %s' % ', '.join(STATES[1:])]
    extra = set(r) - RESULT_KEYS - {'id', 'type', 'date', 'exercise', 'slot', 'at'}
    if extra:
        p.append('unknown field(s) %s' % ', '.join(sorted(extra)))
    if 'tookS' in r and not (_num(r['tookS']) and 0 <= r['tookS'] <= 86400):
        p.append('tookS must be seconds')
    if 'video' in r and not (isinstance(r['video'], str) and REPLAY_URL_RX.match(r['video'])
                             and ('id' not in r or r['video'] == replay_url(r['id'])) and st == 'done'):
        p.append('video must be form-replay/<its own id>.mp4, on a done result')
    if st != 'done':
        if not (isinstance(r.get('why'), str) and 5 <= len(r['why']) <= 240):
            p.append('why must say why (5-240 characters)')
        if any(k in r for k in ('reps', 'score', 'cue')):
            p.append('an %s result carries no reps, score or cue' % st)
        if 'frames' in r:
            p += _frames_problems(r['frames'])
        if 'pattern' in r and r['pattern'] not in cfg['patterns']:
            p.append('pattern is not a FORM_PATTERNS key')
        return p
    if r.get('pattern') not in cfg['patterns']:
        return p + ['pattern is not a FORM_PATTERNS key']
    pattern = cfg['patterns'][r['pattern']]
    if r.get('side') not in ('left', 'right'):
        p.append('side must be left or right')
    p += _frames_problems(r.get('frames'))
    if not isinstance(r.get('held'), bool):
        p.append('held must be true or false')
    if not isinstance(r.get('cm'), bool):
        p.append('cm must be true or false')
    reps = r.get('reps')
    if not (isinstance(reps, list) and 1 <= len(reps) <= cfg['check']['maxReps']):
        return p + ['reps must be a list of 1..%d reps' % cfg['check']['maxReps']]
    for i, m in enumerate(reps, 1):
        p += ['rep %d: %s' % (i, x) for x in _rep_problems(m, i, pattern, r.get('cm') is True)]
    if not (isinstance(r.get('score'), int) and not isinstance(r['score'], bool) and 0 <= r['score'] <= 100):
        p.append('score must be a whole number 0..100')
    for k in ('partials', 'cut'):
        if not (isinstance(r.get(k), int) and not isinstance(r[k], bool) and 0 <= r[k] <= 1000):
            p.append('%s must be a whole number >= 0' % k)
    if r.get('held') is True:
        if r.get('cue') is not None or r.get('cueKey') is not None:
            p.append('a held exercise gets no cue')
    else:
        if not (isinstance(r.get('cue'), str) and 5 <= len(r['cue']) <= 160):
            p.append('cue must be one line (5-160 characters)')
        if r.get('cueKey') not in set(pattern['checks']) | {'ok'}:
            p.append("cueKey must be one of the pattern's checks or ok")
    f = r.get('fade')
    if f is not None and not (isinstance(f, dict) and set(f) == {'romPct', 'liftPct'}
                              and all(isinstance(v, int) and not isinstance(v, bool) and -1000 <= v <= 10000 for v in f.values())):
        p.append('fade must be {romPct, liftPct} whole percents')
    return p


def _frames_problems(f):
    keys = ('total', 'used', 'noBody', 'hidden', 'drift')
    if not (isinstance(f, dict) and set(f) == set(keys) and all(isinstance(f[k], int) and not isinstance(f[k], bool) and f[k] >= 0 for k in keys)):
        return ['frames must be {%s} whole numbers' % ', '.join(keys)]
    if f['used'] + f['noBody'] + f['hidden'] + f['drift'] != f['total']:
        return ['frames: used + left out must equal total']
    return []


def _rep_problems(m, i, pattern, cm):
    if not isinstance(m, dict):
        return ['not an object']
    want = {'n', 'liftS', 'pauseS', 'lowerS', 'romDeg', 'torsoDeg', 'score'} | (
        {'upperArmDeg'} if 'upperArmMaxDeg' in pattern['checks'] else set())
    have = set(m) - {'cm', 'mps'}
    if have != want:
        return ['fields must be %s' % ', '.join(sorted(want))]
    p = []
    if m['n'] != i:
        p.append('n must be %d' % i)
    for k in ('liftS', 'pauseS', 'lowerS'):
        if not (_num(m[k]) and 0 <= m[k] <= 60):
            p.append('%s must be 0..60 s' % k)
    for k in ('romDeg', 'torsoDeg', 'upperArmDeg'):
        if k in m and not (isinstance(m[k], int) and not isinstance(m[k], bool) and 0 <= m[k] <= 360):
            p.append('%s must be whole degrees 0..360' % k)
    if not (isinstance(m['score'], int) and not isinstance(m['score'], bool) and 0 <= m['score'] <= 100):
        p.append('score must be 0..100')
    if not cm and ('cm' in m or 'mps' in m):
        p.append('cm / mps need a known height (cm: true)')
    if 'cm' in m and not (isinstance(m['cm'], int) and not isinstance(m['cm'], bool) and 0 <= m['cm'] <= 300):
        p.append('cm must be whole cm 0..300')
    if 'mps' in m and not (_num(m['mps']) and 0 <= m['mps'] <= 20):
        p.append('mps must be 0..20')
    return p


def entry_problems(e, cfg):
    """A `form-check` inbox entry: the job's fields + a valid result. (inbox.py's validator for the type.)"""
    p = []
    if not (isinstance(e.get('id'), str) and JOB_ID_RX.match(e['id'])):
        p.append('id must be fc-<YYYYMMDDTHHMMSS>-<6 hex>')
    if not (isinstance(e.get('exercise'), str) and EX_NAME_RX.match(e['exercise'])):
        p.append('exercise must be an exercise name')
    if e.get('slot') is not None and not (isinstance(e['slot'], str) and SLOT_RX.match(e['slot'])):
        p.append('slot must be a card slot like main2')
    if e.get('state') == 'pending':
        p.append('pending is the phone\'s own state, never sent')
    if 'video' in e and e.get('video') != replay_url(e.get('id')):
        p.append('video must be form-replay/<its own id>.mp4')
    return p + result_problems({k: v for k, v in e.items() if k not in ('id', 'type', 'date', 'exercise', 'slot', 'at')}, cfg)


# ---------- engine + retention ----------

JOB_DIR_REL = 'private/form-videos'   # uploads, their job files, body points (gitignored, never served)

# ---------- v205: the annotated replay ----------
# The worker draws the body points, the rep counter and the cue onto the uploaded video (form-pose.py render) as
# <job id>.replay.mp4 in the job folder; serve.py serves exactly that file, and nothing else in the folder, at
# GET /form-replay/<job id>.mp4 (range-aware, no-store). Retention deletes it with the job.
REPLAY_URL_RX = re.compile(r'^form-replay/(fc-\d{8}T\d{6}-[0-9a-f]{6})\.mp4$')
BONES = (('shoulder', 'elbow'), ('elbow', 'wrist'), ('shoulder', 'hip'), ('hip', 'knee'), ('knee', 'ankle'))


def replay_url(job_id):
    """The app-relative URL of a job's replay (the entry's `video`)."""
    return 'form-replay/%s.mp4' % job_id


def replay_file(job_dir, rel):
    """The replay file a form-replay/ URL names, or None when the URL is not exactly one job's replay."""
    m = REPLAY_URL_RX.match(rel or '')
    return os.path.join(job_dir, m.group(1) + '.replay.mp4') if m else None


def overlay_doc(result, detail, cfg):
    """What form-pose.py render draws, from a done result and analyse()'s detail: the side's landmark indices and
    bones, each measured rep's time span and score, the set's count and score, the cue (none on a held lift), and the
    pattern's label. Pure, so the drawing rules are tested without OpenCV."""
    side = 0 if detail['side'] == 'left' else 1
    pattern = cfg['patterns'][result['pattern']]
    pts = {n: POINTS[n][side] for n in POINTS}
    reps = [{'n': m['n'], 't0': t[0], 't1': t[1], 'score': m['score']} for m, t in zip(result['reps'], detail['repTimes'])]
    return {'v': 1, 'side': detail['side'], 'points': pts, 'bones': [[pts[a], pts[b]] for a, b in BONES],
            'joint': [pts[n] for n in pattern['joint']], 'reps': reps, 'total': len(reps), 'cut': result['cut'],
            'score': result['score'], 'cue': result['cue'] if not result['held'] else None, 'held': result['held'],
            'label': pattern['label']}


def rep_at(overlay, t):
    """The replay's panel at time t: (reps finished, the rep in progress or None, the last finished rep's score or
    None)."""
    done = [r for r in overlay['reps'] if r['t1'] <= t]
    now = next((r for r in overlay['reps'] if r['t0'] <= t < r['t1']), None)
    return len(done), (now['n'] if now else None), (done[-1]['score'] if done else None)


def job_video(job_dir, job_id):
    """The uploaded video of a job (<id>.mp4 / .m4v / .mov), or None."""
    for ext in VIDEO_EXTS:
        p = os.path.join(job_dir, job_id + ext)
        if os.path.isfile(p):
            return p
    return None


def list_jobs(job_dir):
    """Every readable job file in the folder, oldest first: {v, id, ex, date, slot, pattern, held, heightCm, at}."""
    out = []
    try:
        names = sorted(os.listdir(job_dir))
    except OSError:
        return out
    for n in names:
        if n.endswith('.job.json') and JOB_ID_RX.match(n[:-len('.job.json')]):
            j = load_job(os.path.join(job_dir, n))
            if j and j.get('id') == n[:-len('.job.json')]:
                out.append(j)
    return out


def prune_jobs(job_dir, now, keep_days):
    """Delete every file of a job uploaded more than keep_days ago (by its job file's `at`; a job file that cannot be
    read ages by its own mtime). -> the ids deleted."""
    gone = []
    try:
        names = os.listdir(job_dir)
    except OSError:
        return gone
    stems = {}
    for n in names:
        m = re.match(r'^(fc-\d{8}T\d{6}-[0-9a-f]{6})[.]', n)
        if m:
            stems.setdefault(m.group(1), []).append(n)
    for jid, files in stems.items():
        jp = os.path.join(job_dir, jid + '.job.json')
        j = load_job(jp)
        at = food_common.parse_iso(j.get('at')) if j else None
        if at is None:
            try:
                at = datetime.fromtimestamp(os.path.getmtime(os.path.join(job_dir, files[0])), now.tzinfo)
            except OSError:
                continue
        if expired(at, now, keep_days):
            for n in files:
                try:
                    os.unlink(os.path.join(job_dir, n))
                except OSError:
                    pass
            gone.append(jid)
    return sorted(gone)


def model_ok(app_dir):
    """-> (model path, None) when the pose model on disk equals its pin, else (None, why)."""
    import hashlib
    pin = model_pin(app_dir)
    if not (isinstance(pin, dict) and isinstance(pin.get('file'), str) and isinstance(pin.get('sha256'), str)):
        return None, 'the pose model pin (tools/form-model-pin.json) cannot be read'
    path = os.path.join(app_dir, *pin['file'].split('/'))
    try:
        h = hashlib.sha256()
        with open(path, 'rb') as f:
            for chunk in iter(lambda: f.read(1 << 20), b''):
                h.update(chunk)
    except OSError:
        return None, 'the pose model is not on the PC (run python tools/form-model-fetch.py)'
    if h.hexdigest() != pin['sha256']:
        return None, 'the pose model does not match its pin (run python tools/form-model-fetch.py)'
    return path, None


def engine_python(app_dir, override=None):
    """The dedicated Python that has MediaPipe (.venv-form inside the app dir, gitignored), or the owner's override
    (private/server.json "form": {"python": path})."""
    if override:
        return override if os.path.isabs(override) else os.path.join(app_dir, override)
    sub = ('Scripts', 'python.exe') if os.name == 'nt' else ('bin', 'python')
    return os.path.join(app_dir, '.venv-form', *sub)


def model_pin(app_dir):
    """tools/form-model-pin.json: the pose model's official URL, SHA-256, size and the gitignored path it lives at."""
    return food_common.read_json(os.path.join(app_dir, 'tools', 'form-model-pin.json'), retries=0)


def expired(job_at, now, keep_days):
    """True when a job uploaded at job_at (aware datetime) is older than keep_days at now."""
    return (now - job_at).total_seconds() > keep_days * 86400


def load_job(path):
    j = food_common.read_json(path, retries=0)
    return j if isinstance(j, dict) else None


def write_json(path, data):
    return food_common.atomic_write(path, data, prefix='.form-')
