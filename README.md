<div align="center">

# FormPulse

**An AI personal trainer that counts your reps and checks your form in real time, entirely on your own device.**

[![Web](https://github.com/Rishicreates20/FormPluse/actions/workflows/web.yml/badge.svg?branch=main)](https://github.com/Rishicreates20/FormPluse/actions/workflows/web.yml)
[![Android](https://github.com/Rishicreates20/FormPluse/actions/workflows/android.yml/badge.svg?branch=main)](https://github.com/Rishicreates20/FormPluse/actions/workflows/android.yml)
[![Python engine](https://github.com/Rishicreates20/FormPluse/actions/workflows/python.yml/badge.svg?branch=main)](https://github.com/Rishicreates20/FormPluse/actions/workflows/python.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-green.svg)](LICENSE)

[**Live demo**](https://formpulse-pink.vercel.app) · [**Download the Android APK**](https://github.com/Rishicreates20/FormPluse/releases/download/android-latest/FormPulse.apk) · [How it works](#how-it-works) · [Run it locally](#run-it-locally)

<img src="python/results/lunge_walking.gif" alt="Walking lunges filmed from behind: skeleton overlay, knee angle arc and a live rep counter" width="640">

</div>

## Why

Most people train alone, and bad form is invisible from the inside. FormPulse points a camera at you, tracks 33 body landmarks, measures your joint angles in 3D, and tells you, out loud and on screen, when a rep counts, when it was only partial, and what went wrong (shallow squat, hip sag, elbow drift, leaning back on a press). No wearable, no upload: **video never leaves the phone or browser**, only the numbers do.

The same engine ships three ways:

| | Platform | Stack | Status |
|---|---|---|---|
| 🌐 **Web app** | Any modern browser, desktop or phone | Next.js 16, React 19, TypeScript, MediaPipe Tasks (WASM + WebGL), Web Worker inference | [Live on Vercel](https://formpulse-pink.vercel.app) |
| 📱 **Android app** | Android 9+ | Kotlin, Jetpack Compose, CameraX, MediaPipe Tasks | [APK](https://github.com/Rishicreates20/FormPluse/releases/download/android-latest/FormPulse.apk), tested on a real phone (10/10 squats) |
| 🐍 **Python engine** | Desktop, webcam or video files | Python, MediaPipe, OpenCV, FastAPI | Reference implementation the apps are ported from |

## Features

- **Real-time rep counting** for squat, push-up, bicep curl, shoulder press and lunge (static or walking, either leg), with valid vs partial reps.
- **Form checks** with 8-frame debouncing so a single noisy frame never triggers a warning: depth, knee valgus, forward lean, hip sag and pike, elbow drift, body swing, incomplete lockout, lumbar hyperextension.
- **Exercise auto-detect**: just start moving. A rule-based classifier over pose landmarks names the exercise after the first rep and replays the frames it buffered, so no rep is lost.
- **Voice coaching** (Web Speech / Android TextToSpeech), throttled to one cue every 3 seconds.
- **Video check**: upload an `.mp4` or `.webm` and get a frame-by-frame analysis with a skeleton replay, rep timeline and fault markers.
- **Guided workout plans** with an editor, auto-starting sets, rest timer and spoken cues.
- **Progress dashboard**: daily goal rings (reps, active minutes, form score), streaks, 28-day trends, per-exercise stats, most common faults and 12 awards.
- **Accounts and sync** (optional): email or Google sign-in; sets, plans and workouts sync between web and Android through Supabase with row-level security.
- **ROM mode** for stretches and mobility work: live and min/max angles for shoulders, elbows, hips and knees.

## Screenshots

<table>
  <tr>
    <td colspan="3"><img src="docs/screenshots/progress-rings-desktop.png" alt="Progress dashboard on desktop: goal rings, streak and weekly rings"></td>
  </tr>
  <tr>
    <td width="33%"><img src="docs/screenshots/progress-rings-phone.png" alt="Progress dashboard on a phone"></td>
    <td width="33%"><img src="docs/screenshots/1-plans.png" alt="Guided workout plans"></td>
    <td width="33%"><img src="docs/screenshots/5-rest.png" alt="Rest timer between guided sets"></td>
  </tr>
</table>

Results on real footage (Python engine, same thresholds as the apps):

| Seated shoulder press | Shoulder mobility (ROM mode) |
|---|---|
| <img src="python/results/shoulder_press_seated.gif" width="380" alt="Seated shoulder press, 5 of 5 reps"> | <img src="python/results/rom_shoulder_mobility.gif" width="380" alt="Shoulder mobility with live joint angles"> |

## How it works

```mermaid
flowchart LR
    A[Camera or video] --> B[MediaPipe Pose Landmarker<br/>33 image + 33 3D world landmarks]
    B --> C[One-Euro filter<br/>adaptive smoothing]
    C --> D[3D joint angles]
    D --> E{Auto-detect<br/>or chosen exercise}
    E --> F[Rep state machine<br/>valid / partial]
    E --> G[Fault engine<br/>8-frame debounce]
    F & G --> H[Overlay, voice cues,<br/>set summary]
    H --> I[(Local history)]
    I -. optional sync .-> J[(Supabase Postgres<br/>row-level security)]
```

- **Pose estimation.** MediaPipe's BlazePose model finds 33 landmarks per frame on the device (WebGL in the browser with a CPU fallback, GPU/CPU on Android). On the web, video analysis runs in a **Web Worker** so the UI stays responsive.
- **Smoothing.** A One-Euro filter on every keypoint: heavy filtering when still (no jitter), light filtering during fast movement (no lag).
- **Angles in 3D.** Joint angles use MediaPipe's metric world landmarks, so they don't change with camera distance or perspective: `θ = arccos(u·v / |u||v|)` for the vectors from the joint to its neighbours.
- **Rep state machine.** `UP → DESCENDING → BOTTOM → ASCENDING → REP_COMPLETE`, with per-exercise thresholds tuned on real footage (for example a straight leg reads only ~160–168° from behind, so the lunge start threshold is 150°).
- **One engine, three languages.** The Python engine (`python/fitspot/`) is the reference; the TypeScript (`web/src/lib/`) and Kotlin (`android/engine/`) engines are line-by-line ports, and each port carries the Python test suite with it.
- **Data model.** Sets and their form events are stored in the shape of the `exercise_sets` / `form_events` tables. When signed in, they go to Supabase Postgres where every table has own-row RLS policies, so users can only ever read and write their own rows. Sets carry a client id, so the web and Android apps sync both ways without duplicates.

## Tech stack

**Computer vision:** MediaPipe Tasks Pose Landmarker, One-Euro filtering, 3D kinematics  
**Web:** Next.js 16, React 19, TypeScript 5, Tailwind CSS 4, Web Workers, Web Speech API, Vitest  
**Android:** Kotlin 2.1, Jetpack Compose, CameraX, MediaPipe Tasks, kotlinx.serialization, JUnit  
**Backend:** Supabase (Postgres, Auth with email and Google, row-level security); FastAPI for the Python engine's API  
**Python:** MediaPipe, OpenCV, NumPy, pyttsx3, pytest  
**Delivery:** GitHub Actions (web, Android and Python CI; APK release on every push to `main`), Vercel (auto-deploys `main`)  
**Design:** a shared design system with tokens, components and fonts in [`design-system/`](design-system/README.md), applied to both apps

## Repository layout

```
.
├── web/              Next.js browser app (deployed to Vercel)
│   ├── src/lib/      TypeScript engine: pose, geometry, exercises, auto-detect, plans, progress
│   ├── src/components/  UI views (Live, Video Check, Plans, Progress, History, Settings, Account)
│   ├── supabase/     database migrations
│   └── tests/        Vitest suites + real-clip landmark fixtures
├── android/          Native Android app
│   ├── engine/       pure-Kotlin engine module with JVM unit tests
│   └── app/          Compose UI, CameraX, MediaPipe, Supabase sync
├── python/           Reference engine, CLI, FastAPI server, tests and annotated results
├── design-system/    Tokens, components, fonts and naming used by both apps
├── docs/             Screenshots and demo frames
└── prototypes/       Early Expo client for the Python API (superseded by android/)
```

## Run it locally

**Web app** (Node 20+):

```bash
cd web
npm install          # also copies the MediaPipe WASM runtime into public/
npm run dev          # http://localhost:3000
```

Accounts work out of the box against the project's Supabase instance; to use your own, set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` in `web/.env.local`. Camera access needs `localhost` or HTTPS.

**Android app:** open `android/` in Android Studio (Ladybug or newer) and press Run, or:

```bash
cd android
./gradlew :app:assembleDebug
```

**Python engine** (Python 3.9–3.13):

```bash
cd python
python -m venv .venv && source .venv/bin/activate   # Windows: .venv\Scripts\activate
pip install -r requirements.txt
python main.py --exercise squat                       # webcam
python main.py -e press -s press.mp4 -o out.mp4 --summary-json out.json
```

More detail in each folder's README: [web](web/README.md) · [android](android/README.md) · [python](python/README.md).

## Tests

| Suite | Command | What it covers |
|---|---|---|
| Web | `cd web && npm test` | 59 tests: angle maths, rep FSM, fault engine, set metrics, auto-detect on real-clip landmark fixtures, plans, progress and streak maths |
| Android | `cd android && ./gradlew :engine:test` | 30 tests: the same engine, auto-detect and plans logic in Kotlin |
| Python | `cd python && python -m pytest -q` | 29 tests: engine on synthetic skeletons, plus the REST API |

All three run on GitHub Actions for every push and pull request.

## Roadmap

- Live-camera inference in a Web Worker (video analysis already uses one)
- More real footage for push-ups and curls to tune thresholds further
- Export of annotated videos from the apps
- A learned exercise classifier once there is enough labelled data (an INT8 EfficientNetB3 experiment exists on a branch but was trained on too little data to ship)

## License

[MIT](LICENSE)
