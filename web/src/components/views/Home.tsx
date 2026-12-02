"use client";
/* Home, rebuilt from the design's Homepage: hero and picker, spec strip, footage rail, pipeline, thresholds, the two live screens, upload. */
import { useEffect, useRef, useState } from "react";
import { createSquatDemo, SAMPLE_FAULTS, SAMPLE_REPS, squatPose } from "@/lib/demo";
import type { OverlayPoint, OverlayState } from "@/lib/fpOverlay";
import { AUTO_CARD, EXERCISE_CARD, EXERCISE_ORDER, type ExerciseChoice, type TelemetrySnapshot } from "@/lib/telemetry";
import { ActionButton, ClipTile, ExerciseSelectorCard, IDLE_TELEMETRY, LiveWorkoutHud, SetSummary, UploadZone, VideoTimelineScrubber } from "../fp";

const CLIPS = [
  { src: "/footage/lunge-walking.mp4", poster: "/footage/lunge-walking-poster.jpg", width: 540, height: 960, title: "Lunge · walking", meta: "30 FPS · 00:12" },
  { src: "/footage/shoulder-press-seated.mp4", poster: "/footage/shoulder-press-seated-poster.jpg", width: 540, height: 960, title: "Shoulder press · seated", meta: "25 FPS · 00:20" },
  { src: "/footage/rom-shoulder-mobility.mp4", poster: "/footage/rom-shoulder-mobility-poster.jpg", width: 540, height: 960, title: "ROM · shoulder mobility", meta: "25 FPS · 00:22" },
  { src: "/footage/rom-forward-fold.mp4", poster: "/footage/rom-forward-fold-poster.jpg", width: 960, height: 540, title: "ROM · forward fold", meta: "25 FPS · 00:06 · 960×540" },
];

const DEMO_LABELS = { TORSO_LEAN: { title: "Torso lean > 45°", cue: "Brace core and keep chest proud out of the hole" } };

export default function Home() {
  const [pick, setPick] = useState<ExerciseChoice>("auto");
  const [scrub, setScrub] = useState(22);
  return (
    <main>
      <section className="fp-wrap home-hero" aria-labelledby="hero-title">
        <div>
          <div className="home-eyebrow section-header">
            <span className="fp-dot fp-dot-lg fp-dot-valid" aria-hidden="true" />
            Squat · Push-up · Curl · Shoulder press · Lunge
          </div>
          <h1 id="hero-title" className="display">
            Real-time joint tracking. <span>Zero cloud video.</span>
          </h1>
          <p className="home-sub lead fp-sans">Count valid reps, catch form breakdown, and audit ROM set by set.</p>
          <div className="home-ctas">
            <ActionButton href={`#/live/${pick}`}>Start Set</ActionButton>
            <ActionButton variant="secondary" href="#/upload">
              Upload Video
            </ActionButton>
          </div>
        </div>
        <div>
          <div className="picker-head section-header">
            <span>Pick a movement</span>
            <span>Target · View</span>
          </div>
          <div className="picker">
            <ExerciseSelectorCard name={AUTO_CARD.name} jointLabel={AUTO_CARD.joint} targetBadge={AUTO_CARD.target} recommendedView={AUTO_CARD.view} selected={pick === "auto"} onSelect={() => setPick("auto")} />
            {EXERCISE_ORDER.map((id) => {
              const c = EXERCISE_CARD[id];
              return (
                <ExerciseSelectorCard key={id} name={c.name} jointLabel={c.joint} targetBadge={c.target} recommendedView={c.view} selected={pick === id} onSelect={() => setPick(id)} />
              );
            })}
          </div>
        </div>
      </section>

      <div className="fp-wrap">
        <div className="home-spec" aria-label="Engine specification">
          <div><b className="metric">33</b><span className="micro">pose landmarks per frame, image + 3D world</span></div>
          <div><b className="metric">8 fr</b><span className="micro">fault debounce, about 250 ms at 30 FPS</span></div>
          <div><b className="metric">≤ 95°</b><span className="micro">squat knee angle for a valid rep</span></div>
          <div><b className="metric">1.2 Hz</b><span className="micro">One-Euro min cutoff, β 0.04</span></div>
        </div>
      </div>

      <section className="fp-wrap" aria-labelledby="rail-title">
        <div className="rail-head section-header">
          <span id="rail-title">Field footage · 4 clips</span>
          <span>Tracked with the v1.0 OpenCV overlay</span>
        </div>
        <div className="rail">
          {CLIPS.map((c) => (
            <ClipTile key={c.title} {...c} style={{ flex: `${c.width / c.height} 1 0` }} />
          ))}
        </div>
      </section>

      <section className="fp-wrap home-section" aria-labelledby="pipe-title">
        <div className="section-head">
          <div>
            <div className="section-header fp-secondary">Per camera frame</div>
            <h2 id="pipe-title" className="headline">How a set is read</h2>
          </div>
          <p className="body fp-sans">Every stage runs in the browser on the camera frame. Nothing is recorded or uploaded.</p>
        </div>
        <ol className="pipe">
          {[
            ["Pose", "33 image + 33 world landmarks, MediaPipe BlazePose"],
            ["Smooth", "One-Euro filter per coordinate: still joints settle, fast ones keep up"],
            ["Angles", "Interior angle at the vertex joint, from 3D world points"],
            ["Rep FSM", "READY → LOWERING → BOTTOM → DRIVING, with 15° hysteresis"],
            ["Faults", "Flagged only after 8 consecutive frames over the limit"],
            ["Review", "ROM, tempo, time under tension, form score per set"],
          ].map(([t, d], i) => (
            <li key={t}>
              <div className="n micro">{String(i + 1).padStart(2, "0")}</div>
              <div className="t label">{t}</div>
              <div className="d data">{d}</div>
            </li>
          ))}
        </ol>
      </section>

      <section className="fp-wrap home-section" aria-labelledby="thr-title">
        <div className="section-head">
          <div>
            <div className="section-header fp-secondary">Exercise scope · MVP v1.0</div>
            <h2 id="thr-title" className="headline">Thresholds</h2>
          </div>
          <p className="body fp-sans">A rep counts when the tracked angle reaches the valid zone. Turn back inside the partial zone and it is logged as partial.</p>
        </div>
        <div style={{ overflowX: "auto" }}>
          <table className="thr data">
            <thead>
              <tr>
                <th className="section-header">Exercise</th>
                <th className="section-header">Tracked angle</th>
                <th className="section-header">Valid</th>
                <th className="section-header">Partial</th>
                <th className="section-header">Fault codes</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Squat", "Knee · hip–knee–ankle", "≤ 95°", "95–125°", ["SHALLOW_DEPTH", "FORWARD_LEAN", "KNEE_VALGUS"]],
                ["Push-up", "Elbow · shoulder–elbow–wrist", "≤ 90°", "90–120°", ["SHALLOW_DEPTH", "HIP_SAG", "HIP_PIKE"]],
                ["Bicep curl", "Elbow · shoulder–elbow–wrist", "≤ 45°", "45–80°", ["INCOMPLETE_CONTRACTION", "ELBOW_DRIFT", "BODY_SWING"]],
                ["Shoulder press", "Elbow · rises from rack < 118°", "≥ 150°", "140–150°", ["INCOMPLETE_LOCKOUT", "LUMBAR_HYPEREXTENSION"]],
                ["Lunge", "Front knee · hip–knee–ankle", "≤ 115°", "115–130°", ["SHALLOW_DEPTH", "TORSO_LEAN", "KNEE_VALGUS"]],
              ].map(([ex, joint, v, p, codes]) => (
                <tr key={ex as string}>
                  <td className="ex">{ex}</td>
                  <td>{joint}</td>
                  <td className="v">{v}</td>
                  <td className="p">{p}</td>
                  <td>
                    <div className="codes micro">
                      {(codes as string[]).map((c) => (
                        <span key={c} className="fp-badge fp-badge-fill">{c}</span>
                      ))}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section className="fp-wrap home-section" aria-labelledby="screens-title">
        <div className="section-head">
          <div>
            <div className="section-header fp-secondary">Live · Set Review</div>
            <h2 id="screens-title" className="headline">Color means the body moved</h2>
          </div>
          <p className="body fp-sans">The interface stays obsidian and alabaster. A color appears only when a joint reaches target, a rep falls short, or a fault holds.</p>
        </div>
        <div className="screens">
          <div className="legend">
            {[
              ["var(--text-primary)", "Tracking", "Lever and ROM bar while the joint moves toward target"],
              ["var(--state-valid)", "Target", "Angle reached: knee ≤ 95° on a squat"],
              ["var(--state-warn)", "Partial", "Rep turned back between 96° and 125°"],
              ["var(--state-fault)", "Fault", "Held for 8 frames: torso over the limit, knee cave"],
            ].map(([c, b, s]) => (
              <div key={b} className="legend-row">
                <span className="sw" style={{ background: c }} />
                <div>
                  <b className="label">{b}</b>
                  <span className="data">{s}</span>
                </div>
              </div>
            ))}
          </div>
          <div>
            <div className="phone">
              <LiveHudDemo />
            </div>
            <div className="phone-cap micro"><span>Live HUD</span><span>Squat · Set 3 · demo</span></div>
          </div>
          <div>
            <div className="phone scroll" tabIndex={0} aria-label="Set Review screen">
              <SetSummary exercise="squat" setNumber={3} durationSec={72} formScore={75} reps={SAMPLE_REPS} faultLabels={DEMO_LABELS} onNextSet={() => (window.location.hash = "#/live/squat")} />
            </div>
            <div className="phone-cap micro"><span>Set Review</span><span>12 reps · 01:12</span></div>
          </div>
        </div>
      </section>

      <section className="fp-wrap home-section" aria-labelledby="upload-title">
        <div className="home-upload">
          <div>
            <div className="section-header fp-secondary">Video check</div>
            <h2 id="upload-title" className="headline" style={{ margin: "var(--space-3) 0 0", fontWeight: 400 }}>Audit a set you already filmed</h2>
            <p className="body fp-sans fp-secondary" style={{ margin: "var(--space-5) 0 0", maxWidth: "52ch" }}>
              Same engine, same thresholds, frame by frame. Every rep and fault lands on the timeline; click a coral dot to jump to it.
            </p>
          </div>
          <div className="upload-side">
            <UploadZone id="home-upload" onFile={(f) => {
              (window as unknown as { __fpPendingFile?: File }).__fpPendingFile = f;
              window.location.hash = "#/upload";
            }} />
            <VideoTimelineScrubber durationSec={72} currentSec={scrub} reps={SAMPLE_REPS} faults={SAMPLE_FAULTS} onSeek={setScrub} />
          </div>
        </div>
      </section>
    </main>
  );
}

/** Drives the live HUD from the synthetic squat. Previews only. */
function LiveHudDemo() {
  const rootRef = useRef<HTMLDivElement>(null);
  const lmRef = useRef<OverlayPoint[] | null>(null);
  const stRef = useRef<OverlayState | null>({ lever: [23, 25, 27], target: 95 });
  const [tel, setTel] = useState<TelemetrySnapshot>({ ...IDLE_TELEMETRY, setNumber: 3 });
  const [muted, setMuted] = useState(false);
  useEffect(() => {
    const el = rootRef.current;
    const aspect = () => (el ? el.clientWidth / Math.max(1, el.clientHeight) : 9 / 16);
    const sim = createSquatDemo(3);
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
      lmRef.current = squatPose(92, 0.36, aspect()).image;
      stRef.current = { lever: [23, 25, 27], target: 95, angle: 92 };
      setTel({ ...IDLE_TELEMETRY, setNumber: 3, elapsedSec: 41, validReps: 6, partialReps: 1, phase: "BOTTOM", primaryAngle: 92, torsoAngle: 41, tempoSec: 1.4 });
      return;
    }
    let raf = 0, n = 0;
    const loop = (ts: number) => {
      sim.setAspect(aspect());
      const fr = sim.frame(ts);
      lmRef.current = fr.landmarks;
      stRef.current = { lever: [23, 25, 27], target: 95, angle: fr.telemetry.primaryAngle, fault: !!fr.telemetry.activeFault };
      if (n++ % 3 === 0) setTel(fr.telemetry);
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);
  return (
    <div ref={rootRef} style={{ height: "100%", width: "100%" }}>
      <LiveWorkoutHud telemetry={tel} landmarksRef={lmRef} overlayStateRef={stRef} isMuted={muted} onToggleMute={() => setMuted(!muted)} fps={60} onEndSet={() => (window.location.hash = "#/live/squat")} />
    </div>
  );
}
