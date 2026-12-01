"""Tests for the exercise auto-detect glue. The model-backed test runs only
when the trained INT8 model is present in models/."""
import os
import sys
from pathlib import Path

import numpy as np
import pytest

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT))

from fitspot.exercise_classifier import ExerciseClassifier, route  # noqa: E402
from fitspot.exercises import EXERCISES  # noqa: E402

MODEL = ROOT / "models" / "exercise_effnetb3_int8.tflite"


def test_route_maps_known_exercises_and_sends_others_to_rom():
    known = set(EXERCISES)
    for name in known:
        assert route(name, known) == name
    assert route("rom_forward_fold", known) == "rom"
    assert route("something_new", known) == "rom"


@pytest.mark.skipif(not MODEL.exists(), reason="trained model not in models/")
def test_int8_model_runs_and_votes():
    clf = ExerciseClassifier(MODEL)
    assert clf.inp["dtype"] in (np.uint8, np.int8)
    frame = np.random.default_rng(0).integers(0, 255, (480, 640, 3), dtype=np.uint8)
    x = clf.preprocess(frame)
    assert x.shape == (1, clf.size, clf.size, 3)
    p = clf.predict(frame)
    assert p.shape == (len(clf.classes),)
    assert p.sum() == pytest.approx(1.0, abs=0.05)
    label, conf, votes = clf.vote([frame, frame[::-1]])
    assert label in clf.classes and 0 <= conf <= 1 and sum(votes.values()) == 2


def test_missing_model_gives_clear_error(tmp_path):
    with pytest.raises(FileNotFoundError):
        ExerciseClassifier(tmp_path / "nope.tflite")
