# FormPulse web app

Browser version of the FormPulse rep counter (spec milestones 1 to 3). Pose
estimation runs entirely on the user's device with MediaPipe Tasks Vision
(WASM + WebGL). No video frames leave the browser; the only downloads are the
app, the WASM runtime (served from this app) and the pose model.

## Run it

```bash
cd web
npm install        # also copies the MediaPipe WASM files into public/mediapipe
npm run dev        # http://localhost:3000
npm test           # Vitest: engine, auto-detect, plans, progress maths
npm run build
```

Camera access needs `localhost` or HTTPS, so test on a phone through a deployed
URL (for example Vercel) or an HTTPS tunnel.

## Screens

The UI follows the FormPulse App UI design (dark and light themes, lime accent,
Space Grotesk + Inter): onboarding, Train (pick an exercise), camera setup,
live set, set summary, History, Progress dashboard, Analyze a video
(choose → analyze → review) and Settings. Phones get a bottom tab bar,
desktops a sidebar. Routes are hash based (`#/train`, `#/session/squat`,
`#/analyze`, ...). Camera screens always use the dark palette.

History and settings live in this browser's `localStorage`. Signing in
(email or Google, via Supabase Auth) syncs sets, plans and workouts to the
cloud and across the web and Android apps.

## What's in it

| Spec item | Where |
| --- | --- |
| Live webcam at up to 60 FPS | `src/components/views/LiveSession.tsx` |
| `.mp4` / `.webm` upload with skeleton replay and rep timeline | `src/components/views/Analyze.tsx` |
| Per-set glue: engine, cues, cue log, recorded frames | `src/lib/tracker.ts` |
| MediaPipe pose, 33 landmarks + 3D world landmarks, GPU with CPU fallback | `src/lib/poseEngine.ts` |
| One-Euro keypoint smoothing, 3D joint angles | `src/lib/geometry.ts` |
| Rep FSM `UP → DESCENDING → BOTTOM → ASCENDING → REP_COMPLETE`, valid vs partial reps | `src/lib/exercises.ts` |
| Fault engine with 8-frame debounce, amber warning / red critical | `src/lib/exercises.ts` |
| Canvas skeleton with confidence filtering, colour coding, live angle arc | `src/lib/overlay.ts` |
| Web Speech voice cues, max one per 3 s | `src/lib/voice.ts` |
| Set summary shaped like `exercise_sets` + `form_events` (downloadable JSON) | `Exercise.summary()` |

The exercise logic is a line-by-line port of the Python engine in
`../python/fitspot/`, including its tuned thresholds (lunge start 150°, shoulder
press 118° / 150°), and `tests/logic.test.ts` ports `../python/tests/test_logic.py`.
Change thresholds in both places until the Python engine is retired.

### Extras for a first beta

- **Launch set:** squat, bicep curl and lunge. Push-up and shoulder press are
  labelled beta.
- **Camera setup check:** before each live set the app checks that the needed
  body parts are in frame, the person is large enough, and side-on for
  side-view exercises, then counts down 3 s once framing is good for 1 s
  (`src/lib/framing.ts`). An optional target rep count ends the set.
- **Safety and consent:** onboarding explains camera use and that FormPulse is
  not medical advice, and the sidebar, summary and settings repeat it.
- **Miscount reports:** "Missed a rep" / "Counted an extra rep" buttons record
  reports into the set summary (`miscount_reports`), ready to feed tuning once
  there is a backend.
- **Uploaded videos are analysed frame by frame at 30 FPS**, so results don't
  depend on how fast the device runs inference. Each seek lands mid-frame so
  exactly one frame is sampled.

## Checked on real footage

Run headless in Chromium on the same clips as the Python engine:

| Clip | Python engine | Web app |
| --- | --- | --- |
| Walking lunges from behind (12.5 s) | 5 valid, 0 partial | 6 valid, 0 partial (rep 2 is borderline, about 111° against a 115° target, and is split in two) |
| Seated shoulder press, front view (20.6 s) | 5 valid | 5 valid, 0 partial, form score 100 |

## Not yet

Backend persistence (FastAPI + PostgreSQL), the Recharts dashboard and
analytics are milestone 4.
