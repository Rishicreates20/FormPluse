"""Fitspot: AI workout rep counter and form checker.

Examples:
    python main.py --exercise curl                      # webcam 0
    python main.py --exercise squat --source my_squats.mp4 --output annotated.mp4
    python main.py --exercise pushup --source clip.mp4 --no-display --log-csv angles.csv

Keys while the window is open:
    q / Esc  quit        r  reset counter
    1 curl   2 squat     3 push-up
"""
from __future__ import annotations

import argparse
import csv
import sys
import time

import cv2

from fitspot.exercises import EXERCISES
from fitspot.overlay import draw_hud, draw_skeleton
from fitspot.pose import PoseEstimator

KEY_TO_EXERCISE = {ord("1"): "curl", ord("2"): "squat", ord("3"): "pushup"}


def parse_args(argv=None):
    p = argparse.ArgumentParser(description="AI workout rep counter and form checker")
    p.add_argument("--exercise", "-e", choices=sorted(EXERCISES), default="curl")
    p.add_argument("--source", "-s", default="0",
                   help="webcam index (0, 1, ...) or path to a video file")
    p.add_argument("--output", "-o", help="save the annotated video to this .mp4 path")
    p.add_argument("--model", choices=["lite", "full", "heavy"], default="full",
                   help="pose model size: lite is fastest, heavy is most accurate")
    p.add_argument("--side", choices=["auto", "left", "right"], default="auto",
                   help="which body side to track (auto picks the more visible one)")
    p.add_argument("--no-mirror", action="store_true", help="don't mirror the webcam image")
    p.add_argument("--no-display", action="store_true", help="run without opening a window")
    p.add_argument("--log-csv", help="write per-frame angle/phase/rep data to this CSV")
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


def main(argv=None) -> int:
    args = parse_args(argv)
    cap, is_cam = open_source(args.source, args.width, args.height)
    fps_in = cap.get(cv2.CAP_PROP_FPS) or 30.0
    if fps_in <= 1 or fps_in > 240:
        fps_in = 30.0

    exercise = EXERCISES[args.exercise](side=args.side)
    writer = None
    log_file = log = None
    if args.log_csv:
        log_file = open(args.log_csv, "w", newline="")
        log = csv.writer(log_file)
        log.writerow(["frame", "time_s", "exercise", "side", "angle", "phase", "reps",
                      "good_reps", "event", "faults"])

    t0 = time.perf_counter()
    last, fps = t0, None
    frame_idx = 0
    with PoseEstimator(args.model) as estimator:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            if is_cam and not args.no_mirror:
                frame = cv2.flip(frame, 1)

            ts_ms = (time.perf_counter() - t0) * 1000 if is_cam else frame_idx * 1000.0 / fps_in
            pose = estimator.process(frame, int(ts_ms))
            res = exercise.update(pose)

            if pose is not None:
                draw_skeleton(frame, pose, res.side, fault=bool(res.faults))
            now = time.perf_counter()
            inst = 1.0 / max(now - last, 1e-6)
            fps = inst if fps is None else 0.9 * fps + 0.1 * inst
            last = now
            draw_hud(frame, exercise.name, exercise.reps, exercise.good_reps,
                     exercise.counter.partials, res, fps)

            if log:
                log.writerow([frame_idx, round(ts_ms / 1000, 3), args.exercise, res.side,
                              "" if res.angle is None else round(res.angle, 1), res.phase,
                              exercise.reps, exercise.good_reps, res.event or "",
                              "; ".join(res.faults)])
            if res.event == "rep":
                print(f"[{ts_ms / 1000:6.1f}s] rep {exercise.reps} "
                      f"({'good' if res.message_ok else res.message})")
            elif res.event == "partial":
                print(f"[{ts_ms / 1000:6.1f}s] partial rep: {exercise.partial_msg}")

            if args.output:
                if writer is None:
                    h, w = frame.shape[:2]
                    writer = cv2.VideoWriter(args.output, cv2.VideoWriter_fourcc(*"mp4v"),
                                             fps_in, (w, h))
                writer.write(frame)

            if not args.no_display:
                cv2.imshow("Fitspot rep counter", frame)
                key = cv2.waitKey(1) & 0xFF
                if key in (ord("q"), 27):
                    break
                if key == ord("r"):
                    exercise = type(exercise)(side=args.side)
                if key in KEY_TO_EXERCISE:
                    exercise = EXERCISES[KEY_TO_EXERCISE[key]](side=args.side)
            frame_idx += 1

    cap.release()
    if writer:
        writer.release()
    if log_file:
        log_file.close()
    if not args.no_display:
        cv2.destroyAllWindows()

    c = exercise.counter
    print(f"\n{exercise.name}: {c.reps} reps ({exercise.good_reps} with good form), "
          f"{c.partials} partial")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
