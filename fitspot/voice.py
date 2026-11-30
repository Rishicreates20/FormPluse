"""Non-blocking voice callouts with a global throttle (max 1 cue per 3 s).

Uses pyttsx3 (offline text-to-speech) on a background thread so speaking
never stalls the video loop. If pyttsx3 isn't installed, cues are printed.
"""
from __future__ import annotations

import queue
import threading
import time


class VoiceCoach:
    def __init__(self, enabled: bool = True, min_interval_s: float = 3.0, clock=time.monotonic):
        self.min_interval_s = min_interval_s
        self.clock = clock
        self._last = -1e9
        self._q: queue.Queue = queue.Queue(maxsize=1)
        self._engine_ok = False
        self.spoken: list[str] = []
        if enabled:
            try:
                import pyttsx3  # noqa: F401
                self._engine_ok = True
                threading.Thread(target=self._worker, daemon=True).start()
            except Exception:
                print("Voice cues: pyttsx3 not available (pip install pyttsx3); "
                      "cues will be printed instead.")
        self.enabled = enabled

    def say(self, text: str) -> bool:
        """Queue a cue unless one was spoken in the last min_interval_s. Returns True if queued."""
        if not self.enabled or not text:
            return False
        now = self.clock()
        if now - self._last < self.min_interval_s:
            return False
        self._last = now
        self.spoken.append(text)
        if not self._engine_ok:
            print(f"[voice] {text}")
            return True
        try:
            self._q.put_nowait(text)
        except queue.Full:
            return False
        return True

    def _worker(self):
        import pyttsx3
        engine = pyttsx3.init()
        engine.setProperty("rate", 185)
        while True:
            text = self._q.get()
            try:
                engine.say(text)
                engine.runAndWait()
            except Exception:
                pass
