# ClipTile

A muted, looping footage tile with a mono caption bar: what the clip is, and its frame rate, length and resolution.

**Consumer provides:** `src`, `poster`, `width` and `height` (pixel size, for the aspect ratio), `title`, `meta`, optional `autoPlay={false}` and `style`. Clips autoplay muted unless the viewer prefers reduced motion; each has its own PAUSE / PLAY control. The caption sits below the picture, never over it, because the footage carries its own overlay. Clips live in the Footage asset group.
