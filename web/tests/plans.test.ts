import { describe, expect, it } from "vitest";
import { BUILT_IN_PLANS, expandPlan, normalizeStep, planStats, restCue, runTotals, setIntroCue, spokenExercise, workoutDoneCue } from "../src/lib/plans";

const plan = {
  steps: [
    { exercise: "squat" as const, sets: 2, reps: 10, restSec: 60 },
    { exercise: "pushup" as const, sets: 1, reps: 8, restSec: 45 },
  ],
};

describe("expandPlan", () => {
  it("lists every set in order and drops the rest after the last one", () => {
    const slots = expandPlan(plan);
    expect(slots.map((s) => [s.exercise, s.setInStep, s.setsInStep, s.reps, s.restSec])).toEqual([
      ["squat", 1, 2, 10, 60],
      ["squat", 2, 2, 10, 60],
      ["pushup", 1, 1, 8, 0],
    ]);
    expect(slots.map((s) => s.index)).toEqual([0, 1, 2]);
  });

  it("clamps out-of-range numbers", () => {
    expect(normalizeStep({ exercise: "curl", sets: 0, reps: 500, restSec: -5 })).toEqual({ exercise: "curl", sets: 1, reps: 50, restSec: 0 });
    expect(normalizeStep({ exercise: "curl", sets: NaN, reps: 2.6, restSec: 1000 })).toEqual({ exercise: "curl", sets: 1, reps: 3, restSec: 300 });
  });

  it("built-in plans are all valid", () => {
    for (const p of BUILT_IN_PLANS) {
      expect(expandPlan(p).length).toBeGreaterThan(0);
      expect(p.steps.every((s) => JSON.stringify(normalizeStep(s)) === JSON.stringify(s))).toBe(true);
    }
  });
});

describe("planStats", () => {
  it("counts sets and reps and estimates minutes", () => {
    const st = planStats(plan);
    expect(st.sets).toBe(3);
    expect(st.reps).toBe(28);
    // 28 reps × 3 s + 120 s rest + 3 × 15 s setup = 249 s
    expect(st.estMinutes).toBe(4);
  });
});

describe("voice cues", () => {
  const next = expandPlan(plan)[2];
  it("announces the rest and the next set at the start", () => {
    expect(restCue(60, 60, next)).toBe("Rest 60 seconds. Next, 8 push-ups.");
  });
  it("calls 30, 10 and the last three seconds only", () => {
    const said: [number, string][] = [];
    for (let l = 59; l >= 0; l--) {
      const c = restCue(l, 60, next);
      if (c) said.push([l, c]);
    }
    expect(said).toEqual([
      [30, "30 seconds."],
      [10, "10 seconds. Get ready for push-ups."],
      [3, "3"],
      [2, "2"],
      [1, "1"],
    ]);
  });
  it("stays quiet right after the opening line on short rests", () => {
    expect(restCue(14, 15, next)).toBeNull();
    expect(restCue(10, 15, next)).toBeNull();
    expect(restCue(3, 15, next)).toBe("3");
    expect(restCue(3, 5, next)).toBeNull();
  });
  it("names the set", () => {
    const slots = expandPlan(plan);
    expect(setIntroCue(slots[0], 3)).toBe("First set. 10 squats.");
    expect(setIntroCue(slots[1], 3)).toBe("Set 2 of 3. 10 squats.");
    expect(setIntroCue(slots[2], 3)).toBe("Last set. 8 push-ups.");
    expect(spokenExercise("press", 5)).toBe("shoulder presses");
    expect(spokenExercise("lunge", 1)).toBe("lunge");
  });
});

describe("runTotals", () => {
  it("sums finished sets and leaves skipped ones out", () => {
    const run = {
      results: [
        { slot: 0, setId: "a", validReps: 10, partialReps: 1, formScore: 80 },
        { slot: 1, setId: null, validReps: 0, partialReps: 0, formScore: null, skipped: true },
        { slot: 2, setId: "b", validReps: 7, partialReps: 0, formScore: 90 },
      ],
    };
    expect(runTotals(run)).toEqual({ done: 2, skipped: 1, valid: 17, partial: 1, avgScore: 85 });
    expect(workoutDoneCue(run)).toBe("Workout complete. 17 good reps across 2 sets. Average form score 85.");
  });
});
