"use client";
/* History: totals, a 30-day form-score strip and every saved set, newest first. */
import type { SyncState } from "../App";
import { dailyScores, since, totals, type SetRecord } from "@/lib/history";
import { EXERCISE_CARD, formatTime, pad2 } from "@/lib/telemetry";
import { ActionButton, MetricTile, StatusPill } from "../fp";

function dayHead(ts: number, now = Date.now()) {
  const d = new Date(ts);
  const start = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((start(new Date(now)) - start(d)) / 86400000);
  if (diff === 0) return "TODAY";
  if (diff === 1) return "YESTERDAY";
  return d.toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }).toUpperCase();
}

export default function History({ history, signedIn, sync }: { history: SetRecord[]; signedIn: boolean; sync: SyncState }) {
  const week = totals(since(history, 7));
  const days = dailyScores(history, 30);
  const groups: { day: string; items: SetRecord[] }[] = [];
  for (const r of history) {
    const d = dayHead(r.createdAt);
    if (groups[groups.length - 1]?.day !== d) groups.push({ day: d, items: [] });
    groups[groups.length - 1].items.push(r);
  }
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
          <div className="section-header fp-secondary">{`${history.length} sets`}</div>
          <h1 className="title">History</h1>
        </div>
        {syncPill}
      </div>

      {history.length === 0 ? (
        <div className="stack" style={{ maxWidth: 512 }}>
          <div className="fp-note data">No sets saved yet · Live sets and video checks land here once saved.</div>
          <div style={{ display: "flex", gap: "var(--space-3)", flexWrap: "wrap" }}>
            <ActionButton href="#/live">Start Set</ActionButton>
            <ActionButton variant="secondary" href="#/upload">Upload Video</ActionButton>
          </div>
        </div>
      ) : (
        <div className="stack" style={{ gap: "var(--space-6)" }}>
          <section className="stack">
            <div className="section-header fp-secondary">Last 7 days</div>
            <div className="grid-4">
              <MetricTile surface="solid" label="Sets" value={pad2(week.sets)} />
              <MetricTile surface="solid" label="Valid reps" value={pad2(week.valid)} sublabel={week.partial ? <span className="fp-warn">{week.partial} partial</span> : "0 partial"} />
              <MetricTile surface="solid" label="Form score" value={week.avgScore == null ? "--" : Math.round(week.avgScore)} tone={week.avgScore != null ? "valid" : "muted"} />
              <MetricTile surface="solid" label="Under tension" value={formatTime(week.tutS)} />
            </div>
            <div className="fp-card" style={{ padding: "var(--space-4)" }}>
              <div className="fp-strip-head micro">
                <span>FORM SCORE · 30 DAYS</span>
                <span>{days.filter((d) => d.sets).length} ACTIVE DAYS</span>
              </div>
              <div className="trend" role="img" aria-label="Average form score per day, last 30 days">
                {days.map((d) => (
                  <span key={d.day} className={d.score != null ? "on" : undefined} style={{ height: d.score != null ? `${Math.max(8, d.score)}%` : undefined }} title={d.score != null ? `${new Date(d.day).toLocaleDateString()} · ${Math.round(d.score)}` : undefined} />
                ))}
              </div>
              <div className="trend-foot tick">
                <span>-30D</span>
                <span>TODAY</span>
              </div>
            </div>
          </section>

          <section className="stack">
            {groups.map((g) => (
              <div key={g.day}>
                <div className="hist-day section-header">{g.day}</div>
                <div className="hist-list">
                  {g.items.map((r) => {
                    const s = r.summary;
                    return (
                      <a key={r.id} className="hist-row" href={`#/summary/${r.id}`}>
                        <div style={{ minWidth: 0 }}>
                          <div className="hist-name label">{EXERCISE_CARD[r.exercise].name}</div>
                          <div className="hist-sub micro">
                            {r.source === "file" ? `VIDEO · ${r.fileName ?? "CLIP"}` : `SET ${r.setNumber ?? 1}`} · {formatTime(r.durationS)} · {new Date(r.createdAt).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" })}
                            {signedIn && !r.synced ? " · NOT SYNCED" : ""}
                          </div>
                        </div>
                        <div className="hist-reps micro">
                          <span className="fp-badge fp-badge-fill">{pad2(s.valid_reps)} VALID</span>
                          {s.partial_reps > 0 && <span className="fp-badge fp-badge-warn">{pad2(s.partial_reps)} PARTIAL</span>}
                        </div>
                        <div className="metric" style={{ minWidth: 40, textAlign: "right" }}>
                          <span className={s.form_score == null ? "fp-muted" : "fp-primary"}>{s.form_score == null ? "--" : Math.round(s.form_score)}</span>
                        </div>
                      </a>
                    );
                  })}
                </div>
              </div>
            ))}
          </section>
        </div>
      )}
    </main>
  );
}
