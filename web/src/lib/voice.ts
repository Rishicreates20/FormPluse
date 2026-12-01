/**
 * Non-blocking voice callouts via the Web Speech API, throttled globally to
 * at most one cue per 3 seconds (spec section 4). Port of fitspot/voice.py.
 */
export type Speaker = (text: string) => void;

export function webSpeechSpeaker(): Speaker | null {
  if (typeof window === "undefined" || !("speechSynthesis" in window)) return null;
  return (text) => {
    const u = new SpeechSynthesisUtterance(text);
    u.rate = 1.05;
    window.speechSynthesis.cancel(); // never queue up stale cues
    window.speechSynthesis.speak(u);
  };
}

export class VoiceCoach {
  enabled = true;
  spoken: string[] = [];
  private last = -Infinity;

  constructor(
    private speaker: Speaker | null = webSpeechSpeaker(),
    readonly minIntervalMs = 3000,
    private clock: () => number = () => performance.now(),
  ) {}

  /** Speak unless a cue was spoken in the last minIntervalMs. Returns true if spoken. */
  say(text: string, { force = false } = {}): boolean {
    if (!this.enabled || !text) return false;
    const now = this.clock();
    if (!force && now - this.last < this.minIntervalMs) return false;
    this.last = now;
    this.spoken.push(text);
    this.speaker?.(text);
    return true;
  }
}
