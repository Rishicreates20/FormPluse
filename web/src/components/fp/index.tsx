"use client";
/*
 * FormPulse design system components, ported from the design bundle
 * (FormPulse.zip, components/bundle.js) to typed React. Styles live in
 * src/styles/fp-components.css; tokens in src/styles/fp-tokens.css.
 */
import { useEffect, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from "react";
import { drawOverlay, fitPoints, readOverlayTokens, type OverlayPoint, type OverlayState, type OverlayTokens } from "@/lib/fpOverlay";
import { FAULT_LABELS, formatTime, pad2, type FaultMark, type RepRecord, type TelemetrySnapshot } from "@/lib/telemetry";

const cx = (...xs: (string | false | null | undefined)[]) => xs.filter(Boolean).join(" ");
const SEP = "·";

/* ================= Icons and brand mark ================= */

type IconNode = [string, Record<string, string | number>];
const ICONS: Record<string, IconNode[]> = {
  Camera: [["path", { d: "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" }], ["circle", { cx: 12, cy: 13, r: 3 }]],
  Volume2: [["path", { d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" }], ["path", { d: "M16 9a5 5 0 0 1 0 6" }], ["path", { d: "M19.364 18.364a9 9 0 0 0 0-12.728" }]],
  VolumeX: [["path", { d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" }], ["line", { x1: 22, x2: 16, y1: 9, y2: 15 }], ["line", { x1: 16, x2: 22, y1: 9, y2: 15 }]],
  Upload: [["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }], ["polyline", { points: "17 8 12 3 7 8" }], ["line", { x1: 12, x2: 12, y1: 3, y2: 15 }]],
  SlidersHorizontal: [["line", { x1: 21, x2: 14, y1: 4, y2: 4 }], ["line", { x1: 10, x2: 3, y1: 4, y2: 4 }], ["line", { x1: 21, x2: 12, y1: 12, y2: 12 }], ["line", { x1: 8, x2: 3, y1: 12, y2: 12 }], ["line", { x1: 21, x2: 16, y1: 20, y2: 20 }], ["line", { x1: 12, x2: 3, y1: 20, y2: 20 }], ["line", { x1: 14, x2: 14, y1: 2, y2: 6 }], ["line", { x1: 8, x2: 8, y1: 10, y2: 14 }], ["line", { x1: 16, x2: 16, y1: 18, y2: 22 }]],
  RotateCcw: [["path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }], ["path", { d: "M3 3v5h5" }]],
  Check: [["path", { d: "M20 6 9 17l-5-5" }]],
  AlertTriangle: [["path", { d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" }], ["path", { d: "M12 9v4" }], ["path", { d: "M12 17h.01" }]],
  X: [["path", { d: "M18 6 6 18" }], ["path", { d: "m6 6 12 12" }]],
};
export type IconName = keyof typeof ICONS;

export function Icon({ name, size, label, className }: { name: IconName; size?: number; label?: string; className?: string }) {
  const nodes = ICONS[name] ?? [];
  return (
    <svg
      className={cx("fp-icon", className)}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      width={size}
      height={size}
      style={size ? { width: size, height: size } : undefined}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    >
      {nodes.map(([tag, attrs], i) => {
        const Tag = tag as "path";
        return <Tag key={i} {...(attrs as object)} />;
      })}
    </svg>
  );
}

export function BrandMark({ size = 24, label = "FormPulse", className }: { size?: number; label?: string; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" role="img" aria-label={label} className={className}>
      <rect width={24} height={24} rx={6} fill="#111316" stroke="rgba(255,255,255,0.14)" />
      <path d="M7 6V16H17" stroke="#F4F4F2" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={7} cy={16} r={2.5} fill="#10B981" />
    </svg>
  );
}

export function Wordmark({ href = "#/", label = "FormPulse home" }: { href?: string; label?: string }) {
  return (
    <a className="fp-root fp-brand" href={href}>
      <BrandMark size={24} label={label} />
      <span className="fp-wordmark live-angle">FormPulse</span>
    </a>
  );
}

/* ================= The 8 primitives ================= */

type BtnProps = {
  variant?: "primary" | "secondary" | "ghost";
  size?: "sm" | "compact";
  fullWidth?: boolean;
  icon?: IconName;
  iconOnly?: boolean;
  label?: string;
  className?: string;
  children?: ReactNode;
  href?: string;
  onClick?: () => void;
  disabled?: boolean;
  type?: "button" | "submit";
  "aria-pressed"?: boolean | "true" | "false";
  "aria-label"?: string;
};

export function ActionButton({ variant = "primary", size, fullWidth, icon, iconOnly, label, className, children, href, type, ...rest }: BtnProps) {
  const cls = cx(
    "fp-btn",
    "fp-btn-" + variant,
    size === "sm" && "fp-btn-sm",
    size === "compact" && "fp-btn-compact micro",
    iconOnly && "fp-btn-icon",
    fullWidth && "fp-btn-full",
    size === "compact" ? null : "cta",
    className,
  );
  const a11y = iconOnly ? { "aria-label": label, title: label } : {};
  const inner = (
    <>
      {icon ? <Icon name={icon} /> : null}
      {iconOnly ? null : children}
    </>
  );
  if (href) {
    return (
      <a className={cls} href={href} {...a11y} aria-label={rest["aria-label"] ?? a11y["aria-label"]} onClick={rest.onClick}>
        {inner}
      </a>
    );
  }
  return (
    <button type={type ?? "button"} className={cls} {...a11y} {...rest}>
      {inner}
    </button>
  );
}

export function StatusPill({ label, monoValue, dotColor = "valid", className }: { label: string; monoValue?: ReactNode; dotColor?: "valid" | "warn" | "fault" | "neutral"; className?: string }) {
  return (
    <span className={cx("fp-root fp-pill micro-pill", className)}>
      <span className={cx("fp-dot", dotColor !== "neutral" && "fp-dot-" + dotColor)} aria-hidden="true" />
      <span>{label}</span>
      {monoValue != null ? (
        <>
          <span aria-hidden="true">{SEP}</span>
          <span className="fp-pill-value">{monoValue}</span>
        </>
      ) : null}
    </span>
  );
}

const TONE: Record<string, string> = { valid: "fp-valid", warn: "fp-warn", fault: "fp-fault", muted: "fp-secondary", primary: "fp-primary" };

export function MetricTile({ label, value, sublabel, size, tone, surface, align, className }: {
  label: ReactNode;
  value: ReactNode;
  sublabel?: ReactNode;
  size?: "hero" | "sm";
  tone?: "valid" | "warn" | "fault" | "muted";
  surface?: "glass" | "solid";
  align?: "left" | "right";
  className?: string;
}) {
  return (
    <div className={cx("fp-root fp-tile", surface === "solid" ? "fp-card" : "fp-glass", align === "right" && "fp-tile-right", className)}>
      <div className="fp-tile-label section-header">{label}</div>
      <div className={cx("fp-tile-value", size === "hero" ? "rep-hero" : "metric", tone && TONE[tone])}>{value}</div>
      {sublabel != null ? <div className="fp-tile-sub micro">{sublabel}</div> : null}
    </div>
  );
}

export function RomGaugeBar({ label = "KNEE", currentAngle, startAngle = 170, targetAngle = 95, increasing, className }: {
  label?: string;
  currentAngle: number | null;
  startAngle?: number;
  targetAngle?: number;
  increasing?: boolean;
  className?: string;
}) {
  const inc = increasing ?? targetAngle > startAngle;
  const angle = currentAngle ?? startAngle;
  const span = Math.abs(startAngle - targetAngle) * 1.25;
  const prog = (a: number) => Math.min(100, Math.max(0, ((inc ? a - startAngle : startAngle - a) / span) * 100));
  const pct = prog(angle), marker = prog(targetAngle);
  const reached = currentAngle != null && (inc ? angle >= targetAngle : angle <= targetAngle);
  return (
    <div className={cx("fp-root fp-rom", className)}>
      <div className="fp-rom-head data">
        <span>
          {label} <strong className="live-angle">{currentAngle == null ? "--" : Math.round(angle) + "°"}</strong>
        </span>
        <span className={reached ? "fp-valid" : undefined}>{"TARGET " + (inc ? "≥ " : "≤ ") + targetAngle + "°"}</span>
      </div>
      <div className="fp-rom-track" role="progressbar" aria-label={`${label} range of motion`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(pct)}>
        <div className={cx("fp-rom-fill", reached && "is-target")} style={{ width: pct + "%" }} />
        <div className="fp-rom-marker" style={{ left: marker + "%" }} aria-hidden="true" />
      </div>
    </div>
  );
}

export function FaultBanner({ cue, detail, tone, visible = true, className }: { cue?: string | null; detail?: string | null; tone?: "warn" | "fault"; visible?: boolean; className?: string }) {
  if (!visible || !cue) return null;
  return (
    <div className={cx("fp-root fp-banner", tone === "warn" && "fp-banner-warn", className)} role="alert">
      <div className="fp-banner-lead">
        <Icon name="AlertTriangle" />
        <span className="fp-banner-cue label">{cue}</span>
      </div>
      {detail ? <span className="fp-banner-detail data">{detail}</span> : null}
    </div>
  );
}

export function RepDepthStrip({ reps, targetAngle = 95, startAngle = 170, increasing = false, title = "REP-BY-REP DEPTH", className }: {
  reps: RepRecord[];
  targetAngle?: number;
  startAngle?: number;
  increasing?: boolean;
  title?: string;
  className?: string;
}) {
  // Bar height is depth: the target sits at 85% of the well.
  const span = Math.max(1, Math.abs(startAngle - targetAngle) / 0.85);
  return (
    <div className={cx("fp-root fp-card fp-strip", className)}>
      <div className="fp-strip-head micro">
        <span>{title}</span>
        <span>{"TARGET " + (increasing ? "≥ " : "≤ ") + targetAngle + "°"}</span>
      </div>
      {reps.length === 0 ? (
        <div className="fp-strip-empty micro fp-secondary">No reps counted</div>
      ) : (
        <div className="fp-strip-bars" role="list">
          {reps.map((r) => {
            const travel = increasing ? r.minAngle - startAngle : startAngle - r.minAngle;
            const pct = Math.min(100, Math.max(25, (travel / span) * 100));
            const state = !r.isValid ? "partial" : r.faults.length ? "fault" : "clean";
            return (
              <div key={r.repNumber} className="fp-strip-rep" role="listitem" aria-label={`Rep ${r.repNumber}, ${r.minAngle} degrees, ${state}`}>
                <span className="fp-strip-angle tick">{r.minAngle}°</span>
                <div className="fp-strip-well">
                  <div className={cx("fp-strip-bar", state === "partial" && "is-partial", state === "fault" && "is-fault")} style={{ height: pct + "%" }} />
                </div>
                <span className="fp-strip-index micro">{r.repNumber}</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function ExerciseSelectorCard({ name, jointLabel, targetBadge, recommendedView, selected, onSelect, className }: {
  name: string;
  jointLabel: string;
  targetBadge: string;
  recommendedView: string;
  selected?: boolean;
  onSelect?: () => void;
  className?: string;
}) {
  return (
    <button type="button" className={cx("fp-root fp-select", className)} aria-pressed={selected ? "true" : "false"} onClick={onSelect}>
      <div style={{ minWidth: 0 }}>
        <div className="fp-select-name selector-name">{name}</div>
        <div className="fp-select-joint data fp-sans">{jointLabel}</div>
      </div>
      <div className="fp-select-badges micro">
        <span className="fp-badge fp-badge-fill">{targetBadge}</span>
        <span className="fp-badge">{recommendedView}</span>
      </div>
    </button>
  );
}

export function VideoTimelineScrubber({ durationSec, currentSec, reps, faults, onSeek, className }: {
  durationSec: number;
  currentSec: number;
  reps: RepRecord[];
  faults: FaultMark[];
  onSeek?: (s: number) => void;
  className?: string;
}) {
  const dur = Math.max(0.001, durationSec || 0);
  const cur = Math.min(dur, Math.max(0, currentSec || 0));
  const trackRef = useRef<HTMLDivElement>(null);
  const seek = (s: number) => onSeek?.(Math.min(dur, Math.max(0, s)));
  const pct = (s: number) => Math.min(100, Math.max(0, (s / dur) * 100)) + "%";
  // Partial-type codes show as amber rep blocks; coral dots are form faults only.
  const faultDots = faults.filter((f) => f.code !== "PARTIAL" && FAULT_LABELS[f.code]?.tone !== "warn");
  return (
    <div className={cx("fp-root fp-card fp-scrub", className)}>
      <div className="fp-scrub-head micro">
        <span>{formatTime(cur) + " / " + formatTime(dur)}</span>
        <span>{`${reps.length} REPS ${SEP} ${faultDots.length} FAULTS`}</span>
      </div>
      <div
        ref={trackRef}
        className="fp-scrub-track"
        role="slider"
        tabIndex={0}
        aria-label="Playback position"
        aria-valuemin={0}
        aria-valuemax={Math.round(dur)}
        aria-valuenow={Math.round(cur)}
        aria-valuetext={formatTime(cur)}
        onPointerDown={(e) => {
          const el = trackRef.current;
          if (!el) return;
          const r = el.getBoundingClientRect();
          seek(((e.clientX - r.left) / r.width) * dur);
        }}
        onKeyDown={(e) => {
          const step = ({ ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 } as Record<string, number>)[e.key];
          if (step) {
            e.preventDefault();
            seek(cur + step);
          } else if (e.key === "Home") {
            e.preventDefault();
            seek(0);
          } else if (e.key === "End") {
            e.preventDefault();
            seek(dur);
          }
        }}
      >
        {reps.map((r) => {
          const end = r.timestampSec, begin = Math.max(0, end - (r.tempoSec || 1));
          const st = !r.isValid ? "is-partial" : r.faults.length ? "is-fault" : null;
          return <div key={r.repNumber} className={cx("fp-scrub-rep", st)} style={{ left: pct(begin), width: `calc(${pct(end - begin)} - 2px)` }} />;
        })}
        <div className="fp-scrub-head-pos" style={{ left: pct(cur) }} />
      </div>
      <div className="fp-scrub-dots">
        {faultDots.map((f, i) => (
          <button
            key={i}
            type="button"
            className="fp-scrub-dot"
            style={{ left: pct(f.timestampSec) }}
            aria-label={`Jump to ${f.label ?? f.code} at ${formatTime(f.timestampSec)}`}
            title={`${f.label ?? f.code} ${SEP} ${formatTime(f.timestampSec)}`}
            onClick={() => seek(Math.max(0, f.timestampSec - 0.8))}
          />
        ))}
      </div>
      <div className="fp-scrub-legend micro">
        <span><span className="fp-dot fp-dot-valid" />Clean</span>
        <span><span className="fp-dot fp-dot-warn" />Partial</span>
        <span><span className="fp-dot" style={{ background: "var(--state-fault)" }} />Faulted</span>
      </div>
    </div>
  );
}

/* ================= Composed parts ================= */

export function FramingGuide({ locked, view = "side", title, detail, message = true, className, style }: {
  locked?: boolean;
  view?: "side" | "front";
  title?: string;
  detail?: string;
  message?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const ln = (x1: number, y1: number, x2: number, y2: number, k: string) => (
    <line key={k} className="fp-guide-line" x1={x1} y1={y1} x2={x2} y2={y2} vectorEffect="non-scaling-stroke" />
  );
  const c = 9;
  const lines = [
    ln(18, 8, 18 + c, 8, "a"), ln(18, 8, 18, 8 + c, "b"), ln(82, 8, 82 - c, 8, "c"), ln(82, 8, 82, 8 + c, "d"),
    ln(18, 92, 18 + c, 92, "e"), ln(18, 92, 18, 92 - c, "f"), ln(82, 92, 82 - c, 92, "g"), ln(82, 92, 82, 92 - c, "h"),
    ln(44, 12, 56, 12, "head"), ln(50, 10.5, 50, 13.5, "head2"),
    ln(30, 86, 70, 86, "floor"), ln(30, 84.5, 30, 87.5, "f1"), ln(70, 84.5, 70, 87.5, "f2"),
  ];
  if (view === "front") lines.push(ln(50, 16, 50, 82, "axis"));
  return (
    <div className={cx("fp-root fp-guide", locked && "is-locked", className)} data-theme="dark" style={style}>
      <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {lines}
      </svg>
      {message ? (
        <div className="fp-glass fp-guide-msg data" role="status">
          <span className={cx("fp-dot fp-dot-lg", locked ? "fp-dot-valid" : "fp-dot-warn")} aria-hidden="true" />
          <strong>{title ?? (locked ? "Ready" : "Step back 1 m")}</strong>
          <span className="fp-guide-sep" aria-hidden="true">—</span>
          <span className="fp-secondary">{detail ?? (locked ? "Stand tall to lock baseline" : "Ankles clipped")}</span>
        </div>
      ) : null}
    </div>
  );
}

export function SessionBar({ exercise = "SQUAT", setNumber = 1, elapsedSec = 0, fps = 60, muted, onToggleMute, onClose, closeLabel = "Close session", live = true, className }: {
  exercise?: string;
  setNumber?: number;
  elapsedSec?: number;
  fps?: number;
  muted?: boolean;
  onToggleMute?: () => void;
  onClose?: () => void;
  closeLabel?: string;
  live?: boolean;
  className?: string;
}) {
  return (
    <header className={cx("fp-root fp-sessionbar", className)} data-theme="dark">
      <ActionButton variant="ghost" iconOnly icon="X" label={closeLabel} onClick={onClose} />
      <div className="fp-sessionbar-title live-angle">
        <span className={cx("fp-dot fp-dot-lg", live ? "fp-dot-valid" : "fp-dot-warn")} aria-hidden="true" />
        <span>{exercise}</span>
        <span className="fp-sep" aria-hidden="true">{SEP}</span>
        <span className="fp-secondary">SET {setNumber}</span>
        <span className="fp-sep" aria-hidden="true">{SEP}</span>
        <span className="fp-secondary">{formatTime(elapsedSec)}</span>
      </div>
      <div className="fp-sessionbar-tools">
        <StatusPill label="ON-DEVICE" monoValue={`${fps} FPS`} />
        <ActionButton variant="ghost" size="compact" icon={muted ? "VolumeX" : "Volume2"} aria-pressed={muted ? "false" : "true"} aria-label="Voice cues" onClick={onToggleMute}>
          {muted ? "MUTED" : "TTS"}
        </ActionButton>
      </div>
    </header>
  );
}

export interface OverlayFit {
  videoW: number;
  videoH: number;
  mode: "cover" | "contain";
  mirror?: boolean;
}

/**
 * Canvas over the camera or review video. Live use passes refs that are read on
 * every animation frame; static use passes `landmarks` and `state`.
 */
export function SkeletonOverlay({ landmarksRef, stateRef, fitRef, landmarks, state, fit, scrim, label, className, style }: {
  landmarksRef?: RefObject<OverlayPoint[] | null>;
  stateRef?: RefObject<OverlayState | null>;
  fitRef?: RefObject<OverlayFit | null>;
  landmarks?: OverlayPoint[] | null;
  state?: OverlayState;
  fit?: OverlayFit | null;
  scrim?: boolean;
  label?: string;
  className?: string;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const props = useRef({ landmarks, state, fit, scrim });
  props.current = { landmarks, state, fit, scrim };
  const paintRef = useRef<(() => void) | null>(null);
  const live = !!landmarksRef;

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    let raf = 0, n = 0;
    let tokens: OverlayTokens | null = null;
    const paint = () => {
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      const w = canvas.clientWidth, h = canvas.clientHeight, dpr = window.devicePixelRatio || 1;
      if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
        canvas.width = Math.round(w * dpr);
        canvas.height = Math.round(h * dpr);
      }
      if (!tokens || n++ % 30 === 0) tokens = readOverlayTokens(canvas);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const p = props.current;
      let pts = landmarksRef ? landmarksRef.current : p.landmarks;
      const st = (stateRef ? stateRef.current : p.state) ?? {};
      const f = fitRef ? fitRef.current : p.fit;
      if (pts && f) pts = fitPoints(pts, { w: f.videoW, h: f.videoH }, { w, h }, f.mode, !!f.mirror);
      drawOverlay(ctx, w, h, pts, st, tokens, !!p.scrim);
    };
    paintRef.current = paint;
    const loop = () => {
      paint();
      raf = requestAnimationFrame(loop);
    };
    if (live) raf = requestAnimationFrame(loop);
    else paint();
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => paint()) : null;
    ro?.observe(canvas);
    document.fonts?.ready.then(() => {
      tokens = null;
      paint();
    });
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live]);

  useEffect(() => {
    if (!live) paintRef.current?.();
  });

  return <canvas ref={ref} className={cx("fp-overlay", className)} role="img" aria-label={label ?? "Pose skeleton with tracked joint angle"} style={style} />;
}

function groupFaults(reps: RepRecord[]) {
  const order: string[] = [];
  const groups: Record<string, number[]> = {};
  for (const r of reps) {
    for (const f of r.faults) {
      if (!groups[f]) {
        groups[f] = [];
        order.push(f);
      }
      groups[f].push(r.repNumber);
    }
  }
  return order.map((code) => ({ code, reps: groups[code] }));
}

export type FaultLabelMap = Record<string, { title: string; cue: string; tone?: "warn" | "fault" }>;

export function FormDiagnostics({ reps, labels, title = "FORM DIAGNOSTICS", className }: { reps: RepRecord[]; labels?: FaultLabelMap; title?: string; className?: string }) {
  const all: FaultLabelMap = { ...FAULT_LABELS, ...(labels ?? {}) };
  const groups = groupFaults(reps);
  return (
    <section className={cx("fp-root fp-diag", className)}>
      <div className="fp-diag-head section-header">{title}</div>
      {groups.length === 0 ? (
        <div className="fp-clean data">
          <Icon name="Check" />
          {reps.length ? "Clean set — zero biomechanical faults flagged." : "No reps counted — check the exercise and framing."}
        </div>
      ) : (
        groups.map((g) => {
          const meta = all[g.code] ?? { title: g.code, cue: "" };
          return (
            <div key={g.code} className="fp-card fp-diag-row">
              <div style={{ minWidth: 0 }}>
                <div className="fp-diag-title label">{meta.title}</div>
                {meta.cue ? <div className="fp-diag-cue body fp-sans">{meta.cue}</div> : null}
              </div>
              <span className={cx("fp-badge micro", meta.tone === "warn" ? "fp-badge-warn" : "fp-badge-fault")}>
                {(g.reps.length === 1 ? "Rep " : "Reps ") + g.reps.join(", ")}
              </span>
            </div>
          );
        })
      )}
    </section>
  );
}

export function UploadZone({ id = "fp-upload-input", accept = "video/mp4,video/webm,video/quicktime", onFile, children, className }: {
  id?: string;
  accept?: string;
  onFile?: (f: File) => void;
  children?: ReactNode;
  className?: string;
}) {
  const [over, setOver] = useState(false);
  const [file, setFile] = useState<File | null>(null);
  const take = (list: FileList | null | undefined) => {
    const f = list?.[0];
    if (!f) return;
    setFile(f);
    onFile?.(f);
  };
  return (
    <label
      className={cx("fp-root fp-upload", over && "is-over", className)}
      onDragOver={(e) => {
        e.preventDefault();
        setOver(true);
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setOver(false);
        take(e.dataTransfer?.files);
      }}
    >
      <input
        id={id}
        type="file"
        accept={accept}
        aria-label="Workout video"
        onChange={(e) => {
          take(e.target.files);
          e.target.value = "";
        }}
      />
      <span className="fp-secondary">
        <Icon name="Upload" />
      </span>
      <span className="label">{children ?? `Drop MP4 or WebM ${SEP} Max 10 min ${SEP} Single athlete`}</span>
      {file ? (
        <span className="micro fp-upload-file">{`${file.name} ${SEP} ${(file.size / 1048576).toFixed(1)} MB`}</span>
      ) : (
        <span className="fp-btn fp-btn-secondary fp-btn-sm cta" aria-hidden="true">
          Choose file
        </span>
      )}
    </label>
  );
}

export interface NavLink {
  label: string;
  href: string;
}

export function AppBar({ active, links, fps = 60, onStart, ctaLabel = "Start Set", ctaHref, extra, className }: {
  active?: string;
  links: NavLink[];
  fps?: number;
  onStart?: () => void;
  ctaLabel?: string;
  ctaHref?: string;
  extra?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cx("fp-root fp-appbar", className)}>
      <div className="fp-appbar-lead">
        <Wordmark />
        <nav className="fp-nav micro" aria-label="Primary">
          {links.map((l) => (
            <a key={l.label} href={l.href} aria-current={l.label === active ? "page" : undefined}>
              {l.label}
            </a>
          ))}
        </nav>
      </div>
      <div className="fp-appbar-tools">
        <StatusPill label="ON-DEVICE" monoValue={`${fps} FPS`} className="fp-appbar-pill" />
        {extra}
        <ActionButton size="sm" onClick={onStart} href={ctaHref}>
          {ctaLabel}
        </ActionButton>
      </div>
    </header>
  );
}

export function ClipTile({ src, poster, title, meta, width, height, autoPlay = true, className, style }: {
  src: string;
  poster?: string;
  title: string;
  meta?: string;
  width?: number;
  height?: number;
  autoPlay?: boolean;
  className?: string;
  style?: CSSProperties;
}) {
  const vref = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  useEffect(() => {
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (!reduce && autoPlay) setPlaying(true);
  }, [autoPlay]);
  useEffect(() => {
    const v = vref.current;
    if (!v) return;
    v.muted = true;
    if (playing) v.play().catch(() => setPlaying(false));
    else v.pause();
  }, [playing]);
  const ratio = width && height ? (height / width) * 100 : 177.78;
  return (
    <figure className={cx("fp-root fp-clip", className)} data-theme="dark" style={style}>
      <div className="fp-clip-frame" style={{ paddingTop: ratio + "%" }}>
        <video ref={vref} src={src} poster={poster} muted loop playsInline preload="metadata" aria-label={title} />
      </div>
      <figcaption className="fp-clip-caption">
        <div className="fp-clip-caption-lead">
          <span className="fp-clip-title label">{title}</span>
          {meta ? <span className="fp-clip-meta micro">{meta}</span> : null}
        </div>
        <button type="button" className="fp-clip-toggle micro" aria-label={(playing ? "Pause " : "Play ") + title} onClick={() => setPlaying(!playing)}>
          {playing ? "PAUSE" : "PLAY"}
        </button>
      </figcaption>
    </figure>
  );
}

/* ================= Screens ================= */

export const IDLE_TELEMETRY: TelemetrySnapshot = {
  exercise: "SQUAT", setNumber: 1, elapsedSec: 0, validReps: 0, partialReps: 0, phase: "READY",
  primaryAngle: 172, targetAngle: 95, startAngle: 170, torsoAngle: 9, torsoLimit: 45,
  kneesAligned: true, tempoSec: 0, confidence: 0.97, activeFault: null,
};

function useMeasuredFps(fixed?: number) {
  const [fps, setFps] = useState(fixed ?? 60);
  useEffect(() => {
    if (fixed != null) return;
    let raf = 0, last = performance.now(), count = 0;
    const tick = (t: number) => {
      count++;
      if (t - last >= 1000) {
        setFps(count);
        count = 0;
        last = t;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [fixed]);
  return fixed ?? fps;
}

/**
 * The live workout screen: camera video, skeleton overlay and scrim, SessionBar,
 * the valid-rep and phase tiles, then FaultBanner, the ROM dock and End Set.
 * Always dark. The consumer owns the video element (passed as `media`).
 */
export function LiveWorkoutHud({ telemetry, media, landmarksRef, overlayStateRef, fitRef, landmarks, overlayState, isMuted, onToggleMute, onEndSet, onClose, fps, joint = "KNEE", children, className, style }: {
  telemetry?: TelemetrySnapshot | null;
  media?: ReactNode;
  landmarksRef?: RefObject<OverlayPoint[] | null>;
  overlayStateRef?: RefObject<OverlayState | null>;
  fitRef?: RefObject<OverlayFit | null>;
  landmarks?: OverlayPoint[] | null;
  overlayState?: OverlayState;
  isMuted?: boolean;
  onToggleMute?: () => void;
  onEndSet?: () => void;
  onClose?: () => void;
  fps?: number;
  joint?: string;
  children?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const tel = telemetry ?? IDLE_TELEMETRY;
  const shownFps = useMeasuredFps(fps);
  const torsoOver = tel.torsoAngle != null && tel.torsoLimit != null && tel.torsoAngle > tel.torsoLimit;
  const dock = tel.dock ?? [
    { label: "Torso", value: Math.round(tel.torsoAngle ?? 0) + "°", tone: torsoOver ? "fault" : "primary" },
    { label: "Knees", value: tel.kneesAligned === false ? "VALGUS" : "ALIGNED", tone: tel.kneesAligned === false ? "fault" : "valid" },
    { label: "Conf", value: `${Math.round(tel.confidence * 100)}%` },
  ];
  return (
    <div className={cx("fp-root fp-hud", className)} data-theme="dark" style={style}>
      {media}
      <SkeletonOverlay landmarksRef={landmarksRef} stateRef={overlayStateRef} fitRef={fitRef} landmarks={landmarks} state={overlayState} scrim />
      <SessionBar exercise={tel.exercise} setNumber={tel.setNumber} elapsedSec={tel.elapsedSec} fps={shownFps} muted={isMuted} onToggleMute={onToggleMute} onClose={onClose} />
      <div className="fp-hud-top">
        <MetricTile
          label="Valid Reps"
          value={pad2(tel.validReps)}
          size="hero"
          sublabel={tel.partialReps > 0 ? <span className="fp-warn">{tel.partialReps} partial</span> : "0 partial"}
        />
        <MetricTile label="Phase" value={tel.phase} align="right" sublabel={(tel.tempoSec || 0).toFixed(1) + "s tempo"} />
      </div>
      {children}
      <div className="fp-hud-bottom">
        <FaultBanner visible={!!tel.activeFault} cue={tel.activeFault?.cue} detail={tel.activeFault?.detail} tone={tel.activeFault?.tone} />
        <div className="fp-glass fp-dock">
          <RomGaugeBar label={joint} currentAngle={tel.primaryAngle} startAngle={tel.startAngle} targetAngle={tel.targetAngle} increasing={tel.increasing} />
          <div className="fp-dock-foot micro">
            {dock.map((d) => (
              <span key={d.label}>
                {d.label} <span className={d.tone ? TONE[d.tone] : undefined}>{d.value}</span>
              </span>
            ))}
          </div>
        </div>
        <ActionButton variant="primary" fullWidth onClick={onEndSet}>
          ■ End Set
        </ActionButton>
      </div>
    </div>
  );
}

export function SetSummary({ exercise, setNumber = 1, durationSec, formScore, reps, avgRomDeg, avgTempoSec, startAngle = 170, targetAngle = 95, increasing, faultLabels, onSaveSet, onNextSet, saveLabel = "Save Set", nextLabel = "Next Set →", saveDisabled, eyebrow = "SET COMPLETE", extra, className, style }: {
  exercise: string;
  setNumber?: number;
  durationSec: number;
  formScore: number | null;
  reps: RepRecord[];
  avgRomDeg?: number | null;
  avgTempoSec?: number | null;
  startAngle?: number;
  targetAngle?: number;
  increasing?: boolean;
  faultLabels?: FaultLabelMap;
  onSaveSet?: () => void;
  onNextSet?: () => void;
  saveLabel?: ReactNode;
  nextLabel?: ReactNode;
  saveDisabled?: boolean;
  eyebrow?: string;
  extra?: ReactNode;
  className?: string;
  style?: CSSProperties;
}) {
  const valid = reps.filter((r) => r.isValid).length;
  const partial = reps.length - valid;
  const avgRom = avgRomDeg ?? (reps.length ? reps.reduce((a, r) => a + Math.abs(startAngle - r.minAngle), 0) / reps.length : 0);
  const avgTempo = avgTempoSec ?? (reps.length ? reps.reduce((a, r) => a + r.tempoSec, 0) / reps.length : 0);
  return (
    <div className={cx("fp-root fp-summary", className)} data-theme="dark" style={style}>
      <div className="fp-summary-inner">
        <div className="fp-summary-head">
          <div>
            <div className="section-header fp-secondary">{eyebrow}</div>
            <h1 className="title">{`${exercise.toUpperCase()} ${SEP} SET ${setNumber} ${SEP} ${formatTime(durationSec)}`}</h1>
          </div>
          <div className="fp-summary-score">
            <div className="score fp-valid">{formScore != null ? Math.round(formScore) : "--"}</div>
            <div className="section-header fp-secondary">FORM SCORE</div>
          </div>
        </div>
        <div className="fp-metrics">
          <MetricTile surface="solid" label="Valid" value={pad2(valid)} />
          <MetricTile surface="solid" label="Partial" value={pad2(partial)} tone={partial > 0 ? "warn" : "muted"} />
          <MetricTile surface="solid" label="Avg ROM" value={Math.round(avgRom) + "°"} />
          <MetricTile surface="solid" label="Tempo" value={avgTempo.toFixed(1) + "s"} />
        </div>
        <RepDepthStrip reps={reps} targetAngle={targetAngle} startAngle={startAngle} increasing={increasing} />
        <FormDiagnostics reps={reps} labels={faultLabels} />
        {extra}
        <div className="fp-summary-actions">
          <ActionButton variant="secondary" onClick={onSaveSet} disabled={saveDisabled}>
            {saveLabel}
          </ActionButton>
          <ActionButton variant="primary" onClick={onNextSet}>
            {nextLabel}
          </ActionButton>
        </div>
      </div>
    </div>
  );
}

