"""Headless video analysis: the same engine as main.py, callable from code.

Used by the web API (server/app.py). Runs pose estimation over a video file,
counts reps / checks form (or tracks range of motion for ``exercise="rom"``),
optionally writes an annotated MP4, and returns the set summary dict.
"""
from __future__ import annotations

import os
import shutil
import subprocess
from typing import Callable, Optional

import cv2

from fitspot.exercises import EXERCISES
from fitspot.overlay import draw_hud, draw_skeleton
from fitspot.pose import PoseEstimator
from fitspot.rom import RomTracker, draw_rom_panel

EXERCISE_CHOICES = sorted(EXERCISES) + ["rom"]

ProgressFn = Callable[[float, dict], None]


class AnalysisError(RuntimeError):
    """Raised when a video can't be opened or decoded."""


def _transcode_h264(src: str, dst: str) -> bool:
    """Re-encode to browser-playable H.264 with ffmpeg if it's installed."""
    ffmpeg = shutil.which("ffmpeg")
    if not ffmpeg:
        return False
    cmd = [ffmpeg, "-y", "-loglevel", "error", "-i", src, "-c:v", "libx264", "-preset", "veryfast",
           "-crf", "28", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", dst]
    try:
        subprocess.run(cmd, check=True, timeout=600)
    except (subprocess.SubprocessError, OSError):
        return False
    return os.path.exists(dst) and os.path.getsize(dst) > 0


def analyze_video(
    source: str,
    exercise: str = "squat",
    output: Optional[str] = None,
    model: str = "full",
    side: str = "auto",
    angles: str = "3d",
    smoothing: bool = True,
    progress: Optional[ProgressFn] = None,
) -> dict:
    """Analyse a video file and return its summary.

    ``output``: optional path for an annotated MP4. When ffmpeg is available the
    file is H.264 (plays in browsers); otherwise it is MPEG-4 Part 2.
    ``progress``: called as ``progress(fraction_done, live_stats)`` roughly every
    15 frames, where live_stats has ``reps``/``partials`` (or ``frames`` for ROM).
    The returned dict is the same shape ``main.py --summary-json`` writes, plus
    ``exercise_key``, ``frames`` and ``duration_s``.
    """
    if exercise not in EXERCISE_CHOICES:
        raise ValueError(f"exercise must be one of {EXERCISE_CHOICES}")
    cap = cv2.VideoCapture(source)
    if not cap.isOpened():
        raise AnalysisError(f"Could not open video {source!r}")
    fps_in = cap.get(cv2.CAP_PROP_FPS) or 30.0
    if fps_in <= 1 or fps_in > 240:
        fps_in = 30.0
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT) or 0)

    use_3d = angles == "3d"
    is_rom = exercise == "rom"
    tracker = RomTracker(use_3d=use_3d) if is_rom else None
    ex = None if is_rom else EXERCISES[exercise](side=side, use_3d=use_3d)

    raw_out = None
    if output:
        os.makedirs(os.path.dirname(os.path.abspath(output)) or ".", exist_ok=True)
        raw_out = output + ".raw.mp4"
    writer = None
    frame_idx = 0
    ts_ms = 0.0
    try:
        with PoseEstimator(model, smooth=smoothing) as estimator:
            while True:
                ok, frame = cap.read()
                if not ok:
                    break
                ts_ms = frame_idx * 1000.0 / fps_in
                pose = estimator.process(frame, int(ts_ms))
                if is_rom:
                    tracker.update(pose)
                    if raw_out:
                        if pose is not None:
                            draw_skeleton(frame, pose)
                        draw_rom_panel(frame, tracker, None)
                else:
                    res = ex.update(pose, ts_ms)
                    if raw_out:
                        if pose is not None:
                            draw_skeleton(frame, pose, res.side, severity=res.severity)
                        draw_hud(frame, ex.name, ex.reps, ex.good_reps, ex.partials, res, None)
                if raw_out:
                    if writer is None:
                        h, w = frame.shape[:2]
                        writer = cv2.VideoWriter(raw_out, cv2.VideoWriter_fourcc(*"mp4v"), fps_in, (w, h))
                    writer.write(frame)
                frame_idx += 1
                if progress and frame_idx % 15 == 0:
                    live = {"frames": frame_idx} if is_rom else {"reps": ex.reps, "partials": ex.partials}
                    progress(min(frame_idx / total, 0.99) if total else 0.0, live)
    finally:
        cap.release()
        if writer:
            writer.release()

    if frame_idx == 0:
        raise AnalysisError("The video has no readable frames")

    if is_rom:
        summary = tracker.summary()
    else:
        ex.finish(ts_ms)
        summary = ex.summary()

    if raw_out and os.path.exists(raw_out):
        if _transcode_h264(raw_out, output):
            os.remove(raw_out)
        else:
            os.replace(raw_out, output)

    summary["exercise_key"] = exercise
    summary["frames"] = frame_idx
    summary["duration_s"] = round(frame_idx / fps_in, 2)
    if progress:
        live = {"frames": frame_idx} if is_rom else {"reps": ex.reps, "partials": ex.partials}
        progress(1.0, live)
    return summary
