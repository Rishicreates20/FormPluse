/**
 * The shapes the FormPulse screens are fed (design system "Engine" section):
 * TelemetrySnapshot for the live HUD and RepRecord for Set Review, plus the
 * mapping from this app's engine (exercises.ts / tracker.ts) into them.
 */
import { EXERCISES, type ExerciseId, type Fault, type Phase, type SetSummary } from "./exercises";
import type { SetRecord } from "./history";
import { SIDES, type Side } from "./pose";
import type { Snapshot, Tracker } from "./tracker";

export interface ActiveFault {
  code: string;
  cue: string;
  detail: string;
  tone?: "warn" | "fault";
}

export interface DockItem {
  label: string;
  value: string;
  tone?: "valid" | "warn" | "fault" | "primary";
}

export interface TelemetrySnapshot {
  exercise: string;
  setNumber: number;
  elapsedSec: number;
  validReps: number;
  partialReps: number;
  phase: string;
  primaryAngle: number | null;
  targetAngle: number;
  startAngle: number;
  increasing?: boolean;
  torsoAngle?: number;
  torsoLimit?: number;
  kneesAligned?: boolean;
  /** Dock footer readouts; defaults to Torso / Knees / Conf when absent. */
  dock?: DockItem[];
  tempoSec: number;
  confidence: number;
  activeFault: ActiveFault | null;
}

export interface RepRecord {
  repNumber: number;
  isValid: boolean;
  minAngle: number;
  tempoSec: number;
  faults: string[];
  timestampSec: number;
}

export interface FaultMark {
  timestampSec: number;
  code: string;
  label?: string;
}

/** Review titles and coaching cues per fault code (design FAULT_LABELS). */
export const FAULT_LABELS: Record<string, { title: string; cue: string; tone?: "warn" | "fault"; live: string }> = {
  TORSO_LEAN: { title: "Torso lean > 30°", cue: "Brace core and keep chest proud out of the hole", live: "CHEST UP" },
  SHALLOW_DEPTH: { title: "Depth short of target", cue: "Sink lower before driving up", tone: "warn", live: "SINK LOWER" },
  KNEE_VALGUS: { title: "Knee cave (valgus)", cue: "Drive knees outward over second toe", live: "PUSH KNEES OUT" },
  FORWARD_LEAN: { title: "Torso lean > 50°", cue: "Brace core and keep chest proud out of the hole", live: "CHEST UP" },
  HIP_SAG: { title: "Hip sag", cue: "Brace your core so shoulder, hip and ankle stay in line", live: "BRACE CORE" },
  HIP_PIKE: { title: "Hip pike", cue: "Lower your hips into one line", live: "LOWER HIPS" },
  INCOMPLETE_CONTRACTION: { title: "Contraction > 45°", cue: "Curl all the way up", tone: "warn", live: "CURL HIGHER" },
  ELBOW_DRIFT: { title: "Elbow drift", cue: "Keep your elbows tucked", live: "TUCK ELBOWS" },
  BODY_SWING: { title: "Torso swing", cue: "Keep the torso still through the curl", live: "STAY STILL" },
  INCOMPLETE_LOCKOUT: { title: "Lockout < 150°", cue: "Lock out fully overhead", tone: "warn", live: "LOCK OUT" },
  LUMBAR_HYPEREXTENSION: { title: "Lower-back arch > 15°", cue: "Keep ribs down; don't lean back to press", live: "RIBS DOWN" },
};

export const faultTitle = (code: string) => FAULT_LABELS[code]?.title ?? code.replaceAll("_", " ").toLowerCase();
export const isWarnCode = (code: string) => FAULT_LABELS[code]?.tone === "warn";

/** Selector card copy per exercise (design ExerciseSelectorCard). */
export const EXERCISE_CARD: Record<ExerciseId, { name: string; joint: string; jointShort: string; target: string; view: string }> = {
  squat: { name: "Squat", joint: "Knee · hip–knee–ankle", jointShort: "KNEE", target: "≤ 95°", view: "SIDE" },
  pushup: { name: "Push-up", joint: "Elbow · shoulder–elbow–wrist", jointShort: "ELBOW", target: "≤ 90°", view: "SIDE" },
  curl: { name: "Bicep curl", joint: "Elbow · shoulder–elbow–wrist", jointShort: "ELBOW", target: "≤ 45°", view: "SIDE" },
  press: { name: "Shoulder press", joint: "Elbow · rises from rack < 118°", jointShort: "ELBOW", target: "≥ 150°", view: "SIDE" },
  lunge: { name: "Lunge", joint: "Front knee · hip–knee–ankle", jointShort: "KNEE", target: "≤ 115°", view: "ANY" },
};

export const EXERCISE_ORDER: ExerciseId[] = ["squat", "pushup", "curl", "press", "lunge"];

/** "auto" = let the pose-based detector (lib/autodetect.ts) pick the exercise. */
export type ExerciseChoice = ExerciseId | "auto";
export const AUTO_CARD = { name: "Auto-detect", joint: "Just start moving · we name the exercise", target: "AUTO", view: "ANY" };

const PHASES: Record<ExerciseId, Record<Phase, string>> = {
  squat: { IDLE: "READY", UP: "READY", DESCENDING: "LOWERING", BOTTOM: "BOTTOM", ASCENDING: "DRIVING" },
  lunge: { IDLE: "READY", UP: "READY", DESCENDING: "LOWERING", BOTTOM: "BOTTOM", ASCENDING: "DRIVING" },
  pushup: { IDLE: "READY", UP: "READY", DESCENDING: "LOWERING", BOTTOM: "BOTTOM", ASCENDING: "PRESSING" },
  curl: { IDLE: "READY", UP: "READY", DESCENDING: "CURLING", BOTTOM: "SQUEEZE", ASCENDING: "LOWERING" },
  press: { IDLE: "READY", UP: "READY", DESCENDING: "PRESSING", BOTTOM: "LOCKOUT", ASCENDING: "LOWERING" },
};
export const phaseWord = (id: ExerciseId, p: Phase) => PHASES[id][p];

export function thresholdsOf(id: ExerciseId) {
  const ex = EXERCISES.find((e) => e.id === id)!.create();
  const [up, , bottom, , partialMax] = ex.thresholds;
  return { start: up, target: bottom, partialMax, increasing: !ex.decreasing, joints: ex.joints };
}

/** The three landmark indices of the tracked lever on the given side. */
export function leverFor(tracker: Tracker, side: Side | null): [number, number, number] | null {
  if (!side) return null;
  const [a, b, c] = tracker.exercise.joints;
  return [SIDES[side][a], SIDES[side][b], SIDES[side][c]];
}

export function jointsFor(tracker: Tracker, side: Side | null): number[] | undefined {
  if (!side) return undefined;
  const names = [...tracker.exercise.joints, ...tracker.exercise.extraJoints];
  return [...new Set(names.map((n) => SIDES[side][n]))];
}

function liveFault(f: Fault | undefined): ActiveFault | null {
  if (!f) return null;
  const meta = FAULT_LABELS[f.code];
  const detail = f.message.includes(":") ? f.message.split(":").slice(1).join(":").trim() : f.message;
  return {
    code: f.code,
    cue: meta?.live ?? f.code.replaceAll("_", " "),
    detail: detail.charAt(0).toUpperCase() + detail.slice(1),
    tone: f.severity === "CRITICAL" && meta?.tone !== "warn" ? "fault" : "warn",
  };
}

export function toTelemetry(id: ExerciseId, setNumber: number, tracker: Tracker, snap: Snapshot): TelemetrySnapshot {
  const th = thresholdsOf(id);
  const res = tracker.lastResult;
  // Only debounced CRITICAL faults get the banner; warnings stay in the dock.
  const crit = res?.faults.find((f) => f.severity === "CRITICAL");
  const dock: DockItem[] = snap.checks.map((c) => ({
    label: c.label,
    value: c.severity === "OK" ? "OK" : c.severity === "WARNING" ? "WATCH" : "FAULT",
    tone: c.severity === "OK" ? "valid" : c.severity === "WARNING" ? "warn" : "fault",
  }));
  dock.push({ label: "Conf", value: `${Math.round(snap.confidence * 100)}%`, tone: "primary" });
  return {
    exercise: EXERCISE_CARD[id].name.toUpperCase(),
    setNumber,
    elapsedSec: Math.floor(snap.elapsedMs / 1000),
    validReps: snap.reps,
    partialReps: snap.partials,
    phase: phaseWord(id, snap.phase),
    primaryAngle: snap.angle != null && !Number.isNaN(snap.angle) ? snap.angle : null,
    targetAngle: th.target,
    startAngle: th.start,
    increasing: th.increasing,
    dock,
    tempoSec: snap.tempoS ?? 0,
    confidence: snap.confidence,
    activeFault: res?.visible === false ? null : liveFault(crit),
  };
}

/** Set Review rows from a saved record. Partial reps get their own running number. */
export function repsOf(rec: SetRecord): RepRecord[] {
  const tl = rec.timeline ?? [];
  return rec.summary.reps.map((r, i) => ({
    repNumber: i + 1,
    isValid: r.valid,
    minAngle: Math.round(r.extreme_angle),
    tempoSec: r.duration_s,
    faults: r.valid ? r.faults : [...new Set([...r.faults, partialCode(rec.exercise)])],
    timestampSec: tl[i] ? tl[i].endMs / 1000 : 0,
  }));
}

export function partialCode(id: ExerciseId) {
  return id === "curl" ? "INCOMPLETE_CONTRACTION" : id === "press" ? "INCOMPLETE_LOCKOUT" : "SHALLOW_DEPTH";
}

/** Fault dots for the Video Check timeline, one per rep and code. */
export function faultMarks(summary: SetSummary, reps: RepRecord[]): FaultMark[] {
  const out: FaultMark[] = [];
  const seen = new Set<string>();
  for (const e of summary.form_events) {
    const key = `${e.rep_number}|${e.fault_code}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ timestampSec: e.timestamp_ms / 1000, code: e.fault_code, label: faultTitle(e.fault_code) });
  }
  for (const r of reps) if (!r.isValid) out.push({ timestampSec: r.timestampSec - r.tempoSec / 2, code: "PARTIAL", label: "Partial rep" });
  return out.sort((a, b) => a.timestampSec - b.timestampSec);
}

export const pad2 = (n: number) => String(Math.max(0, Math.floor(n || 0))).padStart(2, "0");
export const formatTime = (sec: number) => {
  const s = Math.max(0, Math.floor(sec || 0));
  return pad2(Math.floor(s / 60)) + ":" + pad2(s % 60);
};
