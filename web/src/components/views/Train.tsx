"use client";

import { EXERCISES, type ExerciseId } from "@/lib/exercises";
import { totals, weekStart, type SetRecord } from "@/lib/history";
import { EXERCISE_UI } from "@/lib/ui";
import { go } from "../App";
import { Gear, Lock, Play } from "../icons";
import { Btn, Card, ExerciseGlyph, Logo } from "../ui";

/** "Pick an exercise" home (design screen 1). */
export default function Train({ history, exercise, setExercise }: { history: SetRecord[]; exercise: ExerciseId; setExercise: (id: ExerciseId) => void }) {
  const ws = weekStart();
  const week = history.filter((r) => r.createdAt >= ws);
  const t = totals(week);
  const perDay = Array.from({ length: 7 }, (_, i) => week.filter((r) => r.createdAt >= ws + i * 86400000 && r.createdAt < ws + (i + 1) * 86400000).length);
  const maxDay = Math.max(1, ...perDay);
  const today = (new Date().getDay() + 6) % 7;
  const info = EXERCISES.find((e) => e.id === exercise)!;

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-6 lg:max-w-3xl">
      <div className="flex items-center justify-between lg:hidden">
        <Logo />
        <a href="#/settings" aria-label="Settings" className="grid h-11 w-11 place-items-center rounded-full border border-line-soft bg-surface">
          <Gear size={20} />
        </a>
      </div>
      <h1 className="font-display hidden text-3xl font-semibold lg:block">Start a live session</h1>

      <Card className="p-5">
        <div className="flex items-baseline justify-between">
          <h2 className="font-semibold">This week</h2>
          <span className="text-sm text-muted">Mon – Sun</span>
        </div>
        <div className="mt-3 grid grid-cols-3 gap-3">
          <WeekStat value={t.sets} label="Sets" />
          <WeekStat value={t.valid} label="Valid reps" />
          <WeekStat value={t.avgScore == null ? "–" : Math.round(t.avgScore)} label="Avg form score" accent />
        </div>
        <div className="mt-4 flex h-12 items-end gap-2">
          {perDay.map((n, i) => (
            <div
              key={i}
              title={`${n} sets`}
              className={`flex-1 rounded-md ${n ? "bg-accent" : i <= today ? "bg-surface-2" : "bg-line-soft"}`}
              style={{ height: n ? `${30 + (70 * n) / maxDay}%` : i === today ? "40%" : "8%" }}
            />
          ))}
        </div>
      </Card>

      <div>
        <h2 className="font-display mb-3 text-2xl font-semibold">Pick an exercise</h2>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {EXERCISES.map((e) => {
            const on = e.id === exercise;
            return (
              <button
                key={e.id}
                onClick={() => setExercise(e.id)}
                aria-pressed={on}
                className={`flex min-h-28 flex-col justify-between rounded-2xl border-2 p-4 text-left transition ${
                  on ? "border-accent bg-sel" : "border-transparent bg-surface ring-1 ring-line-soft hover:ring-line"
                }`}
              >
                <span className={on ? "text-accent-text" : "text-fg-2"}>
                  <ExerciseGlyph id={e.id} />
                </span>
                <span>
                  <span className="block text-lg font-semibold">
                    {e.label}
                    {e.beta && <span className="ml-2 align-middle text-[11px] font-medium text-partial-text">beta</span>}
                  </span>
                  <span className="text-sm text-muted">{EXERCISE_UI[e.id].sub}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="flex flex-col gap-3">
        <Btn className="w-full py-4 text-lg" onClick={() => go({ name: "session", exercise })}>
          <Play size={18} /> Start {info.label.toLowerCase()} set
        </Btn>
        <p className="flex items-center justify-center gap-2 text-sm text-muted">
          <Lock size={15} /> Runs on your device. No video leaves it.
        </p>
      </div>
    </div>
  );
}

function WeekStat({ value, label, accent = false }: { value: React.ReactNode; label: string; accent?: boolean }) {
  return (
    <div>
      <div className={`font-display text-3xl font-semibold tabular-nums ${accent ? "text-accent-text" : ""}`}>{value}</div>
      <div className="text-sm text-muted">{label}</div>
    </div>
  );
}
