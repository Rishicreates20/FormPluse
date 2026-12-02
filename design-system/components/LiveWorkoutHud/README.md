# LiveWorkoutHud

The live workout screen (spec section 07): camera video, skeleton overlay and scrim, SessionBar, the valid-rep and phase MetricTiles, then FaultBanner, the ROM dock and End Set.

Layout, top to bottom: SessionBar · MetricTile hero (left) and MetricTile phase (right) at `space-4` · the middle left clear so the athlete is visible · FaultBanner (only while a fault is active), the glass ROM dock (RomGaugeBar + Torso / Knees / Conf) and a full-width primary ■ END SET, `space-2_5` apart and `space-5` from the bottom.

**Consumer provides:** `telemetry` (`TelemetrySnapshot` from the engine), `landmarksRef`, `videoRef` or `videoSrc` (+ `poster`), `isMuted`, `onToggleMute`, `onEndSet`, `onClose`, optional `fps` (else measured), `joint`, `lever`. Update React state at 10–20 Hz; the overlay reads `landmarksRef` on its own frame. Always dark; give it `height: 100dvh`.

The preview runs the spec's `SquatFormEngine` on a synthetic side-on squat: a partial third rep and a torso-lean fault on the fourth.
