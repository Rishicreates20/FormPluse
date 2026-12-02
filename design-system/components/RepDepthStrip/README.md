# RepDepthStrip

A vertical bar sparkline of the set: one bar per rep, height = depth, with the bottom angle above and the rep number below.

- Bar height = (start − bottom angle) / 90, clamped to 25–100% of the 64px well (`bg-sunken`).
- `state-valid` clean, `state-warn` partial, `state-fault` faulted.

**Consumer provides:** `reps` (`RepRecord[]`: `repNumber`, `isValid`, `minAngle`, `faults`), `targetAngle`, optional `startAngle`, `title`. Each bar has an accessible label with rep, angle and state.
