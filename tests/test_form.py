"""v204: the video form check's pure rules (form_common), on SYNTHETIC body-point sequences only.

A fake side-view lifter is built point by point from a known elbow-angle curve (and, where a test needs it, a known
torso lean), so every expected number is computed, not eyeballed. No test imports MediaPipe or opens a video; the
engine itself is checked by tools/form-selftest.py inside .venv-form (test_form_worker.py runs it when present)."""
import copy
import json
import math
import random

import pytest

from conftest import REPO

import form_common as fc

CFG = fc.load_form_cfg(str(REPO / 'app' / 'config.js'))
W, H, FPS = 720, 1280, 30.0
UA, FA, TRUNK = 220.0, 200.0, 330.0   # px: upper arm, forearm, shoulder->hip


def body(theta, torso=0.0, dx=0.0, vis=0.9, side=1):
    """33 points [x, y, visibility] (normalised) of a lifter seen from the side: hip fixed, torso leaning `torso`
    degrees, upper arm hanging along the torso, the elbow at `theta` degrees. side 1 = the right side is near."""
    hx, hy = 360.0 + dx, 900.0
    tr = math.radians(torso)
    sx, sy = hx + TRUNK * math.sin(tr), hy - TRUNK * math.cos(tr)
    ex, ey = sx - UA * math.sin(tr), sy + UA * math.cos(tr)          # the upper arm hangs along the torso line
    up = (sx - ex) / UA, (sy - ey) / UA                                  # elbow -> shoulder, unit
    a = math.radians(theta)                                              # rotate it by theta (forward)
    d = (up[0] * math.cos(a) - up[1] * math.sin(a), up[0] * math.sin(a) + up[1] * math.cos(a))
    wx, wy = ex + FA * d[0], ey + FA * d[1]
    lm = [[0.5, 0.1, 0.2] for _ in range(33)]
    near = {'shoulder': (sx, sy), 'elbow': (ex, ey), 'wrist': (wx, wy), 'hip': (hx, hy), 'knee': (hx + 150, hy + 10), 'ankle': (hx + 140, hy + 300)}
    for name, (x, y) in near.items():
        i_near, i_far = fc.POINTS[name][side], fc.POINTS[name][1 - side]
        lm[i_near] = [x / W, y / H, vis]
        lm[i_far] = [x / W, y / H, 0.3]
    return lm


def pose(thetas, **kw):
    frames = [{'t': round(i / FPS, 4), 'lm': body(a, **kw) if a is not None else None} for i, a in enumerate(thetas)]
    return {'v': 1, 'fps': FPS, 'width': W, 'height': H, 'frames': frames}


REST, TOP = 165.0, 45.0


def linear_set(reps=5, rest_s=0.6, up_s=1.0, hold_s=0.3, down_s=2.0, rest=REST, top=TOP, tail_s=0.8):
    """Elbow angle per frame: rest, then per rep a straight-line lift, a hold at the top, a straight-line lowering."""
    out, t, dt = [], 0.0, 1 / FPS
    def seg(dur, f):
        n = int(round(dur * FPS))
        for k in range(n):
            out.append(f(k / n))
    seg(rest_s, lambda u: rest)
    for _ in range(reps):
        seg(up_s, lambda u: rest + (top - rest) * u)
        seg(hold_s, lambda u: top)
        seg(down_s, lambda u: top + (rest - top) * u)
        seg(rest_s, lambda u: rest)
    seg(tail_s, lambda u: rest)
    return out


def run(thetas, pattern='curl', height=None, held=False, cfg=CFG, **kw):
    r = fc.analyse(pose(thetas, **kw), pattern, cfg, height, held)
    assert fc.result_problems(r, cfg) == [], fc.result_problems(r, cfg)
    return r


# ---------- reps and their times ----------

def test_five_linear_reps_with_known_up_hold_down_times():
    r = run(linear_set())
    assert r['state'] == 'done' and len(r['reps']) == 5 and r['partials'] == 0
    b = CFG['check']['bandFrac']   # each phase is timed between bandFrac of the range from either end
    want = {'liftS': (1 - 2 * b) * 1.0, 'pauseS': 0.3 + b * 1.0 + b * 2.0, 'lowerS': (1 - 2 * b) * 2.0}
    for m in r['reps']:
        for k, v in want.items():
            assert m[k] == pytest.approx(v, abs=0.08), (k, m)
        assert m['romDeg'] == pytest.approx(REST - TOP, abs=3)
        assert m['torsoDeg'] == 0 and m['upperArmDeg'] == 0


def test_five_sine_wave_reps_are_counted():
    wave = [105 + 60 * math.cos(2 * math.pi * (i / FPS) / 3.0) for i in range(int(15 * FPS))]   # 3 s per rep
    th = [165.0] * 15 + wave + [165.0] * 15   # half a second still before and after
    r = run(th)
    assert r['state'] == 'done' and len(r['reps']) == 5
    for m in r['reps']:   # a symmetric wave: lifting and lowering take the same time
        assert m['liftS'] == pytest.approx(m['lowerS'], abs=0.1) and m['romDeg'] == pytest.approx(120, abs=4)


def test_noise_does_not_add_or_lose_reps():
    rnd = random.Random(7)
    th = [a + rnd.gauss(0, 3) for a in linear_set()]
    r = run(th)
    assert len(r['reps']) == 5 and r['partials'] == 0
    for m in r['reps']:
        assert m['lowerS'] == pytest.approx(1.8, abs=0.2) and m['liftS'] == pytest.approx(0.9, abs=0.2)


def test_a_flat_series_has_no_reps_and_is_unreadable_with_the_reason():
    r = run([REST + (i % 3) for i in range(300)])
    assert r['state'] == 'unreadable' and 'no reps found' in r['why'] and 'elbow' in r['why']
    assert 'score' not in r and 'reps' not in r


def test_a_half_rep_is_a_partial_not_a_rep():
    th = linear_set(reps=3) + linear_set(reps=1, top=REST - 0.6 * (REST - TOP), rest_s=0.5)
    r = run(th)
    assert len(r['reps']) == 3 and r['partials'] == 1


def test_a_rep_whose_start_is_hidden_is_counted_as_cut_never_measured():
    th = linear_set(reps=3)
    p = pose(th)
    # hide 0.53 s (longer than maxGapS) from the end of the rest into the third lift: its start is not seen
    n_rest, n_up, n_hold, n_down = 18, 30, 9, 60
    third = n_rest + 2 * (n_up + n_hold + n_down + n_rest)
    for i in range(third - 5, third + 11):
        p['frames'][i]['lm'] = None
    r = fc.analyse(p, 'curl', CFG)
    assert r['state'] == 'done' and len(r['reps']) == 2 and r['cut'] == 1, (len(r['reps']), r['cut'])
    assert all(m['romDeg'] == pytest.approx(REST - TOP, abs=3) for m in r['reps']), 'no rep measured from mid-lift'


def test_a_video_that_ends_at_the_top_counts_the_last_rep_as_cut():
    th = linear_set(reps=3, tail_s=0)
    th = th[:len(th) - 18 - 60]   # stop in the hold of the third rep
    r = run(th)
    assert len(r['reps']) == 2 and r['cut'] == 1


def test_a_video_with_no_rep_fully_in_view_is_unreadable():
    th = [165.0 - 120.0 * (i / 30) for i in range(31)] + [45.0] * 20 + [45.0 + 120.0 * (i / 60) for i in range(61)]
    r = run(th)   # starts mid-way, no rest seen before the only rep
    assert r['state'] == 'unreadable' and 'fully in view' in r['why']


# ---------- frames left out ----------

def test_low_visibility_frames_are_left_out_and_counted():
    th = linear_set()
    p = pose(th)
    hidden = list(range(40, len(th), 9))
    for i in hidden:
        for name in ('elbow',):
            p['frames'][i]['lm'][fc.POINTS[name][1]][2] = 0.1
    r = fc.analyse(p, 'curl', CFG)
    assert r['state'] == 'done' and len(r['reps']) == 5
    assert r['frames']['hidden'] == len(hidden) and r['frames']['used'] == len(th) - len(hidden)
    assert fc.result_problems(r, CFG) == []


def test_too_few_tracked_frames_is_unreadable_never_a_score():
    th = linear_set()
    p = pose(th)
    for i, f in enumerate(p['frames']):
        if i % 2:
            f['lm'] = None
    r = fc.analyse(p, 'curl', CFG)
    assert r['state'] == 'unreadable' and r['frames']['noBody'] == len(th) // 2
    assert 'frames showed the elbow' in r['why'] and 'score' not in r and fc.result_problems(r, CFG) == []


def test_someone_else_in_the_frame_is_left_out_as_drift():
    th = linear_set()
    p = pose(th)
    other = pose([90.0] * 30, dx=-300.0)['frames']
    for k, i in enumerate(range(100, 130)):
        p['frames'][i]['lm'] = other[k]['lm']   # another body, far from where the lifter stands
    r = fc.analyse(p, 'curl', CFG)
    assert r['frames']['drift'] == 30 and r['state'] == 'done' and fc.result_problems(r, CFG) == []


def test_the_side_the_camera_sees_best_is_used():
    r = run(linear_set(), side=0)
    assert r['side'] == 'left' and len(r['reps']) == 5
    assert run(linear_set())['side'] == 'right'


# ---------- torso, height, score, cue ----------

def test_torso_swing_is_measured_per_rep():
    th = linear_set(reps=2)
    rows = []
    # lean 0 at rest, 16 degrees at the top: the torso moves with the weight
    p = {'v': 1, 'fps': FPS, 'width': W, 'height': H,
         'frames': [{'t': i / FPS, 'lm': body(a, torso=16 * (REST - a) / (REST - TOP))} for i, a in enumerate(th)]}
    r = fc.analyse(p, 'curl', CFG)
    assert [m['torsoDeg'] for m in r['reps']] == [16, 16]
    assert r['cueKey'] == 'torsoMaxDeg' and r['cue'] == 'Keep your body still: your torso moved 16°, keep it under 12°'


def test_no_height_means_no_centimetres():
    r = run(linear_set())
    assert r['cm'] is False and all('cm' not in m and 'mps' not in m for m in r['reps'])


def test_with_a_height_the_wrist_travel_is_in_cm():
    h = 168
    r = run(linear_set(), height=h)
    ratios = CFG['check']['bodyRatios']
    px_per_cm = (TRUNK + UA + FA) / (sum(ratios.values()) * h)
    chord = 2 * FA * math.sin(math.radians(REST - TOP) / 2)   # the wrist's straight-line travel, rest -> top
    assert r['cm'] is True
    for m in r['reps']:
        assert m['cm'] == pytest.approx(chord / px_per_cm, abs=2)
        assert m['mps'] == pytest.approx(m['cm'] / 100 / m['liftS'], abs=0.02)


def test_a_fast_lowering_gets_the_lower_slower_cue_from_config():
    r = run(linear_set(down_s=0.6))
    assert r['cueKey'] == 'eccMinS'
    got = sorted(m['lowerS'] for m in r['reps'])[2]
    assert r['cue'] == CFG['cues']['eccMinS'].replace('{got}', '%.1f' % got).replace('{want}', '1.5')
    assert r['score'] < run(linear_set())['score']


def test_good_reps_get_the_ok_line():
    r = run(linear_set())
    assert r['cueKey'] == 'ok' and r['cue'] == CFG['cues']['ok'] and r['score'] == 100


def test_a_held_exercise_shows_the_numbers_and_no_cue():
    r = run(linear_set(down_s=0.6), held=True)
    assert r['held'] is True and r['cue'] is None and r['cueKey'] is None and len(r['reps']) == 5 and r['score'] is not None


def test_the_score_follows_the_config_weights():
    cfg = copy.deepcopy(CFG)
    cfg['score'] = {k: 0 for k in cfg['score']}
    cfg['score']['eccMinS'] = 1
    r = fc.analyse(pose(linear_set(down_s=0.75)), 'curl', cfg)
    lower = [m['lowerS'] for m in r['reps']]
    assert [m['score'] for m in r['reps']] == [int(round(100 * min(1, x / 1.5))) for x in lower]


def test_the_row_pattern_has_no_upper_arm_number():
    r = run(linear_set(top=75), pattern='row')
    assert r['state'] == 'done' and all('upperArmDeg' not in m for m in r['reps'])


def test_fade_compares_the_first_rep_with_the_last():
    th = linear_set(reps=1) + linear_set(reps=1, up_s=1.5, top=65, rest_s=0.3)
    r = run(th)
    assert len(r['reps']) == 2
    a, b = r['reps']
    assert r['fade'] == {'romPct': int(round(100 * (b['romDeg'] - a['romDeg']) / a['romDeg'])),
                         'liftPct': int(round(100 * (b['liftS'] - a['liftS']) / a['liftS']))}
    assert r['fade']['romPct'] < 0 and r['fade']['liftPct'] > 0


# ---------- the validator ----------

def good():
    return run(linear_set(), height=168)


@pytest.mark.parametrize('mutate,why', [
    (lambda r: r['reps'][0].__setitem__('lowerS', float('nan')), 'lowerS'),
    (lambda r: r['reps'][0].__setitem__('romDeg', 400), 'romDeg'),
    (lambda r: r.__setitem__('score', 101), 'score'),
    (lambda r: r.__setitem__('score', True), 'score'),
    (lambda r: r.__setitem__('cue', None), 'cue'),
    (lambda r: r.__setitem__('extra', 1), 'unknown field'),
    (lambda r: r['frames'].__setitem__('used', 1), 'frames'),
    (lambda r: r['reps'][1].__setitem__('n', 5), 'n must be 2'),
    (lambda r: r.__setitem__('cm', False), 'cm / mps'),
    (lambda r: r.__setitem__('pattern', 'squat'), 'pattern'),
    (lambda r: r.__setitem__('reps', []), 'reps'),
    (lambda r: r.__setitem__('fade', {'romPct': 1.5, 'liftPct': 0}), 'fade'),
    (lambda r: r.__setitem__('held', True), 'held exercise gets no cue'),
])
def test_the_validator_refuses_a_bad_result(mutate, why):
    r = good()
    assert fc.result_problems(r, CFG) == []
    mutate(r)
    probs = fc.result_problems(r, CFG)
    assert probs and any(why in x for x in probs), probs


def test_an_unreadable_result_may_carry_no_score():
    assert fc.result_problems({'state': 'unreadable', 'why': 'no reps found', 'score': 50}, CFG)
    assert fc.result_problems({'state': 'unavailable', 'why': 'form check unavailable: x'}, CFG) == []
    assert fc.result_problems({'state': 'unavailable'}, CFG)
    assert fc.result_problems({'state': 'pending'}, CFG), 'pending is never sent'


def test_the_inbox_entry_needs_its_id_and_exercise():
    r = good()
    e = dict(r, id='fc-20261229T150501-a1b2c3', type='form-check', date='2026-12-29', exercise='EZ Bar Curl', slot='main2')
    assert fc.entry_problems(e, CFG) == []
    assert fc.entry_problems(dict(e, id='x-1'), CFG)
    assert fc.entry_problems(dict(e, exercise='<b>'), CFG)
    assert fc.entry_problems(dict(e, slot='Main 2'), CFG)


def test_the_result_is_plain_json():
    r = good()
    assert json.loads(json.dumps(r, allow_nan=False)) == r


# ---------- config and jobs ----------

@pytest.mark.parametrize('path,value', [
    (('FORM_CHECK', 'minVisibility'), 2), (('FORM_CHECK', 'keepDays'), 0.5), (('FORM_CHECK', 'limits'), ''),
    (('FORM_CHECK', 'heightCmRange'), [200, 100]), (('FORM_CHECK', 'bodyRatios'), {'leg': 0.5}),
    (('FORM_PATTERNS', 'curl', 'joint'), ['shoulder', 'elbow', 'nose']), (('FORM_PATTERNS', 'curl', 'lift'), 'up'),
    (('FORM_PATTERNS', 'curl', 'checks'), {'speedMin': 1}), (('FORM_PATTERNS', 'curl', 'checks', 'eccMinS'), -1),
    (('FORM_SCORE', 'eccMinS'), -1), (('FORM_CUES', 'eccMinS'), 'Lower slower'), (('FORM_CUES', 'ok'), None)])
def test_a_bad_config_value_is_a_config_error(path, value):
    shared = fc.food_common.load_shared(str(REPO / 'app' / 'config.js'))
    node = shared
    for k in path[:-1]:
        node = node[k]
    node[path[-1]] = value
    with pytest.raises(fc.FormConfigError):
        fc.check_form_cfg(shared)


def test_a_missing_config_block_is_a_config_error(tmp_path):
    (tmp_path / 'config.js').write_text('const SHARED=/*SHARED-BEGIN*/{}/*SHARED-END*/;', encoding='utf-8')
    with pytest.raises(fc.FormConfigError):
        fc.load_form_cfg(str(tmp_path / 'config.js'))


def test_job_fields():
    ok = {'ex': 'EZ Bar Curl', 'date': '2026-12-29', 'slot': 'main2', 'pattern': 'curl', 'held': False, 'heightCm': 168}
    assert fc.job_problems(ok, CFG) == []
    assert fc.job_problems(dict(ok, slot=None, heightCm=None), CFG) == []
    for bad in ({'ex': 'x'}, {'ex': 'a"b'}, {'date': '2026-02-30'}, {'slot': 'main'}, {'pattern': 'squat'},
                {'held': 'no'}, {'heightCm': 20}):
        assert fc.job_problems(dict(ok, **bad), CFG), bad
    from datetime import datetime
    jid = fc.new_job_id(datetime(2026, 12, 29, 15, 5, 1), 'a1b2c3d4')
    assert jid == 'fc-20261229T150501-a1b2c3' and fc.JOB_ID_RX.match(jid)


# ---------- v205: the replay's overlay, and the replay name rule ----------

def test_the_overlay_is_drawn_from_the_measured_reps():
    detail = {}
    r = fc.analyse(pose(linear_set(reps=3)), 'curl', CFG, None, False, detail=detail)
    assert r['state'] == 'done' and detail['side'] == r['side'] == 'right' and len(detail['repTimes']) == 3
    # linear_set: 0.6 s rest, then 1.0 up + 0.3 hold + 2.0 down per rep; a rep spans its own rest-to-rest stay
    assert all(t0 < t1 for t0, t1 in detail['repTimes'])
    assert detail['repTimes'][0][1] <= detail['repTimes'][1][0] + 1e-9, 'reps do not overlap'
    ov = fc.overlay_doc(r, detail, CFG)
    assert ov['total'] == 3 and ov['cue'] == r['cue'] and ov['label'] == 'curl' and ov['held'] is False
    assert ov['joint'] == [12, 14, 16] and [12, 14] in ov['bones'] and [24, 26] in ov['bones'], 'the right side (near)'
    assert json.loads(json.dumps(ov)) == ov
    t0, t1 = ov['reps'][1]['t0'], ov['reps'][1]['t1']
    assert fc.rep_at(ov, 0.0) == (0, None, None)
    assert fc.rep_at(ov, (t0 + t1) / 2) == (1, 2, ov['reps'][0]['score'])
    assert fc.rep_at(ov, 1e9) == (3, None, ov['reps'][2]['score'])


def test_a_held_lifts_overlay_has_no_cue():
    detail = {}
    r = fc.analyse(pose(linear_set(reps=2)), 'curl', CFG, None, True, detail=detail)
    ov = fc.overlay_doc(r, detail, CFG)
    assert ov['cue'] is None and ov['held'] is True


def test_an_unreadable_result_leaves_the_detail_empty():
    detail = {}
    fc.analyse(pose([REST] * 90), 'curl', CFG, detail=detail)
    assert detail == {}


ID = 'fc-20261229T150501-a1b2c3'


@pytest.mark.parametrize('video,ok', [
    ('form-replay/%s.mp4' % ID, True),
    ('form-replay/fc-20261229T150501-ffffff.mp4', False),   # another job's replay
    ('videos/%s.mp4' % ID, False),
    ('form-replay/%s.replay.mp4' % ID, False),
    ('form-replay/../private/form-videos/%s.mp4' % ID, False),
])
def test_an_entry_names_only_its_own_replay(video, ok):
    e = {'id': ID, 'type': 'form-check', 'date': '2026-12-29', 'exercise': 'EZ Bar Curl', **run(linear_set()), 'video': video}
    assert (fc.entry_problems(e, CFG) == []) is ok, fc.entry_problems(e, CFG)


def test_an_unreadable_result_carries_no_replay():
    e = {'id': ID, 'type': 'form-check', 'date': '2026-12-29', 'exercise': 'EZ Bar Curl', 'state': 'unreadable',
         'why': 'no reps found', 'video': 'form-replay/%s.mp4' % ID}
    assert any('video' in p for p in fc.entry_problems(e, CFG))


def test_the_replay_url_names_one_file_in_the_job_folder(tmp_path):
    assert fc.replay_url(ID) == 'form-replay/%s.mp4' % ID
    assert fc.replay_file(str(tmp_path), fc.replay_url(ID)) == str(tmp_path / (ID + '.replay.mp4'))
    for bad in ('form-replay/x.mp4', 'form-replay/%s.mov' % ID, 'form-replay/%s.mp4/x' % ID, '', None):
        assert fc.replay_file(str(tmp_path), bad) is None
