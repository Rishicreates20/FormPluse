"use client";
/*
 * Video Check: drop a filmed set, analyze it frame by frame in the browser at
 * 30 FPS (so results don't depend on device speed), then review it with the
 * skeleton replayed over the video, the rep timeline and Set Review.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ExerciseDetector } from "@/lib/autodetect";
import type { ExerciseId } from "@/lib/exercises";
import type { OverlayPoint, OverlayState } from "@/lib/fpOverlay";
import { newId, type SetRecord } from "@/lib/history";
import { PoseEngine, type PoseFrame } from "@/lib/poseEngine";
import { PoseWorkerEngine } from "@/lib/poseWorker";
import type { Settings } from "@/lib/settings";
import { AUTO_CARD, EXERCISE_CARD, EXERCISE_ORDER, faultMarks, type ExerciseChoice, FAULT_LABELS, formatTime, jointsFor, leverFor, repsOf, thresholdsOf } from "@/lib/telemetry";
import { frameAt, repTimeline, Tracker, unflatten } from "@/lib/tracker";
import { ActionButton, ExerciseSelectorCard, FaultBanner, MetricTile, SetSummary, SkeletonOverlay, StatusPill, UploadZone, VideoTimelineScrubber, type OverlayFit } from "../fp";
import { downloadJson } from "./Review";

type Step = "choose" | "analyzing" | "review";
const FPS = 30;
const MAX_SEC = 600;

interface Progress {
  frame: number;
  total: number;
  pct: number;
  etaS: number | null;
  reps: number;
  partials: number;
  faults: number;
}

export default function VideoCheck({ settings, onSave, signedIn }: { settings: Settings; onSave: (r: SetRecord) => void; signedIn: boolean }) {
  const [step, setStep] = useState<Step>("choose");
  const [exercise, setExercise] = useState<ExerciseChoice>("auto");
  const [detected, setDetected] = useState<ExerciseId | null>(null);
  const [view, setView] = useState<"side" | "front">(settings.view);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [record, setRecord] = useState<SetRecord | null>(null);
  const [saved, setSaved] = useState(false);
  const trackerRef = useRef<Tracker | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const lmRef = useRef<OverlayPoint[] | null>(null);
  const ovRef = useRef<OverlayState | null>(null);
  const fitRef = useRef<OverlayFit | null>(null);

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const pick = (f: File) => {
    if (!/^video\//.test(f.type) && !/\.(mp4|webm|mov|m4v)$/i.test(f.name)) {
      setError("Not a video · Choose an MP4 or WebM file");
      return;
    }
    setError(null);
    setFile(f);
    if (url) URL.revokeObjectURL(url);
    setUrl(URL.createObjectURL(f));
    setRecord(null);
    setSaved(false);
  };

  // A file dropped on Home's upload zone arrives here.
  useEffect(() => {
    const w = window as unknown as { __fpPendingFile?: File };
    if (w.__fpPendingFile) {
      pick(w.__fpPendingFile);
      w.__fpPendingFile = undefined;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (step !== "analyzing" || !url || !file) return;
    let cancelled = false;
    const video = videoRef.current!;
    let engine: PoseEngine | PoseWorkerEngine | null = null;
    // Auto-detect: frames are buffered until the detector names the exercise,
    // then replayed into a fresh tracker, so the result matches a manual pick.
    let tracker: Tracker | null = (trackerRef.current = exercise === "auto" ? null : new Tracker(exercise, null, true));
    let th = tracker ? thresholdsOf(tracker.id) : null;
    const detector = exercise === "auto" ? new ExerciseDetector() : null;
    const buffer: { frame: PoseFrame | null; t: number }[] = [];
    setDetected(null);

    (async () => {
      try {
        setProgress({ frame: 0, total: 0, pct: 0, etaS: null, reps: 0, partials: 0, faults: 0 });
        video.preload = "auto";
        video.src = url;
        await new Promise<void>((resolve, reject) => {
          if (video.readyState >= 2) return resolve();
          video.onloadeddata = () => resolve();
          video.onerror = () => reject(new Error("Unsupported format · Try an MP4 (H.264) or WebM file"));
        });
        const duration = Math.min(video.duration, MAX_SEC);
        const total = Math.max(1, Math.floor(duration * FPS) - 1);
        setProgress((p) => p && { ...p, total });
        // Inference runs in a Web Worker so the page stays responsive; the main-thread engine is the fallback.
        engine = await PoseWorkerEngine.create("full").catch((e) => {
          console.warn("FormPulse: pose worker unavailable, analysing on the main thread", e);
          return PoseEngine.create("full");
        });
        if (cancelled) return;
        fitRef.current = { videoW: video.videoWidth, videoH: video.videoHeight, mode: "contain" };
        const aspect = video.videoWidth / video.videoHeight;
        const seek = (t: number) =>
          new Promise<void>((resolve) => {
            video.addEventListener("seeked", () => resolve(), { once: true });
            video.currentTime = t;
          });
        video.pause();
        const t0 = performance.now();
        let lastUi = 0;
        for (let i = 0; i <= total && !cancelled; i++) {
          const time = Math.min((i + 0.5) / FPS, duration); // mid-frame, so each seek lands on exactly one frame
          await seek(time);
          const frame = await engine.process(video, time * 1000);
          if (cancelled) break;
          lmRef.current = frame ? frame.norm.map(([x, y], k) => ({ x, y, visibility: frame.visibility[k] })) : null;
          if (!tracker && detector) {
            buffer.push({ frame, t: time * 1000 });
            const id = detector.push(frame?.pose ?? null, time * 1000).label;
            if (id) {
              tracker = trackerRef.current = new Tracker(id, null, true);
              th = thresholdsOf(id);
              for (const b of buffer) tracker.update(b.frame, b.t, aspect);
              buffer.length = 0;
              setDetected(id);
            }
          } else if (tracker) {
            tracker.update(frame, time * 1000, aspect);
          }
          const res = tracker?.lastResult;
          ovRef.current = tracker && res && th
            ? { angle: res.angle, target: th.target, increasing: th.increasing, fault: res.severity === "CRITICAL", lever: leverFor(tracker, res.side), joints: jointsFor(tracker, res.side) }
            : { locked: false };
          const now = performance.now();
          if (now - lastUi > 120 || i === total) {
            lastUi = now;
            const rate = (now - t0) / (i + 1);
            const ex = tracker?.exercise;
            setProgress({ frame: i, total, pct: i / total, etaS: i > 10 ? ((total - i) * rate) / 1000 : null, reps: ex?.reps ?? 0, partials: ex?.partials ?? 0, faults: ex?.events.length ?? 0 });
          }
          await new Promise((r) => setTimeout(r, 0));
        }
        if (cancelled) return;
        if (!tracker) throw new Error("Couldn't tell which exercise this is · Pick it from the list and analyze again");
        tracker.exercise.finish(duration * 1000);
        setRecord({
          id: newId(),
          exercise: tracker.id,
          createdAt: Date.now(),
          durationS: Math.round(duration * 10) / 10,
          source: "file",
          fileName: file.name,
          view,
          setNumber: 1,
          summary: tracker.exercise.summary(),
          miscounts: [],
          timeline: repTimeline(tracker.exercise),
        });
        setStep("review");
      } catch (err) {
        if (cancelled) return;
        setError((err as Error).message);
        setStep("choose");
      } finally {
        engine?.close();
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, url]);

  if (step === "review" && record && url) {
    return (
      <ReviewClip
        record={record}
        tracker={trackerRef.current!}
        url={url}
        saved={saved}
        signedIn={signedIn}
        onSave={() => {
          onSave(record);
          setSaved(true);
        }}
        onBack={() => {
          setStep("choose");
          setFile(null);
        }}
      />
    );
  }

  const card = exercise !== "auto" ? EXERCISE_CARD[exercise] : detected ? EXERCISE_CARD[detected] : AUTO_CARD;
  return (
    <main className="fp-wrap page">
      <div className="page-head">
        <div>
          <div className="section-header fp-secondary">Video check · Frame by frame at 30 FPS</div>
          <h1 className="title">{step === "analyzing" ? `Analyzing · ${card.name}` : "Audit a set you already filmed"}</h1>
        </div>
        {step === "analyzing" && (
          <ActionButton variant="secondary" size="sm" onClick={() => setStep("choose")}>
            Cancel
          </ActionButton>
        )}
      </div>

      {/* The stage stays mounted while analyzing so the effect can use it. */}
      <div className={step === "analyzing" ? "vc-grid" : "sr-only"} aria-hidden={step !== "analyzing"}>
        <div className="vc-stage" data-theme="dark">
          <video ref={videoRef} muted playsInline style={{ opacity: 0.6 }} />
          <SkeletonOverlay landmarksRef={lmRef} stateRef={ovRef} fitRef={fitRef} />
          {progress && (
            <>
              <div className="vc-top">
                <StatusPill label="FRAME" monoValue={`${progress.frame} / ${progress.total || "--"}`} dotColor="neutral" />
                <StatusPill label="ON-DEVICE" monoValue={`${FPS} FPS`} />
              </div>
              <div className="vc-progress">
                <div style={{ width: `${progress.pct * 100}%` }} />
              </div>
            </>
          )}
        </div>
        {progress && (
          <div className="stack">
            <MetricTile surface="solid" label="Progress" value={`${Math.round(progress.pct * 100)}%`} sublabel={progress.etaS != null ? `${Math.max(1, Math.round(progress.etaS))}s left · keep this tab open` : "Loading pose model"} />
            <div className="grid-4" style={{ gridTemplateColumns: "repeat(3, minmax(0, 1fr))" }}>
              <MetricTile surface="solid" label="Valid" value={String(progress.reps).padStart(2, "0")} />
              <MetricTile surface="solid" label="Partial" value={String(progress.partials).padStart(2, "0")} tone={progress.partials ? "warn" : "muted"} />
              <MetricTile surface="solid" label="Faults" value={String(progress.faults).padStart(2, "0")} tone={progress.faults ? "fault" : "muted"} />
            </div>
          </div>
        )}
      </div>

      {step === "choose" && (
        <div className="vc-grid">
          <div className="stack">
            <UploadZone key={file?.name ?? "empty"} onFile={pick} />
            {error && (
              <div className="fp-note is-fault data" role="alert">
                {error}
              </div>
            )}
            {file && (
              <ActionButton fullWidth onClick={() => setStep("analyzing")}>
                {`Analyze · ${card.name}`}
              </ActionButton>
            )}
          </div>
          <div className="stack">
            <div className="picker-head section-header">
              <span>Movement in the clip</span>
              <span>Target · View</span>
            </div>
            <div className="picker-grid">
              <ExerciseSelectorCard name={AUTO_CARD.name} jointLabel="Named from the movement in the clip" targetBadge={AUTO_CARD.target} recommendedView={AUTO_CARD.view} selected={exercise === "auto"} onSelect={() => setExercise("auto")} />
              {EXERCISE_ORDER.map((id) => {
                const c = EXERCISE_CARD[id];
                return <ExerciseSelectorCard key={id} name={c.name} jointLabel={c.joint} targetBadge={c.target} recommendedView={c.view} selected={exercise === id} onSelect={() => setExercise(id)} />;
              })}
            </div>
            <div className="live-row micro">
              <span>FILMED FROM</span>
              <div className="fp-seg micro" role="group" aria-label="Filmed from">
                {(["side", "front"] as const).map((v) => (
                  <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
                    {v}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </main>
  );
}

function ReviewClip({ record, tracker, url, saved, signedIn, onSave, onBack }: {
  record: SetRecord;
  tracker: Tracker;
  url: string;
  saved: boolean;
  signedIn: boolean;
  onSave: () => void;
  onBack: () => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const lmRef = useRef<OverlayPoint[] | null>(null);
  const ovRef = useRef<OverlayState | null>(null);
  const fitRef = useRef<OverlayFit | null>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.5);
  const th = thresholdsOf(record.exercise);
  const reps = useMemo(() => repsOf(record), [record]);
  const marks = useMemo(() => faultMarks(record.summary, reps), [record, reps]);
  const active = marks.filter((m) => m.code !== "PARTIAL" && t >= m.timestampSec - 0.3 && t <= m.timestampSec + 1.2).pop() ?? null;

  useEffect(() => {
    const video = videoRef.current!;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (!video.videoWidth) return;
      fitRef.current = { videoW: video.videoWidth, videoH: video.videoHeight, mode: "contain" };
      const tm = video.currentTime * 1000;
      setT(video.currentTime);
      const f = frameAt(tracker.frames, tm);
      if (!f) {
        lmRef.current = null;
        return;
      }
      lmRef.current = unflatten(f.pts).map(([x, y], i) => ({ x, y, visibility: f.vis[i] }));
      ovRef.current = { angle: f.angle, target: th.target, increasing: th.increasing, fault: f.severity === "CRITICAL", lever: leverFor(tracker, f.side), joints: jointsFor(tracker, f.side) };
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [tracker, th.target, th.increasing]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate]);

  const seek = (s: number) => {
    const v = videoRef.current!;
    v.currentTime = Math.max(0, s);
  };
  const toggle = () => {
    const v = videoRef.current!;
    if (v.paused) void v.play();
    else v.pause();
  };
  const meta = FAULT_LABELS[active?.code ?? ""];

  return (
    <main className="fp-wrap page">
      <div className="page-head">
        <div style={{ minWidth: 0 }}>
          <div className="section-header fp-secondary">{`Video check · ${record.view === "front" ? "Front" : "Side"} view · ${formatTime(record.durationS)}`}</div>
          <h1 className="title" style={{ overflowWrap: "anywhere" }}>{record.fileName}</h1>
        </div>
        <div className="vc-controls">
          <ActionButton variant="ghost" size="compact" onClick={() => downloadJson(record)}>
            Summary JSON
          </ActionButton>
          <ActionButton variant="secondary" size="sm" onClick={onBack}>
            Check another
          </ActionButton>
        </div>
      </div>
      <div className="vc-grid">
        <div className="stack">
          <div className="vc-stage" data-theme="dark">
            <video ref={videoRef} src={url} muted playsInline onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onClick={toggle} />
            <SkeletonOverlay landmarksRef={lmRef} stateRef={ovRef} fitRef={fitRef} />
            <FaultBanner visible={!!active} cue={meta?.live ?? active?.label} detail={meta?.title} tone={meta?.tone} />
          </div>
          <div className="vc-controls">
            <ActionButton size="sm" onClick={toggle}>
              {playing ? "Pause" : "Play"}
            </ActionButton>
            <div className="fp-seg micro" role="group" aria-label="Playback speed">
              {[0.25, 0.5, 1].map((r) => (
                <button key={r} type="button" aria-pressed={rate === r} onClick={() => setRate(r)}>
                  {r}×
                </button>
              ))}
            </div>
          </div>
          <VideoTimelineScrubber durationSec={record.durationS} currentSec={t} reps={reps} faults={marks} onSeek={(s) => {
            seek(s);
            videoRef.current?.pause();
          }} />
        </div>
        <div className="vc-review">
          <SetSummary
            exercise={EXERCISE_CARD[record.exercise].name}
            setNumber={1}
            durationSec={record.durationS}
            formScore={record.summary.form_score}
            reps={reps}
            avgRomDeg={record.summary.avg_rom_deg}
            avgTempoSec={record.summary.avg_tempo_sec}
            startAngle={th.start}
            targetAngle={th.target}
            increasing={th.increasing}
            eyebrow="VIDEO CHECK"
            onSaveSet={onSave}
            saveDisabled={saved}
            saveLabel={saved ? (signedIn ? "Saved · Cloud" : "Saved") : "Save Set"}
            onNextSet={onBack}
            nextLabel="Check another →"
          />
        </div>
      </div>
    </main>
  );
}
