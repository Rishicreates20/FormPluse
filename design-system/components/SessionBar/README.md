# SessionBar

The bar across the top of the live camera: close (X), the live dot with EXERCISE · SET n · mm:ss, the ON-DEVICE pill, and the voice toggle (Volume2 TTS / VolumeX MUTED).

**Consumer provides:** `exercise`, `setNumber`, `elapsedSec`, `fps`, `muted`, `onToggleMute`, `onClose`. It sits on `bg-bar` with blur-glass and a `border-hairline` bottom border, always dark. The pill drops out below 640px so the title never wraps. Voice cues are spoken at most once every 3 seconds; the toggle never changes what is shown.
