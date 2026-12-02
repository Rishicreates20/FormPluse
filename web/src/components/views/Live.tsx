"use client";
/*
 * Live set: pick a movement, framing guide until the body is locked, then the
 * LiveWorkoutHud. Always dark. Pose estimation runs in the browser.
 */
import { useCallback, useEffect, useRef, useState } from "react";
import { EXERCISES, type ExerciseId } from "@/lib/exercises";
import type { FramingCheck } from "@/lib/framing";
import type { OverlayPoint, OverlayState } from "@/lib/fpOverlay";
import { newId, type SetRecord } from "@/lib/history";
import { SIDES } from "@/lib/pose";
import { PoseEngine, type ModelVariant } from "@/lib/poseEngine";
import type { Settings } from "@/lib/settings";
import { EXERCISE_CARD, EXERCISE_ORDER, jointsFor, leverFor, pad2, thresholdsOf, toTelemetry, type TelemetrySnapshot } from "@/lib/telemetry";
import { repTimeline, Tracker } from "@/lib/tracker";
import { VoiceCoach } from "@/lib/voice";
import { ActionButton, ExerciseSelectorCard, FramingGuide, LiveWorkoutHud, RomGaugeBar, SessionBar, SkeletonOverlay, type OverlayFit } from "../fp";

type Stage = "loading" | "setup" | "active" | "error";
const SETUP_HOLD_MS = 1000;
const COUNTDOWN_S = 3;
const TARGETS = [0, 5, 8, 10, 12, 15, 20];

export function framingCopy(f: FramingCheck, locked: boolean, countdown: number | null): { title: string; detail: string } {
  if (locked) return { title: "Ready", detail: countdown ? `Starting in ${countdown}` : "Stand tall to lock baseline" };
  const issue = f.issues[0] ?? "Step into view";
  if (issue.startsWith("Step into view")) return { title: "Step into view", detail: "No body detected" };
  if (issue.includes("whole body")) return { title: "Step back 1 m", detail: "Head and ankles clipped" };
  if (issue.includes("feet are cut off")) return { title: "Step back 1 m", detail: "Ankles clipped" };
  if (issue.includes("head is cut off")) return { title: "Tilt camera up", detail: "Head clipped" };
  if (issue.includes("closer")) return { title: "Move closer", detail: "Body too small in frame" };
  if (issue.includes("side-on")) return { title: "Turn side-on", detail: "Facing the camera" };
  return { title: "Adjust camera", detail: issue.replace(/^Get /, "Need ").replace(/ in frame$/, "") };
}

/** Set inside a guided workout: fixed target, its own intro cue, skip instead of change movement. */
export interface GuidedSet {
  /** Shown in the session bar, e.g. "SET 2/6". */
  label: string;
  target: number;
  /** Spoken when the camera locks on, before the countdown. */
  intro: string;
  onSkip: () => void;
}

export default function Live({ exercise, settings, setNumberFor, onSettings, onExit, onDone }: {
  exercise?: ExerciseId;
  settings: Settings;
  setNumberFor: (id: ExerciseId) => number;
  onSettings: (p: Partial<Settings>) => void;
  onExit: () => void;
  onDone: (rec: SetRecord) => void;
}) {
  if (!exercise) return <Pick onExit={onExit} />;
  return <Session exercise={exercise} settings={settings} setNumber={setNumberFor(exercise)} onSettings={onSettings} onExit={onExit} onDone={onDone} />;
}

function Pick({ onExit }: { onExit: () => void }) {
  return (
    <div className="live-root" data-theme="dark">
      <SessionBar exercise="SELECT" setNumber={1} elapsedSec={0} live={false} onClose={onExit} muted={false} />
      <div className="live-pick">
        <div className="picker-head section-header">
          <span>Pick a movement</span>
          <span>Target · View</span>
        </div>
        {EXERCISE_ORDER.map((id) => {
          const c = EXERCISE_CARD[id];
          return <ExerciseSelectorCard key={id} name={c.name} jointLabel={c.joint} targetBadge={c.target} recommendedView={c.view} onSelect={() => (window.location.hash = `#/live/${id}`)} />;
        })}
      </div>
    </div>
  );
}

export function Session({ exercise, settings, setNumber, onSettings, onExit, onDone, guide }: {
  exercise: ExerciseId;
  guide?: GuidedSet;
  settings: Settings;
  setNumber: number;
  onSettings: (p: Partial<Settings>) => void;
  onExit: () => void;
  onDone: (rec: SetRecord) => void;
}) {
  const info = EXERCISES.find((e) => e.id === exercise)!;
  const card = EXERCISE_CARD[exercise];
  const th = thresholdsOf(exercise);
  const videoRef = useRef<HTMLVideoElement>(null);
  const voiceRef = useRef<VoiceCoach | null>(null);
  const trackerRef = useRef<Tracker | null>(null);
  const stageRef = useRef<Stage>("loading");
  const startRef = useRef(0);
  const tRef = useRef(0);
  const finished = useRef(false);
  const targetRef = useRef(guide?.target ?? 0);
  const countdownRef = useRef<number | null>(null);
  const lmRef = useRef<OverlayPoint[] | null>(null);
  const ovRef = useRef<OverlayState | null>(null);
  const fitRef = useRef<OverlayFit | null>(null);

  const [stage, setStage] = useState<Stage>("loading");
  const [loadingMsg, setLoadingMsg] = useState("Starting camera");
  const [error, setError] = useState("");
  const [framing, setFraming] = useState<FramingCheck>({ ok: false, issues: ["Step into view"] });
  const [ready, setReady] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [setupAngle, setSetupAngle] = useState<number | null>(null);
  const [tel, setTel] = useState<TelemetrySnapshot | null>(null);
  const [target, setTarget] = useState(guide?.target ?? 0);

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
      setNumber,
      summary: tr.exercise.summary(),
      miscounts: [],
      timeline: repTimeline(tr.exercise).map((r) => ({ ...r, startMs: r.startMs - startRef.current, endMs: r.endMs - startRef.current })),
    });
  }, [exercise, onDone, settings.view, setNumber]);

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
    const voice = (voiceRef.current = new VoiceCoach());
    voice.enabled = settings.voice;
    const setupTracker = new Tracker(exercise, null);
    const wide = window.matchMedia("(min-width: 900px)");
    let okSince: number | null = null;
    let lastUi = 0;
    let lastVideoTime = -1;

    const loop = () => {
      if (cancelled) return;
      raf = requestAnimationFrame(loop);
      if (!engine || video.readyState < 2 || video.videoWidth === 0) return;
      if (video.currentTime === lastVideoTime) return;
      lastVideoTime = video.currentTime;
      const now = performance.now();
      tRef.current = now;
      const aspect = video.videoWidth / video.videoHeight;
      fitRef.current = { videoW: video.videoWidth, videoH: video.videoHeight, mode: wide.matches ? "contain" : "cover", mirror: true };
      const frame = engine.process(video, now);
      lmRef.current = frame ? frame.norm.map(([x, y], i) => ({ x, y, visibility: frame.visibility[i] })) : null;
      const uiTick = now - lastUi > 80;
      if (uiTick) lastUi = now;

      if (stageRef.current === "setup") {
        const fr = setupTracker.frame(frame, aspect);
        const ex = setupTracker.exercise;
        let angle: number | null = null;
        let side: "left" | "right" | null = null;
        if (frame) {
          const score = (sd: "left" | "right") => Math.min(...ex.joints.map((n) => frame.visibility[SIDES[sd][n]]));
          side = score("left") >= score("right") ? "left" : "right";
          angle = ex.angleFor(frame.pose, side);
          if (Number.isNaN(angle)) angle = null;
        }
        if (fr.ok) okSince ??= now;
        else okSince = null;
        const isReady = okSince != null && now - okSince > SETUP_HOLD_MS;
        ovRef.current = { locked: isReady, angle, target: th.target, increasing: th.increasing, lever: leverFor(setupTracker, side), joints: jointsFor(setupTracker, side) };
        if (isReady && countdownRef.current == null) {
          countdownRef.current = now + COUNTDOWN_S * 1000;
          voice.say(guide ? `${guide.intro} Starting in 3.` : "Ready. Starting in 3.", { force: true });
        }
        if (!fr.ok && countdownRef.current != null && now < countdownRef.current - 500) countdownRef.current = null;
        if (countdownRef.current != null && now >= countdownRef.current) beginSet();
        if (uiTick) {
          setFraming(fr);
          setReady(isReady || countdownRef.current != null);
          setCountdown(countdownRef.current == null ? null : Math.max(1, Math.ceil((countdownRef.current - now) / 1000)));
          setSetupAngle(angle);
        }
      } else if (stageRef.current === "active" && trackerRef.current) {
        const tr = trackerRef.current;
        const s = tr.update(frame, now, aspect);
        const res = tr.lastResult!;
        const t = toTelemetry(exercise, setNumber, tr, s);
        ovRef.current = {
          angle: res.angle,
          target: th.target,
          increasing: th.increasing,
          fault: t.activeFault?.tone === "fault",
          lever: leverFor(tr, res.side),
          joints: jointsFor(tr, res.side),
        };
        if (uiTick) setTel(t);
        if (!finished.current && targetRef.current && tr.exercise.reps >= targetRef.current && res.phase !== "ASCENDING") {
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
        setLoadingMsg("Enable camera");
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 60 } },
          audio: false,
        });
        if (cancelled) return;
        video.srcObject = stream;
        setLoadingMsg("Loading pose model");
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
            ? "Camera blocked · Allow camera access for this site in browser settings, then retry."
            : e.name === "NotFoundError"
              ? "No camera found · Use Video Check with a filmed set instead."
              : `Couldn't start · ${e.message}`,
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

  const toggleMute = () => onSettings({ voice: !settings.voice });
  const copy = framingCopy(framing, ready, countdown);

  return (
    <div className="live-root" data-theme="dark">
      <div className="live-stage">
        <video ref={videoRef} playsInline muted className="live-media" />

        {stage === "active" ? (
          <LiveWorkoutHud
            telemetry={tel ?? undefined}
            landmarksRef={lmRef}
            overlayStateRef={ovRef}
            fitRef={fitRef}
            isMuted={!settings.voice}
            onToggleMute={toggleMute}
            onEndSet={finish}
            onClose={onExit}
            joint={card.jointShort}
          >
            {guide && (
              <div className="guide-chip micro" aria-live="polite">
                <span>{guide.label}</span>
                <span className="fp-secondary">TARGET {pad2(guide.target)}</span>
              </div>
            )}
          </LiveWorkoutHud>
        ) : (
          <div className="live-setup">
            <SkeletonOverlay landmarksRef={lmRef} stateRef={ovRef} fitRef={fitRef} scrim style={{ position: "absolute", inset: 0 }} label="Pose skeleton for framing" />
            <SessionBar exercise={card.name.toUpperCase()} setNumber={setNumber} elapsedSec={0} live={stage === "setup" && ready} muted={!settings.voice} onToggleMute={toggleMute} onClose={onExit} />
            {stage === "setup" && <FramingGuide locked={ready} view={settings.view} title={copy.title} detail={copy.detail} />}
            {stage === "loading" && (
              <div className="live-center">
                <div className="fp-spinner" aria-hidden="true" />
                <div className="label">{loadingMsg.toUpperCase()}</div>
                <div className="micro fp-secondary">33-point pose tracking runs locally. Nothing is recorded or uploaded.</div>
              </div>
            )}
            {stage === "error" && (
              <div className="live-center">
                <div className="fp-card">
                  <div className="fp-banner fp-banner-warn" role="alert">
                    <span className="fp-banner-cue label">CAMERA UNAVAILABLE</span>
                  </div>
                  <div className="data fp-secondary">{error}</div>
                  <ActionButton onClick={() => window.location.reload()}>Retry</ActionButton>
                  <ActionButton variant="secondary" href="#/upload">Upload Video</ActionButton>
                </div>
              </div>
            )}
            {stage === "setup" && (
              <div className="live-sheet">
                <div className="fp-glass fp-dock">
                  {guide && (
                    <div className="live-row micro">
                      <span>WORKOUT</span>
                      <span className="fp-primary">{guide.label} · {pad2(guide.target)} REPS</span>
                    </div>
                  )}
                  <RomGaugeBar label={card.jointShort} currentAngle={setupAngle} startAngle={th.start} targetAngle={th.target} increasing={th.increasing} />
                  <div className="live-row micro">
                    <span>VIEW</span>
                    <div className="fp-seg micro" role="group" aria-label="Camera view">
                      {(["side", "front"] as const).map((v) => (
                        <button key={v} type="button" aria-pressed={settings.view === v} onClick={() => onSettings({ view: v })}>
                          {v}
                        </button>
                      ))}
                    </div>
                  </div>
                  {!guide && <div className="live-row micro">
                    <label htmlFor="fp-target">TARGET REPS · ENDS SET</label>
                    <div className="fp-seg micro">
                      <select id="fp-target" value={target} onChange={(e) => setTarget(Number(e.target.value))} className="fp-select-native">
                        {TARGETS.map((t) => (
                          <option key={t} value={t}>
                            {t ? String(t).padStart(2, "0") : "OFF"}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>}
                  {info.view === "side" && settings.view === "front" && <div className="micro fp-warn">{card.name} tracks best side-on</div>}
                </div>
                <ActionButton fullWidth disabled={!ready} onClick={beginSet}>
                  {ready ? (countdown ? `Start Set · ${countdown}` : "Start Set") : "Waiting for full body"}
                </ActionButton>
                {guide ? (
                  <ActionButton variant="ghost" fullWidth onClick={guide.onSkip}>
                    Skip this set
                  </ActionButton>
                ) : (
                  <ActionButton variant="ghost" fullWidth href="#/live">
                    Change movement
                  </ActionButton>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
