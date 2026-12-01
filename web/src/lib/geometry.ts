/**
 * Geometry helpers: 2D/3D joint angles and One-Euro signal smoothing.
 * Ported from fitspot/geometry.py.
 */

export type Vec = readonly number[];

export const EPS = 1e-6;

const sub = (a: Vec, b: Vec) => a.map((v, i) => v - b[i]);
const dot = (a: Vec, b: Vec) => a.reduce((s, v, i) => s + v * b[i], 0);
export const norm = (a: Vec) => Math.sqrt(dot(a, a));
export const dist = (a: Vec, b: Vec) => norm(sub(a, b));
const clamp = (x: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, x));

/**
 * Interior angle at vertex B (degrees, 0..180) for points A-B-C, 2D or 3D.
 *   u = A - B, v = C - B, theta = acos(u.v / (|u||v|)).
 * Returns NaN if a segment has zero length.
 */
export function jointAngle(a: Vec, b: Vec, c: Vec): number {
  const u = sub(a, b);
  const v = sub(c, b);
  const nu = norm(u);
  const nv = norm(v);
  if (nu < EPS || nv < EPS) return NaN;
  const cos = clamp(dot(u, v) / Math.max(nu * nv, EPS), -1, 1);
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * Angle (degrees) between the 2D segment bottom->top and straight up.
 * 0 = upright. Image y grows downwards, so "up" is (0, -1).
 */
export function angleFromVertical(top: Vec, bottom: Vec): number {
  const v = [top[0] - bottom[0], top[1] - bottom[1]];
  const n = norm(v);
  if (n < EPS) return NaN;
  const cos = clamp(-v[1] / n, -1, 1);
  return (Math.acos(cos) * 180) / Math.PI;
}

/**
 * One-Euro filter (Casiez et al., 2012) over a flat array of numbers.
 *   alpha = 1 / (1 + tau / T), tau = 1 / (2 pi f_c), f_c = min_cutoff + beta |dx/dt|
 */
export class OneEuroFilter {
  private xPrev: Float64Array | null = null;
  private dxPrev: Float64Array | null = null;
  private tPrev = 0;

  constructor(
    public minCutoff = 1.0,
    public beta = 0.05,
    public dCutoff = 1.0,
  ) {}

  private static alpha(cutoff: number, dt: number) {
    const tau = 1 / (2 * Math.PI * cutoff);
    return 1 / (1 + tau / dt);
  }

  /** Filter sample x taken at time t (seconds). Returns a new array. */
  filter(x: ArrayLike<number>, t: number): Float64Array {
    const n = x.length;
    if (!this.xPrev || this.xPrev.length !== n || !this.dxPrev) {
      this.xPrev = Float64Array.from(x);
      this.dxPrev = new Float64Array(n);
      this.tPrev = t;
      return Float64Array.from(x);
    }
    const dt = Math.max(t - this.tPrev, 1e-3);
    const aD = OneEuroFilter.alpha(this.dCutoff, dt);
    const out = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const dx = (x[i] - this.xPrev[i]) / dt;
      const dxHat = aD * dx + (1 - aD) * this.dxPrev[i];
      const a = OneEuroFilter.alpha(this.minCutoff + this.beta * Math.abs(dxHat), dt);
      out[i] = a * x[i] + (1 - a) * this.xPrev[i];
      this.dxPrev[i] = dxHat;
    }
    this.xPrev = out.slice();
    this.tPrev = t;
    return out;
  }

  reset() {
    this.xPrev = this.dxPrev = null;
  }
}
