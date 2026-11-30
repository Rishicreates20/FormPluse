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
npm test           # 25 unit tests (FSM, faults, metrics, voice throttle, framing)
npm run build
```

Camera access needs `localhost` or HTTPS, so test on a phone through a deployed
URL (for example Vercel) or an HTTPS tunnel.

## What's in it

| Spec item | Where |
| --- | --- |
| Live webcam at up to 60 FPS, `.mp4` / `.webm` upload | `src/components/FormPulseApp.tsx` |
| MediaPipe pose, 33 landmarks + 3D world landmarks, GPU with CPU fallback | `src/lib/poseEngine.ts` |
| One-Euro keypoint smoothing, 3D joint angles | `src/lib/geometry.ts` |
| Rep FSM `UP → DESCENDING → BOTTOM → ASCENDING → REP_COMPLETE`, valid vs partial reps | `src/lib/exercises.ts` |
| Fault engine with 8-frame debounce, amber warning / red critical | `src/lib/exercises.ts` |
| Canvas skeleton with confidence filtering, colour coding, live angle arc | `src/lib/overlay.ts` |
| Web Speech voice cues, max one per 3 s | `src/lib/voice.ts` |
| Set summary shaped like `exercise_sets` + `form_events` (downloadable JSON) | `Exercise.summary()` |

The exercise logic is a line-by-line port of the Python engine in
`../fitspot/`, including its tuned thresholds (lunge start 150°, shoulder
press 118° / 150°), and `tests/logic.test.ts` ports `../tests/test_logic.py`.
Change thresholds in both places until the Python engine is retired.

### Extras for a first beta

- **Launch set:** squat, bicep curl and lunge. Push-up and shoulder press are
  labelled beta.
- **Camera setup check:** before each live set the app checks that the needed
  body parts are in frame, the person is large enough, and side-on for
  side-view exercises, then starts once framing is good for 1.5 s
  (`src/lib/framing.ts`). Tips keep showing during the set.
- **Safety and consent:** a "not medical advice" acknowledgement is required
  before the camera is requested, and the footer repeats it.
- **Miscount reports:** "Missed a rep" / "Counted an extra rep" buttons record
  reports into the set summary (`miscount_reports`), ready to feed tuning once
  there is a backend.
- **Uploaded videos are analysed frame by frame at 30 FPS**, so results don't
  depend on how fast the device runs inference.

## Checked on real footage

Run headless in Chromium on the same clips as the Python engine:

| Clip | Python engine | Web app |
| --- | --- | --- |
| Walking lunges from behind (12.5 s) | 5 valid, 0 partial | 5 valid, 1 partial (a half step at the very end) |
| Seated shoulder press, front view (20.6 s) | 5 valid | 5 valid, 0 partial, form score 100 |

## Not yet

Backend persistence (FastAPI + PostgreSQL), the Recharts dashboard and
analytics are milestone 4.
