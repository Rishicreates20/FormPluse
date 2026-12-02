# FaultBanner

The live cue above the bottom dock, mounted only while a fault has held for 8 frames: AlertTriangle and an uppercase command on the left, the measurement on the right.

- Fault (default): `fault-banner-bg`, `fault-banner-border`, `fault-banner-cue`, `fault-banner-detail`. CHEST UP · Torso 52° (limit 45°).
- `tone="warn"`: the amber depth cue, SINK LOWER · Knee 104° (target ≤ 95°).

**Consumer provides:** `cue` (2-3 word imperative), `detail` (joint, measured angle, limit or target), `visible` (pass the engine's debounced `activeFault != null`; it renders nothing when false), optional `tone`. It is `role="alert"`. One banner at a time; never for a single-frame spike.
