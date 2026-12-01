#!/usr/bin/env python3
"""Turn labeled workout videos into a frame dataset for the exercise classifier.

Input layout (one folder per class, any number of clips per class):

    videos/
      lunge/   clip1.mp4  clip2.mp4 ...
      press/   ...
      squat/   ...

Class folder names should be FormPulse exercise names (squat, pushup, curl,
press, lunge) so `main.py --exercise auto` can hand them to the rep counter.
Any other name (e.g. rom_forward_fold) is treated as a range-of-motion
movement and routed to `--exercise rom`.

Output layout (ready for train.py and image_dataset_from_directory):

    frames/train/<class>/<clip>_<frame>.jpg
    frames/val/<class>/...
    frames/test/<class>/...

Splitting
  * Classes with 3+ clips are split by clip, so no clip appears in two splits.
    This is the only split that measures how well the model generalizes to a
    new person or room.
  * Classes with fewer clips fall back to a time split inside each clip
    (first 70% train, then val, then test, with a 1 s gap between parts to
    limit near-duplicate frames). Accuracy on that split is optimistic, and
    the script says so.
"""
from __future__ import annotations

import argparse
import json
import random
import shutil
from pathlib import Path

import cv2

VIDEO_EXTS = {".mp4", ".mov", ".webm", ".mkv", ".avi", ".m4v"}


def save_frames(video: Path, out_by_split: dict[str, Path], ranges: dict[str, tuple[float, float]],
                fps: float, size: int, prefix: str) -> dict[str, int]:
    """Sample `fps` frames per second; frame at relative time t goes to the
    split whose [start, end) range contains t. Resizes the short side to `size`."""
    cap = cv2.VideoCapture(str(video))
    if not cap.isOpened():
        raise SystemExit(f"Cannot open {video}")
    src_fps = cap.get(cv2.CAP_PROP_FPS) or 30.0
    total = int(cap.get(cv2.CAP_PROP_FRAME_COUNT)) or 1
    step = max(1, round(src_fps / fps))
    counts = {k: 0 for k in out_by_split}
    i = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        if i % step == 0:
            t = i / total
            for split, (a, b) in ranges.items():
                if a <= t < b:
                    h, w = frame.shape[:2]
                    s = size / min(h, w)
                    frame_r = cv2.resize(frame, (round(w * s), round(h * s)), interpolation=cv2.INTER_AREA)
                    out = out_by_split[split] / f"{prefix}_{i:05d}.jpg"
                    cv2.imwrite(str(out), frame_r, [cv2.IMWRITE_JPEG_QUALITY, 92])
                    counts[split] += 1
                    break
        i += 1
    cap.release()
    return counts


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--videos", type=Path, required=True, help="folder with one subfolder per class")
    ap.add_argument("--out", type=Path, required=True, help="output frames folder (replaced)")
    ap.add_argument("--fps", type=float, default=5.0, help="frames sampled per second of video")
    ap.add_argument("--size", type=int, default=320, help="short side of saved frames in pixels")
    ap.add_argument("--seed", type=int, default=0)
    args = ap.parse_args(argv)

    rng = random.Random(args.seed)
    if args.out.exists():
        shutil.rmtree(args.out)
    classes = sorted(d.name for d in args.videos.iterdir() if d.is_dir())
    if len(classes) < 2:
        raise SystemExit("Need at least two class folders.")

    summary = {"classes": classes, "per_class": {}, "time_split_classes": []}
    for c in classes:
        clips = sorted(p for p in (args.videos / c).iterdir() if p.suffix.lower() in VIDEO_EXTS)
        if not clips:
            raise SystemExit(f"No videos in {args.videos / c}")
        dirs = {s: args.out / s / c for s in ("train", "val", "test")}
        for d in dirs.values():
            d.mkdir(parents=True, exist_ok=True)
        counts = {"train": 0, "val": 0, "test": 0}

        if len(clips) >= 3:
            rng.shuffle(clips)
            n_test = max(1, round(len(clips) * 0.2))
            n_val = max(1, round(len(clips) * 0.15))
            assign = (["test"] * n_test + ["val"] * n_val + ["train"] * (len(clips) - n_test - n_val))
            for clip, split in zip(clips, assign):
                got = save_frames(clip, {split: dirs[split]}, {split: (0.0, 1.0)}, args.fps, args.size,
                                  f"{clip.stem}")
                counts[split] += got[split]
            mode = "by_clip"
        else:
            summary["time_split_classes"].append(c)
            for k, clip in enumerate(clips):
                cap = cv2.VideoCapture(str(clip))
                dur = (cap.get(cv2.CAP_PROP_FRAME_COUNT) or 1) / (cap.get(cv2.CAP_PROP_FPS) or 30.0)
                cap.release()
                gap = min(1.0 / max(dur, 1e-6), 0.05)  # 1 s, at most 5% of the clip
                ranges = {"train": (0.0, 0.70), "val": (0.70 + gap, 0.85), "test": (0.85 + gap, 1.0)}
                got = save_frames(clip, dirs, ranges, args.fps, args.size, f"{clip.stem}_{k}")
                for s in counts:
                    counts[s] += got[s]
            mode = "time_split"
        summary["per_class"][c] = {"clips": len(clips), "split": mode, **counts}
        print(f"{c:24s} clips={len(clips):3d} split={mode:10s} "
              f"train={counts['train']:4d} val={counts['val']:4d} test={counts['test']:4d}")

    if summary["time_split_classes"]:
        print("\nWARNING: these classes have fewer than 3 clips and were split by time inside each clip:\n  "
              + ", ".join(summary["time_split_classes"])
              + "\n  Test accuracy for them is optimistic; the model may be recognizing the room or person.\n"
                "  Add 3+ clips per class (different people/places) for an honest score.")
    (args.out / "dataset.json").write_text(json.dumps(summary, indent=2))


if __name__ == "__main__":
    main()
