# Engine

What the screens are fed. The engine runs synchronously per video frame with no React state; the UI reads a `TelemetrySnapshot` at 10–20 Hz and the overlay reads landmarks on every animation frame. JavaScript ports of the spec's `oneEuroFilter.ts`, `kinematics.ts` and `repFsm.ts` are on `window.FormPulse.engine`.

## Per-frame pipeline

1. **Pose.** MediaPipe Pose Landmarker returns 33 image landmarks (normalized 0–1) and 33 world landmarks (metres, centred on the hips) with a `visibility` each.
2. **Smooth.** `LandmarkSmoother` runs a One-Euro filter per coordinate: `freq 30`, `minCutoff 1.2`, `beta 0.04`, `dCutoff 1.0`. Still joints are filtered hard; fast ones raise the cutoff, so there is little lag.
3. **Angles.** `calculateJointAngle(a, b, c)`: with `u = a − b`, `v = c − b`, θ = arccos(u·v / |u||v|) in degrees, on 3D world landmarks so camera distance and perspective don't distort it. `calculateTorsoLeanAngle(shoulder, hip)`: 0° upright, 90° horizontal. `isKneeAligned(...)`: valgus when knee width falls under 78% of ankle width (front view only).
4. **Rep state machine** with hysteresis (squat shown): READY → LOWERING when knee < 150° and confidence ≥ 0.7 → BOTTOM at ≤ 95° → DRIVING once back above 110° (or 15° above the lowest point if the rep turns early) → counted at ≥ 160°.
5. **Faults.** Each fault has a frame counter: +1 on frames where it's detected during a rep, −1 otherwise, never below 0. It is active while the counter is ≥ 8 (about 250 ms at 30 FPS), so a single-frame keypoint jump never shows.

## TelemetrySnapshot

| Field | Type | Meaning |
|---|---|---|
| `exercise` | string | Uppercase name: SQUAT |
| `setNumber`, `elapsedSec` | number | Shown in the session bar as SET n · mm:ss |
| `validReps`, `partialReps` | number | Hero MetricTile |
| `phase` | `READY` · `LOWERING` · `BOTTOM` · `DRIVING` | Phase MetricTile |
| `primaryAngle`, `targetAngle`, `startAngle` | degrees | RomGaugeBar and the overlay arc |
| `torsoAngle`, `torsoLimit` | degrees | ROM dock footer |
| `kneesAligned` | boolean | ALIGNED / VALGUS |
| `tempoSec` | seconds | Time since the current rep started |
| `confidence` | 0–1 | Lowest visibility of hip, knee, ankle |
| `activeFault` | `{ code, cue, detail }` or null | FaultBanner `visible`; the lever turns `state-fault` |

`RepRecord` (Set Review): `repNumber`, `isValid`, `minAngle`, `tempoSec`, `faults` (codes), `timestampSec`.

## Thresholds (MVP v1.0)

`(up, descend, bottom, ascend, partial_max)` in degrees, as in `fitspot/exercises.py`.

| Exercise | Joint | Thresholds | Valid | Partial | Direction |
|---|---|---|---|---|---|
| Squat | knee: hip–knee–ankle | 160, 150, 95, 120, 125 | ≤ 95° | 95–125° | decreasing |
| Push-up | elbow: shoulder–elbow–wrist | 160, 150, 90, 120, 120 | ≤ 90° | 90–120° | decreasing |
| Bicep curl | elbow: shoulder–elbow–wrist | 160, 140, 45, 75, 80 | < 45° | 45–80° | decreasing |
| Shoulder press | elbow: shoulder–elbow–wrist | 95, 110, 165, 140, 140 | > 165° | 140–165° | increasing |

## Fault codes

| Code | Exercise | Live cue | Review title | Tone |
|---|---|---|---|---|
| TORSO_LEAN / FORWARD_LEAN | squat | CHEST UP · Torso N° (limit 45°) | Torso lean > 45° | fault |
| KNEE_VALGUS | squat, front view | PUSH KNEES OUT · Knee cave detected | Knee cave (valgus) | fault |
| SHALLOW_DEPTH | squat, push-up | SINK LOWER · Knee N° (target ≤ 95°) | Depth > 95° target | warn |
| HIP_SAG | push-up | BRACE CORE · Hips N° below line | Hip sag | fault |
| HIP_PIKE | push-up | LOWER HIPS · Hips N° above line | Hip pike | fault |
| INCOMPLETE_CONTRACTION | curl | CURL HIGHER · Elbow N° (target < 45°) | Contraction > 45° | warn |
| ELBOW_DRIFT | curl | TUCK ELBOWS · Elbow drift | Elbow drift | fault |
| BODY_SWING | curl | STAY STILL · Torso swing | Torso swing | fault |
| INCOMPLETE_LOCKOUT | press | LOCK OUT · Elbow N° (target > 165°) | Lockout < 165° | warn |
| LUMBAR_HYPEREXTENSION | press | RIBS DOWN · Lower-back arch | Lower-back arch | fault |

Squat cues come from the spec; the others follow the same formula from the Python engine's messages. Partial-type codes are amber (`state-warn`); everything else is coral (`state-fault`).

## Set summary

- **Form score** 0–100: a clean valid rep scores 100, a valid rep with a fault 50, a partial rep 25; averaged over the set.
- **AVG ROM**: mean of (start angle − deepest angle). **TEMPO**: mean rep duration. **Time under tension**: total time in reps.
- The summary JSON matches the `exercise_sets` and `form_events` tables: per fault row `rep_number`, `fault_code`, `severity`, `timestamp_ms`.

## Voice cues

New coral faults and partial reps are spoken, on a background thread, at most one cue every 3 seconds, using the live cue text. The SessionBar toggle (Volume2 / VolumeX) turns them off; it never changes what is on screen. Optional micro-audio plays first: `rep-tick` (60ms, 880Hz sine) on a valid rep, `fault-thud` (90ms, 220Hz muted pulse) on a debounced fault (`FormPulse.engine.playCue`).
