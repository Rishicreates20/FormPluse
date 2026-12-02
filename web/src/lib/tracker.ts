/**
 * Ties one exercise set together: feeds pose frames into the exercise engine,
 * speaks cues, keeps a cue log, and (for uploaded videos) records the
 * per-frame skeleton so the review screen can replay it over the video.
 */
import type { Vec } from "./geometry";
import { EXERCISES, type Exercise, type ExerciseId, type FrameResult, type Phase, type Severity } from "./exercises";
import { checkFraming, type FramingCheck } from "./framing";
import type { PoseFrame } from "./poseEngine";
import { EXERCISE_UI, FAULT_UI, type ExerciseUi } from "./ui";
import type { VoiceCoach } from "./voice";

export interface CueLogEntry {
  text: string;
  tone: "good" | "partial" | "fault";
  tMs: number;
}

export interface CheckState {
  label: string;
  severity: Severity;
}

export interface Snapshot {
  reps: number;
  partials: number;
  faultsFlagged: number;
  phase: Phase;
  progress: number;
  angle: number | null;
  severity: Severity;
  cueTitle: string;
  cueText: string;
  cueTone: "neutral" | "good" | "partial" | "fault";
  checks: CheckState[];
  framing: FramingCheck;
  bodyVisible: number;
  confidence: number;
  tempoS: number | null;
  elapsedMs: number;
}

export interface RecordedFrame {
  t: number;
  pts: number[]; // flattened normalised x,y for 33 landmarks
  vis: number[];
  severity: Severity;
  side: "left" | "right" | null;
  angle: number | null;
}

export class Tracker {
  readonly exercise: Exercise;
  readonly ui: ExerciseUi;
  cueLog: CueLogEntry[] = [];
  frames: RecordedFrame[] = [];
  lastResult: FrameResult | null = null;
  private startMs: number | null = null;

  constructor(
    readonly id: ExerciseId,
    /** Settable so buffered frames can be replayed silently before going live. */
    public voice: VoiceCoach | null,
    private record = false,
  ) {
    this.exercise = EXERCISES.find((e) => e.id === id)!.create();
    this.ui = EXERCISE_UI[id];
  }

  get target(): string {
    const [, , bottom] = this.exercise.thresholds;
    return this.exercise.decreasing ? `≤ ${bottom}°` : `≥ ${bottom}°`;
  }

  /** Framing only (setup screen). */
  frame(frame: PoseFrame | null, aspect: number) {
    return checkFraming(this.id, frame?.norm ?? null, frame?.visibility ?? null, aspect);
  }

  update(frame: PoseFrame | null, tMs: number, aspect: number): Snapshot {
    this.startMs ??= tMs;
    const ex = this.exercise;
    const res = ex.update(frame?.pose ?? null, tMs);
    this.lastResult = res;
    const rel = tMs - this.startMs;

    if (res.event === "rep" || res.event === "partial") {
      const rec = ex.counter.lastRecord!;
      const n = rec.valid ? rec.number : ex.reps + 1;
      if (!rec.faults.length) {
        this.log(`Rep ${n} · full depth`, "good", rel);
        this.voice?.say(String(ex.reps));
      } else if (!rec.valid) {
        this.log(`Rep ${n} · partial, ${FAULT_UI[ex.partialFault.code]?.hint ?? "go further"}`, "partial", rel);
      } else {
        const f = rec.faults[0];
        this.log(`Rep ${n} · ${FAULT_UI[f]?.hint ?? f}`, "fault", rel);
        this.voice?.say(String(ex.reps));
      }
    }
    for (const cue of res.newCues) this.voice?.say(cue);

    if (this.record && frame) {
      this.frames.push({
        t: tMs,
        pts: frame.norm.flatMap((p) => [p[0], p[1]]),
        vis: frame.visibility.map((v) => Math.round(v * 100) / 100),
        severity: res.visible ? res.severity : "OK",
        side: res.side,
        angle: res.angle,
      });
    }

    // Cue banner: live fault > rep message > phase cue.
    let cueTitle: string, cueText: string, cueTone: Snapshot["cueTone"];
    const phaseCue = this.ui.cues[res.phase] ?? ["", ""];
    if (!res.visible) {
      [cueTitle, cueText, cueTone] = ["Step into view", res.message, "partial"];
    } else if (res.faults.length) {
      const f = res.faults[0];
      [cueTitle, cueText, cueTone] = [FAULT_UI[f.code]?.label ?? f.code, f.message, f.severity === "CRITICAL" ? "fault" : "partial"];
    } else if (res.message.startsWith("Rep ") || res.messageSeverity === "CRITICAL") {
      [cueTitle, cueText, cueTone] = [res.messageSeverity === "OK" ? "Nice rep" : "Check that rep", res.message, res.messageSeverity === "OK" ? "good" : "partial"];
    } else {
      [cueTitle, cueText] = phaseCue;
      cueTone = res.phase === "BOTTOM" ? "good" : "neutral";
    }

    const activeCodes = new Map(res.faults.map((f) => [f.code, f.severity]));
    const checks = this.ui.checks.map((c) => {
      const sevs = c.codes.map((code) => activeCodes.get(code)).filter(Boolean) as Severity[];
      return { label: c.label, severity: sevs.includes("CRITICAL") ? "CRITICAL" : sevs.length ? "WARNING" : "OK" } as CheckState;
    });

    const recs = ex.counter.records.filter((r) => r.valid);
    const vis = frame?.visibility ?? [];
    return {
      reps: ex.reps,
      partials: ex.partials,
      faultsFlagged: ex.events.length,
      phase: res.phase,
      progress: res.progress,
      angle: res.angle,
      severity: res.severity,
      cueTitle,
      cueText,
      cueTone,
      checks,
      framing: this.frame(frame, aspect),
      bodyVisible: vis.filter((v) => v >= 0.5).length,
      confidence: vis.length ? vis.reduce((a, b) => a + b, 0) / vis.length : 0,
      tempoS: recs.length ? recs[recs.length - 1].durationS : null,
      elapsedMs: rel,
    };
  }

  private log(text: string, tone: CueLogEntry["tone"], tMs: number) {
    this.cueLog = [{ text, tone, tMs }, ...this.cueLog].slice(0, 30);
  }
}

/** Nearest recorded frame at or before t (binary search). */
export function frameAt(frames: RecordedFrame[], t: number): RecordedFrame | null {
  let lo = 0, hi = frames.length - 1, best = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (frames[mid].t <= t) {
      best = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return best >= 0 ? frames[best] : null;
}

export const unflatten = (flat: number[]): Vec[] => Array.from({ length: flat.length / 2 }, (_, i) => [flat[2 * i], flat[2 * i + 1]]);

/** Rep timeline (start/end per rep) from the live counter. */
export function repTimeline(ex: Exercise) {
  return ex.counter.records.map((r) => ({
    startMs: Math.round(r.tEndMs - r.durationS * 1000),
    endMs: Math.round(r.tEndMs),
    valid: r.valid,
    faults: r.faults,
  }));
}

/** Angle bar fill (0..1) where `TARGET_MARK` is the target angle. */
export const TARGET_MARK = 0.85;
export function angleFill(ex: Exercise, angle: number | null) {
  if (angle == null || Number.isNaN(angle)) return 0;
  const [up, , bottom] = ex.thresholds;
  const f = (up - angle) / (up - bottom);
  return Math.max(0, Math.min(1, f * TARGET_MARK));
}
