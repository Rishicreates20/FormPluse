"use client";
/* Shared building blocks styled after the FormPulse design. */
import type { ReactNode } from "react";
import type { ExerciseId } from "@/lib/exercises";
import { CurlIcon, LungeIcon, PressIcon, Pulse, PushupIcon, SquatIcon } from "./icons";

export function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <span className="grid h-8 w-8 place-items-center rounded-lg bg-[var(--logo-bg)] text-[var(--logo-fg)]">
        <Pulse size={20} strokeWidth={2.4} />
      </span>
      {!compact && <span className="font-display text-xl font-semibold">FormPulse</span>}
    </span>
  );
}

export function Card({ children, className = "", ...rest }: { children: ReactNode; className?: string } & React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`rounded-2xl border border-line-soft bg-surface ${className}`} {...rest}>
      {children}
    </div>
  );
}

export function Btn({
  children, variant = "primary", className = "", ...rest
}: { children: ReactNode; variant?: "primary" | "secondary" | "light" | "ghost" | "danger" } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  const styles = {
    primary: "bg-accent text-on-accent hover:brightness-105",
    secondary: "border border-line bg-transparent text-fg hover:border-muted",
    light: "bg-[#f2f5f8] text-[#0b0e13] hover:bg-white",
    ghost: "text-fg-2 hover:text-fg",
    danger: "border border-line text-fault-text hover:border-fault",
  }[variant];
  return (
    <button
      className={`inline-flex items-center justify-center gap-2 rounded-full px-5 py-3 font-semibold transition disabled:cursor-not-allowed disabled:opacity-50 ${styles} ${className}`}
      {...rest}
    >
      {children}
    </button>
  );
}

export function IconBtn({ children, label, className = "", ...rest }: { children: ReactNode; label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) {
  return (
    <button aria-label={label} title={label} className={`grid h-11 w-11 place-items-center rounded-full border border-line-soft bg-surface text-fg hover:border-line ${className}`} {...rest}>
      {children}
    </button>
  );
}

export function Segmented<T extends string>({ value, options, onChange, size = "md" }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; size?: "sm" | "md" }) {
  return (
    <div role="radiogroup" className="inline-flex rounded-full bg-bg p-1">
      {options.map((o) => (
        <button
          key={o.value}
          role="radio"
          aria-checked={value === o.value}
          onClick={() => onChange(o.value)}
          className={`rounded-full ${size === "sm" ? "px-3 py-1 text-sm" : "px-4 py-1.5 text-sm"} font-medium transition ${
            value === o.value ? "bg-accent text-on-accent" : "text-fg-2 hover:text-fg"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Toggle({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={`relative h-7 w-12 shrink-0 rounded-full transition ${checked ? "bg-accent" : "bg-surface-2 ring-1 ring-line"}`}
    >
      <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow transition-all ${checked ? "left-6" : "left-1"}`} />
    </button>
  );
}

export function ExerciseGlyph({ id, size = 22 }: { id: ExerciseId; size?: number }) {
  const C = { squat: SquatIcon, pushup: PushupIcon, curl: CurlIcon, lunge: LungeIcon, press: PressIcon }[id];
  return <C size={size} />;
}

export function Stat({ label, value, sub, tone = "" }: { label: string; value: ReactNode; sub?: ReactNode; tone?: string }) {
  return (
    <Card className="p-4">
      <div className="text-xs text-muted">{label}</div>
      <div className={`font-display mt-1 text-2xl font-semibold tabular-nums ${tone}`}>{value}</div>
      {sub && <div className="mt-1 text-xs text-muted">{sub}</div>}
    </Card>
  );
}

/** Circular score gauge (Set complete screen). */
export function ScoreRing({ score, size = 128 }: { score: number | null; size?: number }) {
  const r = size / 2 - 9;
  const c = 2 * Math.PI * r;
  const v = score == null ? 0 : Math.max(0, Math.min(100, score)) / 100;
  return (
    <div className="relative shrink-0" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="-rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--track)" strokeWidth={9} fill="none" />
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--accent)" strokeWidth={9} fill="none" strokeLinecap="round" strokeDasharray={`${c * v} ${c}`} />
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">
        <div className="font-display text-4xl font-semibold tabular-nums">{score == null ? "–" : Math.round(score)}</div>
        <div className="text-xs text-muted">form score</div>
      </div>
    </div>
  );
}

/** Simple responsive line chart (0..100) for daily form scores. */
export function LineChart({ points, height = 140 }: { points: (number | null)[]; height?: number }) {
  const w = 600;
  const xs = points.map((_, i) => (points.length <= 1 ? w / 2 : (i / (points.length - 1)) * w));
  const ys = points.map((p) => (p == null ? null : height - 8 - (p / 100) * (height - 16)));
  const segs: string[] = [];
  let cur = "";
  ys.forEach((y, i) => {
    if (y == null) return;
    cur += `${cur ? "L" : "M"}${xs[i].toFixed(1)},${y.toFixed(1)}`;
  });
  if (cur) segs.push(cur);
  const last = ys.map((y, i) => (y == null ? null : i)).filter((i) => i != null).pop() as number | undefined;
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="h-full w-full overflow-visible" role="img" aria-label="Form score by day">
      {[0.25, 0.5, 0.75].map((f) => (
        <line key={f} x1={0} x2={w} y1={height * f} y2={height * f} stroke="var(--line-soft)" strokeWidth={1} vectorEffect="non-scaling-stroke" />
      ))}
      {segs.map((d, i) => (
        <path key={i} d={d} fill="none" stroke="var(--accent)" strokeWidth={2.5} vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      ))}
      {ys.map((y, i) => y != null && <circle key={i} cx={xs[i]} cy={y} r={i === last ? 4 : 2.5} fill="var(--accent)" vectorEffect="non-scaling-stroke" />)}
    </svg>
  );
}

export function Empty({ title, text, action }: { title: string; text: string; action?: ReactNode }) {
  return (
    <Card className="flex flex-col items-center gap-3 px-6 py-10 text-center">
      <div className="font-display text-lg font-semibold">{title}</div>
      <p className="max-w-sm text-sm text-muted">{text}</p>
      {action}
    </Card>
  );
}
