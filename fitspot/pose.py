"""Pose estimation wrapper around MediaPipe Pose Landmarker (Tasks API).

MediaPipe ships a pre-trained BlazePose model that returns 33 body landmarks
per person. We download the model file once into ./models and then run it in
VIDEO mode, which uses tracking between frames for smoother, faster results.
"""
from __future__ import annotations

import os
import urllib.request
from dataclasses import dataclass

import cv2
import mediapipe as mp
import numpy as np
from mediapipe.tasks.python import BaseOptions, vision

from .geometry import OneEuroFilter

MODEL_URLS = {
    "lite": "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task",
    "full": "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task",
    "heavy": "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_heavy/float16/latest/pose_landmarker_heavy.task",
}

MODELS_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "models")

# BlazePose landmark indices (subset we use).
NOSE = 0
L_SHOULDER, R_SHOULDER = 11, 12
L_ELBOW, R_ELBOW = 13, 14
L_WRIST, R_WRIST = 15, 16
L_HIP, R_HIP = 23, 24
L_KNEE, R_KNEE = 25, 26
L_ANKLE, R_ANKLE = 27, 28
L_FOOT, R_FOOT = 31, 32

SIDES = {
    "left": dict(shoulder=L_SHOULDER, elbow=L_ELBOW, wrist=L_WRIST, hip=L_HIP,
                 knee=L_KNEE, ankle=L_ANKLE, foot=L_FOOT),
    "right": dict(shoulder=R_SHOULDER, elbow=R_ELBOW, wrist=R_WRIST, hip=R_HIP,
                  knee=R_KNEE, ankle=R_ANKLE, foot=R_FOOT),
}

# Skeleton edges for drawing (body only; face points are skipped for clarity).
SKELETON = [
    (11, 12), (11, 13), (13, 15), (12, 14), (14, 16),          # shoulders + arms
    (15, 17), (15, 19), (15, 21), (17, 19),                    # left hand
    (16, 18), (16, 20), (16, 22), (18, 20),                    # right hand
    (11, 23), (12, 24), (23, 24),                              # torso
    (23, 25), (25, 27), (27, 29), (29, 31), (27, 31),          # left leg
    (24, 26), (26, 28), (28, 30), (30, 32), (28, 32),          # right leg
]


@dataclass
class Pose:
    """Landmarks for one person in one frame.

    points: (33, 2) array of pixel coordinates (x, y)
    visibility: (33,) array, 0..1 confidence that the joint is visible
    world: optional (33, 3) array of 3D world landmarks in metres, centred on
           the hips. Angles computed from these are not distorted by camera
           perspective or distance from the lens.
    """
    points: np.ndarray
    visibility: np.ndarray
    world: np.ndarray | None = None

    def xy(self, idx: int) -> np.ndarray:
        return self.points[idx]

    def visible(self, *idxs: int, thresh: float = 0.5) -> bool:
        return all(self.visibility[i] >= thresh for i in idxs)


def ensure_model(variant: str = "full") -> str:
    """Return a local path to the model file, downloading it on first use."""
    if variant not in MODEL_URLS:
        raise ValueError(f"Unknown model variant {variant!r}; pick one of {list(MODEL_URLS)}")
    os.makedirs(MODELS_DIR, exist_ok=True)
    path = os.path.join(MODELS_DIR, f"pose_landmarker_{variant}.task")
    if not os.path.exists(path):
        print(f"Downloading MediaPipe pose model ({variant}) to {path} ...")
        tmp = path + ".part"
        urllib.request.urlretrieve(MODEL_URLS[variant], tmp)
        os.replace(tmp, path)
    return path


class PoseEstimator:
    """Runs MediaPipe Pose Landmarker on BGR frames and returns a Pose (or None)."""

    def __init__(self, variant: str = "full", min_confidence: float = 0.5,
                 smooth: bool = True, min_cutoff: float = 1.5, beta: float = 0.05):
        options = vision.PoseLandmarkerOptions(
            base_options=BaseOptions(model_asset_path=ensure_model(variant)),
            running_mode=vision.RunningMode.VIDEO,
            num_poses=1,
            min_pose_detection_confidence=min_confidence,
            min_pose_presence_confidence=min_confidence,
            min_tracking_confidence=min_confidence,
        )
        self._landmarker = vision.PoseLandmarker.create_from_options(options)
        self._last_ts = -1
        # One-Euro filters on keypoint coordinates (pixels and world metres).
        self._smooth = smooth
        self._f_pts = OneEuroFilter(min_cutoff, beta)
        self._f_world = OneEuroFilter(min_cutoff, beta * 100)  # world units are metres

    def process(self, frame_bgr: np.ndarray, timestamp_ms: int) -> Pose | None:
        # VIDEO mode requires strictly increasing timestamps.
        timestamp_ms = max(int(timestamp_ms), self._last_ts + 1)
        self._last_ts = timestamp_ms

        rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        image = mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb)
        result = self._landmarker.detect_for_video(image, timestamp_ms)
        if not result.pose_landmarks:
            self._f_pts.reset()
            self._f_world.reset()
            return None

        h, w = frame_bgr.shape[:2]
        lms = result.pose_landmarks[0]
        pts = np.array([[lm.x * w, lm.y * h] for lm in lms], dtype=np.float32)
        vis = np.array([lm.visibility if lm.visibility is not None else 1.0 for lm in lms],
                       dtype=np.float32)
        world = None
        if getattr(result, "pose_world_landmarks", None):
            world = np.array([[lm.x, lm.y, lm.z] for lm in result.pose_world_landmarks[0]],
                             dtype=np.float32)
        if self._smooth:
            t = timestamp_ms / 1000.0
            pts = self._f_pts(pts, t).astype(np.float32)
            if world is not None:
                world = self._f_world(world, t).astype(np.float32)
        return Pose(points=pts, visibility=vis, world=world)

    def close(self) -> None:
        self._landmarker.close()

    def __enter__(self):
        return self

    def __exit__(self, *exc):
        self.close()
