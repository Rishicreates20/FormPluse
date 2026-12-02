# FormPulse for Android

Native Android app (Kotlin + Jetpack Compose) built from the *FormPulse App UI*
design. Pose estimation, rep counting and form checks all run **on the phone**:
camera frames never leave the device and only numbers (reps, angles, faults)
are saved.

## Get the APK

Every push that touches `android/` builds on GitHub Actions
(`.github/workflows/android.yml`). The APK is attached to the run as the
`FormPulse-apk` artifact. Builds from `main` are published as the
[`android-latest`](https://github.com/Rishicreates20/FormPluse/releases/tag/android-latest)
release ([direct APK link](https://github.com/Rishicreates20/FormPluse/releases/download/android-latest/FormPulse.apk));
other branches publish a pre-release named `android-preview-<branch>`. It is signed with a
debug key, so on the phone allow "Install unknown apps" for your browser or
file manager. Android 9 (API 28) or newer.

## Build it yourself

Android Studio (Ladybug or newer) → *Open* → this `android/` folder → Run. Or:

```bash
cd android
./gradlew :engine:test          # rep/form engine unit tests (plain JVM)
./gradlew :app:assembleRelease  # APK in app/build/outputs/apk/release/
```

The MediaPipe pose model (`pose_landmarker_full.task`, ~9 MB) is downloaded
into `app/src/main/assets/` on the first build.

## What's inside

| Module | What |
|---|---|
| `engine/` | Pure-Kotlin port of `python/fitspot/` (geometry, One-Euro filter, rep FSM, debounced fault engine, set metrics, ROM tracker). Thresholds must match `python/fitspot/exercises.py`. Tests port `python/tests/test_logic.py`. |
| `app/pose/` | MediaPipe Tasks Pose Landmarker (33 image + 33 world landmarks) with One-Euro smoothing; `VideoAnalyzer` runs saved videos frame by frame. |
| `app/session/` | Live set state machine (set-up → countdown → live → summary), framing checks, spoken cues (Android TextToSpeech, max one form cue per 3 s). |
| `app/ui/` | Compose screens: onboarding, camera permission, sign-in, Train, set-up, live session, set summary, History, Progress, Profile, Settings, Analyze a video. Colour tokens match the web and Expo apps. |
| `app/data/` | Settings (SharedPreferences) and workout history (`history.json` in app storage). |

Exercises: squat, push-up, bicep curl, lunge, shoulder press, plus a
range-of-motion mode for stretches.

## Not yet

- Accounts and cross-device sync (the sign-in screen is there; it explains that
  data stays on the phone for now).
- The INT8 EfficientNet exercise auto-detect model from PR #4 (would add the
  TFLite runtime; the user picks the exercise for now).
- Saving an overlay video from *Analyze a video*.
