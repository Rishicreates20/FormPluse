/**
 * Exercise auto-detect from pose landmarks.
 *
 * Watches a sliding window of the last few seconds of poses and decides which
 * of the five rep exercises is being done, so the user can just start moving
 * instead of picking a movement first. Pure geometry, no extra model download:
 *
 *   body horizontal (torso >= 55 deg from vertical) + elbows moving   -> push-up
 *   knees moving (>= 35 deg range)
 *       feet staggered front-to-back or knees bending unevenly         -> lunge
 *       otherwise                                                      -> squat
 *   arms moving, upright
 *       upper arm goes above shoulder height                           -> shoulder press
 *       upper arm stays down by the side                               -> bicep curl
 *
 * A label is only locked once it has held steady for HOLD_MS and the moving
 * joint has gone through one full down-and-up cycle (one rep), so standing
 * around or setting up never triggers a guess. Thresholds were checked on the
 * real clips in tests/fixtures. Keep in sync with the Android port
 * (android/engine/.../AutoDetect.kt).
 */
import { jointAngle, type Vec } from "./geometry";
import type { ExerciseId } from "./exercises";
import type { Pose } from "./pose";

export const WINDOW_MS = 5000;
export const MIN_WINDOW_MS = 1500;
export const HOLD_MS = 800;
export const VIS = 0.5;
/**
 * Knees and ankles are often reported with low visibility (0.2-0.5) even when
 * clearly in frame, e.g. the front-view squat fixture; legs out of frame read
 * below 0.1. The detector only needs the rough movement, so it accepts them.
 */
export const LEG_VIS = 0.2;

const PUSHUP_TORSO_DEG = 55;
const LEG_RANGE_DEG = 35;
const ARM_RANGE_DEG = 35;
const PRESS_UPPER_ARM_DEG = 120; // upper arm well above horizontal (90) at the top; arms held out in front stay near 90
const CURL_UPPER_ARM_DEG = 65; // upper arm stays by the side
const LUNGE_SCORE = 2;

const L_SH = 11, R_SH = 12, L_EL = 13, R_EL = 14, L_WR = 15, R_WR = 16;
const L_HIP = 23, R_HIP = 24, L_KN = 25, R_KN = 26, L_AN = 27, R_AN = 28;

interface Sample {
  t: number;
  knee: number; // smaller knee angle, NaN if legs not visible
  kneeDiff: number; // |left - right| knee angle, NaN unless both knees visible
  stagger: number; // front-to-back distance between ankles / leg length
  elbow: [number, number]; // left, right (NaN when that arm isn't visible)
  upperArm: [number, number]; // upper arm angle from hanging straight down
  torso: number; // trunk angle from vertical
}

export interface DetectState {
  /** Locked exercise; stays set once decided. */
  label: ExerciseId | null;
  /** Current best guess before locking. */
  candidate: ExerciseId | null;
  /** 0..1 progress towards locking the candidate. */
  progress: number;
  /** One short line for the user. */
  hint: string;
}

type V3 = [number, number, number];
const v3 = (p: Vec): V3 => [p[0], p[1], p[2] ?? 0];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const deg = (r: number) => (r * 180) / Math.PI;

/** Angle between vector v and straight down (+y; image and world y grow downwards). */
function fromDown(v: V3): number {
  const n = len(v);
  return n < 1e-6 ? NaN : deg(Math.acos(Math.max(-1, Math.min(1, v[1] / n))));
}

export function quantile(xs: number[], q: number): number {
  const s = xs.filter((x) => !Number.isNaN(x)).sort((a, b) => a - b);
  if (!s.length) return NaN;
  const i = (s.length - 1) * q;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.min(lo + 1, s.length - 1)] - s[lo]) * (i - lo);
}
const range = (xs: number[]) => quantile(xs, 0.9) - quantile(xs, 0.1);

/** Per-frame features. Uses 3D world landmarks when present, else 2D pixels. */
export function sampleOf(pose: Pose, t: number): Sample | null {
  const v = pose.visibility;
  const P = (i: number) => v3(pose.world ? pose.world[i] : pose.points[i]);
  const seen = (...idx: number[]) => idx.every((i) => v[i] >= VIS);
  const seenLeg = (...idx: number[]) => idx.every((i) => v[i] >= LEG_VIS);
  if (!seen(L_HIP, R_HIP) || !(seen(L_SH) || seen(R_SH))) return null;

  const legL = seenLeg(L_HIP, L_KN, L_AN), legR = seenLeg(R_HIP, R_KN, R_AN);
  const kL = legL ? jointAngle(P(L_HIP), P(L_KN), P(L_AN)) : NaN;
  const kR = legR ? jointAngle(P(R_HIP), P(R_KN), P(R_AN)) : NaN;
  const knee = legL && legR ? Math.min(kL, kR) : legL ? kL : kR;

  // Stagger: ankle separation along the body's front-back axis (perpendicular
  // to the hip line, in the horizontal plane), relative to leg length.
  let stagger = NaN;
  if (legL && legR) {
    const hip = sub(P(R_HIP), P(L_HIP));
    const h = Math.hypot(hip[0], hip[2]);
    const legLen = (len(sub(P(L_HIP), P(L_KN))) + len(sub(P(L_KN), P(L_AN))) + len(sub(P(R_HIP), P(R_KN))) + len(sub(P(R_KN), P(R_AN)))) / 2;
    if (h > 1e-6 && legLen > 1e-6) {
      const sag: V3 = [-hip[2] / h, 0, hip[0] / h];
      const da = sub(P(L_AN), P(R_AN));
      stagger = Math.abs(da[0] * sag[0] + da[2] * sag[2]) / legLen;
    }
  }

  const arm = (sh: number, el: number, wr: number): [number, number] =>
    seen(sh, el, wr) ? [jointAngle(P(sh), P(el), P(wr)), fromDown(sub(P(el), P(sh)))] : [NaN, NaN];
  const [eL, uL] = arm(L_SH, L_EL, L_WR);
  const [eR, uR] = arm(R_SH, R_EL, R_WR);

  const mid = (a: V3, b: V3): V3 => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const sh = seen(L_SH, R_SH) ? mid(P(L_SH), P(R_SH)) : seen(L_SH) ? P(L_SH) : P(R_SH);
  const torso = 180 - fromDown(sub(sh, mid(P(L_HIP), P(R_HIP))));
  // No supported exercise has the shoulders below the hips; such frames are
  // tracking glitches (seen while the camera starts up).
  if (!(torso <= 120)) return null;

  return {
    t,
    knee,
    kneeDiff: legL && legR ? Math.abs(kL - kR) : NaN,
    stagger,
    elbow: [eL, eR],
    upperArm: [uL, uR],
    torso,
  };
}

/**
 * Counts direction reversals with hysteresis. A movement first has to travel
 * `hysteresis` degrees one way to set a direction; every later swing of at
 * least `hysteresis` the other way is one reversal. >= 1 means the joint has
 * gone through its range both ways (one rep).
 */
export function reversals(xs: number[], hysteresis: number): number {
  let n = 0;
  let dir = 0;
  let hi = NaN;
  let lo = NaN;
  for (const x of xs) {
    if (Number.isNaN(x)) continue;
    if (Number.isNaN(hi)) {
      hi = lo = x;
      continue;
    }
    if (dir === 0) {
      hi = Math.max(hi, x);
      lo = Math.min(lo, x);
      if (x - lo >= hysteresis) [dir, hi] = [1, x];
      else if (hi - x >= hysteresis) [dir, lo] = [-1, x];
    } else if (dir > 0) {
      hi = Math.max(hi, x);
      if (hi - x >= hysteresis) [n, dir, lo] = [n + 1, -1, x];
    } else {
      lo = Math.min(lo, x);
      if (x - lo >= hysteresis) [n, dir, hi] = [n + 1, 1, x];
    }
  }
  return n;
}

export interface WindowVerdict {
  label: ExerciseId | null;
  /** True once the moving joint has done at least one full rep cycle. */
  cycled: boolean;
  hint: string;
}

/** Classify a window of samples (oldest first). */
export function classifyWindow(s: Sample[]): WindowVerdict {
  const none = (hint: string): WindowVerdict => ({ label: null, cycled: false, hint });
  if (s.length < 10 || s[s.length - 1].t - s[0].t < MIN_WINDOW_MS) return none("Start your reps");

  const col = <T,>(f: (x: Sample) => T) => s.map(f);
  const torso = quantile(col((x) => x.torso), 0.5);
  const knee = col((x) => x.knee);
  const kneeRange = range(knee);
  // The arm that moves more drives the arm features (one-arm curls, side views).
  const armRanges = [0, 1].map((i) => range(col((x) => x.elbow[i])));
  const arm = (armRanges[1] ?? 0) > (armRanges[0] ?? 0) ? 1 : 0;
  const elbow = col((x) => x.elbow[arm]);
  const upper = col((x) => x.upperArm[arm]);
  const elbowRange = Number.isNaN(armRanges[arm]) ? 0 : armRanges[arm];
  const upperRange = range(upper);
  const cycle = (xs: number[], r: number) => reversals(xs, Math.max(20, r * 0.6)) >= 1;

  if (torso >= PUSHUP_TORSO_DEG) {
    if (elbowRange >= ARM_RANGE_DEG) return { label: "pushup", cycled: cycle(elbow, elbowRange), hint: "Push-up" };
    return none("Keep going");
  }
  if (kneeRange >= LEG_RANGE_DEG) {
    const deep = quantile(knee, 0.2);
    const bottom = s.filter((x) => x.knee <= deep);
    const score = quantile(bottom.map((x) => x.stagger), 0.5) / 0.15 + quantile(bottom.map((x) => x.kneeDiff), 0.5) / 15;
    const label: ExerciseId = score >= LUNGE_SCORE ? "lunge" : "squat";
    return { label, cycled: cycle(knee, kneeRange), hint: label === "lunge" ? "Lunge" : "Squat" };
  }
  if (elbowRange >= ARM_RANGE_DEG || upperRange >= ARM_RANGE_DEG) {
    const top = quantile(upper, 0.9);
    if (top >= PRESS_UPPER_ARM_DEG && elbowRange >= 30) return { label: "press", cycled: cycle(elbow, elbowRange), hint: "Shoulder press" };
    if (top < CURL_UPPER_ARM_DEG && elbowRange >= 40) return { label: "curl", cycled: cycle(elbow, elbowRange), hint: "Bicep curl" };
    return none("Keep going");
  }
  return none("Start your reps");
}

export class ExerciseDetector {
  private samples: Sample[] = [];
  private stable: ExerciseId | null = null;
  private stableSince = 0;
  label: ExerciseId | null = null;

  constructor(
    readonly windowMs = WINDOW_MS,
    readonly holdMs = HOLD_MS,
  ) {}

  reset() {
    this.samples = [];
    this.stable = null;
    this.label = null;
  }

  push(pose: Pose | null, tMs: number): DetectState {
    if (this.label) return { label: this.label, candidate: this.label, progress: 1, hint: "" };
    const smp = pose ? sampleOf(pose, tMs) : null;
    if (smp) this.samples.push(smp);
    while (this.samples.length && tMs - this.samples[0].t > this.windowMs) this.samples.shift();
    if (!smp && !this.samples.length) {
      this.stable = null;
      return { label: null, candidate: null, progress: 0, hint: "Step into view" };
    }

    const v = classifyWindow(this.samples);
    if (v.label !== this.stable) {
      this.stable = v.label;
      this.stableSince = tMs;
    }
    const held = v.label ? Math.min(1, (tMs - this.stableSince) / this.holdMs) : 0;
    if (v.label && v.cycled && held >= 1) this.label = v.label;
    return {
      label: this.label,
      candidate: v.label,
      progress: v.label ? (v.cycled ? 0.5 + held / 2 : 0.4) : 0,
      hint: v.hint,
    };
  }
}
