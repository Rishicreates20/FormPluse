"""Geometry helpers: 2D/3D joint angles and signal smoothing (One-Euro filter)."""
from __future__ import annotations

import math

import numpy as np

EPS = 1e-6


def joint_angle(a, b, c) -> float:
    """Interior angle at vertex B (degrees, 0..180) for points A-B-C.

    Works for 2D (x, y) or 3D (x, y, z) points:
        u = A - B,  v = C - B
        theta = arccos(u.v / max(|u||v|, eps)) * 180/pi
    Example: joint_angle(hip, knee, ankle) is the knee angle, ~180 standing.
    """
    a, b, c = (np.asarray(p, dtype=np.float64) for p in (a, b, c))
    u, v = a - b, c - b
    nu, nv = np.linalg.norm(u), np.linalg.norm(v)
    if nu < EPS or nv < EPS:
        return float("nan")
    cos = np.clip(np.dot(u, v) / max(nu * nv, EPS), -1.0, 1.0)
    return math.degrees(math.acos(cos))


def angle_from_vertical(top, bottom) -> float:
    """Angle (degrees) between the 2D segment bottom->top and straight up.

    0 means the segment is upright (e.g. a vertical torso). Image y grows
    downwards, so "up" is (0, -1).
    """
    v = np.asarray(top, dtype=np.float64)[:2] - np.asarray(bottom, dtype=np.float64)[:2]
    n = np.linalg.norm(v)
    if n < EPS:
        return float("nan")
    cos = np.clip(np.dot(v, (0.0, -1.0)) / n, -1.0, 1.0)
    return math.degrees(math.acos(cos))


class EMA:
    """Exponential moving average (kept for simple scalar smoothing)."""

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


class OneEuroFilter:
    """One-Euro filter (Casiez et al., 2012) for arrays of any shape.

    An EMA whose cutoff frequency adapts to the signal speed:
        alpha = 1 / (1 + tau / T),  tau = 1 / (2*pi*f_c)
        f_c   = min_cutoff + beta * |dx/dt|
    Slow movement -> low cutoff -> heavy jitter removal.
    Fast movement -> high cutoff -> little lag.
    """

    def __init__(self, min_cutoff: float = 1.0, beta: float = 0.05, d_cutoff: float = 1.0):
        self.min_cutoff = min_cutoff
        self.beta = beta
        self.d_cutoff = d_cutoff
        self.x_prev = None
        self.dx_prev = None
        self.t_prev = None

    @staticmethod
    def _alpha(cutoff, dt):
        tau = 1.0 / (2 * math.pi * cutoff)
        return 1.0 / (1.0 + tau / dt)

    def __call__(self, x, t: float):
        """Filter sample x taken at time t (seconds)."""
        x = np.asarray(x, dtype=np.float64)
        if self.x_prev is None:
            self.x_prev, self.dx_prev, self.t_prev = x, np.zeros_like(x), t
            return x
        dt = max(t - self.t_prev, 1e-3)
        dx = (x - self.x_prev) / dt
        a_d = self._alpha(self.d_cutoff, dt)
        dx_hat = a_d * dx + (1 - a_d) * self.dx_prev
        cutoff = self.min_cutoff + self.beta * np.abs(dx_hat)
        a = self._alpha(cutoff, dt)
        x_hat = a * x + (1 - a) * self.x_prev
        self.x_prev, self.dx_prev, self.t_prev = x_hat, dx_hat, t
        return x_hat

    def reset(self) -> None:
        self.x_prev = self.dx_prev = self.t_prev = None
