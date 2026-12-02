/** Display metadata for exercises, phases and faults, matching the FormPulse designs. */
import type { ExerciseId, Phase } from "./exercises";

export interface ExerciseUi {
  sub: string; // "Knee angle"
  angleLabel: string; // "Knee angle"
  checks: { label: string; codes: string[] }[];
  cues: Partial<Record<Phase, [string, string]>>;
}

export const EXERCISE_UI: Record<ExerciseId, ExerciseUi> = {
  squat: {
    sub: "Knee angle",
    angleLabel: "Knee angle",
    checks: [
      { label: "Torso lean", codes: ["FORWARD_LEAN"] },
      { label: "Knee tracking", codes: ["KNEE_VALGUS"] },
    ],
    cues: {
      IDLE: ["Stand tall", "Side-on or facing the camera"],
      UP: ["Ready", "Start your next rep"],
      DESCENDING: ["Lower", "Sit back, knees over toes"],
      BOTTOM: ["Good depth", "Drive up through your heels"],
      ASCENDING: ["Drive up", "Squeeze at the top"],
    },
  },
  curl: {
    sub: "Elbow angle",
    angleLabel: "Elbow angle",
    checks: [
      { label: "Elbow position", codes: ["ELBOW_DRIFT"] },
      { label: "Body swing", codes: ["BODY_SWING"] },
    ],
    cues: {
      IDLE: ["Arm straight", "Stand side-on to the camera"],
      UP: ["Ready", "Start your next rep"],
      DESCENDING: ["Curl up", "Keep your elbow pinned"],
      BOTTOM: ["Full squeeze", "Lower with control"],
      ASCENDING: ["Lower slowly", "All the way to straight"],
    },
  },
  lunge: {
    sub: "Front knee",
    angleLabel: "Front knee",
    checks: [
      { label: "Torso", codes: ["TORSO_LEAN"] },
      { label: "Front knee", codes: ["KNEE_VALGUS"] },
    ],
    cues: {
      IDLE: ["Stand tall", "Feet under hips"],
      UP: ["Ready", "Step into your next rep"],
      DESCENDING: ["Lower", "Back knee toward the floor"],
      BOTTOM: ["Good depth", "Drive through your front heel"],
      ASCENDING: ["Rise", "Stand tall"],
    },
  },
  pushup: {
    sub: "Elbow angle",
    angleLabel: "Elbow angle",
    checks: [{ label: "Hip line", codes: ["HIP_SAG", "HIP_PIKE"] }],
    cues: {
      IDLE: ["Plank", "Side-on, arms straight"],
      UP: ["Ready", "Start your next rep"],
      DESCENDING: ["Lower", "Chest toward the floor"],
      BOTTOM: ["Good depth", "Push the floor away"],
      ASCENDING: ["Push up", "Keep one straight line"],
    },
  },
  press: {
    sub: "Elbow lockout",
    angleLabel: "Elbow angle",
    checks: [{ label: "Lower back", codes: ["LUMBAR_HYPEREXTENSION"] }],
    cues: {
      IDLE: ["Rack position", "Weights at shoulder height"],
      UP: ["Ready", "Start your next rep"],
      DESCENDING: ["Press", "Drive straight overhead"],
      BOTTOM: ["Locked out", "Lower with control"],
      ASCENDING: ["Lower", "Back to shoulder height"],
    },
  },
};

export const PHASE_LABEL: Record<Phase, string> = {
  IDLE: "Get set",
  UP: "Ready",
  DESCENDING: "Lowering",
  BOTTOM: "Bottom",
  ASCENDING: "Rising",
};

/** Increasing movements read better with their own phase words. */
export function phaseLabel(id: ExerciseId, phase: Phase): string {
  if (id === "press") return ({ DESCENDING: "Pressing", BOTTOM: "Lockout", ASCENDING: "Lowering" } as Record<string, string>)[phase] ?? PHASE_LABEL[phase];
  if (id === "curl") return ({ DESCENDING: "Curling", BOTTOM: "Squeeze", ASCENDING: "Lowering" } as Record<string, string>)[phase] ?? PHASE_LABEL[phase];
  return PHASE_LABEL[phase];
}

export const FAULT_UI: Record<string, { label: string; hint: string }> = {
  FORWARD_LEAN: { label: "Forward lean", hint: "keep your chest up" },
  KNEE_VALGUS: { label: "Knee cave", hint: "push your knees out" },
  SHALLOW_DEPTH: { label: "Shallow depth", hint: "go a little deeper" },
  HIP_SAG: { label: "Hip sag", hint: "brace your core" },
  HIP_PIKE: { label: "Hips too high", hint: "lower your hips" },
  ELBOW_DRIFT: { label: "Elbow drift", hint: "keep your elbows tucked" },
  BODY_SWING: { label: "Body swing", hint: "don't swing your body" },
  INCOMPLETE_CONTRACTION: { label: "Incomplete curl", hint: "curl all the way up" },
  INCOMPLETE_LOCKOUT: { label: "Incomplete lockout", hint: "lock out fully overhead" },
  LUMBAR_HYPEREXTENSION: { label: "Back arch", hint: "don't arch your lower back" },
  TORSO_LEAN: { label: "Torso lean", hint: "keep your torso upright" },
};

export const faultLabel = (code: string) => FAULT_UI[code]?.label ?? code.toLowerCase().replaceAll("_", " ");

export function fmtClock(ms: number) {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}

export function fmtDuration(s: number) {
  if (s < 60) return `${Math.round(s)} s`;
  const m = Math.floor(s / 60);
  return `${m} min ${Math.round(s % 60)} s`;
}

export function dayLabel(ts: number, now = Date.now()) {
  const d = new Date(ts);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date(now)) - start(d)) / 86400000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  if (diff < 7) return d.toLocaleDateString(undefined, { weekday: "long" });
  return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

/** Score colour class: lime for good, amber for middling, coral for poor. */
export function scoreTone(score: number | null | undefined) {
  if (score == null) return "text-muted";
  if (score >= 80) return "text-accent-text";
  if (score >= 60) return "text-partial-text";
  return "text-fault-text";
}
