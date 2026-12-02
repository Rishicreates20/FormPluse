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
