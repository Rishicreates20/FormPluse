# ExerciseSelectorCard

A full-width row for choosing the movement: name and tracked joint on the left, the target badge and the recommended camera view on the right.

- Unselected: `bg-surface`, `border-hairline`, `border-hover` on hover. Selected: 1px `border-active` on `bg-surface-selected`, and `aria-pressed="true"`.
- Name in `selector-name` (uppercase mono); joint in 12px sans `text-secondary`; badges in `micro`.

**Consumer provides:** `name`, `jointLabel`, `targetBadge` (≤ 95°), `recommendedView` (`SIDE` or `FRONT`), `selected`, `onSelect`. Stack the cards with `space-2`; one is always selected. Use FRONT only where the check needs it, such as squat knee valgus.
