"use client";
/*
 * Camera setup (design: "Set up · Squat") and the live set screen, mobile
 * full-screen and desktop with a side panel. Camera screens are always dark.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { EXERCISES, type ExerciseId, type Severity } from "@/lib/exercises";
import type { FramingCheck } from "@/lib/framing";
import { newId, type MiscountReport, type SetRecord } from "@/lib/history";
import { drawOverlay } from "@/lib/overlay";
import { SIDES } from "@/lib/pose";
import { PoseEngine, type ModelVariant } from "@/lib/poseEngine";
import type { Settings } from "@/lib/settings";
import { angleFill, repTimeline, TARGET_MARK, Tracker, type CueLogEntry, type Snapshot } from "@/lib/tracker";
import { EXERCISE_UI, fmtClock, phaseLabel } from "@/lib/ui";
import { VoiceCoach } from "@/lib/voice";
import { Alert, ArrowDown, ArrowUp, Back, Camera, Check, Flag, Mute, Play, Speaker, Stop, X } from "../icons";
import { Btn, Segmented, Toggle } from "../ui";

type Stage = "loading" | "setup" | "active" | "error";
const SETUP_HOLD_MS = 1000;
const COUNTDOWN_S = 3;
const TARGETS = [0, 5, 8, 10, 12, 15, 20];

export const TONE_BG: Record<Snapshot["cueTone"], string> = {
  neutral: "bg-[#2a3240] text-[#f2f5f8]",
  good: "bg-accent text-[#0b0e13]",
  partial: "bg-partial text-[#0b0e13]",
  fault: "bg-fault text-[#0b0e13]",
};
export const SEV_TEXT: Record<Severity, string> = { OK: "text-accent", WARNING: "text-partial", CRITICAL: "text-fault" };
export const SEV_BG: Record<Severity, string> = { OK: "bg-accent", WARNING: "bg-partial", CRITICAL: "bg-fault" };

export default function LiveSession({
  exercise, settings, setNumber, onSettings, onExit, onDone,
}: {
  exercise: ExerciseId;
  settings: Settings;
  setNumber: number;
  onSettings: (p: Partial<Settings>) => void;
  onExit: () => void;
  onDone: (rec: SetRecord) => void;
}) {
  const info = EXERCISES.find((e) => e.id === exercise) ?? EXERCISES[0];
  const videoRef = useRef<HTMLVideoElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const voiceRef = useRef<VoiceCoach | null>(null);
  const trackerRef = useRef<Tracker | null>(null);
  const stageRef = useRef<Stage>("loading");
  const startRef = useRef<number>(0);
  const tRef = useRef(0);
  const miscounts = useRef<MiscountReport[]>([]);
  const finished = useRef(false);
  const targetRef = useRef(0);
  const countdownRef = useRef<number | null>(null); // ms timestamp when the set starts

  const [stage, setStage] = useState<Stage>("loading");
  const [loadingMsg, setLoadingMsg] = useState("Starting camera…");
  const [error, setError] = useState("");
  const [framing, setFraming] = useState<FramingCheck>({ ok: false, issues: ["Step into view"] });
  const [ready, setReady] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [setupStats, setSetupStats] = useState({ visible: 0, conf: 0, angle: null as number | null });
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [log, setLog] = useState<CueLogEntry[]>([]);
  const [target, setTarget] = useState(0);
  const [toast, setToast] = useState<string | null>(null);
  const [miscountOpen, setMiscountOpen] = useState(false);

  const go = (s: Stage) => {
    stageRef.current = s;
    setStage(s);
  };

  useEffect(() => {
    targetRef.current = target;
  }, [target]);
  useEffect(() => {
    if (voiceRef.current) voiceRef.current.enabled = settings.voice;
  }, [settings.voice]);

  const finish = useCallback(() => {
    const tr = trackerRef.current;
    if (finished.current || !tr) return;
    finished.current = true;
    tr.exercise.finish(tRef.current);
    const elapsed = stageRef.current === "active" ? tRef.current - startRef.current : 0;
    onDone({
      id: newId(),
      exercise,
      createdAt: Date.now(),
      durationS: Math.round(elapsed / 100) / 10,
      source: "camera",
      view: settings.view,
      summary: tr.exercise.summary(),
      miscounts: miscounts.current,
      timeline: repTimeline(tr.exercise).map((r) => ({ ...r, startMs: r.startMs - startRef.current, endMs: r.endMs - startRef.current })),
    });
  }, [exercise, onDone, settings.view]);

  const beginSet = useCallback(() => {
    if (stageRef.current !== "setup") return;
    countdownRef.current = null;
    setCountdown(null);
    trackerRef.current = new Tracker(exercise, voiceRef.current);
    startRef.current = tRef.current;
    voiceRef.current?.say("Go", { force: true });
    go("active");
  }, [exercise]);

  useEffect(() => {
    let cancelled = false;
    let raf = 0;
    let stream: MediaStream | null = null;
    let engine: PoseEngine | null = null;
    const video = videoRef.current!;
    const canvas = canvasRef.current!;
    const ctx = canvas.getContext("2d")!;
    const voice = (voiceRef.current = new VoiceCoach());
    voice.enabled = settings.voice;
    const setupTracker = new Tracker(exercise, null);
    let okSince: number | null = null;
    let lastUi = 0;
    let lastVideoTime = -1;

    const loop = () => {
      if (cancelled) return;
      raf = requestAnimationFrame(loop);
      if (!engine || video.readyState < 2 || video.videoWidth === 0) return;
      if (video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      if (canvas.width !== video.videoWidth || canvas.height !== video.videoHeight) {
        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
      }
      const now = performance.now();
      tRef.current = now;
      const aspect = video.videoWidth / video.videoHeight;
      const frame = engine.process(video, now);
      const uiTick = now - lastUi > 80;
      if (uiTick) lastUi = now;

      if (stageRef.current === "setup") {
        const fr = setupTracker.frame(frame, aspect);
        const ex = setupTracker.exercise;
        let angle: number | null = null;
        if (frame) {
          const score = (sd: "left" | "right") => Math.min(...ex.joints.map((n) => frame.visibility[SIDES[sd][n]]));
          angle = ex.angleFor(frame.pose, score("left") >= score("right") ? "left" : "right");
        }
        drawOverlay(
          ctx,
          frame && { points: frame.pose.points, visibility: frame.visibility, severity: fr.ok ? "OK" : "WARNING", side: null, trackedJoints: [] },
          true,
        );
        if (fr.ok) okSince ??= now;
        else okSince = null;
        const isReady = okSince != null && now - okSince > SETUP_HOLD_MS;
        if (isReady && countdownRef.current == null) {
          countdownRef.current = now + COUNTDOWN_S * 1000;
          voice.say("You're in frame. Starting in 3.", { force: true });
        }
        if (!fr.ok && countdownRef.current != null && now < countdownRef.current - 500) {
          countdownRef.current = null; // lost framing before the set started
        }
        if (countdownRef.current != null && now >= countdownRef.current) beginSet();
        if (uiTick) {
          setFraming(fr);
          setReady(isReady || countdownRef.current != null);
          setCountdown(countdownRef.current == null ? null : Math.max(1, Math.ceil((countdownRef.current - now) / 1000)));
          const vis = frame?.visibility ?? [];
          setSetupStats({
            visible: vis.filter((v) => v >= 0.5).length,
            conf: vis.length ? vis.reduce((a, b) => a + b, 0) / vis.length : 0,
            angle: angle != null && !Number.isNaN(angle) ? angle : null,
          });
        }
      } else if (stageRef.current === "active" && trackerRef.current) {
        const tr = trackerRef.current;
        const s = tr.update(frame, now, aspect);
        const res = tr.lastResult!;
        drawOverlay(
          ctx,
          frame && {
            points: frame.pose.points,
            visibility: frame.visibility,
            severity: res.visible ? res.severity : null,
            side: res.side,
            trackedJoints: [...tr.exercise.joints, ...tr.exercise.extraJoints],
            angleJoints: tr.exercise.joints,
            angle: res.angle,
          },
          true,
        );
        if (uiTick) {
          setSnap(s);
          setLog(tr.cueLog);
        }
        if (targetRef.current && tr.exercise.reps >= targetRef.current && res.phase !== "ASCENDING") {
          voice.say("Set complete", { force: true });
          finish();
        }
      }
    };

    (async () => {
      try {
        const variant: ModelVariant = window.matchMedia("(max-width: 640px)").matches ? "lite" : "full";
        const enginePromise = PoseEngine.create(variant);
        if (!navigator.mediaDevices?.getUserMedia) throw new Error("This browser can't access a camera.");
        setLoadingMsg("Waiting for camera permission…");
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 60 } },
          audio: false,
        });
        if (cancelled) return;
        video.srcObject = stream;
        setLoadingMsg("Loading pose model…");
        engine = await enginePromise;
        if (cancelled) return;
        await video.play();
        go("setup");
        raf = requestAnimationFrame(loop);
      } catch (err) {
        if (cancelled) return;
        const e = err as Error;
        setError(
          e.name === "NotAllowedError"
            ? "Camera access was blocked. Allow camera access for this site in your browser settings, then try again."
            : e.name === "NotFoundError"
              ? "No camera was found on this device. You can still analyze a saved video."
              : `Couldn't start: ${e.message}`,
        );
        go("error");
      }
    })();

    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
      engine?.close();
      window.speechSynthesis?.cancel();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const report = (kind: MiscountReport["kind"]) => {
    miscounts.current.push({ kind, counted_reps: trackerRef.current?.exercise.reps ?? 0, timestamp_ms: Math.round(tRef.current - startRef.current) });
    setMiscountOpen(false);
    setToast("Thanks, noted. This helps tune the counter.");
    setTimeout(() => setToast(null), 2200);
  };

  const elapsed = snap?.elapsedMs ?? 0;
  const tracker = trackerRef.current;
  const title = `${info.label} · Set ${setNumber}`;
  const voiceBtn = (
    <button
      onClick={() => onSettings({ voice: !settings.voice })}
      aria-label={settings.voice ? "Turn voice cues off" : "Turn voice cues on"}
      className="flex h-11 items-center gap-2 rounded-full border border-line bg-surface/80 px-4 text-sm font-medium backdrop-blur"
    >
      {settings.voice ? <Speaker size={18} /> : <Mute size={18} />}
      <span className="hidden lg:inline">{settings.voice ? "Voice on" : "Voice off"}</span>
    </button>
  );

  return (
    <div className="force-dark fixed inset-0 z-30 flex flex-col bg-bg text-fg">
      {/* Header */}
      <header className="relative z-10 flex items-center gap-3 px-4 pb-2 pt-[max(12px,env(safe-area-inset-top))] lg:border-b lg:border-line-soft lg:px-6 lg:py-4">
        <button
          onClick={onExit}
          aria-label="Leave session"
          className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line-soft bg-surface/80 backdrop-blur"
        >
          {stage === "active" ? <X size={20} className="lg:hidden" /> : null}
          <Back size={20} className={stage === "active" ? "hidden lg:block" : ""} />
        </button>
        {stage === "active" ? (
          <>
            <h1 className="font-display hidden text-xl font-semibold lg:block">{title}</h1>
            <span className="mx-auto flex items-center gap-2 rounded-full bg-surface/90 px-3 py-1.5 text-sm font-medium backdrop-blur lg:mx-0">
              <span className="h-2 w-2 animate-pulse rounded-full bg-fault" />
              <span className="lg:hidden">{info.label} ·</span>
              <span className="hidden lg:inline">Recording</span>
              <span className="tabular-nums">{fmtClock(elapsed)}</span>
            </span>
            <div className="flex items-center gap-2 lg:ml-auto">
              {voiceBtn}
              <Btn variant="light" className="hidden !py-2.5 lg:inline-flex" onClick={finish}>
                End set
              </Btn>
            </div>
          </>
        ) : (
          <>
            <h1 className="mx-auto text-sm font-semibold lg:mx-0 lg:font-display lg:text-xl">
              <span className="lg:hidden">Set up · {info.label}</span>
              <span className="hidden lg:inline">Set up your camera · {info.label}</span>
            </h1>
            <span className="grid h-11 w-11 place-items-center text-muted lg:hidden">
              <Camera size={20} />
            </span>
          </>
        )}
      </header>

      <div className="relative flex min-h-0 flex-1 flex-col lg:grid lg:grid-cols-[1fr_340px] lg:gap-5 lg:p-6">
        {/* Camera stage */}
        <div className="grid-bg absolute inset-0 overflow-hidden lg:relative lg:rounded-3xl lg:border lg:border-line-soft">
          <video ref={videoRef} playsInline muted className="absolute inset-0 h-full w-full -scale-x-100 object-cover opacity-35 lg:object-contain" />
          <canvas ref={canvasRef} className="absolute inset-0 h-full w-full object-cover lg:object-contain" aria-label="Pose overlay" />

          {stage === "loading" && (
            <div className="absolute inset-0 grid place-content-center gap-3 text-center">
              <span className="mx-auto h-9 w-9 animate-spin rounded-full border-2 border-line border-t-accent" />
              <p className="text-sm text-fg-2">{loadingMsg}</p>
            </div>
          )}

          {stage === "setup" && (
            <div className="absolute inset-x-4 top-2 lg:left-5 lg:right-auto lg:top-5">
              <FramingBanner framing={framing} ready={ready} />
            </div>
          )}

          {stage === "active" && snap && (
            <>
              {/* Mobile HUD */}
              <div className="absolute left-4 top-2 rounded-2xl bg-surface/90 px-4 py-3 backdrop-blur lg:hidden">
                <div className="text-xs text-muted">Valid reps</div>
                <div className="font-display text-5xl font-semibold leading-none text-accent tabular-nums">{snap.reps}</div>
                <div className="mt-1 text-xs text-partial">+{snap.partials} partial</div>
              </div>
              <div className="absolute right-4 top-2 rounded-2xl bg-surface/90 px-4 py-3 text-right backdrop-blur lg:hidden">
                <div className="text-xs text-muted">Phase</div>
                <div className="font-semibold">{phaseLabel(exercise, snap.phase)}</div>
              </div>
              <span className="absolute right-5 top-5 hidden rounded-full bg-surface/90 px-3 py-1 text-xs text-fg-2 lg:block">
                Pose confidence {snap.confidence.toFixed(2)}
              </span>
              <div className="absolute bottom-5 left-5 hidden max-w-md lg:block">
                <CueBanner snap={snap} />
              </div>
            </>
          )}

          {toast && (
            <div className="absolute left-1/2 top-24 -translate-x-1/2 rounded-full bg-surface px-4 py-2 text-sm shadow-lg lg:top-5" role="status">
              {toast}
            </div>
          )}
        </div>

        {/* Error */}
        {stage === "error" && (
          <div className="relative m-auto max-w-sm rounded-3xl border border-line-soft bg-surface p-6 text-center">
            <span className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-full bg-fault/15 text-fault">
              <Alert size={24} />
            </span>
            <p className="text-fg-2">{error}</p>
            <div className="mt-5 flex flex-col gap-2">
              <Btn onClick={() => window.location.reload()}>Try again</Btn>
              <Btn variant="secondary" onClick={() => (window.location.hash = "#/analyze")}>
                Analyze a video instead
              </Btn>
            </div>
          </div>
        )}

        {/* Setup sheet / side panel */}
        {stage === "setup" && (
          <div className="relative mt-auto flex flex-col gap-3 p-4 pb-[max(16px,env(safe-area-inset-bottom))] lg:mt-0 lg:p-0">
            <div className="rounded-3xl border border-line-soft bg-surface/95 p-5 backdrop-blur">
              {ready ? (
                <div className="flex flex-col gap-4">
                  <div className="grid grid-cols-3 gap-2">
                    <Mini label="Body visible" value={`${setupStats.visible}/33`} />
                    <Mini label="Confidence" value={setupStats.conf.toFixed(2)} />
                    <Mini label={EXERCISE_UI[exercise].angleLabel} value={setupStats.angle == null ? "–" : `${Math.round(setupStats.angle)}°`} />
                  </div>
                  <Row title="Spoken cues" sub="Hear rep counts and form tips">
                    <Toggle checked={settings.voice} onChange={(v) => onSettings({ voice: v })} label="Spoken cues" />
                  </Row>
                  <Row title="Target reps" sub="Ends the set automatically">
                    <select
                      value={target}
                      onChange={(e) => setTarget(Number(e.target.value))}
                      className="rounded-xl border border-line bg-bg px-3 py-2 text-sm"
                      aria-label="Target reps"
                    >
                      {TARGETS.map((t) => (
                        <option key={t} value={t}>
                          {t ? t : "Off"}
                        </option>
                      ))}
                    </select>
                  </Row>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between">
                    <h2 className="font-semibold">Camera view</h2>
                    <Segmented
                      size="sm"
                      value={settings.view}
                      onChange={(v) => onSettings({ view: v })}
                      options={[
                        { value: "side", label: "Side" },
                        { value: "front", label: "Front" },
                      ]}
                    />
                  </div>
                  <p className="text-sm text-muted">
                    {settings.view === "side"
                      ? "Side view tracks depth and torso lean best. Use front view to check knee cave."
                      : "Front view checks knee cave and balance. Use side view for depth and torso lean."}
                    {info.view === "side" && settings.view === "front" && ` ${info.label} is tracked best from the side.`}
                  </p>
                  <ul className="flex flex-col gap-1.5 text-sm text-fg-2">
                    {["Phone upright at hip height", "Good light on your body", info.setup].map((t) => (
                      <li key={t} className="flex gap-2">
                        <Check size={16} className="mt-0.5 shrink-0 text-accent" />
                        {t}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
            <Btn className="w-full" disabled={!ready} onClick={beginSet}>
              {ready ? (
                <>
                  <Play size={16} /> {countdown ? `Start set in ${countdown}` : "Start set"}
                </>
              ) : (
                "Waiting for full body…"
              )}
            </Btn>
            <p className="hidden text-center text-xs text-muted lg:block">Pose estimation runs in your browser. No video is uploaded.</p>
          </div>
        )}

        {/* Active: mobile bottom / desktop side panel */}
        {stage === "active" && snap && tracker && (
          <>
            <div className="relative mt-auto flex flex-col gap-3 p-4 pb-[max(16px,env(safe-area-inset-bottom))] lg:hidden">
              <CueBanner snap={snap} />
              <div className="rounded-2xl bg-surface/95 p-4 backdrop-blur">
                <AngleBar label={tracker.ui.angleLabel} angle={snap.angle} target={tracker.target} fill={angleFill(tracker.exercise, snap.angle)} />
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {snap.checks.map((c) => (
                    <span key={c.label} className={`rounded-full px-2.5 py-1 text-xs font-medium ${c.severity === "OK" ? "bg-sel text-accent" : c.severity === "WARNING" ? "bg-partial/15 text-partial" : "bg-fault/15 text-fault"}`}>
                      {c.label} {c.severity === "OK" ? "OK" : "!"}
                    </span>
                  ))}
                  {snap.tempoS != null && <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs text-fg-2">Tempo {snap.tempoS.toFixed(1)} s</span>}
                </div>
              </div>
              <div className="flex gap-2">
                <Btn variant="light" className="flex-1" onClick={finish}>
                  <Stop size={16} /> End set
                </Btn>
                <MiscountButton open={miscountOpen} setOpen={setMiscountOpen} report={report} />
              </div>
            </div>

            <aside className="hidden flex-col gap-4 overflow-y-auto lg:flex">
              <div className="rounded-3xl border border-line-soft bg-surface p-5">
                <div className="text-sm text-muted">Valid reps</div>
                <div className="flex items-end justify-between">
                  <div className="font-display text-7xl font-semibold leading-none text-accent tabular-nums">{snap.reps}</div>
                  <div className="text-right text-sm">
                    <div className="font-semibold text-partial">{snap.partials} partial</div>
                    <div className="text-fg-2">Phase: {phaseLabel(exercise, snap.phase)}</div>
                    <div className="text-fg-2">Tempo {snap.tempoS == null ? "–" : `${snap.tempoS.toFixed(1)} s`}</div>
                  </div>
                </div>
              </div>
              <div className="rounded-3xl border border-line-soft bg-surface p-5">
                <h2 className="mb-3 font-semibold">Live checks</h2>
                <div className="flex flex-col gap-4">
                  <AngleBar label={tracker.ui.angleLabel} angle={snap.angle} target={tracker.target} fill={angleFill(tracker.exercise, snap.angle)} />
                  {snap.checks.map((c) => (
                    <div key={c.label}>
                      <div className="flex justify-between text-sm">
                        <span>{c.label}</span>
                        <span className={`font-semibold ${SEV_TEXT[c.severity]}`}>{c.severity === "OK" ? "OK" : c.severity === "WARNING" ? "Watch" : "Fix"}</span>
                      </div>
                      <div className="mt-1.5 h-1.5 rounded-full bg-[var(--track)]">
                        <div className={`h-full rounded-full ${SEV_BG[c.severity]}`} style={{ width: c.severity === "OK" ? "30%" : c.severity === "WARNING" ? "75%" : "100%" }} />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              <div className="rounded-3xl border border-line-soft bg-surface p-5">
                <h2 className="mb-3 font-semibold">Cue log</h2>
                {log.length ? (
                  <ul className="flex flex-col gap-2 text-sm">
                    {log.slice(0, 8).map((e, i) => (
                      <li key={i} className="flex items-center gap-2">
                        <span className={`h-2 w-2 shrink-0 rounded-full ${e.tone === "good" ? "bg-accent" : e.tone === "partial" ? "bg-partial" : "bg-fault"}`} />
                        <span className="flex-1 text-fg-2">{e.text}</span>
                        <span className="text-xs text-muted tabular-nums">{fmtClock(e.tMs)}</span>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-sm text-muted">Each rep shows up here as you go.</p>
                )}
              </div>
              <div className="relative">
                <MiscountButton open={miscountOpen} setOpen={setMiscountOpen} report={report} wide />
              </div>
            </aside>
          </>
        )}
      </div>
    </div>
  );
}

function FramingBanner({ framing, ready }: { framing: FramingCheck; ready: boolean }) {
  if (framing.ok || ready) {
    return (
      <div className="flex items-start gap-3 rounded-2xl bg-accent px-4 py-3 text-[#0b0e13]" role="status">
        <Check size={20} className="mt-0.5 shrink-0" />
        <div>
          <div className="font-semibold">You&apos;re in frame</div>
          <div className="text-sm opacity-80">Stand tall to start counting</div>
        </div>
      </div>
    );
  }
  const [first, ...rest] = framing.issues;
  return (
    <div className="flex items-start gap-3 rounded-2xl bg-partial px-4 py-3 text-[#0b0e13]" role="status">
      <ArrowUp size={20} className="mt-0.5 shrink-0" />
      <div>
        <div className="font-semibold">{first ?? "Step into view"}</div>
        {rest[0] && <div className="text-sm opacity-80">{rest[0]}</div>}
      </div>
    </div>
  );
}

export function CueBanner({ snap }: { snap: Pick<Snapshot, "cueTitle" | "cueText" | "cueTone"> }) {
  const Icon = snap.cueTone === "good" ? Check : snap.cueTone === "neutral" ? ArrowDown : Alert;
  return (
    <div className={`flex items-start gap-3 rounded-2xl px-4 py-3 ${TONE_BG[snap.cueTone]}`} role="status" aria-live="polite">
      <Icon size={20} className="mt-0.5 shrink-0" />
      <div>
        <div className="font-semibold">{snap.cueTitle}</div>
        <div className="text-sm opacity-80">{snap.cueText}</div>
      </div>
    </div>
  );
}

function AngleBar({ label, angle, target, fill }: { label: string; angle: number | null; target: string; fill: number }) {
  return (
    <div>
      <div className="flex justify-between text-sm">
        <span className="text-fg-2">
          {label} <span className="font-semibold text-fg">{angle == null || Number.isNaN(angle) ? "–" : `${Math.round(angle)}°`}</span>
        </span>
        <span className="text-muted">Target {target}</span>
      </div>
      <div className="relative mt-2 h-1.5 rounded-full bg-[var(--track)]">
        <div className={`h-full rounded-full ${fill >= TARGET_MARK ? "bg-accent" : "bg-fg-2"}`} style={{ width: `${fill * 100}%` }} />
        <span className="absolute -top-1 h-3.5 w-0.5 rounded bg-fg" style={{ left: `${TARGET_MARK * 100}%` }} />
      </div>
    </div>
  );
}

function MiscountButton({ open, setOpen, report, wide = false }: { open: boolean; setOpen: (v: boolean) => void; report: (k: "extra" | "missed") => void; wide?: boolean }) {
  return (
    <div className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label="Report a miscount"
        className={`flex h-12 items-center justify-center gap-2 rounded-full border border-line bg-surface px-4 text-sm text-fg-2 ${wide ? "w-full" : ""}`}
      >
        <Flag size={16} />
        {wide && "Count looks off?"}
      </button>
      {open && (
        <div className={`absolute bottom-14 z-10 flex w-56 flex-col gap-1 rounded-2xl border border-line bg-surface p-2 shadow-xl ${wide ? "left-0" : "right-0"}`}>
          <button className="rounded-xl px-3 py-2 text-left text-sm hover:bg-surface-2" onClick={() => report("missed")}>
            It missed a rep
          </button>
          <button className="rounded-xl px-3 py-2 text-left text-sm hover:bg-surface-2" onClick={() => report("extra")}>
            It counted an extra rep
          </button>
        </div>
      )}
    </div>
  );
}

function Mini({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <div className="text-xs text-muted">{label}</div>
      <div className="font-display text-xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}

function Row({ title, sub, children }: { title: string; sub: string; children: React.ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div>
        <div className="font-medium">{title}</div>
        <div className="text-xs text-muted">{sub}</div>
      </div>
      {children}
    </div>
  );
}
