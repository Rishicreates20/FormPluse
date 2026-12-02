# VideoTimelineScrubber

The Video Check playback bar: rep blocks laid along the timeline, a playhead, and 6px coral fault dots that jump to the fault's timestamp.

- Rep blocks run from (timestamp − tempo) to timestamp on `bg-sunken`: `state-valid` clean, `state-warn` partial, `state-fault` faulted.
- Fault dots are `state-fault` buttons under the track, each named "Jump to Torso lean at 00:51".
- The track is a keyboard slider: ← → step one second, Home and End jump to the ends. A click seeks to that point.

**Consumer provides:** `durationSec`, `currentSec` (from the video's `timeupdate`), `reps` (`RepRecord[]`), `faults` (`[{ timestampSec, code, label? }]`), `onSeek(sec)` (set `video.currentTime`).
