"use client";
/* Set Review (design SetSummary), shown after a live set and from History. Always dark. */
import type { SetRecord } from "@/lib/history";
import { EXERCISE_CARD, repsOf, thresholdsOf } from "@/lib/telemetry";
import { ActionButton, SetSummary, StatusPill } from "../fp";

export function downloadJson(rec: SetRecord) {
  const blob = new Blob([JSON.stringify({ ...rec.summary, source: rec.source, created_at: new Date(rec.createdAt).toISOString() }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `formpulse-${rec.exercise}-${new Date(rec.createdAt).toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function Review({ record, saved, synced, signedIn, onSave, onNext }: {
  record: SetRecord | null;
  saved: boolean;
  synced: boolean;
  signedIn: boolean;
  onSave: () => void;
  onNext: () => void;
}) {
  if (!record) {
    return (
      <div className="review-page" data-theme="dark">
        <div className="fp-summary">
          <div className="fp-summary-inner">
            <div className="fp-note data">Set not found on this device.</div>
            <ActionButton href="#/history">History</ActionButton>
          </div>
        </div>
      </div>
    );
  }
  const th = thresholdsOf(record.exercise);
  const s = record.summary;
  const status = !saved ? { label: "UNSAVED", dot: "warn" as const } : synced ? { label: "SAVED · CLOUD", dot: "valid" as const } : { label: signedIn ? "SAVED · SYNCING" : "SAVED · THIS DEVICE", dot: "valid" as const };
  return (
    <div className="review-page" data-theme="dark">
      <div className="review-top">
        <ActionButton variant="ghost" iconOnly icon="X" label="Close review" href={record.source === "file" ? "#/upload" : "#/history"} />
        <StatusPill label={status.label} dotColor={status.dot} />
      </div>
      <SetSummary
        exercise={EXERCISE_CARD[record.exercise].name}
        setNumber={record.setNumber ?? 1}
        durationSec={record.durationS}
        formScore={s.form_score}
        reps={repsOf(record)}
        avgRomDeg={s.avg_rom_deg}
        avgTempoSec={s.avg_tempo_sec}
        startAngle={th.start}
        targetAngle={th.target}
        increasing={th.increasing}
        eyebrow={record.source === "file" ? `VIDEO CHECK · ${record.fileName ?? "CLIP"}` : "SET COMPLETE"}
        onSaveSet={onSave}
        saveDisabled={saved}
        saveLabel={saved ? "Saved" : "Save Set"}
        onNextSet={onNext}
        nextLabel={record.source === "file" ? "Check another →" : "Next Set →"}
        extra={
          <div className="live-row micro">
            <span>{signedIn ? "Saved sets sync to your account" : <a className="fp-link" href="#/account">Sign in to keep sets across devices</a>}</span>
            <button type="button" className="fp-link micro" onClick={() => downloadJson(record)}>
              SUMMARY JSON
            </button>
          </div>
        }
      />
    </div>
  );
}
