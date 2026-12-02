"""Range-of-motion (ROM) tracking mode for stretches and mobility drills.

No reps are counted. Each frame we measure the main joint angles on both
sides and keep the minimum, maximum and range reached over the clip, which
is what a coach or physio looks at for flexibility and rehab work.
"""
from __future__ import annotations

import cv2
import numpy as np

from .geometry import joint_angle
from .pose import SIDES, Pose

# name -> (proximal, vertex, distal) joint names; angle at the vertex.
ROM_JOINTS = {
    "shoulder": ("hip", "shoulder", "elbow"),   # arm raise (flexion/abduction)
    "elbow": ("shoulder", "elbow", "wrist"),
    "hip": ("shoulder", "hip", "knee"),          # hip hinge / forward fold
    "knee": ("hip", "knee", "ankle"),
}


class RomTracker:
    name = "Range of motion"
    code = "ROM"

    def __init__(self, use_3d: bool = True, vis_thresh: float = 0.6):
        self.use_3d = use_3d
        self.vis_thresh = vis_thresh
        self.stats: dict[str, list] = {}   # "left shoulder" -> [min, max]
        self.frames_tracked = 0
        self.current: dict[str, float] = {}

    def update(self, pose: Pose | None) -> dict:
        self.current = {}
        if pose is None:
            return self.current
        src = pose.world if (self.use_3d and pose.world is not None) else pose.points
        for side, idx in SIDES.items():
            for jname, (a, b, c) in ROM_JOINTS.items():
                ids = (idx[a], idx[b], idx[c])
                if min(pose.visibility[i] for i in ids) < self.vis_thresh:
                    continue
                ang = joint_angle(*(src[i] for i in ids))
                if ang != ang:
                    continue
                key = f"{side} {jname}"
                self.current[key] = ang
                lo, hi = self.stats.get(key, (ang, ang))
                self.stats[key] = [min(lo, ang), max(hi, ang)]
        if self.current:
            self.frames_tracked += 1
        return self.current

    def summary(self) -> dict:
        joints = {k: dict(min_deg=round(v[0], 1), max_deg=round(v[1], 1),
                          range_deg=round(v[1] - v[0], 1))
                  for k, v in sorted(self.stats.items())}
        return dict(exercise_type=self.code, frames_tracked=self.frames_tracked, joints=joints)


def draw_rom_panel(frame: np.ndarray, tracker: RomTracker, fps: float | None = None) -> None:
    from .overlay import DARK, GREY, WHITE, YELLOW, _text

    h, w = frame.shape[:2]
    s = min(h, w) / 720.0
    rows = [k for k in (f"{side} {j}" for j in ROM_JOINTS for side in SIDES) if k in tracker.stats]
    pw, ph = int(420 * s), int((70 + 30 * max(1, len(rows))) * s)
    overlay = frame.copy()
    cv2.rectangle(overlay, (0, 0), (pw, ph), DARK, -1)
    cv2.addWeighted(overlay, 0.6, frame, 0.4, 0, frame)
    _text(frame, "RANGE OF MOTION", (int(15 * s), int(35 * s)), 0.8 * s, YELLOW)
    cols = (15, 215, 290, 355)
    for x, label in zip(cols, ("joint", "now", "min", "max")):
        _text(frame, label, (int(x * s), int(62 * s)), 0.5 * s, GREY, 1)
    for i, k in enumerate(rows):
        lo, hi = tracker.stats[k]
        now = tracker.current.get(k)
        y = int((92 + 30 * i) * s)
        vals = (k, "-" if now is None else f"{now:.0f}", f"{lo:.0f}", f"{hi:.0f}")
        for x, v, col in zip(cols, vals, (WHITE, YELLOW, WHITE, WHITE)):
            _text(frame, v, (int(x * s), y), 0.55 * s, col, 1)
    if fps is not None:
        _text(frame, f"{fps:.0f} FPS", (w - int(120 * s), int(35 * s)), 0.6 * s, GREY, 1)
