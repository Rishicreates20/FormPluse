"use client";

import { useState } from "react";
import { EXERCISES, type ExerciseId } from "@/lib/exercises";
import { dailyScores, since, type SetRecord } from "@/lib/history";
import { dayLabel, scoreTone } from "@/lib/ui";
import { href } from "../App";
import { Chevron, Film } from "../icons";
import { Btn, Card, Empty, LineChart } from "../ui";

export default function History({ history }: { history: SetRecord[] }) {
  const [filter, setFilter] = useState<ExerciseId | "all">("all");
  const list = filter === "all" ? history : history.filter((r) => r.exercise === filter);
  const days = dailyScores(since(list, 30), 30);
  const scored = days.filter((d) => d.score != null);
  const delta = scored.length >= 2 ? Math.round(scored[scored.length - 1].score! - scored[0].score!) : null;

  const groups: { label: string; items: SetRecord[] }[] = [];
  for (const r of list) {
    const label = dayLabel(r.createdAt);
    const g = groups.at(-1);
    if (g?.label === label) g.items.push(r);
    else groups.push({ label, items: [r] });
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-5">
      <h1 className="font-display text-3xl font-semibold">History</h1>
      <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4">
        {[{ id: "all" as const, label: "All" }, ...EXERCISES.map((e) => ({ id: e.id, label: e.label }))].map((c) => (
          <button
            key={c.id}
            onClick={() => setFilter(c.id)}
            aria-pressed={filter === c.id}
            className={`shrink-0 rounded-full px-4 py-1.5 text-sm font-medium ${filter === c.id ? "bg-accent text-on-accent" : "bg-surface text-fg-2 ring-1 ring-line-soft"}`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {list.length === 0 ? (
        <Empty
          title="No sets yet"
          text="Finish a live set or analyze a video and it shows up here. History stays on this device."
          action={<a href="#/train"><Btn>Start a set</Btn></a>}
        />
      ) : (
        <>
          <Card className="p-5">
            <div className="flex items-baseline justify-between">
              <h2 className="font-semibold">Form score, last 30 days</h2>
              {delta != null && <span className={`text-sm font-semibold ${delta >= 0 ? "text-accent-text" : "text-fault-text"}`}>{delta >= 0 ? `+${delta}` : delta}</span>}
            </div>
            <div className="mt-3 h-28">
              <LineChart points={days.map((d) => d.score)} height={112} />
            </div>
          </Card>

          {groups.map((g) => (
            <section key={g.label} className="flex flex-col gap-2">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-muted">{g.label}</h3>
              {g.items.map((r) => (
                <SetRow key={r.id} r={r} />
              ))}
            </section>
          ))}
        </>
      )}
    </div>
  );
}

export function SetRow({ r }: { r: SetRecord }) {
  const s = r.summary;
  const label = EXERCISES.find((e) => e.id === r.exercise)?.label ?? r.exercise;
  const faults = s.form_events.length;
  return (
    <a href={href({ name: "summary", id: r.id })} className="flex items-center gap-4 rounded-2xl border border-line-soft bg-surface p-3 pr-4 transition hover:border-line">
      <span className={`font-display grid h-12 w-12 shrink-0 place-items-center rounded-xl bg-sel text-lg font-semibold ${scoreTone(s.form_score)}`}>
        {s.form_score == null ? "–" : Math.round(s.form_score)}
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-center gap-2 font-semibold">
          {label}
          {r.source === "file" && <Film size={14} className="text-muted" />}
        </span>
        <span className="block truncate text-sm text-muted">
          {s.valid_reps} valid · {s.partial_reps} partial · {faults} {faults === 1 ? "fault" : "faults"}
        </span>
      </span>
      <Chevron size={18} className="text-muted" />
    </a>
  );
}
