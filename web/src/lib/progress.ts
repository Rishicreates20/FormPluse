/**
 * Progress dashboard maths: streaks, weekly reps, form-score trends and
 * per-exercise roll-ups over saved sets. Pure functions over SetRecord[], so
 * the same numbers come out for local (signed-out) and synced history.
 * Days and weeks are the viewer's local calendar days; weeks start Monday.
 */
import type { ExerciseId } from "./exercises";
import type { SetRecord } from "./history";

const DAY = 86400000;

/** Local midnight of the day containing `ts`. */
export function dayStart(ts: number | Date): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/** Local midnight `n` calendar days after `ts` (DST-safe). */
export function addDays(ts: number, n: number): number {
  const d = new Date(ts);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() + n).getTime();
}

/** Monday 00:00 of the week containing `ts`. */
export function mondayOf(ts: number | Date): number {
  const d = dayStart(ts);
  return addDays(d, -((new Date(d).getDay() + 6) % 7));
}

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const scoresOf = (list: SetRecord[]) => list.map((r) => r.summary.form_score).filter((s): s is number => s != null);

export interface Streak {
  /** Consecutive active days ending today, or yesterday if today has no set yet. */
  current: number;
  best: number;
  /** True if a set was saved today. */
  today: boolean;
  /** Total distinct active days. */
  activeDays: number;
}

export function streaks(list: SetRecord[], now = Date.now()): Streak {
  const days = new Set(list.map((r) => dayStart(r.createdAt)));
  const today = dayStart(now);
  let cursor = days.has(today) ? today : addDays(today, -1);
  let current = 0;
  while (days.has(cursor)) {
    current++;
    cursor = addDays(cursor, -1);
  }
  let best = 0;
  let run = 0;
  let prev: number | null = null;
  for (const d of [...days].sort((a, b) => a - b)) {
    run = prev != null && addDays(prev, 1) === d ? run + 1 : 1;
    best = Math.max(best, run);
    prev = d;
  }
  return { current, best, today: days.has(today), activeDays: days.size };
}

export interface DayCell {
  day: number;
  sets: number;
  valid: number;
  future: boolean;
}

/** Monday..Sunday of the current week with set counts. */
export function thisWeekDays(list: SetRecord[], now = Date.now()): DayCell[] {
  const mon = mondayOf(now);
  const today = dayStart(now);
  return Array.from({ length: 7 }, (_, i) => {
    const day = addDays(mon, i);
    const next = addDays(day, 1);
    const rs = list.filter((r) => r.createdAt >= day && r.createdAt < next);
    return { day, sets: rs.length, valid: rs.reduce((s, r) => s + r.summary.valid_reps, 0), future: day > today };
  });
}

export interface WeekBucket {
  weekStart: number;
  sets: number;
  valid: number;
  partial: number;
  avgScore: number | null;
  activeDays: number;
}

/** The last `weeks` Monday-based weeks, oldest first, the current week last. */
export function weekly(list: SetRecord[], weeks = 12, now = Date.now()): WeekBucket[] {
  const thisMon = mondayOf(now);
  const out: WeekBucket[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = addDays(thisMon, -7 * i);
    const end = addDays(start, 7);
    const rs = list.filter((r) => r.createdAt >= start && r.createdAt < end);
    out.push({
      weekStart: start,
      sets: rs.length,
      valid: rs.reduce((s, r) => s + r.summary.valid_reps, 0),
      partial: rs.reduce((s, r) => s + r.summary.partial_reps, 0),
      avgScore: mean(scoresOf(rs)),
      activeDays: new Set(rs.map((r) => dayStart(r.createdAt))).size,
    });
  }
  return out;
}

export interface ScorePoint {
  start: number;
  score: number | null;
  sets: number;
}

/** Average form score per day for the last `days` days, oldest first. */
export function dailyScore(list: SetRecord[], days = 28, now = Date.now()): ScorePoint[] {
  const today = dayStart(now);
  const out: ScorePoint[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const start = addDays(today, -i);
    const end = addDays(start, 1);
    const rs = list.filter((r) => r.createdAt >= start && r.createdAt < end);
    out.push({ start, score: mean(scoresOf(rs)), sets: rs.length });
  }
  return out;
}

export interface ExerciseRollup {
  exercise: ExerciseId;
  sets: number;
  valid: number;
  avgScore: number | null;
  /** Change in average score against the previous window of the same length. */
  scoreDelta: number | null;
  lastAt: number;
}

/** Per-exercise totals over the last `days` days, most reps first. */
export function byExercise(list: SetRecord[], days = 28, now = Date.now()): ExerciseRollup[] {
  const end = addDays(dayStart(now), 1);
  const start = addDays(end, -days);
  const prevStart = addDays(start, -days);
  const ids = [...new Set(list.filter((r) => r.createdAt >= start && r.createdAt < end).map((r) => r.exercise))];
  return ids
    .map((exercise) => {
      const cur = list.filter((r) => r.exercise === exercise && r.createdAt >= start && r.createdAt < end);
      const prev = list.filter((r) => r.exercise === exercise && r.createdAt >= prevStart && r.createdAt < start);
      const a = mean(scoresOf(cur));
      const b = mean(scoresOf(prev));
      return {
        exercise,
        sets: cur.length,
        valid: cur.reduce((s, r) => s + r.summary.valid_reps, 0),
        avgScore: a,
        scoreDelta: a != null && b != null ? a - b : null,
        lastAt: Math.max(...cur.map((r) => r.createdAt)),
      };
    })
    .sort((x, y) => y.valid - x.valid || y.sets - x.sets);
}

/** Most frequent fault codes over the last `days` days (reps affected). */
export function topFaults(list: SetRecord[], days = 28, now = Date.now(), limit = 4) {
  const start = addDays(dayStart(now), 1 - days);
  const counts = new Map<string, number>();
  let reps = 0;
  for (const r of list) {
    if (r.createdAt < start) continue;
    reps += r.summary.valid_reps + r.summary.partial_reps;
    for (const [code, n] of Object.entries(r.summary.fault_breakdown ?? {})) counts.set(code, (counts.get(code) ?? 0) + n);
  }
  const items = [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, limit).map(([code, count]) => ({ code, count }));
  return { items, reps };
}

// ---------------------------------------------------------------------------
// Daily goal rings, trends and awards
// ---------------------------------------------------------------------------

export interface Goals {
  reps: number;
  minutes: number;
  score: number;
}
export const DEFAULT_GOALS: Goals = { reps: 60, minutes: 10, score: 80 };

export interface DayRings {
  day: number;
  reps: number;
  minutes: number;
  score: number | null;
  sets: number;
  /** Fraction of each goal reached (can exceed 1). */
  repsP: number;
  minutesP: number;
  scoreP: number;
  closed: number;
}

function setsOn(list: SetRecord[], day: number) {
  const next = addDays(day, 1);
  return list.filter((r) => r.createdAt >= day && r.createdAt < next);
}

export function ringsFor(rs: SetRecord[], day: number, goals: Goals): DayRings {
  const reps = rs.reduce((s, r) => s + r.summary.valid_reps, 0);
  const minutes = rs.reduce((s, r) => s + (r.durationS || 0), 0) / 60;
  const score = mean(scoresOf(rs));
  const repsP = goals.reps > 0 ? reps / goals.reps : 0;
  const minutesP = goals.minutes > 0 ? minutes / goals.minutes : 0;
  const scoreP = score == null || goals.score <= 0 ? 0 : score / goals.score;
  return { day, reps, minutes, score, sets: rs.length, repsP, minutesP, scoreP, closed: [repsP, minutesP, scoreP].filter((p) => p >= 1).length };
}

export const dayRings = (list: SetRecord[], day: number, goals: Goals) => ringsFor(setsOn(list, day), day, goals);

/** Monday..Sunday rings for the current week. */
export function weekRings(list: SetRecord[], goals: Goals, now = Date.now()): DayRings[] {
  const mon = mondayOf(now);
  return Array.from({ length: 7 }, (_, i) => dayRings(list, addDays(mon, i), goals));
}

export interface Trend {
  key: "reps" | "minutes" | "score" | "days";
  label: string;
  unit: string;
  recent: number | null;
  previous: number | null;
  dir: "up" | "down" | "flat" | "none";
}

/** Last 28 days against the 28 before: daily averages (reps, minutes), mean score, training days per week. */
export function trends(list: SetRecord[], now = Date.now()): Trend[] {
  const end = addDays(dayStart(now), 1);
  const mid = addDays(end, -28);
  const start = addDays(mid, -28);
  const a = list.filter((r) => r.createdAt >= mid && r.createdAt < end);
  const b = list.filter((r) => r.createdAt >= start && r.createdAt < mid);
  const hasPrev = b.length > 0;
  const per = (rs: SetRecord[]) => ({
    reps: rs.reduce((s, r) => s + r.summary.valid_reps, 0) / 28,
    minutes: rs.reduce((s, r) => s + (r.durationS || 0), 0) / 60 / 28,
    score: mean(scoresOf(rs)),
    days: (new Set(rs.map((r) => dayStart(r.createdAt))).size / 28) * 7,
  });
  const A = per(a), B = per(b);
  const dir = (x: number | null, y: number | null, tol: number): Trend["dir"] => {
    if (x == null || y == null || !hasPrev) return "none";
    if (Math.abs(x - y) <= Math.max(tol, Math.abs(y) * 0.05)) return "flat";
    return x > y ? "up" : "down";
  };
  return [
    { key: "reps", label: "Valid reps", unit: "/day", recent: A.reps, previous: hasPrev ? B.reps : null, dir: dir(A.reps, B.reps, 0.5) },
    { key: "minutes", label: "Active time", unit: "min/day", recent: A.minutes, previous: hasPrev ? B.minutes : null, dir: dir(A.minutes, B.minutes, 0.1) },
    { key: "score", label: "Form score", unit: "avg", recent: A.score, previous: hasPrev ? B.score : null, dir: dir(A.score, B.score, 1) },
    { key: "days", label: "Training days", unit: "/week", recent: A.days, previous: hasPrev ? B.days : null, dir: dir(A.days, B.days, 0.25) },
  ];
}

export interface Award {
  id: string;
  title: string;
  detail: string;
  /** Short text drawn inside the badge. */
  mark: string;
  kind: "streak" | "reps" | "form" | "rings" | "variety";
  earned: boolean;
  /** 0..1 towards earning it. */
  progress: number;
}

export function awards(list: SetRecord[], goals: Goals, now = Date.now()): Award[] {
  const st = streaks(list, now);
  const total = list.reduce((s, r) => s + r.summary.valid_reps, 0);
  const perfect = list.some((r) => r.summary.form_score === 100 && r.summary.valid_reps >= 5);
  const byDay = new Map<number, SetRecord[]>();
  for (const r of list) {
    const d = dayStart(r.createdAt);
    byDay.set(d, [...(byDay.get(d) ?? []), r]);
  }
  const ringDays = [...byDay.entries()].filter(([d, rs]) => ringsFor(rs, d, goals).closed === 3).length;
  const byWeek = new Map<number, Set<number>>();
  for (const d of byDay.keys()) {
    const w = mondayOf(d);
    byWeek.set(w, (byWeek.get(w) ?? new Set()).add(d));
  }
  const bestWeekDays = Math.max(0, ...[...byWeek.values()].map((s) => s.size));
  const kinds = new Set(list.map((r) => r.exercise)).size;
  const cap = (x: number) => Math.max(0, Math.min(1, x));
  const a = (id: string, title: string, detail: string, mark: string, kind: Award["kind"], value: number, target: number): Award => ({
    id, title, detail, mark, kind, earned: value >= target, progress: cap(value / target),
  });
  return [
    a("first", "First set", "Save your first set", "1", "reps", list.length, 1),
    a("streak3", "3-day streak", "Train 3 days in a row", "3D", "streak", st.best, 3),
    a("streak7", "7-day streak", "Train 7 days in a row", "7D", "streak", st.best, 7),
    a("streak30", "30-day streak", "Train 30 days in a row", "30D", "streak", st.best, 30),
    a("reps100", "100 reps", "100 valid reps in total", "100", "reps", total, 100),
    a("reps1k", "1,000 reps", "1,000 valid reps in total", "1K", "reps", total, 1000),
    a("reps5k", "5,000 reps", "5,000 valid reps in total", "5K", "reps", total, 5000),
    a("perfect", "Perfect set", "A set of 5+ reps scoring 100", "100%", "form", perfect ? 1 : 0, 1),
    a("rings1", "All rings", "Close all three rings in a day", "3/3", "rings", ringDays, 1),
    a("rings10", "Ring regular", "Close all rings on 10 days", "×10", "rings", ringDays, 10),
    a("week5", "Five-day week", "Train 5 days in one week", "5/7", "streak", bestWeekDays, 5),
    a("variety", "All-rounder", "Train all five exercises", "5X", "variety", kinds, 5),
  ];
}
