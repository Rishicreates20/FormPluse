/**
 * Plans and finished workouts in the signed-in account (Supabase tables
 * workout_plans and workout_sessions, row-level security keeps each
 * account's rows private). Local-first like cloud.ts: everything is saved in
 * this browser and merged both ways by the local id when signed in.
 */
import type { User } from "@supabase/supabase-js";
import {
  loadCustomPlans,
  loadRuns,
  normalizeStep,
  replaceCustomPlans,
  replaceRuns,
  runTotals,
  type Plan,
  type PlanStep,
  type WorkoutRun,
} from "./plans";
import { supabase } from "./supabase";

interface PlanRow {
  client_id: string;
  name: string;
  steps: PlanStep[];
  archived: boolean;
  updated_at: string;
}

interface SessionRow {
  client_id: string;
  plan_client_id: string | null;
  plan_name: string;
  started_at: string;
  finished_at: string | null;
  total_sets: number;
  set_client_ids: string[];
  results: WorkoutRun["results"] | null;
}

const planRow = (p: Plan, userId: string) => ({
  user_id: userId,
  client_id: p.id,
  name: p.name.slice(0, 60) || "Workout",
  steps: p.steps.map(normalizeStep),
  archived: !!p.archived,
  updated_at: new Date(p.updatedAt).toISOString(),
});

const fromPlanRow = (r: PlanRow): Plan => ({
  id: r.client_id,
  name: r.name,
  steps: (r.steps ?? []).map(normalizeStep),
  archived: r.archived,
  updatedAt: new Date(r.updated_at).getTime(),
  synced: true,
});

function sessionRow(run: WorkoutRun, userId: string) {
  const t = runTotals(run);
  return {
    user_id: userId,
    client_id: run.id,
    plan_client_id: run.planId,
    plan_name: run.planName,
    started_at: new Date(run.startedAt).toISOString(),
    finished_at: run.finishedAt ? new Date(run.finishedAt).toISOString() : null,
    total_sets: run.totalSets,
    completed_sets: t.done,
    valid_reps: t.valid,
    partial_reps: t.partial,
    form_score: t.avgScore == null ? null : Math.round(t.avgScore),
    set_client_ids: run.results.map((r) => r.setId).filter((x): x is string => !!x),
    results: run.results,
  };
}

const fromSessionRow = (r: SessionRow): WorkoutRun => ({
  id: r.client_id,
  planId: r.plan_client_id ?? "",
  planName: r.plan_name,
  startedAt: new Date(r.started_at).getTime(),
  finishedAt: r.finished_at ? new Date(r.finished_at).getTime() : undefined,
  totalSets: r.total_sets,
  results: r.results ?? [],
  synced: true,
});

export async function pushPlan(plan: Plan, user: User): Promise<boolean> {
  if (plan.builtIn) return true;
  const { error } = await supabase().from("workout_plans").upsert(planRow(plan, user.id), { onConflict: "user_id,client_id" });
  if (error) console.warn("FormPulse: couldn't save plan to the cloud", error);
  return !error;
}

export async function pushRun(run: WorkoutRun, user: User): Promise<boolean> {
  const { error } = await supabase().from("workout_sessions").upsert(sessionRow(run, user.id), { onConflict: "user_id,client_id" });
  if (error) console.warn("FormPulse: couldn't save workout to the cloud", error);
  return !error;
}

/** Merge plans both ways; the most recent edit of each plan wins. */
export async function syncPlans(user: User): Promise<Plan[]> {
  const { data, error } = await supabase().from("workout_plans").select("client_id, name, steps, archived, updated_at").limit(500);
  if (error) throw new Error(error.message);
  const remote = new Map((data as PlanRow[]).map((r) => [r.client_id, fromPlanRow(r)]));
  const merged = new Map<string, Plan>();
  for (const p of loadCustomPlans()) {
    const r = remote.get(p.id);
    if (!r || p.updatedAt > r.updatedAt) {
      const ok = await pushPlan(p, user);
      merged.set(p.id, { ...p, synced: ok });
    } else merged.set(p.id, r);
  }
  for (const [id, r] of remote) if (!merged.has(id)) merged.set(id, r);
  const list = [...merged.values()];
  replaceCustomPlans(list);
  return list;
}

/** Merge finished workouts both ways by id. */
export async function syncRuns(user: User): Promise<WorkoutRun[]> {
  const { data, error } = await supabase()
    .from("workout_sessions")
    .select("client_id, plan_client_id, plan_name, started_at, finished_at, total_sets, set_client_ids, results")
    .order("started_at", { ascending: false })
    .limit(200);
  if (error) throw new Error(error.message);
  const remote = (data as SessionRow[]).map(fromSessionRow);
  const remoteIds = new Set(remote.map((r) => r.id));
  const merged = new Map<string, WorkoutRun>();
  for (const r of loadRuns()) {
    if (remoteIds.has(r.id)) continue;
    merged.set(r.id, { ...r, synced: await pushRun(r, user) });
  }
  for (const r of remote) merged.set(r.id, r);
  const list = [...merged.values()].sort((a, b) => b.startedAt - a.startedAt);
  replaceRuns(list);
  return list;
}
