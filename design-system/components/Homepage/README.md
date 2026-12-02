# Homepage

The Home page, rebuilt from the handoff copy: app bar, hero, footage rail, engine pipeline, thresholds, the two live screens, and video upload.

Order and content, top to bottom:

1. `AppBar` with Live active and the ON-DEVICE · 60 FPS pill. This pill is the page's only privacy statement.
2. Hero: eyebrow of the four exercises, `display` line "Real-time joint tracking. Zero cloud video." (second sentence in `ink-muted`), `body` "Count valid reps, catch form breakdown, and audit ROM set by set.", then Start Session (primary) and Upload Video (secondary). Beside it, a spec sheet of real engine numbers (33 landmarks, 8-frame debounce, ≤ 95°, 1.2 Hz).
3. Footage rail: the four Footage clips in `ClipTile`s at equal height (flex grow = aspect ratio), captioned with exercise, FPS and length.
4. How a set is read: the six pipeline stages, numbered because they run in order.
5. Thresholds: one row per exercise with valid zone in `valid-ink`, partial zone in `warning-ink`, and fault codes as mono chips.
6. Color means the body moved: the state legend beside a live `LiveWorkoutHud` (running the squat demo) and a scrollable `SetSummary`.
7. Upload: one line of context and `UploadZone`.
8. Footer: wordmark, scope, pill.

The page follows the viewer's theme; the HUD, review and footage stay dark. Don't put HUD components over the footage clips: they already carry the legacy overlay.
