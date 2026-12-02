# SkeletonOverlay

The canvas drawn over the camera or review video: neutral bones, the tracked lever, the angle arc with its readout, and the tracked joints.

- Bones: `bone-neutral` at `overlay-bone` (2px), so the athlete's body stays visible.
- Lever (hip–knee–ankle for squat) at `overlay-lever` (3px): `text-primary` while moving, `state-valid` at target, `state-fault` while a debounced fault is active.
- Arc at `overlay-arc-radius` sweeps the interior angle; the label (`overlay-label-height`, `radius-sm`, canvas at 85%) sits outside the angle, opposite its bisector.
- Joints: `bg-canvas` fill with a `joint-ring` ring; the vertex filled in the active color at `overlay-joint-active`. Landmarks under `overlay-visibility-min` (0.6) are skipped. `scrim` paints `scrim-0` → `scrim-100`.

**Consumer provides:** `landmarksRef` and `telemetryRef` (refs updated per frame; it redraws on `requestAnimationFrame` without React renders), or static `landmarks`, `angle`, `targetAngle`, `fault`. 33 MediaPipe landmarks in normalized image coordinates. Optional `lever`, `joints`, `increasing`. Colors come from the tokens at runtime.
