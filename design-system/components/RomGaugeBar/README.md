# RomGaugeBar

The tracked joint's live angle against its target: label and angle on the left, TARGET on the right, and a 6px track with a target marker.

- The track runs from `startAngle` to 25% past the target, so the target marker (`state-valid`) sits at 80% of it.
- Fill is `text-primary` while moving and snaps to `state-valid` once depth is hit; TARGET turns `state-valid-ink`.
- Movements whose angle grows into the rep (shoulder press) are detected from start < target and read TARGET ≥ 165°.

**Consumer provides:** `currentAngle`, `startAngle` (default 170), `targetAngle` (default 95), `label` (KNEE, ELBOW), optional `increasing`. On the HUD it sits in the glass ROM dock with the Torso / Knees / Conf footer. The fill moves over 75ms, linear.
