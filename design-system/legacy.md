# Legacy overlay

The v1.0 OpenCV overlay in `fitspot/overlay.py` is what this system replaces. Its values are recorded here so the Python app can be migrated token by token; don't use them in new UI. A frame of it is in the **Legacy** asset group, and the Footage clips show it in motion.

## Extracted palette

OpenCV stores colors as BGR; hex below is converted to RGB.

| Constant | BGR in code | Hex | Role in the overlay | Replace with |
|---|---|---|---|---|
| `GREEN` | (80, 220, 100) | #64dc50 | Sound form: tracked limb, arc, depth bar at 100% | `state-valid` (fill), `state-valid-ink` (text) |
| `AMBER` | (0, 180, 255) | #ffb400 | Within 20% of a fault limit | `state-warn`, `state-warn-ink` |
| `RED` | (60, 60, 235) | #eb3c3c | Active fault: limb, toast text, banner stripe | `state-fault`, `state-fault-ink` |
| `YELLOW` | (0, 215, 255) | #ffd700 | Exercise name, joint dots, filling depth bar | retired: titles are `text-primary`, joints are `joint-ring` rings, the ROM fill is `text-primary` until target |
| `WHITE` | (255, 255, 255) | #ffffff | Untracked bones, rep count, text | `bone-neutral` for bones, `text-primary` for text |
| `GREY` | (160, 160, 160) | #a0a0a0 | Face points, counters, phase, FPS | `text-secondary` |
| `DARK` | (25, 25, 25) | #191919 | Panel, toast and banner fill; 3px text outline | `bg-surface-glass`, `fault-banner-bg` |

## Extracted layout and type

- Font: Hershey Simplex (`cv2.FONT_HERSHEY_SIMPLEX`), outlined with `DARK` for legibility. Replace with JetBrains Mono, tabular numerals.
- Everything scales from a 720p reference (`s = height / 720`).
- Top-left panel 340 × 150 at 60% `DARK`: exercise name (yellow, 0.8), REPS n (white, 1.6), "clean n partial n" (grey, 0.6). Becomes the hero `MetricTile` (valid count only; partial underneath) plus the exercise in `SessionBar`.
- Right depth bar 30 × 300 with a 2px grey outline, filling yellow then green, % above and phase below. Becomes `RomGaugeBar` in the bottom dock and the phase `MetricTile` top-right.
- Fault toasts centred at the top, up to three, 70% `DARK` with a 6px colored stripe on the left. Retired: colored side stripes and stacked toasts. One `FaultBanner` above the ROM dock.
- Bottom banner 60px at 65% `DARK` with a 10px colored stripe and the message in color. Retired: the thick tinted banner is replaced by `FaultBanner` and `FramingGuide`.
- Angle arc radius 35 × s at the vertex, numeric readout beside it, no units. Becomes the 26px arc and a degree-suffixed label pill (`SkeletonOverlay`).
- Joints under 0.5 visibility were hidden; now 0.6 (`overlay-visibility-min`).

## Severity mapping

`OK`, `WARNING`, `CRITICAL` in `fitspot/exercises.py` map to the tracking/valid, warn and fault states. Amber still means "within 20% of a fault limit" (`graded()`), and a fault still needs 8 frames before it shows.
