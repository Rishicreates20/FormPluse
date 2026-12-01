"use client";
/*
 * Analyze a video (design screens 13-16): choose a file, analyze it frame by
 * frame in the browser, then review it with the skeleton replayed over the
 * video, a rep timeline and "moments to review".
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { EXERCISES, type ExerciseId } from "@/lib/exercises";
import { newId, type SetRecord } from "@/lib/history";
import { drawOverlay } from "@/lib/overlay";
import { PoseEngine } from "@/lib/poseEngine";
import type { Settings } from "@/lib/settings";
import { frameAt, repTimeline, Tracker, unflatten, type Snapshot } from "@/lib/tracker";
import { dayLabel, EXERCISE_UI, FAULT_UI, faultLabel, fmtClock } from "@/lib/ui";
import { href } from "../App";
import { Back, Check, Download, Film, Lock, Play, Upload } from "../icons";
import { Btn, Card, ExerciseGlyph, ScoreRing, Segmented } from "../ui";
import { CueBanner } from "./LiveSession";
import { downloadJson } from "./Summary";

type Step = "choose" | "analyzing" | "review";
const FPS = 30;

interface Progress {
  frame: number;
  total: number;
  pct: number;
  etaS: number | null;
  reps: number;
  partials: number;
  faults: number;
  stage: 0 | 1 | 2 | 3;
}

export default function Analyze({ settings, history, onSave }: { settings: Settings; history: SetRecord[]; onSave: (r: SetRecord) => void }) {
  const [step, setStep] = useState<Step>("choose");
  const [exercise, setExercise] = useState<ExerciseId>("squat");
  const [view, setView] = useState<"side" | "front">(settings.view);
  const [file, setFile] = useState<File | null>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [progress, setProgress] = useState<Progress | null>(null);
  const [record, setRecord] = useState<SetRecord | null>(null);
  const [saved, setSaved] = useState(false);
  const [drag, setDrag] = useState(false);
  const trackerRef = useRef<Tracker | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const recent = history.filter((r) => r.source === "file").slice(0, 4);
  const info = EXERCISES.find((e) => e.id === exercise)!;

  useEffect(() => () => {
    if (url) URL.revokeObjectURL(url);
  }, [url]);

  const pick = (f: File) => {
    if (!/^video\//.test(f.type) && !/\.(mp4|webm|mov|m4v)$/i.test(f.name)) {
      setError("That file isn't a video. Choose an MP4 or WebM file.");
      return;
    }
    setError(null);
    setFile(f);
    if (url) URL.revokeObjectURL(url);
    setUrl(URL.createObjectURL(f));
    setRecord(null);
    setSaved(false);
    setStep("analyzing");
  };

  // Analysis: seek through every frame at 30 FPS so results don't depend on device speed.
  useEffect(() => {
    if (step !== "analyzing" || !url || !file) return;
    let cancelled = false;
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let engine: PoseEngine | null = null;
    const tracker = (trackerRef.current = new Tracker(exercise, null, true));

    (async () => {
      try {
        setProgress({ frame: 0, total: 0, pct: 0, etaS: null, reps: 0, partials: 0, faults: 0, stage: 0 });
        video.preload = "auto";
        video.src = url;
        await new Promise<void>((resolve, reject) => {
          if (video.readyState >= 2) return resolve();
          video.onloadeddata = () => resolve();
          video.onerror = () => reject(new Error("This video format isn't supported by your browser. Try an MP4 (H.264) or WebM file."));
        });
        const duration = video.duration;
        const total = Math.max(1, Math.floor(duration * FPS) - 1);
        setProgress((p) => p && { ...p, total, stage: 1 });
        engine = await PoseEngine.create("full");
        if (cancelled) return;
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const aspect = video.videoWidth / video.videoHeight;
        const seek = (t: number) =>
          new Promise<void>((resolve) => {
            video.addEventListener("seeked", () => resolve(), { once: true });
            video.currentTime = t;
          });
        video.pause();
        const t0 = performance.now();
        let lastUi = 0;
        let s: Snapshot | null = null;
        for (let i = 0; i <= total && !cancelled; i++) {
          const time = Math.min((i + 0.5) / FPS, duration); // mid-frame, so each seek lands on exactly one frame
          await seek(time);
          const frame = engine.process(video, time * 1000);
          s = tracker.update(frame, time * 1000, aspect);
          const res = tracker.lastResult!;
          drawOverlay(
            ctx,
            frame && {
              points: frame.pose.points,
              visibility: frame.visibility,
              severity: res.visible ? res.severity : null,
              side: res.side,
              trackedJoints: [...tracker.exercise.joints, ...tracker.exercise.extraJoints],
              angleJoints: tracker.exercise.joints,
              angle: res.angle,
            },
            false,
          );
          const now = performance.now();
          if (now - lastUi > 120 || i === total) {
            lastUi = now;
            const rate = (now - t0) / (i + 1);
            setProgress({
              frame: i,
              total,
              pct: i / total,
              etaS: i > 10 ? ((total - i) * rate) / 1000 : null,
              reps: s.reps,
              partials: s.partials,
              faults: s.faultsFlagged,
              stage: i > 3 ? 2 : 1,
            });
          }
          await new Promise((r) => setTimeout(r, 0));
        }
        if (cancelled) return;
        setProgress((p) => p && { ...p, pct: 1, stage: 3 });
        tracker.exercise.finish(duration * 1000);
        const rec: SetRecord = {
          id: newId(),
          exercise,
          createdAt: Date.now(),
          durationS: Math.round(duration * 10) / 10,
          source: "file",
          fileName: file.name,
          view,
          summary: tracker.exercise.summary(),
          miscounts: [],
          timeline: repTimeline(tracker.exercise),
        };
        setRecord(rec);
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

  const steps = (
    <ol className="hidden items-center gap-2 text-sm lg:flex">
      {(["Choose video", "Analyze", "Review"] as const).map((label, i) => {
        const idx = ["choose", "analyzing", "review"].indexOf(step);
        const done = i < idx, on = i === idx;
        return (
          <li key={label} className={`flex items-center gap-2 rounded-full px-3 py-1.5 ${on ? "bg-sel text-accent-text" : done ? "bg-surface text-fg-2" : "bg-surface text-muted"}`}>
            <span className={`grid h-5 w-5 place-items-center rounded-full text-[11px] font-semibold ${done ? "bg-accent text-on-accent" : on ? "ring-1 ring-current" : "ring-1 ring-line"}`}>
              {done ? <Check size={12} strokeWidth={3} /> : i + 1}
            </span>
            {label}
          </li>
        );
      })}
    </ol>
  );

  if (step === "review" && record && url) {
    return (
      <Review
        record={record}
        tracker={trackerRef.current!}
        url={url}
        saved={saved}
        onSave={() => {
          onSave(record);
          setSaved(true);
        }}
        onBack={() => setStep("choose")}
      />
    );
  }

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-5 lg:max-w-6xl">
      <div className="flex items-center gap-3">
        {step === "analyzing" ? (
          <button onClick={() => setStep("choose")} aria-label="Cancel" className="grid h-11 w-11 place-items-center rounded-full border border-line-soft bg-surface">
            <Back size={20} />
          </button>
        ) : (
          <a href="#/train" aria-label="Back" className="grid h-11 w-11 place-items-center rounded-full border border-line-soft bg-surface lg:hidden">
            <Back size={20} />
          </a>
        )}
        <h1 className="font-display flex-1 text-2xl font-semibold lg:text-3xl">Analyze a video</h1>
        {steps}
      </div>

      {/* The stage stays mounted while analyzing so the effect can use it. */}
      <div className={step === "analyzing" ? "grid gap-5 lg:grid-cols-[1fr_340px]" : "hidden"}>
        <div className="force-dark grid-bg relative aspect-[4/5] overflow-hidden rounded-3xl border border-line-soft bg-bg sm:aspect-video">
          <video ref={videoRef} muted playsInline className="absolute inset-0 h-full w-full object-contain opacity-35" />
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full object-contain" />
          {progress && (
            <>
              <span className="absolute left-4 top-4 max-w-[80%] truncate rounded-full bg-surface/90 px-3 py-1 text-xs text-fg-2">
                {file?.name} · frame {progress.frame} / {progress.total || "…"}
              </span>
              <div className="absolute inset-x-0 bottom-0 h-1.5 bg-[var(--track)]">
                <div className="h-full bg-accent transition-[width]" style={{ width: `${progress.pct * 100}%` }} />
              </div>
            </>
          )}
        </div>
        {progress && (
          <div className="flex flex-col gap-4">
            <Card className="p-5">
              <div className="flex items-baseline justify-between">
                <h2 className="font-display text-xl font-semibold">Analyzing…</h2>
                <span className="font-display text-xl font-semibold text-accent-text tabular-nums">{Math.round(progress.pct * 100)}%</span>
              </div>
              <div className="mt-3 h-1.5 rounded-full bg-[var(--track)]">
                <div className="h-full rounded-full bg-accent" style={{ width: `${progress.pct * 100}%` }} />
              </div>
              <p className="mt-2 text-sm text-muted">
                {progress.etaS != null ? `About ${Math.max(1, Math.round(progress.etaS))} seconds left · keep this tab open` : "Getting ready…"}
              </p>
              <ul className="mt-3 flex flex-col gap-2 text-sm">
                {[
                  `Reading video${progress.total ? ` · ${Math.round(progress.total / FPS)} s, ${FPS} fps` : ""}`,
                  "Finding body landmarks",
                  "Counting reps and checking form",
                  "Building your summary",
                ].map((t, i) => {
                  const done = progress.stage > i || (i === 1 && progress.stage >= 2);
                  const on = !done && (progress.stage === i || (i === 2 && progress.stage === 2));
                  return (
                    <li key={t} className={`flex items-center gap-2 ${done ? "text-fg-2" : on ? "font-semibold" : "text-muted"}`}>
                      {done ? (
                        <Check size={16} className="text-accent-text" />
                      ) : on ? (
                        <span className="h-4 w-4 animate-spin rounded-full border-2 border-line border-t-accent" />
                      ) : (
                        <span className="h-4 w-4 rounded-full border border-line" />
                      )}
                      {t}
                    </li>
                  );
                })}
              </ul>
            </Card>
            <Card className="grid grid-cols-3 p-5">
              <SoFar label="Reps so far" value={progress.reps} tone="text-accent-text" />
              <SoFar label="Partial" value={progress.partials} tone="text-partial-text" />
              <SoFar label="Faults" value={progress.faults} tone="text-fault-text" />
            </Card>
            <Btn variant="secondary" onClick={() => setStep("choose")}>
              Cancel
            </Btn>
          </div>
        )}
      </div>

      {step === "choose" && (
        <div className="grid gap-5 lg:grid-cols-[1fr_340px]">
          <div className="flex flex-col gap-3">
            <label
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
              onDragLeave={() => setDrag(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDrag(false);
                const f = e.dataTransfer.files?.[0];
                if (f) pick(f);
              }}
              className={`flex aspect-[4/3] cursor-pointer flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed p-6 text-center transition sm:aspect-video ${drag ? "border-accent bg-sel" : "border-line bg-surface hover:border-muted"}`}
            >
              <span className="grid h-14 w-14 place-items-center rounded-2xl bg-sel text-accent-text">
                <Upload size={26} />
              </span>
              <span className="font-display text-xl font-semibold">Drop a video here</span>
              <span className="text-sm text-muted">MP4 or WebM · a single set works best</span>
              <span className="mt-1 rounded-full bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent">Choose file</span>
              <input
                type="file"
                accept="video/mp4,video/webm,video/quicktime"
                className="sr-only"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) pick(f);
                  e.target.value = "";
                }}
              />
            </label>
            {error && <p className="rounded-2xl bg-fault/15 px-4 py-3 text-sm text-fault-text" role="alert">{error}</p>}
            <p className="flex items-center gap-2 text-sm text-muted">
              <Lock size={16} /> Analyzed in your browser. The file is never uploaded.
            </p>
          </div>

          <div className="flex flex-col gap-4">
            <Card className="p-5">
              <h2 className="mb-3 font-semibold">Exercise in the video</h2>
              <div className="grid grid-cols-2 gap-2">
                {EXERCISES.map((e) => (
                  <button
                    key={e.id}
                    onClick={() => setExercise(e.id)}
                    aria-pressed={e.id === exercise}
                    className={`flex items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm ${e.id === exercise ? "border-accent bg-sel font-semibold text-accent-text" : "border-line-soft hover:border-line"}`}
                  >
                    <ExerciseGlyph id={e.id} size={18} />
                    {e.label}
                  </button>
                ))}
              </div>
              <div className="mt-4 flex items-center justify-between">
                <span className="text-sm font-medium">Filmed from</span>
                <Segmented size="sm" value={view} onChange={setView} options={[{ value: "side", label: "Side" }, { value: "front", label: "Front" }]} />
              </div>
              <p className="mt-3 text-xs text-muted">{info.setup}</p>
            </Card>

            <Card className="p-5">
              <h2 className="mb-2 font-semibold">Recent analyses</h2>
              {recent.length ? (
                <ul className="flex flex-col gap-1">
                  {recent.map((r) => (
                    <li key={r.id}>
                      <a href={href({ name: "summary", id: r.id })} className="flex items-center gap-3 rounded-xl p-2 hover:bg-surface-2">
                        <span className="grid h-10 w-14 shrink-0 place-items-center rounded-lg bg-bg text-fg-2">
                          <Play size={14} />
                        </span>
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium">{r.fileName ?? "Video"}</span>
                          <span className="block text-xs text-muted">
                            {EXERCISES.find((e) => e.id === r.exercise)?.label} · {fmtClock(r.durationS * 1000)} · {dayLabel(r.createdAt)}
                          </span>
                        </span>
                      </a>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="flex items-center gap-2 text-sm text-muted">
                  <Film size={16} /> Videos you analyze and save show up here.
                </p>
              )}
            </Card>
          </div>
        </div>
      )}
    </div>
  );
}

function SoFar({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className={`font-display text-2xl font-semibold tabular-nums ${tone}`}>{value}</div>
    </div>
  );
}

// ---------------------------------------------------------------------------

interface Moment {
  tMs: number;
  title: string;
  sub: string;
  tone: "fault" | "partial";
}

function Review({ record, tracker, url, saved, onSave, onBack }: { record: SetRecord; tracker: Tracker; url: string; saved: boolean; onSave: () => void; onBack: () => void }) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [t, setT] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [rate, setRate] = useState(0.5);
  const s = record.summary;
  const info = EXERCISES.find((e) => e.id === record.exercise)!;
  const durMs = record.durationS * 1000;
  const timeline = record.timeline ?? [];

  const moments = useMemo<Moment[]>(() => {
    const out: Moment[] = [];
    const seen = new Set<string>();
    for (const e of s.form_events) {
      const key = `${e.rep_number}|${e.fault_code}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const partial = e.fault_code === "SHALLOW_DEPTH" || e.fault_code.startsWith("INCOMPLETE");
      out.push({
        tMs: e.timestamp_ms,
        title: `${e.rep_number > 0 ? `Rep ${e.rep_number}` : "Partial rep"} · ${faultLabel(e.fault_code)}`,
        sub: FAULT_UI[e.fault_code] ? `Try to ${FAULT_UI[e.fault_code].hint}` : e.severity,
        tone: partial ? "partial" : "fault",
      });
    }
    for (const r of timeline) {
      if (!r.valid && !r.faults.length) out.push({ tMs: r.startMs, title: "Partial rep", sub: "Didn't reach the target depth", tone: "partial" });
    }
    return out.sort((a, b) => a.tMs - b.tMs);
  }, [s.form_events, timeline]);

  const active = moments.filter((m) => Math.abs(m.tMs - t) < 1200).pop() ?? null;

  useEffect(() => {
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    let raf = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      if (!video.videoWidth) return;
      if (canvas.width !== video.videoWidth) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      const tm = video.currentTime * 1000;
      setT(tm);
      const f = frameAt(tracker.frames, tm);
      drawOverlay(
        ctx,
        f && {
          points: unflatten(f.pts).map(([x, y]) => [x * canvas.width, y * canvas.height]),
          visibility: f.vis,
          severity: f.side ? f.severity : null,
          side: f.side,
          trackedJoints: [...tracker.exercise.joints, ...tracker.exercise.extraJoints],
          angleJoints: tracker.exercise.joints,
          angle: f.angle,
        },
        false,
      );
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [tracker]);

  useEffect(() => {
    if (videoRef.current) videoRef.current.playbackRate = rate;
  }, [rate]);

  const seek = (ms: number) => {
    const v = videoRef.current!;
    v.currentTime = Math.max(0, ms / 1000);
  };
  const toggle = () => {
    const v = videoRef.current!;
    if (v.paused) void v.play();
    else v.pause();
  };

  return (
    <div className="mx-auto flex max-w-xl flex-col gap-4 lg:max-w-6xl">
      <div className="flex flex-wrap items-center gap-3">
        <button onClick={onBack} aria-label="Analyze another video" className="grid h-11 w-11 place-items-center rounded-full border border-line-soft bg-surface">
          <Back size={20} />
        </button>
        <div className="min-w-0 flex-1">
          <h1 className="font-display truncate text-xl font-semibold lg:text-2xl">{record.fileName}</h1>
          <p className="text-sm text-muted">
            {info.label} · {record.view === "front" ? "front" : "side"} view · {fmtClock(durMs)}
          </p>
        </div>
        <div className="flex w-full gap-2 sm:w-auto">
          <button onClick={() => downloadJson(record)} className="flex flex-1 items-center justify-center gap-2 rounded-full border border-line px-4 py-2.5 text-sm font-medium hover:border-muted sm:flex-none">
            <Download size={16} /> Summary JSON
          </button>
          <Btn className="flex-1 !py-2.5 text-sm sm:flex-none" onClick={onSave} disabled={saved}>
            {saved ? (
              <>
                <Check size={16} /> Saved
              </>
            ) : (
              "Save to history"
            )}
          </Btn>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_340px]">
        <div className="flex flex-col gap-3">
          <div className="force-dark grid-bg relative aspect-[4/5] overflow-hidden rounded-3xl border border-line-soft bg-bg sm:aspect-video">
            <video ref={videoRef} src={url} muted playsInline onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onClick={toggle} className="absolute inset-0 h-full w-full object-contain opacity-60" />
            <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full object-contain" />
            {active && (
              <div className="absolute bottom-4 left-4 right-4 sm:right-auto sm:max-w-sm">
                <CueBanner snap={{ cueTitle: active.title, cueText: active.sub, cueTone: active.tone }} />
              </div>
            )}
          </div>

          <Card className="p-4">
            <div className="flex items-center gap-3">
              <button onClick={toggle} aria-label={playing ? "Pause" : "Play"} className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#f2f5f8] text-[#0b0e13]">
                {playing ? <span className="flex gap-1"><span className="h-4 w-1.5 rounded-sm bg-current" /><span className="h-4 w-1.5 rounded-sm bg-current" /></span> : <Play size={18} />}
              </button>
              <span className="text-sm tabular-nums text-fg-2">
                {fmtClock(t)} / {fmtClock(durMs)}
              </span>
              <div className="ml-auto">
                <Segmented size="sm" value={String(rate)} onChange={(v) => setRate(Number(v))} options={[0.25, 0.5, 1].map((r) => ({ value: String(r), label: `${r}×` }))} />
              </div>
            </div>
            <div
              className="relative mt-4 h-8 cursor-pointer"
              onClick={(e) => {
                const r = e.currentTarget.getBoundingClientRect();
                seek(((e.clientX - r.left) / r.width) * durMs);
              }}
              role="slider"
              aria-label="Video position"
              aria-valuemin={0}
              aria-valuemax={Math.round(durMs / 1000)}
              aria-valuenow={Math.round(t / 1000)}
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "ArrowRight") seek(t + 2000);
                if (e.key === "ArrowLeft") seek(t - 2000);
              }}
            >
              <div className="absolute inset-x-0 top-3.5 h-1.5 rounded-full bg-[var(--track)]" />
              {timeline.map((r, i) => (
                <div
                  key={i}
                  className={`absolute top-3.5 h-1.5 rounded-full ${r.valid ? "bg-accent" : "bg-partial"}`}
                  style={{ left: `${(r.startMs / durMs) * 100}%`, width: `${Math.max(0.6, ((r.endMs - r.startMs) / durMs) * 100 - 0.4)}%` }}
                />
              ))}
              {moments.filter((m) => m.tone === "fault").map((m, i) => (
                <span key={i} className="absolute top-0 h-2 w-2 -translate-x-1/2 rounded-full bg-fault" style={{ left: `${(m.tMs / durMs) * 100}%` }} />
              ))}
              <span className="absolute top-2 h-4 w-0.5 rounded bg-fg" style={{ left: `${(t / durMs) * 100}%` }} />
            </div>
            <div className="mt-1 flex gap-4 text-xs text-muted">
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-accent" />Full rep</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm bg-partial" />Partial rep</span>
              <span className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-full bg-fault" />Form fault</span>
            </div>
          </Card>
        </div>

        <div className="flex flex-col gap-4">
          <Card className="flex items-center gap-5 p-5">
            <ScoreRing score={s.form_score} size={112} />
            <dl className="flex flex-1 flex-col gap-2 text-sm">
              <div className="flex justify-between"><dt className="text-fg-2">Valid reps</dt><dd className="font-semibold text-accent-text">{s.valid_reps}</dd></div>
              <div className="flex justify-between"><dt className="text-fg-2">Partial reps</dt><dd className="font-semibold text-partial-text">{s.partial_reps}</dd></div>
              <div className="flex justify-between"><dt className="text-fg-2">Faults</dt><dd className="font-semibold text-fault-text">{s.form_events.length}</dd></div>
            </dl>
          </Card>
          <div className="grid grid-cols-3 gap-2">
            {[
              ["Avg ROM", s.avg_rom_deg == null ? "–" : `${Math.round(s.avg_rom_deg)}°`],
              ["Tempo", s.avg_tempo_sec == null ? "–" : `${s.avg_tempo_sec.toFixed(1)} s`],
              ["Under tension", `${Math.round(s.time_under_tension_sec)} s`],
            ].map(([l, v]) => (
              <Card key={l} className="p-3">
                <div className="text-xs text-muted">{l}</div>
                <div className="font-display mt-1 text-lg font-semibold">{v}</div>
              </Card>
            ))}
          </div>
          <Card className="p-5">
            <h2 className="mb-2 font-semibold">Moments to review</h2>
            {moments.length ? (
              <ul className="flex flex-col gap-1">
                {moments.map((m, i) => {
                  const on = active === m;
                  return (
                    <li key={i}>
                      <button
                        onClick={() => {
                          seek(m.tMs - 800);
                          videoRef.current?.pause();
                        }}
                        className={`flex w-full items-start gap-3 rounded-xl border px-3 py-2.5 text-left ${on ? "border-fault/60 bg-fault/10" : "border-transparent hover:bg-surface-2"}`}
                      >
                        <span className={`w-9 shrink-0 text-sm tabular-nums ${on ? "text-fault-text" : "text-muted"}`}>{fmtClock(m.tMs).replace(/^0/, "")}</span>
                        <span>
                          <span className="block text-sm font-semibold">{m.title}</span>
                          <span className="block text-xs text-muted">{m.sub}</span>
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <p className="text-sm text-muted">{s.reps.length ? "No faults flagged. Clean set." : `No ${info.label.toLowerCase()} reps were found. Check the exercise and that your whole body is in frame.`}</p>
            )}
          </Card>
          <p className="text-xs text-muted">{EXERCISE_UI[record.exercise].angleLabel} is shown on the video. General fitness feedback, not medical advice.</p>
        </div>
      </div>
    </div>
  );
}
