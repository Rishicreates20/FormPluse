# FramingGuide

The camera-setup overlay from the spec's frame-side.svg and frame-front.svg: corner brackets, a head-clearance tick and an ankle-floor baseline, plus the framing line.

- Idle: 1.5px dashed (`guide-stroke`) in `guide-idle` (#F4F4F2 at 35%), with "Step back 1 m — Ankles clipped" and an amber dot.
- Locked: once all 33 landmarks exceed `guide-lock-visibility` (0.75), every line goes solid `state-valid` and the line reads "Ready — Stand tall to lock baseline".
- `view="front"` adds a vertical centerline for knee valgus alignment.

**Consumer provides:** `view` (`side` or `front`), `locked`, optional `title` and `detail` for another clipped joint ("Wrists clipped"), `message={false}` to hide the line. It fills its container: place it over the camera video. Always dark.
