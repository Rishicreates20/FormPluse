"use client";

import { EXERCISES } from "@/lib/exercises";
import { dailyScores, since, topFault, totals, type SetRecord } from "@/lib/history";
import { dayLabel, faultLabel, scoreTone } from "@/lib/ui";
import { go, href } from "../App";
import { Play } from "../icons";
import { Btn, Card, Empty, LineChart, Stat } from "../ui";
import { SetRow } from "./History";

export default function Dashboard({ history }: { history: SetRecord[] }) {
  const recent = since(history, 30);
  const prev = history.filter((r) => r.createdAt < Date.now() - 30 * 86400000 && r.createdAt >= Date.now() - 60 * 86400000);
  const t = totals(recent);
  const tp = totals(prev);
  const exercises = new Set(recent.map((r) => r.exercise)).size;
  const days = dailyScores(recent, 30);
  const allReps = t.valid + t.partial;

  const partialBy = new Map<string, number>();
  const faults = new Map<string, { n: number; ex: string }>();
  for (const r of recent) {
    partialBy.set(r.exercise, (partialBy.get(r.exercise) ?? 0) + r.summary.partial_reps);
    for (const [code, n] of Object.entries(r.summary.fault_breakdown)) {
      if (code === "SHALLOW_DEPTH" || code.startsWith("INCOMPLETE_")) continue; // shown as partials
      const key = `${code}|${r.exercise}`;
      faults.set(key, { n: (faults.get(key)?.n ?? 0) + n, ex: r.exercise });
    }
  }
  const topPartial = [...partialBy].sort((a, b) => b[1] - a[1])[0];
  const faultList = [...faults].sort((a, b) => b[1].n - a[1].n).slice(0, 5);
  const maxFault = Math.max(1, ...faultList.map(([, v]) => v.n));
  const exLabel = (id: string) => EXERCISES.find((e) => e.id === id)?.label ?? id;

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-3xl font-semibold">Your training</h1>
          <p className="mt-1 text-muted">
            Last 30 days · {t.sets} {t.sets === 1 ? "set" : "sets"} across {exercises} {exercises === 1 ? "exercise" : "exercises"}
          </p>
        </div>
        <div className="flex gap-3">
          <Btn variant="secondary" onClick={() => go({ name: "analyze" })}>Analyze a video</Btn>
          <Btn onClick={() => go({ name: "train" })}>
            <Play size={16} /> Start live session
          </Btn>
        </div>
      </div>

      {recent.length === 0 ? (
        <Empty title="Your dashboard fills in as you train" text="Do a live set or analyze a video. Form scores, reps and your most common faults show up here." />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat
              label="Avg form score"
              value={t.avgScore == null ? "–" : Math.round(t.avgScore)}
              tone={scoreTone(t.avgScore)}
              sub={t.avgScore != null && tp.avgScore != null ? `${t.avgScore >= tp.avgScore ? "up" : "down"} ${Math.abs(Math.round(t.avgScore - tp.avgScore))} from last month` : "out of 100"}
            />
            <Stat label="Valid reps" value={t.valid} sub={allReps ? `${Math.round((100 * t.valid) / allReps)}% of all reps` : undefined} />
            <Stat label="Partial reps" value={t.partial} tone="text-partial-text" sub={topPartial && topPartial[1] ? `mostly ${exLabel(topPartial[0]).toLowerCase()}` : "none"} />
            <Stat
              label="Time under tension"
              value={t.tutS >= 60 ? `${Math.round(t.tutS / 60)}m` : `${Math.round(t.tutS)}s`}
              sub={t.avgTempo != null ? `avg tempo ${t.avgTempo.toFixed(1)} s / rep` : undefined}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card className="flex flex-col p-5">
              <div className="flex items-baseline justify-between">
                <h2 className="font-semibold">Form score by day</h2>
                <span className="text-sm text-muted">0–100</span>
              </div>
              <div className="mt-4 h-44 flex-1">
                <LineChart points={days.map((d) => d.score)} height={176} />
              </div>
              <div className="mt-3 flex justify-between text-xs text-muted">
                <span>{new Date(days[0].day).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
                <span>{new Date(days[15].day).toLocaleDateString(undefined, { day: "numeric", month: "short" })}</span>
                <span>Today</span>
              </div>
            </Card>
            <Card className="p-5">
              <h2 className="font-semibold">Most common faults</h2>
              {faultList.length ? (
                <ul className="mt-4 space-y-4">
                  {faultList.map(([key, v]) => (
                    <li key={key}>
                      <div className="flex justify-between text-sm">
                        <span>
                          {faultLabel(key.split("|")[0])} <span className="text-muted">· {exLabel(v.ex).toLowerCase()}</span>
                        </span>
                        <span className="tabular-nums">{v.n}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-track">
                        <div className="h-full rounded-full bg-fault" style={{ width: `${(100 * v.n) / maxFault}%` }} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm text-muted">No form faults flagged in the last 30 days. Nice.</p>
              )}
            </Card>
          </div>

          <Card className="p-5">
            <h2 className="font-semibold">Recent sets</h2>
            <div className="mt-3 hidden overflow-x-auto md:block">
              <table className="w-full text-left text-sm">
                <thead className="text-xs uppercase tracking-wider text-muted">
                  <tr className="border-b border-line-soft">
                    {["Exercise", "Date", "Valid", "Partial", "Avg ROM", "Top fault", "Score"].map((h, i) => (
                      <th key={h} className={`px-2 py-2.5 font-semibold ${i === 6 ? "text-right" : ""}`}>{h}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="tabular-nums">
                  {recent.slice(0, 8).map((r) => {
                    const tf = topFault(r);
                    return (
                      <tr key={r.id} className="cursor-pointer border-b border-line-soft last:border-0 hover:bg-surface-2/40" onClick={() => (window.location.hash = href({ name: "summary", id: r.id }))}>
                        <td className="px-2 py-3 font-semibold">{exLabel(r.exercise)}</td>
                        <td className="px-2 py-3 text-fg-2">{dayLabel(r.createdAt)}</td>
                        <td className="px-2 py-3">{r.summary.valid_reps}</td>
                        <td className="px-2 py-3 text-partial-text">{r.summary.partial_reps}</td>
                        <td className="px-2 py-3">{r.summary.avg_rom_deg == null ? "–" : `${Math.round(r.summary.avg_rom_deg)}°`}</td>
                        <td className="px-2 py-3 text-fg-2">{tf ? faultLabel(tf) : "–"}</td>
                        <td className={`px-2 py-3 text-right font-semibold ${scoreTone(r.summary.form_score)}`}>
                          {r.summary.form_score == null ? "–" : Math.round(r.summary.form_score)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
            <div className="mt-3 flex flex-col gap-2 md:hidden">
              {recent.slice(0, 5).map((r) => (
                <SetRow key={r.id} r={r} />
              ))}
            </div>
          </Card>
        </>
      )}
    </div>
  );
}
