"use client";
/* "Squat set complete" (design screen 3) for both live sets and analyzed videos. */
import { EXERCISES } from "@/lib/exercises";
import type { SetRecord } from "@/lib/history";
import { dayLabel, FAULT_UI, faultLabel, fmtDuration } from "@/lib/ui";
import { Alert, ArrowDown, Back, Check, Download } from "../icons";
import { Btn, Card, ScoreRing } from "../ui";

export function downloadJson(rec: SetRecord) {
  const blob = new Blob([JSON.stringify({ ...rec.summary, source: rec.source, file: rec.fileName, recorded_at: new Date(rec.createdAt).toISOString(), miscount_reports: rec.miscounts }, null, 2)], {
    type: "application/json",
  });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `formpulse-${rec.exercise}-${new Date(rec.createdAt).toISOString().slice(0, 19).replaceAll(":", "-")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

/** Group form events by fault code: which reps, how often. Partial reps count as their partial fault. */
export function workOn(rec: SetRecord) {
  const map = new Map<string, Set<number>>();
  for (const e of rec.summary.form_events) {
    const s = map.get(e.fault_code) ?? new Set<number>();
    s.add(e.rep_number);
    map.set(e.fault_code, s);
  }
  return [...map.entries()]
    .map(([code, reps]) => ({ code, reps: [...reps].sort((a, b) => a - b), count: reps.size }))
    .sort((a, b) => b.count - a.count);
}

export default function Summary({ record, saved, onSave, onNext }: { record: SetRecord; saved: boolean; onSave: () => void; onNext: () => void }) {
  const s = record.summary;
  const info = EXERCISES.find((e) => e.id === record.exercise)!;
  const items = workOn(record);
  const maxRom = Math.max(1, ...s.reps.map((r) => r.rom_deg));

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 lg:max-w-5xl">
      <div className="flex items-center gap-3">
        <a href="#/history" aria-label="Back to history" className="grid h-11 w-11 place-items-center rounded-full border border-line-soft bg-surface">
          <Back size={20} />
        </a>
        <div className="min-w-0 flex-1">
          <h1 className="font-display truncate text-2xl font-semibold">{info.label} set complete</h1>
          <p className="truncate text-sm text-muted">
            {dayLabel(record.createdAt)} · {record.source === "file" ? record.fileName ?? "Video" : fmtDuration(record.durationS)}
          </p>
        </div>
        <button onClick={() => downloadJson(record)} className="hidden items-center gap-2 rounded-full border border-line px-4 py-2.5 text-sm font-medium hover:border-muted lg:flex">
          <Download size={16} /> Summary JSON
        </button>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1fr]">
        <div className="flex flex-col gap-4">
          <Card className="flex items-center gap-6 p-5">
            <ScoreRing score={s.form_score} />
            <dl className="flex flex-1 flex-col gap-2.5 text-sm">
              <Line label="Valid reps" value={s.valid_reps} tone="text-accent-text" />
              <Line label="Partial reps" value={s.partial_reps} tone="text-partial-text" />
              <Line label="Faults flagged" value={s.form_events.length} tone="text-fault-text" />
            </dl>
          </Card>
          <div className="grid grid-cols-3 gap-3">
            <Small label="Avg ROM" value={s.avg_rom_deg == null ? "–" : `${Math.round(s.avg_rom_deg)}°`} />
            <Small label="Tempo" value={s.avg_tempo_sec == null ? "–" : `${s.avg_tempo_sec.toFixed(1)} s`} />
            <Small label="Under tension" value={`${Math.round(s.time_under_tension_sec)} s`} />
          </div>
          <Card className="p-5">
            <h2 className="font-semibold">Rep by rep</h2>
            {s.reps.length ? (
              <>
                <div className="mt-4 flex h-28 items-end gap-1.5">
                  {s.reps.map((r, i) => (
                    <div
                      key={i}
                      title={`${r.valid ? `Rep ${r.number}` : "Partial"} · ${Math.round(r.rom_deg)}° ROM${r.faults.length ? ` · ${r.faults.map(faultLabel).join(", ")}` : ""}`}
                      className={`flex-1 rounded-md ${r.valid ? "bg-accent" : "bg-partial"}`}
                      style={{ height: `${Math.max(18, (r.rom_deg / maxRom) * 100)}%` }}
                    />
                  ))}
                </div>
                <div className="mt-3 flex gap-4 text-xs text-muted">
                  <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-accent" />Full depth</span>
                  <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-partial" />Partial</span>
                </div>
              </>
            ) : (
              <p className="mt-2 text-sm text-muted">No reps were counted in this set.</p>
            )}
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <div>
            <h2 className="mb-2 font-semibold">What to work on</h2>
            {items.length ? (
              <div className="flex flex-col gap-2">
                {items.map((it) => {
                  const partialish = it.code === "SHALLOW_DEPTH" || it.code.startsWith("INCOMPLETE");
                  const reps = it.reps.filter((n) => n > 0);
                  return (
                    <Card key={it.code} className="flex items-center gap-3 p-3.5">
                      <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl ${partialish ? "bg-partial/15 text-partial-text" : "bg-fault/15 text-fault-text"}`}>
                        {partialish ? <ArrowDown size={18} /> : <Alert size={18} />}
                      </span>
                      <div className="min-w-0 flex-1">
                        <div className="font-medium">{faultLabel(it.code)}</div>
                        <div className="truncate text-xs text-muted">
                          {reps.length ? `Rep${reps.length > 1 ? "s" : ""} ${reps.join(", ")} · ` : ""}
                          {FAULT_UI[it.code]?.hint ?? ""}
                        </div>
                      </div>
                      <span className={`text-sm font-semibold ${partialish ? "text-partial-text" : "text-fault-text"}`}>×{it.count}</span>
                    </Card>
                  );
                })}
              </div>
            ) : (
              <Card className="flex items-center gap-3 p-4">
                <span className="grid h-9 w-9 place-items-center rounded-xl bg-sel text-accent-text">
                  <Check size={18} />
                </span>
                <p className="text-sm text-fg-2">{s.reps.length ? "No form faults flagged. Clean set." : "Nothing to review yet."}</p>
              </Card>
            )}
          </div>
          {record.miscounts.length > 0 && (
            <p className="text-xs text-muted">You flagged {record.miscounts.length} miscount{record.miscounts.length > 1 ? "s" : ""} in this set. Thanks, that helps tune the counter.</p>
          )}
          <div className="mt-auto grid grid-cols-2 gap-3 pt-2">
            <Btn variant="secondary" onClick={onSave} disabled={saved}>
              {saved ? (
                <>
                  <Check size={16} /> Saved
                </>
              ) : (
                "Save"
              )}
            </Btn>
            <Btn onClick={onNext}>{record.source === "camera" ? "Next set" : "Analyze another"}</Btn>
          </div>
          <button onClick={() => downloadJson(record)} className="flex items-center justify-center gap-2 text-sm text-muted hover:text-fg lg:hidden">
            <Download size={16} /> Download summary JSON
          </button>
          <p className="text-center text-xs text-muted">General fitness feedback, not medical advice.</p>
        </div>
      </div>
    </div>
  );
}

function Line({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="flex justify-between">
      <dt className="text-fg-2">{label}</dt>
      <dd className={`font-semibold tabular-nums ${tone}`}>{value}</dd>
    </div>
  );
}

function Small({ label, value }: { label: string; value: string }) {
  return (
    <Card className="p-3.5">
      <div className="text-xs text-muted">{label}</div>
      <div className="font-display mt-1 text-xl font-semibold tabular-nums">{value}</div>
    </Card>
  );
}
