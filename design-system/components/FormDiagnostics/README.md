# FormDiagnostics

The Set Review list of what went wrong, one row per fault code: a measured title, a one-line coaching cue, and the reps it happened on.

- Title in `label` mono ("Torso lean > 45°"); cue in `body` Geist, `text-secondary` ("Brace core and keep chest proud out of the hole").
- Rep badge: `state-fault-soft` / `state-fault-border` / `state-fault-ink`; partial-type codes (SHALLOW_DEPTH, INCOMPLETE_CONTRACTION, INCOMPLETE_LOCKOUT) use the `state-warn-*` set.
- With no faults: one `state-valid-soft` line with Check, "Clean set — zero biomechanical faults flagged."

**Consumer provides:** `reps` (`RepRecord[]`, grouped by code in first-seen order) or `faults` (`[{ code, reps }]`), optional `labels` (`{ CODE: { title, cue, tone } }`) and `title`. Built-in labels cover every v1.0 code.
