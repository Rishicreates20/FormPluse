"use client";
/* Plans: ready-made and custom workout plans, the plan editor, and recent guided workouts. */
import { useEffect, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { ExerciseId } from "@/lib/exercises";
import { newId } from "@/lib/history";
import {
  BUILT_IN_PLANS,
  LIMITS,
  REST_CHOICES,
  exerciseName,
  findPlan,
  loadActiveRun,
  loadCustomPlans,
  loadRuns,
  normalizeStep,
  planStats,
  runTotals,
  upsertCustomPlan,
  visiblePlans,
  type Plan,
  type PlanStep,
  type WorkoutRun,
} from "@/lib/plans";
import { pushPlan, syncPlans, syncRuns } from "@/lib/plansCloud";
import { EXERCISE_CARD, EXERCISE_ORDER, pad2 } from "@/lib/telemetry";
import { ActionButton, StatusPill } from "../fp";

const stepLine = (s: PlanStep) => `${exerciseName(s.exercise)} ${s.sets}×${s.reps}`;

export default function Plans({ user }: { user: User | null }) {
  const [custom, setCustom] = useState<Plan[]>([]);
  const [runs, setRuns] = useState<WorkoutRun[]>([]);
  const [active, setActive] = useState<WorkoutRun | null>(null);
  const [sync, setSync] = useState<"off" | "syncing" | "synced" | "error">("off");

  useEffect(() => {
    setCustom(loadCustomPlans());
    setRuns(loadRuns());
    setActive(loadActiveRun());
  }, []);

  useEffect(() => {
    if (!user) {
      setSync("off");
      return;
    }
    let live = true;
    setSync("syncing");
    Promise.all([syncPlans(user), syncRuns(user)])
      .then(([p, r]) => {
        if (!live) return;
        setCustom(p);
        setRuns(r);
        setSync("synced");
      })
      .catch((e) => {
        console.warn("FormPulse: plan sync failed", e);
        if (live) setSync("error");
      });
    return () => {
      live = false;
    };
  }, [user]);

  const plans = visiblePlans(custom);
  const activePlan = active ? findPlan(active.planId, custom) : null;

  return (
    <main className="fp-wrap page">
      <div className="page-head">
        <div>
          <div className="section-header fp-secondary">Guided sets · rest timer · voice cues</div>
          <h1 className="title">Plans</h1>
        </div>
        <div style={{ display: "flex", gap: "var(--space-3)", alignItems: "center", flexWrap: "wrap" }}>
          {!user ? (
            <a href="#/account" style={{ textDecoration: "none" }}>
              <StatusPill label="THIS DEVICE" monoValue="SIGN IN TO SYNC" dotColor="neutral" />
            </a>
          ) : (
            <StatusPill label="CLOUD" monoValue={sync === "syncing" ? "SYNCING" : sync === "error" ? "OFFLINE" : "SYNCED"} dotColor={sync === "synced" ? "valid" : "warn"} />
          )}
          <ActionButton href="#/plans/new">New plan</ActionButton>
        </div>
      </div>

      <div className="stack" style={{ gap: "var(--space-6)" }}>
        {active && activePlan && (
          <div className="fp-note is-valid wk-resume">
            <span className="data">
              {activePlan.name} in progress · {active.results.length} of {active.totalSets} sets done
            </span>
            <ActionButton size="sm" href={`#/workout/${activePlan.id}`}>Resume</ActionButton>
          </div>
        )}

        <section className="wk-grid">
          {plans.map((p) => {
            const st = planStats(p);
            return (
              <article key={p.id} className="fp-card wk-plan">
                <div className="wk-plan-head">
                  <div>
                    <div className="section-header fp-secondary">{p.builtIn ? "FormPulse plan" : "Your plan"}</div>
                    <h2 className="label wk-plan-name">{p.name}</h2>
                  </div>
                  <div className="micro fp-secondary" style={{ textAlign: "right" }}>
                    {st.sets} SETS
                    <br />~{st.estMinutes} MIN
                  </div>
                </div>
                <ul className="wk-plan-steps data">
                  {p.steps.map((s, i) => (
                    <li key={i}>
                      <span>{exerciseName(s.exercise)}</span>
                      <span className="fp-secondary">
                        {s.sets}×{s.reps} · {s.restSec}s
                      </span>
                    </li>
                  ))}
                </ul>
                <div className="wk-plan-actions">
                  <ActionButton size="sm" href={`#/workout/${p.id}`}>Start</ActionButton>
                  <ActionButton size="sm" variant="secondary" href={`#/plans/edit/${p.id}`}>
                    {p.builtIn ? "Customize" : "Edit"}
                  </ActionButton>
                </div>
              </article>
            );
          })}
        </section>

        <section className="stack">
          <div className="section-header fp-secondary">Recent workouts</div>
          {runs.length === 0 ? (
            <div className="fp-note data">No guided workouts yet · Pick a plan and press Start.</div>
          ) : (
            <div className="hist-list">
              {runs.slice(0, 8).map((r) => {
                const t = runTotals(r);
                return (
                  <div key={r.id} className="hist-row">
                    <div style={{ minWidth: 0 }}>
                      <div className="hist-name label">{r.planName}</div>
                      <div className="hist-sub micro">
                        {new Date(r.startedAt).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }).toUpperCase()} · {t.done}/{r.totalSets} SETS
                        {user && !r.synced ? " · NOT SYNCED" : ""}
                      </div>
                    </div>
                    <div className="hist-reps micro">
                      <span className="fp-badge fp-badge-fill">{pad2(t.valid)} VALID</span>
                    </div>
                    <div className="metric" style={{ minWidth: 40, textAlign: "right" }}>
                      <span className={t.avgScore == null ? "fp-muted" : "fp-primary"}>{t.avgScore == null ? "--" : Math.round(t.avgScore)}</span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

/** Create a plan, edit one of yours, or customize a copy of a built-in plan. */
export function PlanEditor({ planId, user }: { planId?: string; user: User | null }) {
  const [draft, setDraft] = useState<Plan | null>(null);
  const [missing, setMissing] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!planId) {
      setDraft({ id: newId(), name: "My workout", steps: [{ exercise: "squat", sets: 3, reps: 10, restSec: 60 }], updatedAt: Date.now() });
      return;
    }
    const p = findPlan(planId);
    if (!p) setMissing(true);
    else if (p.builtIn) setDraft({ id: newId(), name: `${p.name} (mine)`.slice(0, LIMITS.name), steps: p.steps.map((s) => ({ ...s })), updatedAt: Date.now() });
    else setDraft({ ...p, steps: p.steps.map((s) => ({ ...s })) });
  }, [planId]);

  if (missing) {
    return (
      <main className="fp-wrap page page-narrow">
        <div className="fp-note data">This plan isn&apos;t on this device.</div>
        <ActionButton href="#/plans">Plans</ActionButton>
      </main>
    );
  }
  if (!draft) return null;

  const isNew = !planId || BUILT_IN_PLANS.some((p) => p.id === planId);
  const setStep = (i: number, patch: Partial<PlanStep>) => setDraft({ ...draft, steps: draft.steps.map((s, j) => (j === i ? { ...s, ...patch } : s)) });
  const move = (i: number, d: -1 | 1) => {
    const steps = [...draft.steps];
    [steps[i], steps[i + d]] = [steps[i + d], steps[i]];
    setDraft({ ...draft, steps });
  };
  const remove = (i: number) => setDraft({ ...draft, steps: draft.steps.filter((_, j) => j !== i) });
  const add = () => {
    const used = new Set(draft.steps.map((s) => s.exercise));
    const exercise = EXERCISE_ORDER.find((e) => !used.has(e)) ?? "squat";
    setDraft({ ...draft, steps: [...draft.steps, { exercise, sets: 3, reps: 10, restSec: 60 }] });
  };

  const name = draft.name.trim();
  const valid = name.length > 0 && draft.steps.length > 0;
  const stats = planStats(draft);

  const persist = async (plan: Plan) => {
    setSaving(true);
    upsertCustomPlan(plan);
    if (user) {
      const ok = await pushPlan(plan, user);
      if (ok) upsertCustomPlan({ ...plan, synced: true });
    }
    setSaving(false);
  };

  const save = async (thenStart: boolean) => {
    if (!valid) return;
    const plan: Plan = { ...draft, name: name.slice(0, LIMITS.name), steps: draft.steps.map(normalizeStep), updatedAt: Date.now(), synced: false };
    await persist(plan);
    window.location.hash = thenStart ? `#/workout/${plan.id}` : "#/plans";
  };

  const del = async () => {
    await persist({ ...draft, archived: true, updatedAt: Date.now(), synced: false });
    window.location.hash = "#/plans";
  };

  const num = (v: string, fallback: number) => {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : fallback;
  };

  return (
    <main className="fp-wrap page page-narrow">
      <div className="page-head">
        <div>
          <div className="section-header fp-secondary">{isNew ? "New plan" : "Edit plan"}</div>
          <h1 className="title">{name || "Untitled"}</h1>
        </div>
        <div className="micro fp-secondary">
          {stats.sets} SETS · {stats.reps} REPS · ~{stats.estMinutes} MIN
        </div>
      </div>

      <form
        className="stack"
        style={{ gap: "var(--space-5)" }}
        onSubmit={(e) => {
          e.preventDefault();
          void save(false);
        }}
      >
        <label className="fp-field">
          <span className="micro">Plan name</span>
          <input className="fp-input" value={draft.name} maxLength={LIMITS.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} required />
        </label>

        <div className="stack">
          <div className="section-header fp-secondary">Exercises · in order</div>
          {draft.steps.map((s, i) => (
            <fieldset key={i} className="fp-card wk-step">
              <legend className="sr-only">Exercise {i + 1}</legend>
              <div className="wk-step-head">
                <span className="micro fp-secondary">{pad2(i + 1)}</span>
                <select className="fp-input wk-ex" aria-label={`Exercise ${i + 1}`} value={s.exercise} onChange={(e) => setStep(i, { exercise: e.target.value as ExerciseId })}>
                  {EXERCISE_ORDER.map((id) => (
                    <option key={id} value={id}>
                      {EXERCISE_CARD[id].name}
                    </option>
                  ))}
                </select>
                <div className="wk-step-tools">
                  <ActionButton variant="ghost" size="compact" disabled={i === 0} aria-label={`Move exercise ${i + 1} up`} onClick={() => move(i, -1)}>↑</ActionButton>
                  <ActionButton variant="ghost" size="compact" disabled={i === draft.steps.length - 1} aria-label={`Move exercise ${i + 1} down`} onClick={() => move(i, 1)}>↓</ActionButton>
                  <ActionButton variant="ghost" size="compact" disabled={draft.steps.length === 1} aria-label={`Remove exercise ${i + 1}`} onClick={() => remove(i)}>✕</ActionButton>
                </div>
              </div>
              <div className="wk-step-nums">
                <label className="fp-field">
                  <span className="micro">Sets</span>
                  <input className="fp-input" type="number" inputMode="numeric" min={LIMITS.sets[0]} max={LIMITS.sets[1]} value={s.sets} onChange={(e) => setStep(i, { sets: num(e.target.value, s.sets) })} onBlur={() => setStep(i, normalizeStep(s))} />
                </label>
                <label className="fp-field">
                  <span className="micro">Reps</span>
                  <input className="fp-input" type="number" inputMode="numeric" min={LIMITS.reps[0]} max={LIMITS.reps[1]} value={s.reps} onChange={(e) => setStep(i, { reps: num(e.target.value, s.reps) })} onBlur={() => setStep(i, normalizeStep(s))} />
                </label>
                <label className="fp-field">
                  <span className="micro">Rest</span>
                  <select className="fp-input" value={s.restSec} onChange={(e) => setStep(i, { restSec: Number(e.target.value) })}>
                    {(REST_CHOICES.includes(s.restSec) ? REST_CHOICES : [...REST_CHOICES, s.restSec].sort((a, b) => a - b)).map((r) => (
                      <option key={r} value={r}>
                        {r ? `${r} s` : "None"}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </fieldset>
          ))}
          {draft.steps.length < LIMITS.steps && (
            <ActionButton variant="secondary" onClick={add}>
              + Add exercise
            </ActionButton>
          )}
        </div>

        {!valid && <div className="fp-note is-fault micro">Give the plan a name and at least one exercise.</div>}

        <div className="wk-actions">
          <ActionButton type="submit" fullWidth disabled={!valid || saving}>
            {saving ? "Saving" : "Save plan"}
          </ActionButton>
          <ActionButton variant="secondary" fullWidth disabled={!valid || saving} onClick={() => save(true)}>
            Save and start
          </ActionButton>
          <ActionButton variant="ghost" fullWidth href="#/plans">
            Cancel
          </ActionButton>
          {!isNew && (
            <ActionButton variant="ghost" fullWidth disabled={saving} onClick={del}>
              Delete plan
            </ActionButton>
          )}
        </div>
      </form>
    </main>
  );
}
