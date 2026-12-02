# MetricTile

A label over a tabular number: the valid-rep readout on the HUD (`size="hero"`), the phase readout, and the four metrics on Set Review.

- Label: `section-header`, uppercase, `text-secondary`.
- Value: `rep-hero` (48px) at `size="hero"`, `metric` (20px) at `sm`. `tone` colors the value with `state-valid-ink`, `state-warn-ink` or `state-fault-ink`; `muted` uses `text-secondary`.
- Sublabel: `micro`, `text-secondary` (0 partial, 0.8s tempo); pass a node to color part of it.
- Surface: `glass` (default, over video: `bg-surface-glass` + blur-glass) or `solid` (`bg-surface`, on Set Review).

**Consumer provides:** `label`, `value` (pre-formatted: zero-padded counts, ° and s attached), optional `sublabel`, `tone`, `size`, `align` (`right` for the top-right HUD tile), `surface`.
