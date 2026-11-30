"""Small geometry helpers: joint angles and smoothing."""
from __future__ import annotations

import math

import numpy as np


def joint_angle(a, b, c) -> float:
    """Angle at point b (degrees, 0..180) formed by the segments b->a and b->c.

    Example: joint_angle(shoulder, elbow, wrist) is the elbow angle,
    ~180 when the arm is straight and ~30-40 at the top of a curl.
    """
    a, b, c = (np.asarray(p, dtype=np.float64) for p in (a, b, c))
    ba, bc = a - b, c - b
    denom = np.linalg.norm(ba) * np.linalg.norm(bc)
    if denom < 1e-9:
        return float("nan")
    cos = np.clip(np.dot(ba, bc) / denom, -1.0, 1.0)
    return math.degrees(math.acos(cos))


def angle_from_vertical(top, bottom) -> float:
    """Angle (degrees) between the segment bottom->top and straight up.

    0 means the segment is perfectly upright (e.g. a vertical torso).
    Image y grows downwards, so "up" is (0, -1).
    """
    v = np.asarray(top, dtype=np.float64) - np.asarray(bottom, dtype=np.float64)
    n = np.linalg.norm(v)
    if n < 1e-9:
        return float("nan")
    cos = np.clip(np.dot(v, (0.0, -1.0)) / n, -1.0, 1.0)
    return math.degrees(math.acos(cos))


class EMA:
    """Exponential moving average to remove jitter from per-frame angles."""

    def __init__(self, alpha: float = 0.4):
        self.alpha = alpha
        self.value: float | None = None

    def update(self, x: float) -> float:
        if x != x:  # NaN: keep the previous value
            return self.value if self.value is not None else x
        self.value = x if self.value is None else self.alpha * x + (1 - self.alpha) * self.value
        return self.value

    def reset(self) -> None:
        self.value = None
