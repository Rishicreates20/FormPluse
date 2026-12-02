/**
 * Guided workout plans: a plan is a list of steps (exercise × sets × reps,
 * with rest between sets). Running a plan walks through every set in order,
 * with a rest timer and voice cues in between. Plans and finished workouts
 * are kept in this browser and, when signed in, in the account (plansCloud.ts).
 */
import type { ExerciseId } from "./exercises";
import { EXERCISE_CARD } from "./telemetry";

export interface PlanStep {
  exercise: ExerciseId;
  sets: number;
  reps: number;
  /** Rest after each set of this step, in seconds. */
  restSec: number;
}

export interface Plan {
  id: string;
  name: string;
  steps: PlanStep[];
  /** Built-in plans ship with the app and can't be edited or deleted. */
  builtIn?: boolean;
  /** Deleted plans are kept as hidden tombstones so the deletion syncs. */
  archived?: boolean;
  updatedAt: number;
  synced?: boolean;
}

/** One set inside a running workout. */
export interface SetSlot {
  index: number;
  stepIndex: number;
  exercise: ExerciseId;
  setInStep: number;
  setsInStep: number;
  reps: number;
  /** Rest after this set; 0 after the last set of the workout. */
  restSec: number;
}

export interface SlotResult {
  slot: number;
  setId: string | null;
  validReps: number;
  partialReps: number;
  formScore: number | null;
  skipped?: boolean;
}

export interface WorkoutRun {
  id: string;
  planId: string;
  planName: string;
  startedAt: number;
  finishedAt?: number;
  totalSets: number;
  results: SlotResult[];
  synced?: boolean;
}

export const LIMITS = { sets: [1, 10], reps: [1, 50], rest: [0, 300], steps: 12, name: 60 } as const;
export const REST_CHOICES = [0, 15, 30, 45, 60, 75, 90, 120, 180];

export const BUILT_IN_PLANS: Plan[] = [
  {
    id: "builtin-starter",
    name: "Full body starter",
    builtIn: true,
    updatedAt: 0,
    steps: [
      { exercise: "squat", sets: 2, reps: 10, restSec: 60 },
      { exercise: "pushup", sets: 2, reps: 8, restSec: 60 },
      { exercise: "lunge", sets: 2, reps: 10, restSec: 60 },
    ],
  },
  {
    id: "builtin-legs",
    name: "Leg day",
    builtIn: true,
    updatedAt: 0,
    steps: [
      { exercise: "squat", sets: 3, reps: 12, restSec: 75 },
      { exercise: "lunge", sets: 3, reps: 10, restSec: 75 },
    ],
  },
  {
    id: "builtin-upper",
    name: "Upper body",
    builtIn: true,
    updatedAt: 0,
    steps: [
      { exercise: "pushup", sets: 3, reps: 10, restSec: 60 },
      { exercise: "press", sets: 3, reps: 10, restSec: 60 },
      { exercise: "curl", sets: 3, reps: 12, restSec: 45 },
    ],
  },
  {
    id: "builtin-quick",
    name: "Quick ten",
    builtIn: true,
    updatedAt: 0,
    steps: [
      { exercise: "squat", sets: 1, reps: 15, restSec: 30 },
      { exercise: "pushup", sets: 1, reps: 10, restSec: 30 },
      { exercise: "curl", sets: 1, reps: 12, restSec: 30 },
      { exercise: "lunge", sets: 1, reps: 10, restSec: 30 },
    ],
  },
];

const clamp = (n: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, Math.round(Number.isFinite(n) ? n : lo)));

export function normalizeStep(s: PlanStep): PlanStep {
  return { exercise: s.exercise, sets: clamp(s.sets, LIMITS.sets), reps: clamp(s.reps, LIMITS.reps), restSec: clamp(s.restSec, LIMITS.rest) };
}

/** Flatten a plan into the ordered list of sets a run walks through. */
export function expandPlan(plan: Pick<Plan, "steps">): SetSlot[] {
  const out: SetSlot[] = [];
  plan.steps.forEach((raw, stepIndex) => {
    const s = normalizeStep(raw);
    for (let i = 1; i <= s.sets; i++) {
      out.push({ index: out.length, stepIndex, exercise: s.exercise, setInStep: i, setsInStep: s.sets, reps: s.reps, restSec: s.restSec });
    }
  });
  if (out.length) out[out.length - 1].restSec = 0;
  return out;
}

export interface PlanStats {
  sets: number;
  reps: number;
  /** Rough length: about 3 s per rep, plus rest and ~15 s of setup per set. */
  estMinutes: number;
}

export function planStats(plan: Pick<Plan, "steps">): PlanStats {
  const slots = expandPlan(plan);
  const reps = slots.reduce((a, s) => a + s.reps, 0);
  const sec = slots.reduce((a, s) => a + s.reps * 3 + s.restSec + 15, 0);
  return { sets: slots.length, reps, estMinutes: Math.max(1, Math.round(sec / 60)) };
}

export const exerciseName = (id: ExerciseId) => EXERCISE_CARD[id].name;

/** Plural, lower-case name for voice cues ("10 squats"). */
export function spokenExercise(id: ExerciseId, reps: number) {
  const one = { squat: "squat", pushup: "push-up", curl: "curl", press: "shoulder press", lunge: "lunge" }[id];
  if (reps === 1) return one;
  return id === "press" ? "shoulder presses" : one + "s";
}

/** Cue spoken when the camera locks on before a set. */
export function setIntroCue(slot: SetSlot, total: number) {
  const which = slot.index === total - 1 ? "Last set" : slot.index === 0 ? "First set" : `Set ${slot.index + 1} of ${total}`;
  return `${which}. ${slot.reps} ${spokenExercise(slot.exercise, slot.reps)}.`;
}

/**
 * Voice cue for a rest timer tick. Called once per whole second with the
 * seconds left; returns what to say, if anything. Never talks over the
 * opening line: the first 4 s of a rest stay quiet.
 */
export function restCue(left: number, total: number, next: SetSlot | null): string | null {
  if (left <= 0) return null;
  if (left === total) {
    const rest = `Rest ${total} seconds.`;
    return next ? `${rest} Next, ${next.reps} ${spokenExercise(next.exercise, next.reps)}.` : rest;
  }
  if (total - left < 4) return null;
  if (left === 30 && total >= 50) return "30 seconds.";
  if (left === 10 && total >= 20) return next ? `10 seconds. Get ready for ${spokenExercise(next.exercise, 2)}.` : "10 seconds.";
  if (left <= 3) return String(left);
  return null;
}

export interface RunTotals {
  done: number;
  skipped: number;
  valid: number;
  partial: number;
  avgScore: number | null;
}

export function runTotals(run: Pick<WorkoutRun, "results">): RunTotals {
  const done = run.results.filter((r) => !r.skipped);
  const scores = done.map((r) => r.formScore).filter((s): s is number => s != null);
  return {
    done: done.length,
    skipped: run.results.length - done.length,
    valid: done.reduce((a, r) => a + r.validReps, 0),
    partial: done.reduce((a, r) => a + r.partialReps, 0),
    avgScore: scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null,
  };
}

export function workoutDoneCue(run: Pick<WorkoutRun, "results">) {
  const t = runTotals(run);
  const score = t.avgScore == null ? "" : ` Average form score ${Math.round(t.avgScore)}.`;
  return `Workout complete. ${t.valid} good reps across ${t.done} ${t.done === 1 ? "set" : "sets"}.${score}`;
}

/* ---------------- storage (this browser) ---------------- */

const PLANS_KEY = "formpulse.plans.v1";
const RUNS_KEY = "formpulse.workouts.v1";
const ACTIVE_KEY = "formpulse.activeWorkout.v1";

function read<T>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage blocked: plans just won't persist */
  }
}

/** Every custom plan, archived ones included (for syncing). */
export function loadCustomPlans(): Plan[] {
  const list = read<Plan[]>(PLANS_KEY, []);
  return Array.isArray(list) ? list : [];
}

export function replaceCustomPlans(list: Plan[]) {
  write(PLANS_KEY, list);
}

/** Plans to show: built-ins, then the person's own (newest edit first). */
export function visiblePlans(custom = loadCustomPlans()): Plan[] {
  return [...custom.filter((p) => !p.archived).sort((a, b) => b.updatedAt - a.updatedAt), ...BUILT_IN_PLANS];
}

export function findPlan(id: string, custom = loadCustomPlans()): Plan | null {
  return BUILT_IN_PLANS.find((p) => p.id === id) ?? custom.find((p) => p.id === id && !p.archived) ?? null;
}

export function upsertCustomPlan(plan: Plan) {
  replaceCustomPlans([plan, ...loadCustomPlans().filter((p) => p.id !== plan.id)]);
}

export function loadRuns(): WorkoutRun[] {
  const list = read<WorkoutRun[]>(RUNS_KEY, []);
  return Array.isArray(list) ? list.sort((a, b) => b.startedAt - a.startedAt) : [];
}

export function replaceRuns(list: WorkoutRun[]) {
  write(RUNS_KEY, list.slice(0, 200));
}

export function saveRun(run: WorkoutRun) {
  replaceRuns([run, ...loadRuns().filter((r) => r.id !== run.id)]);
}

/** A workout in progress, so a reload can pick up where it left off. */
export function loadActiveRun(): WorkoutRun | null {
  const r = read<WorkoutRun | null>(ACTIVE_KEY, null);
  if (!r || r.finishedAt || Date.now() - r.startedAt > 6 * 3600_000) return null;
  return r;
}

export function saveActiveRun(run: WorkoutRun | null) {
  write(ACTIVE_KEY, run);
}
