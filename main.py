"""FormPulse: AI workout rep counter and form checker.

Examples:
    python main.py --exercise squat                         # webcam 0
    python main.py -e squat -s my_squats.mp4 -o annotated.mp4 --summary-json set.json
    python main.py -e pushup -s clip.webm --no-display --log-csv angles.csv
    python main.py -e press --voice                          # spoken form cues
    python main.py -e rom -s stretch.mp4 -o rom.mp4          # range of motion only
    python main.py -e auto -s clip.mp4                       # detect the exercise (INT8 EfficientNetB3)

Keys while the window is open:
    q / Esc  quit (prints the set summary)      r  reset the set
    1 squat   2 push-up   3 curl   4 shoulder press   5 lunge
"""
from __future__ import annotations

import argparse
import csv
import json
import sys
import time

import cv2

from fitspot.exercises import EXERCISES
from fitspot.overlay import draw_hud, draw_skeleton
from fitspot.pose import PoseEstimator
from fitspot.rom import RomTracker, draw_rom_panel
from fitspot.voice import VoiceCoach

KEY_TO_EXERCISE = {ord("1"): "squat", ord("2"): "pushup", ord("3"): "curl", ord("4"): "press", ord("5"): "lunge"}


def parse_args(argv=None):
    p = argparse.ArgumentParser(description="AI workout rep counter and form checker")
    p.add_argument("--exercise", "-e", choices=sorted(EXERCISES) + ["rom", "auto"], default="squat",
                   help="exercise to count, 'rom' to just measure joint range of motion, or 'auto' "
                        "to recognize the exercise with the EfficientNetB3 classifier")
    p.add_argument("--classifier", default="models/exercise_effnetb3_int8.tflite",
                   help="TFLite exercise classifier for --exercise auto (classes.txt next to it)")
    p.add_argument("--source", "-s", default="0",
                   help="webcam index (0, 1, ...) or path to a video file (.mp4, .webm, ...)")
    p.add_argument("--output", "-o", help="save the annotated video to this .mp4 path")
    p.add_argument("--model", choices=["lite", "full", "heavy"], default="full",
                   help="pose model size: lite is fastest, heavy is most accurate")
    p.add_argument("--side", choices=["auto", "left", "right"], default="auto",
                   help="which body side to track (auto picks the more visible one)")
    p.add_argument("--angles", choices=["3d", "2d"], default="3d",
                   help="measure joint angles from 3D world landmarks (default) or 2D image points")
    p.add_argument("--no-smoothing", action="store_true", help="disable the One-Euro filter")
    p.add_argument("--voice", action="store_true",
                   help="speak form cues (needs pyttsx3), max one cue every 3 s")
    p.add_argument("--no-mirror", action="store_true", help="don't mirror the webcam image")
    p.add_argument("--no-display", action="store_true", help="run without opening a window")
    p.add_argument("--log-csv", help="write per-frame angle/phase/rep data to this CSV")
    p.add_argument("--summary-json", help="write the set summary (metrics + form events) here")
    p.add_argument("--width", type=int, default=1280, help="requested webcam width")
    p.add_argument("--height", type=int, default=720, help="requested webcam height")
    return p.parse_args(argv)


def open_source(source: str, width: int, height: int):
    is_cam = source.isdigit()
    cap = cv2.VideoCapture(int(source) if is_cam else source)
    if is_cam:
        cap.set(cv2.CAP_PROP_FRAME_WIDTH, width)
        cap.set(cv2.CAP_PROP_FRAME_HEIGHT, height)
    if not cap.isOpened():
        sys.exit(f"Could not open video source {source!r}")
    return cap, is_cam


def print_summary(summary: dict, name: str) -> None:
    print(f"\n=== {name} set summary ===")
    for k in ("valid_reps", "partial_reps", "good_form_reps", "avg_rom_deg", "avg_tempo_sec",
              "time_under_tension_sec", "form_score"):
        print(f"  {k:24s} {summary[k]}")
    if summary["fault_breakdown"]:
        print("  fault breakdown:")
        for code, n in sorted(summary["fault_breakdown"].items(), key=lambda kv: -kv[1]):
            print(f"    {code:22s} x{n}")


def run_rom(args, cap, is_cam, fps_in) -> int:
    """Range-of-motion mode: skeleton + per-joint angle min/max, no rep counting."""
    tracker = RomTracker(use_3d=args.angles == "3d")
    writer, frame_idx = None, 0
    t0 = last = time.perf_counter()
    fps = None
    with PoseEstimator(args.model, smooth=not args.no_smoothing) as estimator:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if is_cam and not args.no_mirror:
                frame = cv2.flip(frame, 1)
            ts_ms = (time.perf_counter() - t0) * 1000 if is_cam else frame_idx * 1000.0 / fps_in
            pose = estimator.process(frame, int(ts_ms))
            tracker.update(pose)
            if pose is not None:
                draw_skeleton(frame, pose)
            now = time.perf_counter()
            inst = 1.0 / max(now - last, 1e-6)
            fps = inst if fps is None else 0.9 * fps + 0.1 * inst
            last = now
            draw_rom_panel(frame, tracker, fps)
            if args.output:
                if writer is None:
                    h, w = frame.shape[:2]
                    writer = cv2.VideoWriter(args.output, cv2.VideoWriter_fourcc(*"mp4v"),
                                             fps_in, (w, h))
                writer.write(frame)
            if not args.no_display:
                cv2.imshow("FormPulse", frame)
                if (cv2.waitKey(1) & 0xFF) in (ord("q"), 27):
                    break
            frame_idx += 1
    cap.release()
    if writer:
        writer.release()
    if not args.no_display:
        cv2.destroyAllWindows()
    summary = tracker.summary()
    print("\n=== Range of motion summary (degrees) ===")
    for k, v in summary["joints"].items():
        print(f"  {k:16s} min {v['min_deg']:6.1f}  max {v['max_deg']:6.1f}  range {v['range_deg']:6.1f}")
    if args.summary_json:
        with open(args.summary_json, "w") as f:
            json.dump(summary, f, indent=2)
        print(f"Summary written to {args.summary_json}")
    return 0


def detect_exercise(args, cap, is_cam, fps_in):
    """Classify the first few seconds, set args.exercise, and return a capture
    positioned at the start again (files are reopened; a webcam just goes on)."""
    from fitspot.exercise_classifier import ExerciseClassifier, route, sample_frames

    clf = ExerciseClassifier(args.classifier)
    frames = sample_frames(cap, is_cam, fps_in, mirror=not args.no_mirror)
    label, conf, votes = clf.vote(frames)
    args.exercise = route(label, set(EXERCISES))
    print(f"Detected exercise: {label} ({conf:.0%} confidence, votes {votes}) -> --exercise {args.exercise}")
    if not is_cam:
        cap.release()
        cap, _ = open_source(args.source, args.width, args.height)
    return cap


def main(argv=None) -> int:
    args = parse_args(argv)
    cap, is_cam = open_source(args.source, args.width, args.height)
    fps_in = cap.get(cv2.CAP_PROP_FPS) or 30.0
    if fps_in <= 1 or fps_in > 240:
        fps_in = 30.0
    if args.exercise == "auto":
        cap = detect_exercise(args, cap, is_cam, fps_in)
    if args.exercise == "rom":
        return run_rom(args, cap, is_cam, fps_in)

    def new_exercise(key):
        return EXERCISES[key](side=args.side, use_3d=args.angles == "3d")

    ex_key = args.exercise
    exercise = new_exercise(ex_key)
    voice = VoiceCoach(enabled=args.voice)
    writer = None
    log_file = log = None
    if args.log_csv:
        log_file = open(args.log_csv, "w", newline="")
        log = csv.writer(log_file)
        log.writerow(["frame", "time_s", "exercise", "side", "angle", "phase", "reps",
                      "partials", "event", "severity", "faults"])

    t0 = time.perf_counter()
    last, fps = t0, None
    frame_idx = 0
    ts_ms = 0.0
    with PoseEstimator(args.model, smooth=not args.no_smoothing) as estimator:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if is_cam and not args.no_mirror:
                frame = cv2.flip(frame, 1)

            ts_ms = (time.perf_counter() - t0) * 1000 if is_cam else frame_idx * 1000.0 / fps_in
            pose = estimator.process(frame, int(ts_ms))
            res = exercise.update(pose, ts_ms)
            for cue in res.new_cues:
                voice.say(cue)

            if pose is not None:
                draw_skeleton(frame, pose, res.side, severity=res.severity)
            now = time.perf_counter()
            inst = 1.0 / max(now - last, 1e-6)
            fps = inst if fps is None else 0.9 * fps + 0.1 * inst
            last = now
            draw_hud(frame, exercise.name, exercise.reps, exercise.good_reps,
                     exercise.partials, res, fps)

            if log:
                log.writerow([frame_idx, round(ts_ms / 1000, 3), ex_key, res.side,
                              "" if res.angle is None else round(res.angle, 1), res.phase,
                              exercise.reps, exercise.partials, res.event or "", res.severity,
                              "; ".join(f.code for f in res.faults)])
            if res.event in ("rep", "partial"):
                rec = exercise.counter.last_record
                label = "rep" if rec.valid else "partial"
                print(f"[{ts_ms / 1000:6.1f}s] {label}: ROM {rec.rom_deg:.0f} deg, "
                      f"{rec.duration_s:.1f}s, faults: {', '.join(rec.faults) or 'none'}")

            if args.output:
                if writer is None:
                    h, w = frame.shape[:2]
                    writer = cv2.VideoWriter(args.output, cv2.VideoWriter_fourcc(*"mp4v"),
                                             fps_in, (w, h))
                writer.write(frame)

            if not args.no_display:
                cv2.imshow("FormPulse", frame)
                key = cv2.waitKey(1) & 0xFF
                if key in (ord("q"), 27):
                    break
                if key == ord("r"):
                    exercise = new_exercise(ex_key)
                if key in KEY_TO_EXERCISE:
                    ex_key = KEY_TO_EXERCISE[key]
                    exercise = new_exercise(ex_key)
            frame_idx += 1

    cap.release()
    if writer:
        writer.release()
    if log_file:
        log_file.close()
    if not args.no_display:
        cv2.destroyAllWindows()

    if exercise.finish(ts_ms if frame_idx else 0) == "rep":
        rec = exercise.counter.last_record
        print(f"[end] rep cut off by the end of the video counted: ROM {rec.rom_deg:.0f} deg")
    summary = exercise.summary()
    print_summary(summary, exercise.name)
    if args.summary_json:
        with open(args.summary_json, "w") as f:
            json.dump(summary, f, indent=2)
        print(f"Set summary written to {args.summary_json}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
