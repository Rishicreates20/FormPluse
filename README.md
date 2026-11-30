# Fitspot: AI Workout Rep Counter & Form Checker

A real-time rep counter and form checker built on pose estimation. It finds your
body joints with **MediaPipe Pose** (a pre-trained BlazePose model, fast on CPU),
computes joint angles every frame, counts reps with a small state machine and
shows form feedback on top of a skeleton overlay. Works with a webcam or a
video file.

![Skeleton overlay with rep counter and feedback banner](docs/demo_frame.jpg)

Supported exercises:

| Exercise | Angle tracked | Counted when | Form checks |
|---|---|---|---|
| `curl` (bicep curl) | elbow (shoulder-elbow-wrist) | arm goes from straight (>150°) to fully curled (<55°) and back | elbow drifting away from torso, swinging the body, partial reps |
| `squat` | knee (hip-knee-ankle) | from standing (>160°) to thighs about parallel (<100°) and back | too much forward lean, knees far past toes, not deep enough |
| `pushup` | elbow (shoulder-elbow-wrist) | from arms straight (>150°) to chest down (<95°) and back | hips sagging, hips piking up, not low enough |

## How it works

1. **Pose estimation** (`fitspot/pose.py`): each frame goes through MediaPipe's
   Pose Landmarker, which returns 33 keypoints with x, y and a visibility score.
   The model file (~9 MB) is downloaded to `models/` the first time you run it.
2. **Joint angles** (`fitspot/geometry.py`): the angle at joint B for points A-B-C,
   smoothed with an exponential moving average to remove jitter.
3. **Rep counting** (`fitspot/exercises.py`): a state machine
   `waiting -> start -> moving -> target -> start`. A rep counts only after a full
   range of motion; a rep that turns back early is logged as a *partial* and you
   get a cue such as "Squat deeper". You must be in the start position once
   before counting begins, and small wobbles near the top are ignored.
4. **Form feedback**: while a rep is in progress, each exercise runs its rules.
   A fault has to hold for a few frames before it is shown, so one noisy frame
   won't flag you. Reps with a fault still count, but only clean reps add to
   the "good" count.
5. **Visualization** (`fitspot/overlay.py`): skeleton (tracked side in green,
   red while a fault is active), live angle next to the joint, depth bar,
   rep counter, and a feedback banner.

The tracked body side (left/right) is picked automatically as the one the
camera sees best.

## Setup

Python 3.9 to 3.13.

```bash
git clone https://github.com/Rishicreates20/FormPluse.git
cd FormPluse
python -m venv .venv
# Windows: .venv\Scripts\activate     macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

## Run

```bash
# Webcam (default camera 0)
python main.py --exercise curl
python main.py --exercise squat
python main.py --exercise pushup

# A video file, saving an annotated copy and a per-frame CSV
python main.py -e squat -s my_squats.mp4 -o squats_annotated.mp4 --log-csv squats.csv

# Headless (no window), e.g. on a server
python main.py -e curl -s curls.mp4 -o out.mp4 --no-display
```

Keys while the window is open: `q`/`Esc` quit, `r` reset the counter,
`1` curl, `2` squat, `3` push-up.

Options:

| Flag | Meaning |
|---|---|
| `-e, --exercise` | `curl`, `squat` or `pushup` |
| `-s, --source` | webcam index (`0`, `1`, ...) or a video path |
| `-o, --output` | save the annotated video (.mp4) |
| `--model` | `lite` (fastest), `full` (default) or `heavy` (most accurate) |
| `--side` | `auto`, `left` or `right` body side |
| `--log-csv` | per-frame angle, phase, reps and faults, for time-series analysis |
| `--no-mirror` | don't mirror the webcam image |
| `--no-display` | don't open a window |

## Tips for good results

* Stand **side-on** to the camera: elbow and knee angles are measured in 2D,
  so a side view gives the truest angles.
* Keep your whole body (or at least the tracked arm, hip and leg) in frame,
  with decent lighting.
* If tracking is shaky, try `--model heavy`. If it's slow, try `--model lite`.
* Thresholds live at the top of each exercise class in `fitspot/exercises.py`
  (`start_thresh`, `target_thresh`); tune them to your range of motion.

## Tests

```bash
pip install pytest
python -m pytest -q tests
```

The tests feed synthetic skeletons through the angle maths, the rep state
machine and the form rules, so they need no camera.

## Adding an exercise

Subclass `Exercise` in `fitspot/exercises.py`, set `joints` (the three joints
whose middle angle you track), `start_thresh`, `target_thresh`, and implement
`check_form()` returning a list of fault messages. Register it in `EXERCISES`.
The counter assumes the angle gets smaller as you go into the rep (true for
curls, squats, push-ups, lunges, rows).

## Ideas to extend

* **Time-series analysis**: use the `--log-csv` output to plot angle curves,
  measure tempo (time down vs time up) or compare sets.
* **More exercises**: lunges, shoulder press (angle increases into the rep, so
  add a reversed counter), jumping jacks.
* **Voice cues** with `pyttsx3` when a fault is detected.
* **Swap the model**: `PoseEstimator` is the only place that touches MediaPipe,
  so MoveNet or a YOLO-pose model can be dropped in if it returns the same
  `Pose(points, visibility)` structure (map COCO's 17 keypoints to the indices
  in `fitspot/pose.py`).

## Troubleshooting

* `Could not open video source '0'`: try `-s 1`, or close other apps using the camera.
  On macOS, give your terminal camera permission in System Settings > Privacy.
* `libEGL.so.1: cannot open shared object file` (Linux servers/containers):
  `sudo apt-get install libegl1 libgles2`.
* "Move so your whole body side is visible": the tracked joints are low
  confidence; step back or improve lighting.
