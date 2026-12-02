# FormPulse Python engine

> This is the reference engine the web and Android apps are ported from. For the project overview, see the [main README](../README.md). Run every command below from this `python/` folder.

A real-time rep counter and biomechanical form checker built on pose
estimation. It finds 33 body landmarks with **MediaPipe Pose** (pre-trained
BlazePose, fast on CPU), smooths them with a **One-Euro filter**, measures
joint angles from **3D world landmarks**, counts valid and partial reps with a
**finite state machine**, flags form faults with **8-frame debouncing**, and
gives colour-coded visual and optional **voice** feedback. At the end of a set
it reports ROM, tempo, time under tension, a form score and a fault
breakdown. Works with a webcam or video files (`.mp4`, `.webm`).

This is the Python implementation of the FormPulse engineering spec (MVP v1.0
exercise scope). Everything runs locally; no video leaves your machine.

![Skeleton overlay with angle arc, rep counter and feedback banner](../docs/demo_frame.jpg)

## Exercises (MVP v1.0 + lunge)

Plus a `rom` mode for stretches and mobility work: no reps, just live and
min/max angles for both shoulders, elbows, hips and knees.


| Exercise (`-e`) | Rep angle | Thresholds | Form checks (fault code) |
|---|---|---|---|
| `squat` | knee (hip-knee-ankle) | start > 160°, bottom <= 95°, partial 95-125° | depth (`SHALLOW_DEPTH`), forward torso lean (`FORWARD_LEAN`), knee cave / valgus, front view (`KNEE_VALGUS`) |
| `pushup` | elbow (shoulder-elbow-wrist) | start > 160°, bottom <= 90°, partial 90-120° | chest depth (`SHALLOW_DEPTH`), hip sag (`HIP_SAG`), pike (`HIP_PIKE`) from shoulder-hip-ankle deviating from 180° |
| `curl` | elbow (shoulder-elbow-wrist) | full extension > 160°, contraction < 45° | contraction (`INCOMPLETE_CONTRACTION`), upper-arm swing / elbow x-drift (`ELBOW_DRIFT`), torso swing (`BODY_SWING`) |
| `lunge` (static or walking, either leg) | smaller of the two knee angles | start > 150°, bottom <= 115°, partial 115-130° (3D) | depth (`SHALLOW_DEPTH`), torso lean (`TORSO_LEAN`), front-knee cave, front/back view (`KNEE_VALGUS`) |
| `press` (shoulder press) | elbow (shoulder-elbow-wrist), angle increases | rack < 118°, lockout > 150° (tuned on real footage, see Results) | overhead lockout (`INCOMPLETE_LOCKOUT`), lumbar hyperextension / leaning back (`LUMBAR_HYPEREXTENSION`) |

## How it works

```
[Webcam / video file]
   -> MediaPipe Pose Landmarker (33 image + 33 world landmarks)   fitspot/pose.py
   -> One-Euro filter on keypoints                                fitspot/geometry.py
   -> Kinematics: 3D interior joint angles                        fitspot/geometry.py
   -> Rep FSM + form fault engine + set metrics                   fitspot/exercises.py
   -> Overlay / HUD (OpenCV)   -> voice cues (pyttsx3)            fitspot/overlay.py, fitspot/voice.py
   -> Set summary JSON (shaped like the spec's exercise_sets + form_events tables)
```

**Joint angles.** For landmarks A (proximal), B (vertex), C (distal):
`u = A - B`, `v = C - B`, `theta = arccos(u.v / (|u||v|)) * 180/pi`. By default
the 3D world landmarks (metres, centred on the hips) are used, so angles aren't
distorted by camera perspective or distance. `--angles 2d` uses image points.

**One-Euro filter.** An adaptive low-pass filter: when joints are still it
filters heavily (no jitter), during fast movement the cutoff rises so there's
little lag.

**Rep state machine** (squat thresholds shown):

```
IDLE --knee > 160 and visibility > 0.75--> UP
UP --knee < 150--> DESCENDING      (track min angle)
DESCENDING --knee <= 95--> BOTTOM
BOTTOM --knee > 120--> ASCENDING
ASCENDING --knee > 160--> REP_COMPLETE -> UP
    min <= 95        -> valid rep
    95 < min <= 125  -> partial rep ("Shallow depth")
```

A rep that turns around early goes DESCENDING -> ASCENDING and is scored as
partial (or ignored if it barely moved). The shoulder press runs the same
machine with the angle direction reversed.

**Fault debouncing.** Per fault: counter +1 on frames where it's detected,
-1 otherwise (never below 0). The fault is active while the counter is >= 8
(about 250 ms at 30 FPS), so single-frame keypoint jumps never trigger it.

**Colour coding.** The tracked limb, the angle arc and the feedback are
**green** (sound), **amber** (within 20% of a fault limit) or **red** (active
fault). Active faults also show as toasts at the top of the screen.

**Voice cues** (`--voice`): new red faults and partial reps are spoken on a
background thread, at most one cue every 3 seconds.

**Set summary.** Printed when the video ends or you press `q`, and saved with
`--summary-json`:

| Field | Meaning |
|---|---|
| `valid_reps`, `partial_reps`, `good_form_reps` | counts (good = valid with no red fault) |
| `avg_rom_deg` | mean range of motion of valid reps (start angle to deepest angle) |
| `avg_tempo_sec` | mean duration of a valid rep |
| `time_under_tension_sec` | total time spent in reps |
| `form_score` | 0-100: clean rep = 100, valid rep with a fault = 50, partial = 25, averaged |
| `fault_breakdown` | count per fault code |
| `reps`, `form_events` | per-rep details and per-fault rows (`rep_number`, `fault_code`, `severity`, `timestamp_ms`) |

## Setup

Python 3.9 to 3.13.

```bash
git clone https://github.com/Rishicreates20/FormPluse.git
cd FormPluse/python
python -m venv .venv
# Windows: .venv\Scripts\activate     macOS/Linux: source .venv/bin/activate
pip install -r requirements.txt
```

## Run

```bash
# Webcam (default camera 0)
python main.py --exercise squat
python main.py --exercise pushup
python main.py --exercise curl --voice
python main.py --exercise press

# A video file: annotated copy, per-frame CSV and set summary
python main.py -e squat -s my_squats.mp4 -o squats_annotated.mp4 \
    --log-csv squats.csv --summary-json squats_set.json

# Headless (no window), e.g. on a server
python main.py -e curl -s curls.webm -o out.mp4 --no-display
```

Keys while the window is open: `q`/`Esc` quit, `r` reset the counter,
`1` squat, `2` push-up, `3` curl, `4` shoulder press, `5` lunge.

Options:

| Flag | Meaning |
|---|---|
| `-e, --exercise` | `squat`, `pushup`, `curl`, `press`, `lunge`, or `rom` (range of motion only, no reps) |
| `-s, --source` | webcam index (`0`, `1`, ...) or a video path |
| `-o, --output` | save the annotated video (.mp4) |
| `--model` | `lite` (fastest), `full` (default) or `heavy` (most accurate) |
| `--side` | `auto`, `left` or `right` body side |
| `--angles` | `3d` (default, world landmarks) or `2d` (image points) |
| `--no-smoothing` | turn off the One-Euro filter |
| `--voice` | speak form cues (needs `pip install pyttsx3`) |
| `--summary-json` | save the set summary |
| `--log-csv` | per-frame angle, phase, reps and faults, for time-series analysis |
| `--no-mirror` | don't mirror the webcam image |
| `--no-display` | don't open a window |

## Web app, API and phone app

The engine also runs behind a small REST API (`server/app.py`, FastAPI) that
serves a static browser UI (`../web/index.html`) and an Expo phone app (`../prototypes/expo-app/`, an early prototype superseded by the native Android app in `../android/`). Upload a
workout video, the server counts reps and checks form with the same code as
`main.py`, and you get the annotated video, the set summary, a dashboard and
your history. Everything stays on the machine running the server.

```bash
pip install -r requirements.txt
uvicorn server.app:app --host 0.0.0.0 --port 8000
# open http://localhost:8000
```

Web pages: Dashboard (totals, form-score trend, most common faults, recent
analyses), Analyze a video (upload + live progress), Result (overlay video,
form score, rep-by-rep ROM, faults by rep, JSON download), Real results (the
clips in `results/`) and Settings (dark / light / system theme).

| Env var | Default | Meaning |
|---|---|---|
| `FORMPULSE_DATA` | `./data` | uploads, annotated videos and summaries |
| `FORMPULSE_MODEL` | `full` | pose model: `lite`, `full` or `heavy` |
| `FORMPULSE_MAX_UPLOAD_MB` | `200` | upload size limit |
| `FORMPULSE_CORS_ORIGINS` | `*` | origins allowed to call the API |

Annotated videos are re-encoded to H.264 when `ffmpeg` is installed so they
play in browsers and on phones; without it they are still saved and can be
downloaded.

API (interactive docs at `/docs`):

| Method | Path | |
|---|---|---|
| `POST` | `/api/analyses` | multipart `file` + `exercise` (`squat`, `pushup`, `curl`, `lunge`, `press`, `rom`), optional `angles` (`3d`/`2d`), `side` (`auto`/`left`/`right`). Returns `202` with the analysis; it runs in the background |
| `GET` | `/api/analyses` | all analyses, newest first |
| `GET` | `/api/analyses/{id}` | `status` (`queued`, `processing`, `done`, `failed`), `progress` 0-1, `live` rep count, `summary` (same shape as `--summary-json`) |
| `GET` | `/api/analyses/{id}/video` | annotated MP4 |
| `GET` | `/api/analyses/{id}/summary.json` | set summary download |
| `DELETE` | `/api/analyses/{id}` | delete an analysis and its files |
| `GET` | `/api/stats` | dashboard totals, score history, fault counts |
| `GET` | `/api/samples` | the real-footage results in `results/` |
| `GET` | `/api/health`, `/api/exercises` | status and exercise list |

Phone app (Expo, iOS and Android):

```bash
cd mobile
npm install
EXPO_PUBLIC_API_URL=http://<your-computer-ip>:8000 npx expo start
```

Scan the QR code with Expo Go. The phone has to reach the server over your
network, so start uvicorn with `--host 0.0.0.0` and use your computer's LAN
address (you can also change it later in the app's Settings tab). Tabs: Train
(stats + exercise picker), History, Results (real footage) and Settings
(theme, server address). Pick a video from the camera roll and it's analysed
on the server. Live on-device camera coaching isn't in the phone app yet; use
`python main.py` with a webcam for that.

## Results on real footage

Annotated outputs are in [`results/`](results/): a compressed MP4 of the full
clip, a GIF preview and the JSON summary for each.

| Clip | Mode | Result |
|---|---|---|
| Walking dumbbell lunges, phone, filmed from behind (12.5 s) | `-e lunge` | **5 / 5 reps**, 0 false counts from walking, avg ROM 65°, form score 100 |
| Seated dumbbell shoulder press, front view (20.6 s) | `-e press` | **5 / 5 reps** (last one cut off by the clip end, counted at end of input), avg ROM 61°, form score 100 |
| Seated forward fold stretch (6.4 s) | `-e rom` | hip angle down to 49-52°, i.e. a deep fold; no reps (it's a hold) |
| Standing dowel shoulder mobility, 4K portrait (22.1 s) | `-e rom` | shoulder range 17° to 177° (left), 17° to 163° (right) |

| Lunges | Shoulder press | Forward fold | Shoulder mobility |
|---|---|---|---|
| ![lunges](results/lunge_walking.gif) | ![press](results/shoulder_press_seated.gif) | ![fold](results/rom_forward_fold.gif) | ![mobility](results/rom_shoulder_mobility.gif) |

Tuning learned from these clips:

* From behind, a straight leg reads only ~160-168° in 3D, so the lunge start
  threshold is 150° rather than the squat's 160°.
* MediaPipe's 3D elbow angle reads ~100-110° at the rack and ~155-165° at a
  full press lockout (front view), so the press uses rack < 118° and
  lockout > 150° instead of the spec's 95° / 165°.
* A rep that has reached full depth when the video ends is still counted.

Reproduce, e.g.: `python main.py -e press -s press.mp4 -o out.mp4 --summary-json out.json`.

## Tips for good results

* Stand **side-on** to the camera for most checks. Knee valgus needs a
  **front view**, since knees caving in can't be seen from the side.
* Keep your whole body (or at least the tracked arm, hip and leg) in frame,
  with decent lighting.
* If tracking is shaky, try `--model heavy`. If it's slow, try `--model lite`.
* Thresholds live at the top of each exercise class in `fitspot/exercises.py`
  (`thresholds = (up, descend, bottom, ascend, partial_max)`); tune them to
  your range of motion.

## Tests

```bash
pip install pytest
python -m pytest -q tests
```

The tests feed synthetic skeletons through the angle maths, One-Euro filter,
rep state machine, fault debouncing, every exercise's form rules, the set
summary and the voice throttle, so they need no camera. `tests/test_server.py`
covers the API (upload, status, stats, samples, delete, input validation) with
a stand-in analyzer, so it runs without MediaPipe too.

## Adding an exercise

Subclass `Exercise` in `fitspot/exercises.py`: set `joints` (the three joints
whose middle angle drives the rep), `thresholds`, `decreasing` (False if the
angle grows into the rep), `partial_fault`, and implement `check_form()`
returning `Fault` objects (use `graded()` to get amber/red levels). Register it
in `EXERCISES`.

## Roadmap (rest of the FormPulse spec)

* Live in-browser and on-phone coaching: `@mediapipe/tasks-vision` (WASM/WebGL)
  or on-device pose, canvas overlay and spoken cues, porting the logic in
  `fitspot/exercises.py`. Today the web and phone apps analyse uploaded videos.
* Accounts and PostgreSQL persistence: the API stores analyses as files under
  `FORMPULSE_DATA`; the summary JSON already matches the `exercise_sets` and
  `form_events` tables.
* Benchmark against YOLO11-Pose on recorded footage.

## Troubleshooting

* `Could not open video source '0'`: try `-s 1`, or close other apps using the camera.
  On macOS, give your terminal camera permission in System Settings > Privacy.
* `libEGL.so.1: cannot open shared object file` (Linux servers/containers):
  `sudo apt-get install libegl1 libgles2`.
* "Move so your whole body side is visible": the tracked joints are low
  confidence; step back or improve lighting.
