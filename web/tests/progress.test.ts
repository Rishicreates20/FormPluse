import { describe, expect, it } from "vitest";
import type { SetRecord } from "../src/lib/history";
import { awards, byExercise, dailyScore, DEFAULT_GOALS, dayRings, mondayOf, streaks, thisWeekDays, topFaults, trends, weekly, weekRings } from "../src/lib/progress";

// Wednesday 2026-12-02 18:00 local
const NOW = new Date(2026, 11, 2, 18, 0).getTime();
const at = (daysAgo: number, hour = 9) => new Date(2026, 11, 2 - daysAgo, hour).getTime();

function set(daysAgo: number, o: Partial<{ ex: SetRecord["exercise"]; valid: number; partial: number; score: number | null; faults: Record<string, number> }> = {}): SetRecord {
  return {
    id: Math.random().toString(36).slice(2),
    exercise: o.ex ?? "squat",
    createdAt: at(daysAgo),
    durationS: 30,
    source: "camera",
    miscounts: [],
    summary: {
      exercise_type: "SQUAT", valid_reps: o.valid ?? 10, partial_reps: o.partial ?? 0, good_form_reps: 8,
      avg_rom_deg: 90, avg_tempo_sec: 2, time_under_tension_sec: 20, form_score: o.score === undefined ? 80 : o.score,
      fault_breakdown: o.faults ?? {}, reps: [], form_events: [],
    } as SetRecord["summary"],
  };
}

describe("progress", () => {
  it("weeks start on Monday", () => {
    expect(new Date(mondayOf(NOW)).getDay()).toBe(1);
    expect(new Date(mondayOf(NOW)).getDate()).toBe(30); // Mon 30 Nov
  });

  it("current streak counts back from today, or yesterday if today is empty", () => {
    expect(streaks([set(0), set(1), set(2), set(4)], NOW)).toMatchObject({ current: 3, best: 3, today: true, activeDays: 4 });
    expect(streaks([set(1), set(2)], NOW)).toMatchObject({ current: 2, today: false });
    expect(streaks([set(2), set(3)], NOW).current).toBe(0);
    expect(streaks([set(10), set(11), set(12), set(13), set(0)], NOW)).toMatchObject({ current: 1, best: 4 });
    expect(streaks([set(0), set(0)], NOW)).toMatchObject({ current: 1, activeDays: 1 });
    expect(streaks([], NOW)).toMatchObject({ current: 0, best: 0, activeDays: 0 });
  });

  it("this week marks active and future days", () => {
    const w = thisWeekDays([set(0), set(2, { valid: 7 })], NOW);
    expect(w).toHaveLength(7);
    expect(w.map((d) => d.sets)).toEqual([1, 0, 1, 0, 0, 0, 0]);
    expect(w[0].valid).toBe(7);
    expect(w.map((d) => d.future)).toEqual([false, false, false, true, true, true, true]);
  });

  it("weekly buckets sum reps and average scores", () => {
    const w = weekly([set(0, { valid: 5, partial: 1, score: 100 }), set(1, { valid: 3, score: 50 }), set(3, { valid: 9 }), set(100)], 4, NOW);
    expect(w).toHaveLength(4);
    expect(w[3]).toMatchObject({ valid: 8, partial: 1, sets: 2, avgScore: 75, activeDays: 2 });
    expect(w[2]).toMatchObject({ valid: 9, sets: 1 });
    expect(w[0]).toMatchObject({ sets: 0, avgScore: null });
  });

  it("daily scores skip unscored sets", () => {
    const d = dailyScore([set(0, { score: 60 }), set(0, { score: null }), set(0, { score: 80 })], 7, NOW);
    expect(d).toHaveLength(7);
    expect(d[6]).toMatchObject({ score: 70, sets: 3 });
    expect(d[5].score).toBeNull();
  });

  it("per-exercise rollup compares against the previous window", () => {
    const r = byExercise([set(1, { ex: "squat", score: 90, valid: 4 }), set(35, { ex: "squat", score: 70 }), set(2, { ex: "curl", valid: 20, score: null })], 28, NOW);
    expect(r.map((x) => x.exercise)).toEqual(["curl", "squat"]);
    expect(r[1]).toMatchObject({ sets: 1, valid: 4, avgScore: 90, scoreDelta: 20 });
    expect(r[0]).toMatchObject({ avgScore: null, scoreDelta: null });
  });

  it("top faults ranks codes inside the window", () => {
    const f = topFaults([set(0, { faults: { KNEE_VALGUS: 2, TORSO_LEAN: 1 } }), set(3, { faults: { KNEE_VALGUS: 1 } }), set(40, { faults: { HIP_SAG: 9 } })], 28, NOW);
    expect(f.items).toEqual([{ code: "KNEE_VALGUS", count: 3 }, { code: "TORSO_LEAN", count: 1 }]);
    expect(f.reps).toBe(20);
  });
});



describe("rings, trends, awards", () => {
  const goals = { reps: 20, minutes: 1, score: 80 };
  it("day rings measure reps, minutes and score against goals", () => {
    const r = dayRings([set(0, { valid: 10, score: 90 }), set(0, { valid: 15, score: 70 })], new Date(2026, 11, 2).getTime(), goals);
    expect(r).toMatchObject({ reps: 25, minutes: 1, score: 80, sets: 2, closed: 3 });
    expect(r.repsP).toBeCloseTo(1.25);
    expect(dayRings([], new Date(2026, 11, 2).getTime(), goals)).toMatchObject({ closed: 0, score: null, scoreP: 0 });
  });

  it("week rings cover Monday to Sunday", () => {
    const w = weekRings([set(2, { valid: 20 })], goals, NOW);
    expect(w).toHaveLength(7);
    expect(w[0].reps).toBe(20);
  });

  it("trends compare the last 28 days with the 28 before", () => {
    const t = trends([set(1, { valid: 56, score: 90 }), set(40, { valid: 28, score: 60 })], NOW);
    const by = Object.fromEntries(t.map((x) => [x.key, x]));
    expect(by.reps.recent).toBeCloseTo(2);
    expect(by.reps.previous).toBeCloseTo(1);
    expect(by.reps.dir).toBe("up");
    expect(by.score.dir).toBe("up");
    expect(trends([set(1)], NOW)[0].dir).toBe("none");
  });

  it("awards track streaks, totals and rings", () => {
    const list = [set(0, { valid: 60 }), set(1, { valid: 60, score: 100 }), set(2, { valid: 10 })];
    const a = Object.fromEntries(awards(list, DEFAULT_GOALS, NOW).map((x) => [x.id, x]));
    expect(a.first.earned).toBe(true);
    expect(a.streak3.earned).toBe(true);
    expect(a.streak7.progress).toBeCloseTo(3 / 7);
    expect(a.reps100.earned).toBe(true);
    expect(a.perfect.earned).toBe(true);
    expect(a.variety.earned).toBe(false);
  });
});
