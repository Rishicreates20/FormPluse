/**
 * Workout history kept in this browser (localStorage). When signed in, sets
 * are also stored in the account's cloud history (see cloud.ts).
 */
import type { ExerciseId, SetSummary } from "./exercises";

export interface MiscountReport {
  kind: "extra" | "missed";
  counted_reps: number;
  timestamp_ms: number;
}

export interface SetRecord {
  id: string;
  exercise: ExerciseId;
  createdAt: number;
  durationS: number;
  source: "camera" | "file";
  fileName?: string;
  view?: "side" | "front";
  summary: SetSummary;
  miscounts: MiscountReport[];
  /** Set number within the session (live sets). */
  setNumber?: number;
  /** True once this set is stored in the signed-in account. */
  synced?: boolean;
  /** Start/end of each counted rep (ms into the set or video), for timelines. */
  timeline?: { startMs: number; endMs: number; valid: boolean; faults: string[] }[];
}

const KEY = "formpulse.history.v1";

export function loadHistory(): SetRecord[] {
  try {
    const raw = localStorage.getItem(KEY);
    const list = raw ? (JSON.parse(raw) as SetRecord[]) : [];
    return Array.isArray(list) ? list.sort((a, b) => b.createdAt - a.createdAt) : [];
  } catch {
    return [];
  }
}

function store(list: SetRecord[]) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list.slice(0, 500)));
  } catch {
    /* storage full or blocked: history just won't persist */
  }
}

export function saveRecord(rec: SetRecord) {
  const list = loadHistory().filter((r) => r.id !== rec.id);
  store([rec, ...list]);
}

export function replaceHistory(list: SetRecord[]) {
  store(list);
}

export function clearHistory() {
  store([]);
}

export const newId = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);

export interface Totals {
  sets: number;
  valid: number;
  partial: number;
  avgScore: number | null;
  tutS: number;
  avgTempo: number | null;
}

export function totals(list: SetRecord[]): Totals {
  const scores = list.map((r) => r.summary.form_score).filter((s): s is number => s != null);
  const tempos = list.map((r) => r.summary.avg_tempo_sec).filter((s): s is number => s != null);
  const avg = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
  return {
    sets: list.length,
    valid: list.reduce((s, r) => s + r.summary.valid_reps, 0),
    partial: list.reduce((s, r) => s + r.summary.partial_reps, 0),
    avgScore: avg(scores),
    tutS: list.reduce((s, r) => s + r.summary.time_under_tension_sec, 0),
    avgTempo: avg(tempos),
  };
}

export function since(list: SetRecord[], days: number, now = Date.now()) {
  return list.filter((r) => r.createdAt >= now - days * 86400000);
}

/** Start of this week (Monday 00:00 local). */
export function weekStart(now = new Date()) {
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const dow = (d.getDay() + 6) % 7;
  return d.getTime() - dow * 86400000;
}

/** Average form score per day for the last `days` days (null where no sets). */
export function dailyScores(list: SetRecord[], days = 30, now = new Date()) {
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const out: { day: number; score: number | null; sets: number }[] = [];
  for (let i = days - 1; i >= 0; i--) {
    const start = today - i * 86400000;
    const rs = list.filter((r) => r.createdAt >= start && r.createdAt < start + 86400000);
    const sc = rs.map((r) => r.summary.form_score).filter((s): s is number => s != null);
    out.push({ day: start, score: sc.length ? sc.reduce((a, b) => a + b, 0) / sc.length : null, sets: rs.length });
  }
  return out;
}

export function topFault(rec: SetRecord): string | null {
  const entries = Object.entries(rec.summary.fault_breakdown).sort((a, b) => b[1] - a[1]);
  return entries[0]?.[0] ?? null;
}
