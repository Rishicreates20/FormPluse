"""Drawing: color-coded skeleton, joint angle arc, HUD and fault toasts."""
from __future__ import annotations

import math

import cv2
import numpy as np

from .exercises import CRITICAL, OK, WARNING, FrameResult
from .pose import SIDES, SKELETON, Pose

GREEN = (80, 220, 100)
AMBER = (0, 180, 255)
RED = (60, 60, 235)
WHITE = (255, 255, 255)
YELLOW = (0, 215, 255)
GREY = (160, 160, 160)
DARK = (25, 25, 25)
SEVERITY_COLOR = {OK: GREEN, WARNING: AMBER, CRITICAL: RED}

FONT = cv2.FONT_HERSHEY_SIMPLEX


def draw_skeleton(frame: np.ndarray, pose: Pose, highlight_side: str | None = None,
                  severity: str = OK, vis_thresh: float = 0.5) -> None:
    """Draw the 33-point wireframe. The tracked side is colored by form status:
    green = sound, amber = approaching a limit, red = active fault."""
    scale = max(1, min(frame.shape[:2]) // 360)
    hl = set(SIDES[highlight_side].values()) if highlight_side else set()
    hl_color = SEVERITY_COLOR[severity]
    pts = pose.points.astype(int)
    for a, b in SKELETON:
        if pose.visibility[a] < vis_thresh or pose.visibility[b] < vis_thresh:
            continue
        color = hl_color if (a in hl and b in hl) else WHITE
        cv2.line(frame, tuple(pts[a]), tuple(pts[b]), color, 2 * scale, cv2.LINE_AA)
    for i in range(len(pts)):
        if pose.visibility[i] < vis_thresh:
            continue
        color = hl_color if i in hl else (YELLOW if i > 10 else GREY)
        cv2.circle(frame, tuple(pts[i]), (3 if i > 10 else 2) * scale, color, -1, cv2.LINE_AA)


def _text(frame, text, org, size=0.7, color=WHITE, thick=2):
    cv2.putText(frame, text, org, FONT, size, DARK, thick + 3, cv2.LINE_AA)
    cv2.putText(frame, text, org, FONT, size, color, thick, cv2.LINE_AA)


def draw_angle_arc(frame, a, b, c, angle, color, s=1.0):
    """Arc at vertex b between the b->a and b->c bones, plus the numeric readout."""
    b = np.asarray(b, float)
    ang1 = math.degrees(math.atan2(a[1] - b[1], a[0] - b[0]))
    ang2 = math.degrees(math.atan2(c[1] - b[1], c[0] - b[0]))
    d = (ang2 - ang1) % 360
    if d > 180:
        ang1, d = ang2, 360 - d
    r = int(35 * s)
    center = (int(b[0]), int(b[1]))
    cv2.ellipse(frame, center, (r, r), 0, ang1, ang1 + d, color, max(2, int(3 * s)), cv2.LINE_AA)
    _text(frame, f"{int(round(angle))}", (center[0] + r, center[1] - r // 2), 0.75 * s, color)


def draw_hud(frame: np.ndarray, exercise_name: str, reps: int, good_reps: int,
             partials: int, res: FrameResult, fps: float | None = None) -> None:
    h, w = frame.shape[:2]
    s = min(h, w) / 720.0  # scale relative to a 720p frame (works for portrait too)

    # Top-left panel: exercise + counters.
    pw, ph = int(340 * s), int(150 * s)
    overlay = frame.copy()
    cv2.rectangle(overlay, (0, 0), (pw, ph), DARK, -1)
    cv2.addWeighted(overlay, 0.6, frame, 0.4, 0, frame)
    _text(frame, exercise_name.upper(), (int(15 * s), int(35 * s)), 0.8 * s, YELLOW)
    _text(frame, f"REPS {reps}", (int(15 * s), int(95 * s)), 1.6 * s, WHITE, max(2, int(3 * s)))
    _text(frame, f"clean {good_reps}   partial {partials}", (int(15 * s), int(132 * s)),
          0.6 * s, GREY, 1)

    # Joint angle arc + readout at the primary joint.
    if res.angle is not None and res.angle_joints is not None and res.angle == res.angle:
        a, b, c = res.angle_joints
        draw_angle_arc(frame, a, b, c, res.angle, SEVERITY_COLOR[res.severity], s)

    # Right-side depth bar + phase.
    bx, by, bw, bh = w - int(60 * s), int(120 * s), int(30 * s), int(300 * s)
    cv2.rectangle(frame, (bx, by), (bx + bw, by + bh), GREY, 2)
    fill = int(bh * res.progress)
    bar_color = GREEN if res.progress >= 1.0 else YELLOW
    cv2.rectangle(frame, (bx, by + bh - fill), (bx + bw, by + bh), bar_color, -1)
    _text(frame, f"{int(res.progress * 100)}%", (bx - int(10 * s), by - int(12 * s)), 0.6 * s)
    _text(frame, res.phase, (bx - int(80 * s), by + bh + int(30 * s)), 0.55 * s, GREY, 1)

    # Fault toasts (top-centre), one per active fault.
    y = int(40 * s)
    for f in res.faults[:3]:
        color = SEVERITY_COLOR[f.severity]
        (tw, th), _ = cv2.getTextSize(f.message, FONT, 0.65 * s, 2)
        x = (w - tw) // 2
        overlay = frame.copy()
        cv2.rectangle(overlay, (x - int(14 * s), y - th - int(10 * s)),
                      (x + tw + int(14 * s), y + int(10 * s)), DARK, -1)
        cv2.addWeighted(overlay, 0.7, frame, 0.3, 0, frame)
        cv2.rectangle(frame, (x - int(14 * s), y - th - int(10 * s)),
                      (x - int(8 * s), y + int(10 * s)), color, -1)
        _text(frame, f.message, (x, y), 0.65 * s, color)
        y += th + int(28 * s)

    # Bottom feedback banner.
    if res.message:
        color = SEVERITY_COLOR[res.message_severity]
        bh2 = int(60 * s)
        overlay = frame.copy()
        cv2.rectangle(overlay, (0, h - bh2), (w, h), DARK, -1)
        cv2.addWeighted(overlay, 0.65, frame, 0.35, 0, frame)
        cv2.rectangle(frame, (0, h - bh2), (int(10 * s), h), color, -1)
        _text(frame, res.message, (int(25 * s), h - int(20 * s)), 0.85 * s, color)

    if fps is not None:
        _text(frame, f"{fps:.0f} FPS", (pw + int(15 * s), int(35 * s)), 0.6 * s, GREY, 1)
