"""Exercise recognition with the INT8 EfficientNetB3 TFLite model.

Used by `main.py --exercise auto`: a few frames from the start of the video
(or webcam) are classified and the majority vote picks the exercise. Class
names that match a rep-counter exercise (squat, pushup, curl, press, lunge)
are counted; anything else (e.g. rom_forward_fold) is routed to ROM mode.

Runtime: uses `ai-edge-litert` (pip install ai-edge-litert), falls back to
`tflite-runtime`, then to full TensorFlow.
"""
from __future__ import annotations

from collections import Counter
from pathlib import Path

import cv2
import numpy as np


def _interpreter_cls():
    try:
        from ai_edge_litert.interpreter import Interpreter
        return Interpreter
    except ImportError:
        pass
    try:
        from tflite_runtime.interpreter import Interpreter
        return Interpreter
    except ImportError:
        pass
    try:
        import tensorflow as tf
        return tf.lite.Interpreter
    except ImportError as e:
        raise ImportError("Exercise auto-detect needs a TFLite runtime: pip install ai-edge-litert") from e


def route(class_name: str, known: set[str]) -> str:
    """Map a classifier label to a main.py --exercise value."""
    return class_name if class_name in known else "rom"


class ExerciseClassifier:
    def __init__(self, model_path: str | Path, classes_path: str | Path | None = None, threads: int = 2):
        model_path = Path(model_path)
        classes_path = Path(classes_path) if classes_path else model_path.with_name("classes.txt")
        if not model_path.exists():
            raise FileNotFoundError(f"Classifier model not found: {model_path}")
        if not classes_path.exists():
            raise FileNotFoundError(f"Class list not found: {classes_path}")
        self.classes = [c.strip() for c in classes_path.read_text().splitlines() if c.strip()]
        self.it = _interpreter_cls()(model_path=str(model_path), num_threads=threads)
        self.it.allocate_tensors()
        self.inp = self.it.get_input_details()[0]
        self.out = self.it.get_output_details()[0]
        self.size = int(self.inp["shape"][1])
        n_out = int(self.out["shape"][-1])
        if n_out != len(self.classes):
            raise ValueError(f"Model has {n_out} outputs but {classes_path} lists {len(self.classes)} classes")

    def preprocess(self, frame_bgr: np.ndarray) -> np.ndarray:
        """Center square crop, resize, RGB, pixels 0-255 (matches training)."""
        h, w = frame_bgr.shape[:2]
        s = min(h, w)
        y0, x0 = (h - s) // 2, (w - s) // 2
        crop = frame_bgr[y0:y0 + s, x0:x0 + s]
        img = cv2.resize(crop, (self.size, self.size), interpolation=cv2.INTER_AREA)
        img = cv2.cvtColor(img, cv2.COLOR_BGR2RGB).astype(np.float32)
        dtype = self.inp["dtype"]
        if dtype != np.float32:
            scale, zp = self.inp["quantization"]
            info = np.iinfo(dtype)
            img = np.clip(np.round(img / scale + zp), info.min, info.max)
        return img.astype(dtype)[None]

    def predict(self, frame_bgr: np.ndarray) -> np.ndarray:
        """Class probabilities for one BGR frame."""
        self.it.set_tensor(self.inp["index"], self.preprocess(frame_bgr))
        self.it.invoke()
        y = self.it.get_tensor(self.out["index"])[0]
        if self.out["dtype"] != np.float32:
            scale, zp = self.out["quantization"]
            y = (y.astype(np.float32) - zp) * scale
        return y

    def vote(self, frames) -> tuple[str, float, dict[str, int]]:
        """Majority vote over frames. Returns (label, mean prob of label, vote counts)."""
        probs = [self.predict(f) for f in frames]
        if not probs:
            raise ValueError("No frames to classify")
        votes = Counter(self.classes[int(p.argmax())] for p in probs)
        label = votes.most_common(1)[0][0]
        conf = float(np.mean([p[self.classes.index(label)] for p in probs]))
        return label, conf, dict(votes)


def sample_frames(cap, is_cam: bool, fps: float, seconds: float = 4.0, n: int = 12, mirror: bool = False):
    """Grab up to n frames spread over the first `seconds` of the source.
    For a file the caller should rewind/reopen afterwards."""
    total = int(seconds * fps)
    step = max(1, total // n)
    frames = []
    for i in range(total):
        ok, frame = cap.read()
        if not ok:
            break
        if i % step == 0:
            frames.append(cv2.flip(frame, 1) if (is_cam and mirror) else frame)
    return frames[:n]
