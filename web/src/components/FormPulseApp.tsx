"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { EXERCISES, type Exercise, type ExerciseInfo, type Fault, type Phase, type SetSummary, type Severity } from "@/lib/exercises";
import { checkFraming } from "@/lib/framing";
import { drawOverlay, SEVERITY_COLOR } from "@/lib/overlay";
import { PoseEngine, type ModelVariant } from "@/lib/poseEngine";
import { VoiceCoach } from "@/lib/voice";

type Stage = "home" | "session" | "summary";
type Source = "camera" | "file";
type SessionPhase = "loading" | "setup" | "active";

interface Hud {
  reps: number;
  partials: number;
  phase: Phase;
  progress: number;
  message: string;
  messageSeverity: Severity;
  faults: Fault[];
  fps: number;
  framing: string[];
}

interface MiscountReport {
  kind: "extra" | "missed";
  counted_reps: number;
  timestamp_ms: number;
}

type Summary = SetSummary & { source: Source; miscount_reports: MiscountReport[] };

const EMPTY_HUD: Hud = {
  reps: 0, partials: 0, phase: "IDLE", progress: 0, message: "", messageSeverity: "OK", faults: [], fps: 0, framing: [],
};
const SETUP_HOLD_MS = 1500;

export default function FormPulseApp() {
  const [stage, setStage] = useState<Stage>("home");
  const [exerciseId, setExerciseId] = useState<ExerciseInfo["id"]>("squat");
  const [accepted, setAccepted] = useState(false);
  const [source, setSource] = useState<Source>("camera");
  const [error, setError] = useState<string | null>(null);
  const [summary, setSummary] = useState<Summary | null>(null);

  const info = EXERCISES.find((e) => e.id === exerciseId)!;

  const start = (src: Source, file?: File) => {
    setError(null);
    setSource(src);
    fileRef.current = file ?? null;
    setStage("session");
  };
  const fileRef = useRef<File | null>(null);

  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-5xl flex-col gap-6 px-4 py-6 sm:py-10">
      <header className="flex items-center justify-between gap-4">
        <button className="text-left" onClick={() => setStage("home")} aria-label="FormPulse home">
          <span className="text-2xl font-bold tracking-tight">
            Form<span className="text-emerald-400">Pulse</span>
          </span>
          <span className="ml-2 align-middle text-xs text-zinc-400">beta</span>
        </button>
        <span className="hidden text-xs text-zinc-400 sm:block">Runs on your device. Video never leaves it.</span>
      </header>

      {stage === "home" && (
        <Home
          exerciseId={exerciseId}
          setExerciseId={setExerciseId}
          accepted={accepted}
          setAccepted={setAccepted}
          error={error}
          onCamera={() => start("camera")}
          onFile={(f) => start("file", f)}
        />
      )}

      {stage === "session" && (
        <Session
          info={info}
          source={source}
          file={fileRef.current}
          onError={(msg) => {
            setError(msg);
            setStage("home");
          }}
          onDone={(s) => {
            setSummary(s);
            setStage("summary");
          }}
        />
      )}

      {stage === "summary" && summary && (
        <SummaryView summary={summary} info={info} onAgain={() => (source === "camera" ? start("camera") : setStage("home"))} onHome={() => setStage("home")} />
      )}

      <footer className="mt-auto pt-6 text-center text-xs text-zinc-500">
        FormPulse gives general fitness feedback and is not medical advice. Stop if you feel pain, and check with a
        qualified professional before starting a new exercise programme.
      </footer>
    </main>
  );
}

// ---------------------------------------------------------------------------

function Home(props: {
  exerciseId: ExerciseInfo["id"];
  setExerciseId: (id: ExerciseInfo["id"]) => void;
  accepted: boolean;
  setAccepted: (v: boolean) => void;
  error: string | null;
  onCamera: () => void;
  onFile: (f: File) => void;
}) {
  const info = EXERCISES.find((e) => e.id === props.exerciseId)!;
  return (
    <section className="flex flex-col gap-6">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">Count every rep. Fix your form live.</h1>
        <p className="mt-2 max-w-2xl text-zinc-400">
          Pick an exercise, prop your phone or laptop up, and FormPulse counts valid and partial reps and calls out form
          faults as you move. Pose tracking runs entirely in your browser.
        </p>
      </div>

      {props.error && (
        <div role="alert" className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {props.error}
        </div>
      )}

      <div>
        <h2 className="mb-3 text-sm font-medium uppercase tracking-wide text-zinc-400">Exercise</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          {EXERCISES.map((e) => (
            <button
              key={e.id}
              onClick={() => props.setExerciseId(e.id)}
              aria-pressed={props.exerciseId === e.id}
              className={`rounded-xl border px-3 py-3 text-left transition ${
                props.exerciseId === e.id
                  ? "border-emerald-400 bg-emerald-400/10"
                  : "border-zinc-800 bg-zinc-900 hover:border-zinc-600"
              }`}
            >
              <span className="block font-medium">{e.label}</span>
              {e.beta && <span className="text-xs text-amber-300">beta</span>}
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-zinc-400">
          <span className="font-medium text-zinc-200">Camera setup: </span>
          {info.setup}
          {info.beta && " Tracking for this exercise is still being tuned, so counts may be off."}
        </p>
      </div>

      <label className="flex items-start gap-3 rounded-xl border border-zinc-800 bg-zinc-900 p-4 text-sm text-zinc-300">
        <input
          type="checkbox"
          className="mt-0.5 h-4 w-4 accent-emerald-400"
          checked={props.accepted}
          onChange={(e) => props.setAccepted(e.target.checked)}
        />
        <span>
          I understand FormPulse is <strong>not medical advice</strong>. It uses my camera only to estimate body
          position on this device, and no video is uploaded or stored.
        </span>
      </label>

      <div className="flex flex-col gap-3 sm:flex-row">
        <button
          disabled={!props.accepted}
          onClick={props.onCamera}
          className="rounded-xl bg-emerald-500 px-5 py-3 font-semibold text-zinc-950 transition hover:bg-emerald-400 disabled:cursor-not-allowed disabled:opacity-40"
        >
          Start with camera
        </button>
        <label
          className={`cursor-pointer rounded-xl border border-zinc-700 px-5 py-3 text-center font-semibold transition hover:border-zinc-500 ${
            props.accepted ? "" : "pointer-events-none opacity-40"
          }`}
        >
          Analyse a video (.mp4 / .webm)
          <input
            type="file"
            accept="video/mp4,video/webm"
            className="sr-only"
            disabled={!props.accepted}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) props.onFile(f);
              e.target.value = "";
            }}
          />
        </label>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------

function Session({
  info,
  source,
  file,
  onError,
  onDone,
}: {
  info: ExerciseInfo;
  source: Source;
  file: File | null;
  onError: (msg: string) => void;
  onDone: (s: Summary) => void;
}) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const exerciseRef = useRef<Exercise>(info.create());
  const voiceRef = useRef<VoiceCoach | null>(null);
  const miscountsRef = useRef<MiscountReport[]>([]);
  const phaseRef = useRef<SessionPhase>("loading");
  const tRef = useRef(0);
  const finishedRef = useRef(false);
  const [phase, setPhase] = useState<SessionPhase>("loading");
  const [hud, setHud] = useState<Hud>(EMPTY_HUD);
  const [voiceOn, setVoiceOn] = useState(true);
  const [loadingMsg, setLoadingMsg] = useState("Loading pose model…");
  const [toast, setToast] = useState<string | null>(null);
  const [fileProgress, setFileProgress] = useState(0);
  const mirrored = source === "camera";

  const goPhase = (p: SessionPhase) => {
    phaseRef.current = p;
    setPhase(p);
  };

  const finish = useCallback(() => {
    if (finishedRef.current) return;
    finishedRef.current = true;
    const ex = exerciseRef.current;
    ex.finish(tRef.current);
    onDone({ ...ex.summary(), source, miscount_reports: miscountsRef.current });
  }, [onDone, source]);

  useEffect(() => {
    if (voiceRef.current) voiceRef.current.enabled = voiceOn;
  }, [voiceOn]);

  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    let objectUrl: string | null = null;
    let engine: PoseEngine | null = null;
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const voice = (voiceRef.current = new VoiceCoach());
    const ex = exerciseRef.current;
    let okSince: number | null = null;
    let lastHud = 0;
    let fps = 0;
    let lastFrameT = performance.now();
    let lastVideoTime = -1;

    const sizeCanvas = () => {
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
    };

    /** Run pose + exercise logic on the current video frame at time t (ms). */
    const processFrame = (t: number) => {
      const now = performance.now();
      fps = 0.9 * fps + 0.1 * (1000 / Math.max(1, now - lastFrameT));
      lastFrameT = now;

      tRef.current = t;
      const frame = engine!.process(video, t);
      const framing = checkFraming(info.id, frame?.norm ?? null, frame?.visibility ?? null, video.videoWidth / video.videoHeight);

      let res = null;
      if (phaseRef.current === "setup") {
        // Gate the set on good framing for a moment (camera only).
        if (framing.ok) {
          okSince ??= now;
          if (now - okSince > SETUP_HOLD_MS) {
            goPhase("active");
            voice.say("Looking good. Start when you're ready.", { force: true });
          }
        } else {
          okSince = null;
        }
      } else if (phaseRef.current === "active") {
        res = ex.update(frame?.pose ?? null, t);
        if (source === "camera") {
          for (const cue of res.newCues) voice.say(cue);
          if (res.event === "rep") voice.say(String(ex.reps));
        }
      }

      drawOverlay(ctx, frame, res, [...ex.joints, ...ex.extraJoints], mirrored);

      if (now - lastHud > 66) {
        lastHud = now;
        setHud({
          reps: ex.reps,
          partials: ex.partials,
          phase: res?.phase ?? ex.counter.state,
          progress: res?.progress ?? 0,
          message: res?.message ?? "",
          messageSeverity: res?.messageSeverity ?? "OK",
          faults: res?.faults ?? [],
          fps,
          framing: framing.issues,
        });
      }
    };

    // Live camera: process each new frame as it arrives.
    const loop = () => {
      if (cancelled) return;
      raf = requestAnimationFrame(loop);
      if (!engine || video.readyState < 2 || video.videoWidth === 0) return;
      if (video.currentTime === lastVideoTime) return; // only new frames
      lastVideoTime = video.currentTime;
      sizeCanvas();
      processFrame(performance.now());
    };

    // Uploaded video: step through every frame at 30 FPS, so results don't
    // depend on how fast this device runs inference (batch analysis).
    const analyseFile = async () => {
      const step = 1 / 30;
      const seek = (time: number) =>
        new Promise<void>((resolve) => {
          video.addEventListener("seeked", () => resolve(), { once: true });
          video.currentTime = time;
        });
      video.pause();
      sizeCanvas();
      const duration = video.duration;
      for (let time = 0; time <= duration && !cancelled && !finishedRef.current; time += step) {
        await seek(time);
        processFrame(time * 1000);
        setFileProgress(time / duration);
        await new Promise((r) => setTimeout(r, 0)); // let React paint
      }
      if (!cancelled) finish();
    };

    (async () => {
      try {
        const variant: ModelVariant = window.matchMedia("(max-width: 640px)").matches ? "lite" : "full";
        const enginePromise = PoseEngine.create(variant);
        if (source === "camera") {
          if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't access a camera.");
          setLoadingMsg("Waiting for camera permission…");
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 60 } },
            audio: false,
          });
          video.srcObject = stream;
        } else if (file) {
          objectUrl = URL.createObjectURL(file);
          video.preload = "auto";
          video.src = objectUrl;
          await new Promise<void>((resolve, reject) => {
            if (video.readyState >= 2) return resolve();
            video.onloadeddata = () => resolve();
            video.onerror = () => reject(new Error("This video format isn't supported by your browser."));
          });
        }
        setLoadingMsg("Loading pose model…");
        engine = await enginePromise;
        if (cancelled) return;
        if (source === "camera") {
          await video.play();
          goPhase("setup");
          raf = requestAnimationFrame(loop);
        } else {
          goPhase("active");
          void analyseFile();
        }
      } catch (err) {
        if (cancelled) return;
        const e = err as Error;
        const msg =
          e.name === "NotAllowedError"
            ? "Camera access was blocked. Allow camera access in your browser's site settings and try again."
            : e.name === "NotFoundError"
              ? "No camera was found on this device."
              : `Couldn't start: ${e.message}`;
        onError(msg);
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((tr) => tr.stop());
      if (objectUrl) URL.revokeObjectURL(objectUrl);
      engine?.close();
      if (typeof window !== "undefined") window.speechSynthesis?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const report = (kind: MiscountReport["kind"]) => {
    miscountsRef.current.push({ kind, counted_reps: exerciseRef.current.reps, timestamp_ms: Math.round(tRef.current) });
    setToast("Thanks, noted. This helps us tune the counter.");
    setTimeout(() => setToast(null), 2000);
  };

  const sevColor = SEVERITY_COLOR[hud.messageSeverity];

  return (
    <section className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">
          {info.label}
          {info.beta && <span className="ml-2 text-xs font-normal text-amber-300">beta</span>}
        </h1>
        <div className="flex gap-2">
          <button
            onClick={() => setVoiceOn((v) => !v)}
            aria-pressed={voiceOn}
            className="rounded-lg border border-zinc-700 px-3 py-1.5 text-sm hover:border-zinc-500"
          >
            Voice {voiceOn ? "on" : "off"}
          </button>
          <button
            onClick={finish}
            disabled={phase === "loading"}
            className="rounded-lg bg-zinc-100 px-3 py-1.5 text-sm font-semibold text-zinc-900 hover:bg-white disabled:opacity-40"
          >
            End set
          </button>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-2xl border border-zinc-800 bg-black">
        <video
          ref={videoRef}
          playsInline
          muted
          className="block max-h-[70dvh] w-full object-contain"
          style={mirrored ? { transform: "scaleX(-1)" } : undefined}
        />
        <canvas ref={canvasRef} className="pointer-events-none absolute inset-0 h-full w-full object-contain" />

        {/* Rep counter */}
        {phase === "active" && (
          <div className="absolute left-3 top-3 rounded-xl bg-black/65 px-4 py-3 backdrop-blur">
            <div className="text-xs uppercase tracking-wide text-zinc-400">Reps</div>
            <div className="text-5xl font-bold tabular-nums leading-none" aria-live="polite">
              {hud.reps}
            </div>
            <div className="mt-1 text-xs text-zinc-400">
              {hud.partials} partial · {hud.phase.toLowerCase()}
            </div>
            <div className="mt-2 h-1.5 w-28 overflow-hidden rounded bg-zinc-700">
              <div className="h-full bg-emerald-400 transition-[width]" style={{ width: `${hud.progress * 100}%` }} />
            </div>
          </div>
        )}
        <div className="absolute right-3 top-3 rounded bg-black/50 px-2 py-0.5 text-xs tabular-nums text-zinc-400">
          {source === "file" ? `Analysing ${Math.round(fileProgress * 100)}%` : hud.fps ? `${Math.round(hud.fps)} FPS` : ""}
        </div>

        {/* Fault toasts */}
        {phase === "active" && hud.faults.length > 0 && (
          <div className="absolute inset-x-0 top-24 flex flex-col items-center gap-2 px-3 sm:top-3">
            {hud.faults.slice(0, 3).map((f) => (
              <div
                key={f.code + f.severity}
                className="rounded-lg bg-black/75 px-3 py-1.5 text-sm font-semibold"
                style={{ color: SEVERITY_COLOR[f.severity], borderLeft: `4px solid ${SEVERITY_COLOR[f.severity]}` }}
              >
                {f.message}
              </div>
            ))}
          </div>
        )}

        {/* Setup / loading overlay */}
        {phase !== "active" && (
          <div className="absolute inset-0 flex items-center justify-center bg-black/40 p-4">
            <div className="max-w-sm rounded-2xl bg-zinc-950/90 p-5 text-center">
              {phase === "loading" ? (
                <p className="text-zinc-300">{loadingMsg}</p>
              ) : (
                <>
                  <h2 className="font-semibold">Camera setup</h2>
                  <p className="mt-1 text-sm text-zinc-400">{info.setup}</p>
                  <ul className="mt-3 space-y-1 text-sm">
                    {hud.framing.length ? (
                      hud.framing.map((i) => (
                        <li key={i} className="text-amber-300">
                          {i}
                        </li>
                      ))
                    ) : (
                      <li className="text-emerald-400">Perfect, hold still…</li>
                    )}
                  </ul>
                  <button onClick={() => goPhase("active")} className="mt-4 text-xs text-zinc-400 underline">
                    Skip check
                  </button>
                </>
              )}
            </div>
          </div>
        )}

        {/* Feedback banner */}
        {phase === "active" && hud.message && (
          <div
            className="absolute inset-x-0 bottom-0 bg-black/70 px-4 py-3 text-lg font-semibold"
            style={{ color: sevColor, borderLeft: `6px solid ${sevColor}` }}
          >
            {hud.message}
          </div>
        )}
      </div>

      {phase === "active" && hud.framing.length > 0 && (
        <p className="text-sm text-amber-300">Framing tip: {hud.framing[0]}</p>
      )}

      {phase === "active" && (
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-zinc-400">Count wrong?</span>
          <button onClick={() => report("missed")} className="rounded-lg border border-zinc-700 px-3 py-1.5 hover:border-zinc-500">
            Missed a rep
          </button>
          <button onClick={() => report("extra")} className="rounded-lg border border-zinc-700 px-3 py-1.5 hover:border-zinc-500">
            Counted an extra rep
          </button>
          {toast && <span className="text-emerald-400">{toast}</span>}
        </div>
      )}
    </section>
  );
}

// ---------------------------------------------------------------------------

function SummaryView({
  summary,
  info,
  onAgain,
  onHome,
}: {
  summary: Summary;
  info: ExerciseInfo;
  onAgain: () => void;
  onHome: () => void;
}) {
  const stats: [string, string][] = [
    ["Valid reps", String(summary.valid_reps)],
    ["Partial reps", String(summary.partial_reps)],
    ["Good-form reps", String(summary.good_form_reps)],
    ["Form score", summary.form_score == null ? "–" : `${Math.round(summary.form_score)}`],
    ["Avg range of motion", summary.avg_rom_deg == null ? "–" : `${Math.round(summary.avg_rom_deg)}°`],
    ["Avg rep tempo", summary.avg_tempo_sec == null ? "–" : `${summary.avg_tempo_sec.toFixed(1)} s`],
    ["Time under tension", `${summary.time_under_tension_sec.toFixed(1)} s`],
  ];
  const faults = Object.entries(summary.fault_breakdown).sort((a, b) => b[1] - a[1]);

  const download = () => {
    const blob = new Blob([JSON.stringify(summary, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `formpulse_${info.id}_${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.json`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  return (
    <section className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">{info.label}: set complete</h1>
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {stats.map(([k, v]) => (
          <div key={k} className="rounded-xl border border-zinc-800 bg-zinc-900 p-4">
            <div className="text-xs text-zinc-400">{k}</div>
            <div className="mt-1 text-2xl font-semibold tabular-nums">{v}</div>
          </div>
        ))}
      </div>

      <div>
        <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-zinc-400">Form faults</h2>
        {faults.length ? (
          <ul className="divide-y divide-zinc-800 rounded-xl border border-zinc-800">
            {faults.map(([code, n]) => (
              <li key={code} className="flex justify-between px-4 py-2 text-sm">
                <span>{code.replaceAll("_", " ").toLowerCase()}</span>
                <span className="tabular-nums text-zinc-400">{n}×</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-sm text-zinc-400">No form faults flagged.</p>
        )}
      </div>

      {summary.reps.length > 0 && (
        <div className="overflow-x-auto">
          <h2 className="mb-2 text-sm font-medium uppercase tracking-wide text-zinc-400">Reps</h2>
          <table className="w-full text-left text-sm">
            <thead className="text-zinc-400">
              <tr>
                <th className="py-1 pr-4 font-normal">#</th>
                <th className="py-1 pr-4 font-normal">Result</th>
                <th className="py-1 pr-4 font-normal">Peak angle</th>
                <th className="py-1 pr-4 font-normal">ROM</th>
                <th className="py-1 pr-4 font-normal">Time</th>
                <th className="py-1 font-normal">Faults</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {summary.reps.map((r, i) => (
                <tr key={i} className="border-t border-zinc-800">
                  <td className="py-1.5 pr-4">{r.valid ? r.number : "–"}</td>
                  <td className="py-1.5 pr-4">{r.valid ? "valid" : "partial"}</td>
                  <td className="py-1.5 pr-4">{Math.round(r.extreme_angle)}°</td>
                  <td className="py-1.5 pr-4">{Math.round(r.rom_deg)}°</td>
                  <td className="py-1.5 pr-4">{r.duration_s.toFixed(1)} s</td>
                  <td className="py-1.5 text-zinc-400">{r.faults.map((f) => f.toLowerCase().replaceAll("_", " ")).join(", ") || "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="flex flex-wrap gap-3">
        <button onClick={onAgain} className="rounded-xl bg-emerald-500 px-5 py-3 font-semibold text-zinc-950 hover:bg-emerald-400">
          {summary.source === "camera" ? "Another set" : "Analyse another video"}
        </button>
        <button onClick={onHome} className="rounded-xl border border-zinc-700 px-5 py-3 font-semibold hover:border-zinc-500">
          Change exercise
        </button>
        <button onClick={download} className="rounded-xl border border-zinc-700 px-5 py-3 font-semibold hover:border-zinc-500">
          Download JSON
        </button>
      </div>
    </section>
  );
}
