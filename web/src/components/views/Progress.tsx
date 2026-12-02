"use client";
/* Progress: streaks, weekly reps and form-score trends over saved sets (local or synced). */
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { SyncState } from "../App";
import type { ExerciseId } from "@/lib/exercises";
import type { SetRecord } from "@/lib/history";
import { byExercise, dailyScore, streaks, thisWeekDays, topFaults, weekly } from "@/lib/progress";
import { EXERCISE_CARD, EXERCISE_ORDER, faultTitle, isWarnCode, pad2 } from "@/lib/telemetry";
import { ActionButton, MetricTile, StatusPill } from "../fp";

const fmtDay = (ts: number) => new Date(ts).toLocaleDateString(undefined, { day: "numeric", month: "short" });
const DOW = ["M", "T", "W", "T", "F", "S", "S"];

function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(Math.round(e.contentRect.width)));
    ro.observe(el);
    setW(el.clientWidth);
    return () => ro.disconnect();
  }, []);
  return [ref, w] as const;
}

function Tip({ x, w, children }: { x: number; w: number; children: ReactNode }) {
  const left = Math.min(Math.max(x, 70), Math.max(70, w - 70));
  return (
    <div className="pg-tip micro" style={{ left }} role="status">
      {children}
    </div>
  );
}

function Delta({ value, unit = "", invert }: { value: number | null; unit?: string; invert?: boolean }) {
  if (value == null) return <span className="fp-secondary">no data last week</span>;
  const r = Math.round(value);
  if (r === 0) return <span className="fp-secondary">same as last week</span>;
  const good = invert ? r < 0 : r > 0;
  return <span className={good ? "fp-valid" : "fp-warn"}>{`${r > 0 ? "▲ +" : "▼ "}${r}${unit} vs last week`}</span>;
}

/* Stacked weekly bars: valid reps (primary ink) with partial reps (warn) on top. */
function WeeklyReps({ weeks }: { weeks: ReturnType<typeof weekly> }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const H = 160, top = 8, bottom = 20;
  const max = Math.max(10, ...weeks.map((b) => b.valid + b.partial));
  const step = Math.pow(10, Math.floor(Math.log10(max)));
  const yMax = Math.ceil(max / step) * step;
  const plotH = H - top - bottom;
  const slot = w / weeks.length;
  const bw = Math.max(6, Math.min(28, slot - 8));
  const y = (v: number) => top + plotH - (v / yMax) * plotH;
  return (
    <div ref={ref} className="pg-chart" onMouseLeave={() => setHover(null)}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label="Valid and partial reps per week, last 12 weeks">
          {[0, 0.5, 1].map((f) => (
            <g key={f}>
              <line x1={0} x2={w} y1={y(yMax * f)} y2={y(yMax * f)} className="pg-grid" />
              {f > 0 && <text x={0} y={y(yMax * f) - 3} className="pg-axis">{Math.round(yMax * f)}</text>}
            </g>
          ))}
          {weeks.map((b, i) => {
            const cx = slot * i + slot / 2;
            const vTop = y(b.valid);
            const pTop = y(b.valid + b.partial);
            const gap = b.valid > 0 && b.partial > 0 ? 2 : 0;
            return (
              <g key={b.weekStart} onMouseEnter={() => setHover(i)} onClick={() => setHover(i)}>
                <rect x={slot * i} y={top} width={slot} height={plotH} fill="transparent" />
                {b.valid > 0 && <rect x={cx - bw / 2} y={vTop} width={bw} height={y(0) - vTop} rx={2} className="pg-bar" opacity={hover == null || hover === i ? 1 : 0.45} />}
                {b.partial > 0 && <rect x={cx - bw / 2} y={pTop} width={bw} height={Math.max(2, vTop - pTop - gap)} rx={2} className="pg-bar-warn" opacity={hover == null || hover === i ? 1 : 0.45} />}
                {(i === 0 || i === weeks.length - 1 || i === Math.floor(weeks.length / 2)) && (
                  <text x={cx} y={H - 4} textAnchor="middle" className="pg-axis">{i === weeks.length - 1 ? "THIS WK" : fmtDay(b.weekStart).toUpperCase()}</text>
                )}
              </g>
            );
          })}
        </svg>
      )}
      {hover != null && w > 0 && (
        <Tip x={slot * hover + slot / 2} w={w}>
          <b>Week of {fmtDay(weeks[hover].weekStart)}</b>
          <span>{weeks[hover].valid} valid · {weeks[hover].partial} partial</span>
          <span>{weeks[hover].sets} sets · {weeks[hover].activeDays} days</span>
        </Tip>
      )}
    </div>
  );
}

/* Form score line, 0-100, with a crosshair tooltip. Points without sets are skipped. */
function ScoreLine({ points, label }: { points: { start: number; score: number | null; sets: number; title: string }[]; label: string }) {
  const [ref, w] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const H = 160, top = 10, bottom = 20, left = 22;
  const plotH = H - top - bottom;
  const x = (i: number) => left + (points.length === 1 ? (w - left) / 2 : (i / (points.length - 1)) * (w - left - 6));
  const y = (s: number) => top + plotH - (s / 100) * plotH;
  const pts = points.map((p, i) => ({ ...p, i })).filter((p) => p.score != null) as { i: number; score: number; sets: number; title: string }[];
  const path = pts.map((p, k) => `${k ? "L" : "M"}${x(p.i).toFixed(1)},${y(p.score).toFixed(1)}`).join(" ");
  const onMove = (e: React.PointerEvent) => {
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    const px = e.clientX - r.left;
    let best: number | null = null;
    for (const p of pts) if (best == null || Math.abs(x(p.i) - px) < Math.abs(x(best) - px)) best = p.i;
    setHover(best);
  };
  const h = hover != null ? points[hover] : null;
  return (
    <div ref={ref} className="pg-chart" onPointerMove={onMove} onPointerDown={onMove} onMouseLeave={() => setHover(null)}>
      {w > 0 && (
        <svg width={w} height={H} role="img" aria-label={label}>
          {[0, 50, 100].map((v) => (
            <g key={v}>
              <line x1={left} x2={w} y1={y(v)} y2={y(v)} className="pg-grid" />
              <text x={0} y={y(v) + 3} className="pg-axis">{v}</text>
            </g>
          ))}
          {pts.length > 1 && <path d={path} className="pg-line" />}
          {h && h.score != null && <line x1={x(hover!)} x2={x(hover!)} y1={top} y2={y(0)} className="pg-cross" />}
          {pts.map((p) => (
            <circle key={p.i} cx={x(p.i)} cy={y(p.score)} r={hover === p.i ? 5 : 3.5} className="pg-dot" />
          ))}
          <text x={left} y={H - 4} className="pg-axis">{points[0] ? fmtDay(points[0].start).toUpperCase() : ""}</text>
          <text x={w} y={H - 4} textAnchor="end" className="pg-axis">NOW</text>
        </svg>
      )}
      {h && h.score != null && w > 0 && (
        <Tip x={x(hover!)} w={w}>
          <b>{h.title}</b>
          <span>Form score {Math.round(h.score)}</span>
          <span>{h.sets} {h.sets === 1 ? "set" : "sets"}</span>
        </Tip>
      )}
    </div>
  );
}

type Filter = "all" | ExerciseId;

export default function Progress({ history, signedIn, sync }: { history: SetRecord[]; signedIn: boolean; sync: SyncState }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [range, setRange] = useState<"4w" | "12w">("4w");
  const now = Date.now();
  const present = useMemo(() => EXERCISE_ORDER.filter((id) => history.some((r) => r.exercise === id)), [history]);
  const list = useMemo(() => (filter === "all" ? history : history.filter((r) => r.exercise === filter)), [history, filter]);

  const streak = streaks(history, now);
  const week = thisWeekDays(history, now);
  const weeks = weekly(list, 12, now);
  const cur = weeks[weeks.length - 1];
  const prev = weeks[weeks.length - 2];
  const scorePts =
    range === "4w"
      ? dailyScore(list, 28, now).map((p) => ({ ...p, title: new Date(p.start).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) }))
      : weeks.map((b) => ({ start: b.weekStart, score: b.avgScore, sets: b.sets, title: `Week of ${fmtDay(b.weekStart)}` }));
  const rollup = byExercise(history, 28, now);
  const faults = topFaults(list, 28, now);
  const scored = scorePts.filter((p) => p.score != null);
  const trend = scored.length >= 2 ? scored[scored.length - 1].score! - scored[0].score! : null;

  const syncPill = !signedIn
    ? <a href="#/account" style={{ textDecoration: "none" }}><StatusPill label="THIS DEVICE" monoValue="SIGN IN TO SYNC" dotColor="neutral" /></a>
    : sync === "syncing"
      ? <StatusPill label="CLOUD" monoValue="SYNCING" dotColor="warn" />
      : sync === "error"
        ? <StatusPill label="CLOUD" monoValue="OFFLINE" dotColor="warn" />
        : <StatusPill label="CLOUD" monoValue="SYNCED" />;

  return (
    <main className="fp-wrap page">
      <div className="page-head">
        <div>
          <div className="section-header fp-secondary">{`${streak.activeDays} active ${streak.activeDays === 1 ? "day" : "days"}`}</div>
          <h1 className="title">Progress</h1>
        </div>
        {syncPill}
      </div>

      {history.length === 0 ? (
        <div className="stack" style={{ maxWidth: 512 }}>
          <div className="fp-note data">No sets saved yet · Save a live set or a video check and your streak, weekly reps and form-score trend start here.</div>
          <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
            <ActionButton href="#/live">Start Set</ActionButton>
            <ActionButton variant="secondary" href="#/upload">Upload Video</ActionButton>
          </div>
        </div>
      ) : (
        <div className="stack" style={{ gap: "var(--space-6)" }}>
          <section className="pg-streak fp-card" aria-label="Streak">
            <div className="pg-streak-main">
              <div className="section-header fp-secondary">Current streak</div>
              <div className="pg-streak-num">
                <span className="rep-hero">{pad2(streak.current)}</span>
                <span className="label fp-secondary">{streak.current === 1 ? "DAY" : "DAYS"}</span>
              </div>
              <div className="micro fp-secondary">
                {streak.current === 0 ? "Save a set today to start a new streak" : streak.today ? "Trained today · keep it going tomorrow" : "Train today to keep it alive"}
                {` · Best ${streak.best} ${streak.best === 1 ? "day" : "days"}`}
              </div>
            </div>
            <div className="pg-week" aria-label="This week">
              {week.map((d, i) => {
                const isToday = d.day === new Date(now).setHours(0, 0, 0, 0);
                return (
                  <div key={d.day} className="pg-weekday" title={`${new Date(d.day).toLocaleDateString(undefined, { weekday: "long" })} · ${d.sets} sets · ${d.valid} valid reps`}>
                    <span className={`pg-cell${d.sets ? " on" : ""}${d.future ? " future" : ""}${isToday ? " today" : ""}`} aria-hidden="true">{d.sets ? "✓" : ""}</span>
                    <span className="tick fp-secondary">{DOW[i]}</span>
                    <span className="sr-only">{d.sets ? `${d.sets} sets` : "rest"}</span>
                  </div>
                );
              })}
            </div>
          </section>

          {present.length > 1 && (
            <div className="pg-filter" role="group" aria-label="Exercise">
              <div className="fp-seg micro">
                {(["all", ...present] as Filter[]).map((id) => (
                  <button key={id} type="button" aria-pressed={filter === id} onClick={() => setFilter(id)}>
                    {id === "all" ? "All" : EXERCISE_CARD[id].name}
                  </button>
                ))}
              </div>
            </div>
          )}

          <section className="stack">
            <div className="section-header fp-secondary">This week{filter !== "all" ? ` · ${EXERCISE_CARD[filter].name}` : ""}</div>
            <div className="grid-4">
              <MetricTile surface="solid" label="Valid reps" value={pad2(cur.valid)} sublabel={`${prev.valid} last week`} />
              <MetricTile surface="solid" label="Sets" value={pad2(cur.sets)} sublabel={cur.partial ? <span className="fp-warn">{cur.partial} partial reps</span> : "0 partial reps"} />
              <MetricTile surface="solid" label="Form score" value={cur.avgScore == null ? "--" : Math.round(cur.avgScore)} tone={cur.avgScore != null ? "valid" : "muted"} sublabel={<Delta value={cur.avgScore != null && prev.avgScore != null ? cur.avgScore - prev.avgScore : null} />} />
              <MetricTile surface="solid" label="Active days" value={`${cur.activeDays}/7`} sublabel={`${prev.activeDays} last week`} />
            </div>
          </section>

          <div className="pg-two">
            <section className="fp-card pg-panel">
              <div className="pg-panel-head">
                <div>
                  <div className="section-header fp-secondary">Weekly reps · 12 weeks</div>
                  <div className="metric">{weeks.reduce((s, b) => s + b.valid, 0)} <span className="label fp-secondary">VALID</span></div>
                </div>
                <div className="pg-legend micro fp-secondary">
                  <span><i className="pg-sw" />Valid</span>
                  <span><i className="pg-sw warn" />Partial</span>
                </div>
              </div>
              <WeeklyReps weeks={weeks} />
            </section>

            <section className="fp-card pg-panel">
              <div className="pg-panel-head">
                <div>
                  <div className="section-header fp-secondary">Form score trend</div>
                  <div className="metric">
                    {scored.length ? Math.round(scored[scored.length - 1].score!) : "--"}{" "}
                    {trend != null && Math.round(trend) !== 0 && (
                      <span className={`label ${trend > 0 ? "fp-valid" : "fp-warn"}`}>{`${trend > 0 ? "▲ +" : "▼ "}${Math.round(trend)} over ${range === "4w" ? "4 weeks" : "12 weeks"}`}</span>
                    )}
                  </div>
                </div>
                <div className="fp-seg micro" role="group" aria-label="Range">
                  <button type="button" aria-pressed={range === "4w"} onClick={() => setRange("4w")}>4W</button>
                  <button type="button" aria-pressed={range === "12w"} onClick={() => setRange("12w")}>12W</button>
                </div>
              </div>
              {scored.length ? (
                <ScoreLine points={scorePts} label={`Average form score per ${range === "4w" ? "day, last 4 weeks" : "week, last 12 weeks"}`} />
              ) : (
                <div className="fp-note data pg-empty">No scored sets in this range.</div>
              )}
            </section>
          </div>

          <div className="pg-two">
            <section className="stack">
              <div className="section-header fp-secondary">By exercise · 28 days</div>
              {rollup.length ? (
                <div className="hist-list">
                  {rollup.map((r) => (
                    <button key={r.exercise} type="button" className="hist-row pg-row" aria-pressed={filter === r.exercise} onClick={() => setFilter(filter === r.exercise ? "all" : r.exercise)}>
                      <div style={{ minWidth: 0, textAlign: "left" }}>
                        <div className="hist-name label">{EXERCISE_CARD[r.exercise].name}</div>
                        <div className="hist-sub micro">{r.sets} {r.sets === 1 ? "set" : "sets"} · last {fmtDay(r.lastAt)}</div>
                      </div>
                      <div className="hist-reps micro">
                        <span className="fp-badge fp-badge-fill">{pad2(r.valid)} VALID</span>
                        {r.scoreDelta != null && Math.round(r.scoreDelta) !== 0 && (
                          <span className={`fp-badge ${r.scoreDelta > 0 ? "pg-badge-up" : "fp-badge-warn"}`}>{`${r.scoreDelta > 0 ? "+" : ""}${Math.round(r.scoreDelta)}`}</span>
                        )}
                      </div>
                      <div className="metric" style={{ minWidth: 40, textAlign: "right" }}>
                        <span className={r.avgScore == null ? "fp-muted" : "fp-primary"}>{r.avgScore == null ? "--" : Math.round(r.avgScore)}</span>
                      </div>
                    </button>
                  ))}
                </div>
              ) : (
                <div className="fp-note data">No sets in the last 28 days.</div>
              )}
            </section>

            <section className="stack">
              <div className="section-header fp-secondary">Most common faults · 28 days</div>
              {faults.items.length ? (
                <div className="hist-list">
                  {faults.items.map((f) => (
                    <div key={f.code} className="pg-fault">
                      <div className="pg-fault-top">
                        <span className="label">{faultTitle(f.code)}</span>
                        <span className={`micro ${isWarnCode(f.code) ? "fp-warn" : "fp-fault"}`}>{f.count} of {faults.reps} reps</span>
                      </div>
                      <div className="pg-fault-bar" aria-hidden="true">
                        <span className={isWarnCode(f.code) ? "warn" : "fault"} style={{ width: `${(f.count / faults.items[0].count) * 100}%` }} />
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="fp-note data is-valid">No form faults in the last 28 days.</div>
              )}
            </section>
          </div>

          <div>
            <ActionButton variant="secondary" href="#/history">All sets</ActionButton>
          </div>
        </div>
      )}
    </main>
  );
}
