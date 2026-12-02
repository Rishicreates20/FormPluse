"use client";
/*
 * Guided workout: walks through every set of a plan. Each set runs the normal
 * live session with the plan's target reps; between sets a rest timer counts
 * down with voice cues, then the next set starts. Always dark.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { User } from "@supabase/supabase-js";
import type { SetRecord } from "@/lib/history";
import { newId } from "@/lib/history";
import {
  expandPlan,
  exerciseName,
  findPlan,
  loadActiveRun,
  planStats,
  restCue,
  runTotals,
  saveActiveRun,
  saveRun,
  setIntroCue,
  workoutDoneCue,
  type Plan,
  type SetSlot,
  type SlotResult,
  type WorkoutRun,
} from "@/lib/plans";
import { pushRun } from "@/lib/plansCloud";
import type { Settings } from "@/lib/settings";
import { EXERCISE_CARD, formatTime, pad2 } from "@/lib/telemetry";
import { VoiceCoach } from "@/lib/voice";
import { ActionButton, MetricTile, SessionBar, StatusPill } from "../fp";
import { Session } from "./Live";

type Stage = { name: "intro" } | { name: "set"; attempt: number } | { name: "rest"; endsAt: number; total: number } | { name: "paused" } | { name: "done" };

export default function Workout({ planId, settings, user, onSettings, onSaveSet, onExit }: {
  planId: string;
  settings: Settings;
  user: User | null;
  onSettings: (p: Partial<Settings>) => void;
  onSaveSet: (rec: SetRecord) => Promise<void> | void;
  onExit: () => void;
}) {
  const [plan] = useState<Plan | null>(() => findPlan(planId));
  const slots = useMemo(() => (plan ? expandPlan(plan) : []), [plan]);
  const [resumable] = useState<WorkoutRun | null>(() => {
    const r = loadActiveRun();
    return r && r.planId === planId && r.results.length < slots.length ? r : null;
  });
  const [run, setRun] = useState<WorkoutRun | null>(null);
  const [stage, setStage] = useState<Stage>({ name: "intro" });
  const [synced, setSynced] = useState<boolean | null>(null);
  const voiceRef = useRef<VoiceCoach | null>(null);

  useEffect(() => {
    const v = new VoiceCoach(undefined, 0);
    voiceRef.current = v;
    return () => window.speechSynthesis?.cancel();
  }, []);
  useEffect(() => {
    if (voiceRef.current) voiceRef.current.enabled = settings.voice;
  }, [settings.voice]);

  const say = (text: string) => voiceRef.current?.say(text, { force: true });
  // The live session cancels speech when it unmounts, so cues spoken as a set
  // ends wait until it is gone.
  const sayAfterSet = (text: string) => window.setTimeout(() => say(text), 250);
  const current: SetSlot | undefined = run ? slots[run.results.length] : undefined;

  const persist = (r: WorkoutRun) => {
    setRun(r);
    saveActiveRun(r.finishedAt ? null : r);
  };

  const finish = useCallback(
    async (r: WorkoutRun) => {
      const done = { ...r, finishedAt: Date.now() };
      persist(done);
      if (!done.results.length) {
        onExit();
        return;
      }
      saveRun(done);
      setStage({ name: "done" });
      sayAfterSet(workoutDoneCue(done));
      if (user) {
        const ok = await pushRun(done, user);
        if (ok) saveRun({ ...done, synced: true });
        setSynced(ok);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [user, onExit],
  );

  /** Record a set (or a skip) and move on: rest, the next set, or the end. */
  const advance = (r: WorkoutRun, result: SlotResult, lead: string) => {
    const next = { ...r, results: [...r.results, result] };
    persist(next);
    const slot = slots[result.slot];
    const upcoming = slots[next.results.length] ?? null;
    if (!upcoming) {
      finish(next);
      return;
    }
    if (result.skipped || slot.restSec <= 0) {
      setStage({ name: "set", attempt: Date.now() });
      return;
    }
    const total = slot.restSec;
    setStage({ name: "rest", endsAt: Date.now() + total * 1000, total });
    const cue = restCue(total, total, upcoming);
    if (cue) sayAfterSet(lead + cue);
  };

  const start = (from: WorkoutRun | null) => {
    if (!plan) return;
    const r: WorkoutRun = from ?? { id: newId(), planId: plan.id, planName: plan.name, startedAt: Date.now(), totalSets: slots.length, results: [] };
    persist(r);
    setStage({ name: "set", attempt: Date.now() });
  };

  if (!plan) {
    return (
      <div className="live-root" data-theme="dark">
        <SessionBar exercise="WORKOUT" setNumber={1} live={false} onClose={onExit} muted={!settings.voice} />
        <div className="live-center">
          <div className="fp-card">
            <div className="data fp-secondary">This plan isn&apos;t on this device.</div>
            <ActionButton href="#/plans">Plans</ActionButton>
          </div>
        </div>
      </div>
    );
  }

  if (stage.name === "set" && run && current) {
    return (
      <Session
        key={`${current.index}-${stage.attempt}`}
        exercise={current.exercise}
        settings={settings}
        setNumberFor={() => current.setInStep}
        onSettings={onSettings}
        onExit={() => setStage({ name: "paused" })}
        guide={{
          label: `SET ${current.index + 1}/${slots.length}`,
          target: current.reps,
          intro: setIntroCue(current, slots.length),
          onSkip: () => advance(run, { slot: current.index, setId: null, validReps: 0, partialReps: 0, formScore: null, skipped: true }, ""),
        }}
        onDone={(rec) => {
          void onSaveSet(rec);
          const s = rec.summary;
          advance(run, { slot: current.index, setId: rec.id, validReps: s.valid_reps, partialReps: s.partial_reps, formScore: s.form_score == null ? null : Math.round(s.form_score) }, "Set done. ");
        }}
      />
    );
  }

  const toggleMute = () => onSettings({ voice: !settings.voice });

  if ((stage.name === "rest" || stage.name === "paused") && run && current) {
    const last = run.results[run.results.length - 1];
    return (
      <div className="live-root" data-theme="dark">
        <SessionBar exercise={plan.name.toUpperCase()} setNumber={current.index + 1} live={false} muted={!settings.voice} onToggleMute={toggleMute} onClose={() => finish(run)} closeLabel="End workout" />
        <div className="wk-rest">
          {stage.name === "rest" ? (
            <RestTimer
              key={stage.endsAt}
              endsAt={stage.endsAt}
              total={stage.total}
              next={current}
              onCue={say}
              onDone={() => setStage({ name: "set", attempt: Date.now() })}
              onAdd={(sec) => setStage({ ...stage, endsAt: stage.endsAt + sec * 1000, total: stage.total + sec })}
            />
          ) : (
            <div className="wk-clock">
              <div className="section-header fp-secondary">Paused</div>
              <div className="wk-clock-n metric">{pad2(run.results.length)}/{pad2(slots.length)}</div>
              <div className="micro fp-secondary">SETS DONE</div>
            </div>
          )}

          <div className="fp-card wk-next">
            <div className="section-header fp-secondary">Up next · set {current.index + 1} of {slots.length}</div>
            <div className="wk-next-row">
              <div>
                <div className="title">{exerciseName(current.exercise)}</div>
                <div className="micro fp-secondary">
                  SET {current.setInStep} OF {current.setsInStep} · {EXERCISE_CARD[current.exercise].view} VIEW
                </div>
              </div>
              <div className="metric">{pad2(current.reps)}<span className="micro fp-secondary"> REPS</span></div>
            </div>
          </div>

          {last && !last.skipped && (
            <div className="wk-last micro">
              <span>LAST SET · {exerciseName(slots[last.slot].exercise).toUpperCase()}</span>
              <span>
                <span className={last.validReps >= slots[last.slot].reps ? "fp-valid" : "fp-warn"}>{pad2(last.validReps)}/{pad2(slots[last.slot].reps)}</span>
                {last.formScore != null ? ` · FORM ${last.formScore}` : ""}
              </span>
            </div>
          )}

          <div className="wk-actions">
            {stage.name === "rest" ? (
              <ActionButton fullWidth onClick={() => setStage({ name: "set", attempt: Date.now() })}>
                Skip rest · Start set
              </ActionButton>
            ) : (
              <ActionButton fullWidth onClick={() => setStage({ name: "set", attempt: Date.now() })}>
                Resume · Start set
              </ActionButton>
            )}
            <ActionButton variant="ghost" fullWidth onClick={() => finish(run)}>
              End workout
            </ActionButton>
          </div>
        </div>
      </div>
    );
  }

  if (stage.name === "done" && run) {
    const t = runTotals(run);
    return (
      <div className="review-page" data-theme="dark">
        <div className="review-top">
          <ActionButton variant="ghost" iconOnly icon="X" label="Close" href="#/plans" />
          <StatusPill
            label={!user ? "SAVED · THIS DEVICE" : synced == null ? "SAVED · SYNCING" : synced ? "SAVED · CLOUD" : "SAVED · NOT SYNCED"}
            dotColor={user && synced === false ? "warn" : "valid"}
          />
        </div>
        <main className="wk-done">
          <div className="section-header fp-secondary">Workout complete · {formatTime(Math.round(((run.finishedAt ?? Date.now()) - run.startedAt) / 1000))}</div>
          <h1 className="title">{plan.name}</h1>
          <div className="grid-4">
            <MetricTile surface="solid" label="Sets" value={`${pad2(t.done)}/${pad2(slots.length)}`} />
            <MetricTile surface="solid" label="Valid reps" value={pad2(t.valid)} sublabel={t.partial ? <span className="fp-warn">{t.partial} partial</span> : "0 partial"} />
            <MetricTile surface="solid" label="Form score" value={t.avgScore == null ? "--" : Math.round(t.avgScore)} tone={t.avgScore != null ? "valid" : "muted"} />
            <MetricTile surface="solid" label="Skipped" value={pad2(t.skipped + slots.length - run.results.length)} tone="muted" />
          </div>
          <div className="hist-list">
            {slots.map((slot) => {
              const r = run.results.find((x) => x.slot === slot.index);
              const row = (
                <>
                  <div style={{ minWidth: 0 }}>
                    <div className="hist-name label">{exerciseName(slot.exercise)}</div>
                    <div className="hist-sub micro">SET {slot.setInStep} OF {slot.setsInStep} · TARGET {pad2(slot.reps)}</div>
                  </div>
                  <div className="hist-reps micro">
                    {!r ? (
                      <span className="fp-badge">NOT DONE</span>
                    ) : r.skipped ? (
                      <span className="fp-badge">SKIPPED</span>
                    ) : (
                      <>
                        <span className={`fp-badge ${r.validReps >= slot.reps ? "fp-badge-fill" : "fp-badge-warn"}`}>{pad2(r.validReps)} VALID</span>
                        {r.partialReps > 0 && <span className="fp-badge fp-badge-warn">{pad2(r.partialReps)} PARTIAL</span>}
                      </>
                    )}
                  </div>
                  <div className="metric" style={{ minWidth: 40, textAlign: "right" }}>
                    <span className={r?.formScore == null ? "fp-muted" : "fp-primary"}>{r?.formScore ?? "--"}</span>
                  </div>
                </>
              );
              return r?.setId ? (
                <a key={slot.index} className="hist-row" href={`#/summary/${r.setId}`}>{row}</a>
              ) : (
                <div key={slot.index} className="hist-row">{row}</div>
              );
            })}
          </div>
          <div className="wk-actions">
            <ActionButton fullWidth href="#/plans">Done</ActionButton>
            <ActionButton variant="ghost" fullWidth href="#/history">History</ActionButton>
          </div>
        </main>
      </div>
    );
  }

  // Intro: what the plan holds, then start (or resume an unfinished run).
  const stats = planStats(plan);
  return (
    <div className="live-root" data-theme="dark">
      <SessionBar exercise={plan.name.toUpperCase()} setNumber={1} live={false} muted={!settings.voice} onToggleMute={toggleMute} onClose={onExit} closeLabel="Back to plans" />
      <div className="wk-rest">
        <div>
          <div className="section-header fp-secondary">Guided workout</div>
          <h1 className="title" style={{ margin: "var(--space-2) 0 0" }}>{plan.name}</h1>
          <div className="micro fp-secondary" style={{ marginTop: "var(--space-2)" }}>
            {stats.sets} SETS · {stats.reps} REPS · ABOUT {stats.estMinutes} MIN
          </div>
        </div>
        <ol className="hist-list wk-steps">
          {plan.steps.map((s, i) => (
            <li key={i} className="set-row">
              <div>
                <div className="label">{exerciseName(s.exercise).toUpperCase()}</div>
                <div className="fp-sub micro">{s.restSec ? `${s.restSec} S REST` : "NO REST"} · {EXERCISE_CARD[s.exercise].view} VIEW</div>
              </div>
              <div className="metric">{s.sets}×{s.reps}</div>
            </li>
          ))}
        </ol>
        <div className="fp-note micro">Set the camera where it sees your whole body for every movement. Each set starts by itself once you&apos;re in frame, and ends at the target.</div>
        <div className="wk-actions">
          {resumable ? (
            <>
              <ActionButton fullWidth onClick={() => start(resumable)}>
                Resume · set {resumable.results.length + 1} of {slots.length}
              </ActionButton>
              <ActionButton variant="secondary" fullWidth onClick={() => start(null)}>
                Start over
              </ActionButton>
            </>
          ) : (
            <ActionButton fullWidth onClick={() => start(null)}>
              Start workout
            </ActionButton>
          )}
          {!user && (
            <div className="micro fp-secondary" style={{ textAlign: "center" }}>
              <a className="fp-link" href="#/account">Sign in</a> to keep workouts across devices
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function RestTimer({ endsAt, total, next, onCue, onDone, onAdd }: {
  endsAt: number;
  total: number;
  next: SetSlot;
  onCue: (text: string) => void;
  onDone: () => void;
  onAdd: (sec: number) => void;
}) {
  const [left, setLeft] = useState(() => Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)));
  const lastCue = useRef(left);
  const cb = useRef({ onCue, onDone });
  cb.current = { onCue, onDone };

  useEffect(() => {
    const tick = () => {
      const l = Math.max(0, Math.ceil((endsAt - Date.now()) / 1000));
      setLeft(l);
      if (l !== lastCue.current) {
        lastCue.current = l;
        const cue = restCue(l, total, next);
        if (cue) cb.current.onCue(cue);
      }
      if (l <= 0) cb.current.onDone();
    };
    const id = window.setInterval(tick, 200);
    return () => window.clearInterval(id);
  }, [endsAt, total, next]);

  const frac = total ? Math.min(1, Math.max(0, left / total)) : 0;
  return (
    <div className="wk-clock" role="timer" aria-label={`Rest, ${left} seconds left`}>
      <div className="section-header fp-secondary">Rest</div>
      <div className={`wk-clock-n metric${left <= 3 ? " fp-valid" : ""}`}>{formatTime(left)}</div>
      <div className="wk-bar" aria-hidden="true">
        <div style={{ width: `${frac * 100}%` }} />
      </div>
      <div className="wk-clock-tools">
        <ActionButton variant="secondary" size="compact" onClick={() => onAdd(15)}>
          +15 S
        </ActionButton>
      </div>
    </div>
  );
}
