"""Drawing: skeleton overlay and the heads-up display (HUD)."""
from __future__ import annotations

import cv2
import numpy as np

from .exercises import FrameResult
from .pose import SIDES, SKELETON, Pose

GREEN = (80, 220, 100)
RED = (60, 60, 235)
WHITE = (255, 255, 255)
YELLOW = (0, 215, 255)
GREY = (160, 160, 160)
DARK = (25, 25, 25)

FONT = cv2.FONT_HERSHEY_SIMPLEX


def draw_skeleton(frame: np.ndarray, pose: Pose, highlight_side: str | None = None,
                  fault: bool = False, vis_thresh: float = 0.5) -> None:
    """Draw bones and joints. The tracked side is highlighted (green, or red on a fault)."""
    scale = max(1, frame.shape[0] // 360)
    hl = set(SIDES[highlight_side].values()) if highlight_side else set()
    hl_color = RED if fault else GREEN
    pts = pose.points.astype(int)
    for a, b in SKELETON:
        if pose.visibility[a] < vis_thresh or pose.visibility[b] < vis_thresh:
            continue
        color = hl_color if (a in hl and b in hl) else WHITE
        cv2.line(frame, tuple(pts[a]), tuple(pts[b]), color, 2 * scale, cv2.LINE_AA)
    for i in range(11, len(pts)):  # skip face points
        if pose.visibility[i] < vis_thresh:
            continue
        color = hl_color if i in hl else YELLOW
        cv2.circle(frame, tuple(pts[i]), 3 * scale, color, -1, cv2.LINE_AA)


def _text(frame, text, org, size=0.7, color=WHITE, thick=2):
    cv2.putText(frame, text, org, FONT, size, DARK, thick + 3, cv2.LINE_AA)
    cv2.putText(frame, text, org, FONT, size, color, thick, cv2.LINE_AA)


def draw_hud(frame: np.ndarray, exercise_name: str, reps: int, good_reps: int,
             partials: int, res: FrameResult, fps: float | None = None) -> None:
    h, w = frame.shape[:2]
    s = h / 720.0  # scale everything relative to a 720p frame

    # Top-left panel: exercise + counters.
    pw, ph = int(330 * s), int(150 * s)
    overlay = frame.copy()
    cv2.rectangle(overlay, (0, 0), (pw, ph), DARK, -1)
    cv2.addWeighted(overlay, 0.6, frame, 0.4, 0, frame)
    _text(frame, exercise_name.upper(), (int(15 * s), int(35 * s)), 0.8 * s, YELLOW)
    _text(frame, f"REPS {reps}", (int(15 * s), int(95 * s)), 1.6 * s, WHITE, max(2, int(3 * s)))
    _text(frame, f"good {good_reps}   partial {partials}", (int(15 * s), int(132 * s)), 0.6 * s, GREY, 1)

    # Angle label next to the joint.
    if res.angle is not None and res.angle_joint is not None and res.angle == res.angle:
        x, y = (int(v) for v in res.angle_joint)
        _text(frame, f"{int(res.angle)} deg", (x + int(12 * s), y - int(12 * s)), 0.7 * s, YELLOW)

    # Right-side depth bar.
    bx, by, bw, bh = w - int(60 * s), int(120 * s), int(30 * s), int(300 * s)
    cv2.rectangle(frame, (bx, by), (bx + bw, by + bh), GREY, 2)
    fill = int(bh * res.progress)
    bar_color = GREEN if res.progress >= 1.0 else YELLOW
    cv2.rectangle(frame, (bx, by + bh - fill), (bx + bw, by + bh), bar_color, -1)
    _text(frame, f"{int(res.progress * 100)}%", (bx - int(10 * s), by - int(12 * s)), 0.6 * s)
    _text(frame, res.phase, (bx - int(30 * s), by + bh + int(30 * s)), 0.55 * s, GREY, 1)

    # Bottom feedback banner.
    if res.message:
        color = GREEN if res.message_ok else RED
        bh2 = int(60 * s)
        overlay = frame.copy()
        cv2.rectangle(overlay, (0, h - bh2), (w, h), DARK, -1)
        cv2.addWeighted(overlay, 0.65, frame, 0.35, 0, frame)
        cv2.rectangle(frame, (0, h - bh2), (int(10 * s), h), color, -1)
        _text(frame, res.message, (int(25 * s), h - int(20 * s)), 0.85 * s, color)

    if fps is not None:
        _text(frame, f"{fps:.0f} FPS", (w - int(120 * s), int(35 * s)), 0.6 * s, GREY, 1)
