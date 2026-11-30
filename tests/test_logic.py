"""Unit tests for angles, the rep state machine and form checks (no camera needed)."""
import math
import os
import sys

import numpy as np
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from fitspot.exercises import BicepCurl, PushUp, RepCounter, Squat  # noqa: E402
from fitspot.geometry import angle_from_vertical, joint_angle  # noqa: E402
from fitspot.pose import SIDES, Pose  # noqa: E402


def test_joint_angle():
    assert joint_angle((0, 0), (1, 0), (2, 0)) == pytest.approx(180)
    assert joint_angle((0, 1), (0, 0), (1, 0)) == pytest.approx(90)
    assert math.isnan(joint_angle((0, 0), (0, 0), (1, 0)))


def test_angle_from_vertical():
    assert angle_from_vertical((0, 0), (0, 10)) == pytest.approx(0)    # upright
    assert angle_from_vertical((10, 10), (0, 10)) == pytest.approx(90)  # horizontal


def sweep(counter, angles):
    return [e for a in angles if (e := counter.update(a))]


def test_rep_counter_full_and_partial():
    c = RepCounter(start_thresh=160, target_thresh=90)
    down_up = list(range(170, 80, -5)) + list(range(80, 175, 5))
    shallow = list(range(170, 120, -5)) + list(range(120, 175, 5))
    events = sweep(c, down_up + down_up + shallow)
    assert c.reps == 2 and c.partials == 1
    assert events.count("rep") == 2 and events.count("partial") == 1


def test_rep_counter_needs_start_position_first():
    c = RepCounter(start_thresh=160, target_thresh=90)
    sweep(c, list(range(120, 80, -5)) + list(range(80, 175, 5)))  # started mid-rep
    assert c.reps == 0


def test_rep_counter_ignores_jitter_near_start():
    c = RepCounter(start_thresh=160, target_thresh=90, engage=20)
    sweep(c, [170, 155, 165, 150, 170] * 5)
    assert c.reps == 0 and c.partials == 0


# --- synthetic skeletons ----------------------------------------------------

def make_pose(joints: dict, side="left") -> Pose:
    pts = np.zeros((33, 2), np.float32)
    vis = np.zeros(33, np.float32)
    for name, xy in joints.items():
        pts[SIDES[side][name]] = xy
        vis[SIDES[side][name]] = 0.99
    return Pose(pts, vis)


def curl_pose(elbow_deg, elbow_drift=0.0):
    shoulder = np.array([300.0, 200.0])
    hip = np.array([300.0, 450.0])
    elbow = shoulder + [elbow_drift, 120.0]
    # Forearm direction: rotate the upper-arm direction by (180 - elbow angle).
    u = (elbow - shoulder) / np.linalg.norm(elbow - shoulder)
    t = math.radians(180 - elbow_deg)
    d = np.array([u[0] * math.cos(t) + u[1] * math.sin(t), -u[0] * math.sin(t) + u[1] * math.cos(t)])
    wrist = elbow + 110 * d
    return make_pose(dict(shoulder=shoulder, elbow=elbow, wrist=wrist, hip=hip))


def run(ex, poses):
    return [ex.update(p) for p in poses]


def curl_cycle(**kw):
    return [curl_pose(a, **kw) for a in list(range(175, 35, -7)) + list(range(35, 178, 7))]


def test_curl_counts_good_reps():
    ex = BicepCurl()
    run(ex, curl_cycle() * 3)
    assert ex.reps == 3 and ex.good_reps == 3


def test_curl_flags_elbow_drift():
    ex = BicepCurl()
    results = run(ex, curl_cycle(elbow_drift=110))  # upper arm swung well forward
    assert ex.reps == 1 and ex.good_reps == 0
    assert any("elbow" in f for r in results for f in r.faults)


def test_missing_landmarks_reported():
    ex = Squat()
    res = ex.update(None)
    assert not res.visible and ex.reps == 0


def squat_pose(knee_deg, lean_deg=10):
    ankle = np.array([300.0, 600.0])
    knee = ankle + [40.0, -150.0]
    shin_dir = (knee - ankle) / np.linalg.norm(knee - ankle)
    # Thigh direction: rotate the knee->ankle direction by knee_deg.
    v = -shin_dir
    t = math.radians(knee_deg)
    thigh = np.array([v[0] * math.cos(t) - v[1] * math.sin(t), v[0] * math.sin(t) + v[1] * math.cos(t)])
    hip = knee + 160 * thigh
    lt = math.radians(lean_deg)
    shoulder = hip + 200 * np.array([math.sin(lt), -math.cos(lt)])
    foot = ankle + [60.0, 5.0]
    return make_pose(dict(ankle=ankle, knee=knee, hip=hip, shoulder=shoulder, foot=foot))


def test_squat_counts_and_flags_lean():
    ex = Squat()
    cycle = list(range(178, 80, -6)) + list(range(80, 180, 6))
    run(ex, [squat_pose(a) for a in cycle])
    assert ex.reps == 1
    run(ex, [squat_pose(a, lean_deg=70) for a in cycle])
    assert ex.reps == 2 and ex.good_reps == 1


def test_pushup_flags_sagging_hips():
    ex = PushUp()
    ankle, shoulder = np.array([100.0, 400.0]), np.array([500.0, 300.0])

    def pose(elbow_deg, sag):
        hip = (ankle + shoulder) / 2 + [0, sag]
        elbow = shoulder + [0, 70]
        t = math.radians(180 - elbow_deg)
        wrist = elbow + 70 * np.array([math.sin(t), math.cos(t)])
        return make_pose(dict(shoulder=shoulder, hip=hip, ankle=ankle, elbow=elbow, wrist=wrist))

    cycle = list(range(175, 70, -7)) + list(range(70, 178, 7))
    results = run(ex, [pose(a, 0) for a in cycle] + [pose(a, 60) for a in cycle])
    assert ex.reps == 2 and ex.good_reps == 1
    assert any("sagging" in f for r in results for f in r.faults)
