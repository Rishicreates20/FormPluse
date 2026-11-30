"""Unit tests for kinematics, the rep FSM, the fault engine and set metrics.

They use synthetic skeletons, so no camera or model is needed.
"""
import math
import os
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fitspot.exercises import (  # noqa: E402
    ASCENDING, BOTTOM, CRITICAL, DESCENDING, IDLE, UP, WARNING,
    BicepCurl, Exercise, Fault, PushUp, RepCounter, ShoulderPress, Squat)
from fitspot.geometry import OneEuroFilter, angle_from_vertical, joint_angle  # noqa: E402
from fitspot.pose import SIDES, Pose  # noqa: E402
from fitspot.voice import VoiceCoach  # noqa: E402

DT = 1000 / 30  # ms per frame at 30 FPS


# --- kinematics ---------------------------------------------------------------

def test_joint_angle_2d_and_3d():
    assert joint_angle((0, 0), (1, 0), (2, 0)) == pytest.approx(180)
    assert joint_angle((0, 1), (0, 0), (1, 0)) == pytest.approx(90)
    assert joint_angle((0, 1, 0), (0, 0, 0), (0, 0, 1)) == pytest.approx(90)
    assert math.isnan(joint_angle((0, 0), (0, 0), (1, 0)))


def test_angle_from_vertical():
    assert angle_from_vertical((0, 0), (0, 10)) == pytest.approx(0)
    assert angle_from_vertical((10, 10), (0, 10)) == pytest.approx(90)


def test_one_euro_filters_jitter_but_follows_fast_motion():
    rng = np.random.default_rng(0)
    f = OneEuroFilter(min_cutoff=1.0, beta=0.05)
    noisy = 100 + rng.normal(0, 3, 200)
    out = np.array([f(x, i / 30) for i, x in enumerate(noisy)])
    assert out[50:].std() < noisy[50:].std() / 2
    # A fast 100-unit move should be mostly tracked within a few frames.
    g = OneEuroFilter(min_cutoff=1.0, beta=0.05)
    vals = [g(0.0, i / 30) for i in range(10)] + [g(100.0, (10 + i) / 30) for i in range(5)]
    assert vals[-1] > 80


# --- rep FSM ------------------------------------------------------------------

def squat_counter():
    return RepCounter(up=160, descend=150, bottom=95, ascend=120, partial_max=125)


def feed(counter, angles, t0=0.0):
    events = []
    for i, a in enumerate(angles):
        e = counter.update(a, t0 + i * DT)
        if e:
            events.append(e)
    return events


def cycle(top, bottom, step=5):
    return list(range(top, bottom, -step)) + list(range(bottom, top + step, step))


def test_fsm_valid_partial_and_aborted_reps():
    c = squat_counter()
    events = feed(c, cycle(170, 85) + cycle(170, 110) + cycle(170, 140))
    assert c.reps == 1 and c.partials == 1
    assert events == ["started", "rep", "started", "partial", "started", "aborted"]
    rec = c.records[0]
    assert rec.valid and rec.extreme_angle <= 95 and rec.rom_deg >= 80 and rec.duration_s > 0


def test_fsm_state_path():
    c = squat_counter()
    seen = []
    for a in cycle(170, 85):
        c.update(a)
        if not seen or seen[-1] != c.state:
            seen.append(c.state)
    assert seen == [UP, DESCENDING, BOTTOM, ASCENDING, UP]


def test_fsm_needs_start_position_and_visibility():
    c = squat_counter()
    feed(c, list(range(120, 80, -5)) + list(range(80, 175, 5)))  # started mid-rep
    assert c.reps == 0
    c2 = squat_counter()
    for a in [170] * 5:
        c2.update(a, visible_for_start=False)
    assert c2.state == IDLE


def test_fsm_ignores_jitter_near_top():
    c = squat_counter()
    feed(c, [170, 155, 165, 152, 170] * 5)
    assert c.reps == 0 and c.partials == 0


def test_fsm_increasing_movement():
    c = RepCounter(up=95, descend=110, bottom=165, ascend=140, partial_max=140, decreasing=False)
    up_down = list(range(80, 176, 5)) + list(range(175, 79, -5))
    short = list(range(80, 156, 5)) + list(range(155, 79, -5))
    feed(c, up_down + short)
    assert c.reps == 1 and c.partials == 1


# --- synthetic skeletons ------------------------------------------------------

def make_pose(joints: dict, side="left", extra=None) -> Pose:
    pts = np.zeros((33, 2), np.float32)
    vis = np.zeros(33, np.float32)
    for name, xy in joints.items():
        pts[SIDES[side][name]] = xy
        vis[SIDES[side][name]] = 0.99
    for idx, xy in (extra or {}).items():
        pts[idx] = xy
        vis[idx] = 0.99
    return Pose(pts, vis)


def rotate(u, deg):
    t = math.radians(deg)
    return np.array([u[0] * math.cos(t) - u[1] * math.sin(t), u[0] * math.sin(t) + u[1] * math.cos(t)])


def arm_pose(elbow_deg, shoulder=(300.0, 200.0), elbow_off=(0.0, 120.0), hip=(300.0, 450.0)):
    shoulder, hip = np.array(shoulder), np.array(hip)
    elbow = shoulder + elbow_off
    u = (elbow - shoulder) / np.linalg.norm(elbow - shoulder)
    wrist = elbow + 110 * rotate(u, -(180 - elbow_deg))
    return make_pose(dict(shoulder=shoulder, elbow=elbow, wrist=wrist, hip=hip))


def run(ex, poses):
    return [ex.update(p, i * DT) for i, p in enumerate(poses)]


def test_curl_counts_clean_reps_and_flags_elbow_drift():
    ex = BicepCurl()
    run(ex, [arm_pose(a) for a in cycle(175, 35, 5)] * 3)
    assert ex.reps == 3 and ex.good_reps == 3

    ex = BicepCurl()
    res = run(ex, [arm_pose(a, elbow_off=(90.0, 85.0)) for a in cycle(175, 35, 5)])
    assert ex.reps == 1 and ex.good_reps == 0
    assert any(f.code == "ELBOW_DRIFT" and f.severity == CRITICAL for r in res for f in r.faults)
    assert ex.summary()["fault_breakdown"] == {"ELBOW_DRIFT": 1}


def test_curl_partial_is_incomplete_contraction():
    ex = BicepCurl()
    run(ex, [arm_pose(a) for a in cycle(175, 70, 5)])
    assert ex.reps == 0 and ex.partials == 1
    assert ex.events[0]["fault_code"] == "INCOMPLETE_CONTRACTION"


def squat_pose(knee_deg, lean_deg=10):
    ankle = np.array([300.0, 600.0])
    knee = ankle + [40.0, -150.0]
    v = (ankle - knee) / np.linalg.norm(ankle - knee)
    hip = knee + 160 * rotate(v, knee_deg)
    lt = math.radians(lean_deg)
    shoulder = hip + 200 * np.array([math.sin(lt), -math.cos(lt)])
    return make_pose(dict(ankle=ankle, knee=knee, hip=hip, shoulder=shoulder,
                          foot=ankle + [60.0, 5.0]))


def test_squat_counts_partial_and_forward_lean():
    ex = Squat()
    run(ex, [squat_pose(a) for a in cycle(178, 85, 4)])
    assert ex.reps == 1 and ex.good_reps == 1
    run(ex, [squat_pose(a) for a in cycle(178, 110, 4)])
    assert ex.partials == 1
    run(ex, [squat_pose(a, lean_deg=65) for a in cycle(178, 85, 4)])
    s = ex.summary()
    assert s["valid_reps"] == 2 and s["good_form_reps"] == 1
    assert s["fault_breakdown"] == {"SHALLOW_DEPTH": 1, "FORWARD_LEAN": 1}
    assert s["form_score"] == pytest.approx((100 + 25 + 50) / 3, abs=0.01)
    assert s["avg_rom_deg"] > 80 and s["time_under_tension_sec"] > 0


def frontal_squat_pose(knee_deg, cave):
    """Front view: both legs. cave = 0 aligned knees, 0.5 knees at half ankle width."""
    L, R = SIDES["left"], SIDES["right"]
    p = squat_pose(knee_deg, lean_deg=5)  # left side profile drives the angle
    ankle_w, ankle_y = 160.0, 600.0
    cx = 300.0
    knee_w = ankle_w * (1 - cave)
    for side, sign in ((L, 1), (R, -1)):
        p.points[side["ankle"]] = (cx + sign * ankle_w / 2, ankle_y)
        p.points[side["knee"]] = (cx + sign * knee_w / 2, ankle_y - 150)
        p.points[side["shoulder"]] = (cx + sign * 90, p.points[L["hip"]][1] - 200)
        for k in ("ankle", "knee", "shoulder"):
            p.visibility[side[k]] = 0.99
    return p


def test_squat_knee_valgus_front_view():
    ex = Squat(side="left", use_3d=False)
    # Angle comes from the profile hip-knee-ankle of squat_pose; override the
    # primary angle by patching _angle so we can test valgus geometry alone.
    angles = cycle(178, 85, 4)
    ex._angle = lambda pose, side, it=iter(angles): next(it)
    res = run(ex, [frontal_squat_pose(170, cave=0.45) for _ in angles])
    assert any(f.code == "KNEE_VALGUS" and f.severity == CRITICAL for r in res for f in r.faults)


def pushup_pose(elbow_deg, sag):
    ankle, shoulder = np.array([100.0, 400.0]), np.array([500.0, 300.0])
    hip = (ankle + shoulder) / 2 + [0, sag]
    elbow = shoulder + [0, 70]
    wrist = elbow + 70 * rotate(np.array([0.0, 1.0]), -(180 - elbow_deg))
    return make_pose(dict(shoulder=shoulder, hip=hip, ankle=ankle, elbow=elbow, wrist=wrist))


def test_pushup_hip_sag_and_pike():
    ex = PushUp()
    res = run(ex, [pushup_pose(a, 0) for a in cycle(175, 75, 5)]
              + [pushup_pose(a, 70) for a in cycle(175, 75, 5)]
              + [pushup_pose(a, -70) for a in cycle(175, 75, 5)])
    assert ex.reps == 3 and ex.good_reps == 1
    codes = {f.code for r in res for f in r.faults}
    assert {"HIP_SAG", "HIP_PIKE"} <= codes


def press_pose(elbow_deg, lean_deg=0):
    hip = np.array([300.0, 450.0])
    lt = math.radians(lean_deg)
    shoulder = hip + 250 * np.array([-math.sin(lt), -math.cos(lt)])
    elbow = shoulder + [40.0, 60.0]
    u = (elbow - shoulder) / np.linalg.norm(elbow - shoulder)
    wrist = elbow + 100 * rotate(u, elbow_deg - 180)
    return make_pose(dict(shoulder=shoulder, elbow=elbow, wrist=wrist, hip=hip))


def test_shoulder_press_lockout_and_lumbar():
    ex = ShoulderPress()
    full = list(range(80, 176, 5)) + list(range(175, 79, -5))
    short = list(range(80, 146, 5)) + list(range(145, 79, -5))
    run(ex, [press_pose(a) for a in full + short] + [press_pose(a, lean_deg=25) for a in full])
    s = ex.summary()
    assert s["valid_reps"] == 2 and s["partial_reps"] == 1 and s["good_form_reps"] == 1
    assert s["fault_breakdown"] == {"INCOMPLETE_LOCKOUT": 1, "LUMBAR_HYPEREXTENSION": 1}


# --- fault engine ---------------------------------------------------------------

class Flaky(Exercise):
    joints = ("shoulder", "elbow", "wrist")
    thresholds = (160.0, 140.0, 45.0, 75.0, 80.0)
    pattern: list = []

    def check_form(self, pose, j, phase):
        return [Fault("X", "x", CRITICAL)] if self.pattern.pop(0) else []


def test_debounce_needs_8_frames_and_decays():
    ex = Flaky()
    ex.pattern = [False] + [True, False] * 10 + [True] * 16 + [False] * 3
    res = run(ex, [arm_pose(175)] * len(ex.pattern))
    active = [bool(r.faults) for r in res]
    assert not any(active[:21])          # alternating noise never triggers
    assert active[28]                    # 8 consecutive frames -> active
    assert active[-1]                    # decays one per frame: 3 clean frames don't clear it


def test_warning_vs_critical_grading():
    from fitspot.exercises import graded
    assert graded(10, 20, "C", "m") is None
    assert graded(17, 20, "C", "m").severity == WARNING
    assert graded(25, 20, "C", "m").severity == CRITICAL


def test_missing_landmarks_reported():
    ex = Squat()
    res = ex.update(None)
    assert not res.visible and ex.reps == 0


# --- voice throttle -----------------------------------------------------------

def test_voice_throttled_to_one_cue_per_3s(capsys):
    t = [0.0]
    v = VoiceCoach(enabled=True, clock=lambda: t[0])
    v._engine_ok = False   # print instead of speaking
    assert v.say("Go lower")
    t[0] = 1.0
    assert not v.say("Keep your chest up")
    t[0] = 3.1
    assert v.say("Keep your chest up")
    assert v.spoken == ["Go lower", "Keep your chest up"]


def test_lunge_uses_the_more_bent_knee_either_leg():
    from fitspot.exercises import Lunge

    def lunge_pose(front_deg, front="left"):
        L, R = SIDES["left"], SIDES["right"]
        pts = np.zeros((33, 2), np.float32)
        vis = np.full(33, 0.99, np.float32)
        for side, x in ((L, 280.0), (R, 320.0)):
            pts[side["hip"]] = (x, 400)
            pts[side["knee"]] = (x, 550)
            pts[side["ankle"]] = (x, 700)
            pts[side["shoulder"]] = (x, 150)
        fs = SIDES[front]
        knee = pts[fs["knee"]]
        pts[fs["ankle"]] = knee + 150 * rotate(np.array([0.0, -1.0]), front_deg)
        return Pose(pts, vis)

    ex = Lunge(use_3d=False)
    seq = [lunge_pose(a, "left") for a in cycle(175, 95, 5)]
    seq += [lunge_pose(a, "right") for a in cycle(175, 95, 5)]
    seq += [lunge_pose(a, "left") for a in cycle(175, 125, 5)]
    run(ex, seq)
    assert ex.reps == 2 and ex.partials == 1


def test_rep_cut_off_at_end_of_video_still_counts():
    ex = Squat()
    run(ex, [squat_pose(a) for a in list(range(178, 85, -4)) + [100, 110]])
    assert ex.reps == 0
    assert ex.finish(5000) == "rep" and ex.reps == 1
    ex2 = Squat()
    run(ex2, [squat_pose(a) for a in list(range(178, 120, -4))])
    assert ex2.finish(5000) is None and ex2.reps == 0


def test_rom_tracker_records_min_max_per_joint():
    from fitspot.rom import RomTracker
    t = RomTracker(use_3d=False)
    for a in (170, 120, 60, 150):
        t.update(arm_pose(a))
    elbow = t.summary()["joints"]["left elbow"]
    assert elbow["min_deg"] == pytest.approx(60, abs=0.5)
    assert elbow["max_deg"] == pytest.approx(170, abs=0.5)
    assert t.update(None) == {}
