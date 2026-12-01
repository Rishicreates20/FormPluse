/**
 * Canvas overlay: 33-point skeleton with confidence filtering, severity colour
 * coding (lime / amber / coral, from the FormPulse design) and a live angle
 * arc with a readout pill at the tracked joint. Text HUD lives in React.
 */
import type { Vec } from "./geometry";
import type { Severity } from "./exercises";
import { SIDES, SKELETON, type JointName, type Side } from "./pose";

export const SEVERITY_COLOR: Record<Severity, string> = {
  OK: "#C8F04A",
  WARNING: "#FFB547",
  CRITICAL: "#FF7A66",
};
const NEUTRAL = "rgba(242,245,248,0.55)";
const MIN_VIS = 0.5;

export interface OverlayInput {
  points: Vec[]; // pixel coordinates in canvas space (un-mirrored)
  visibility: number[];
  severity: Severity | null; // null = not tracking yet
  side: Side | null;
  trackedJoints: JointName[];
  angleJoints?: [JointName, JointName, JointName];
  angle?: number | null;
}

export function drawOverlay(ctx: CanvasRenderingContext2D, input: OverlayInput | null, mirrored: boolean) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  if (!input) return;
  const s = Math.min(w, h) / 720;
  const mx = (p: Vec): [number, number] => [mirrored ? w - p[0] : p[0], p[1]];
  const { points: pts, visibility: vis } = input;
  const color = input.severity ? SEVERITY_COLOR[input.severity] : SEVERITY_COLOR.OK;
  const tracked = new Set<number>();
  if (input.side) for (const n of input.trackedJoints) tracked.add(SIDES[input.side][n]);
  const allHot = !input.side; // setup screen: whole body in one colour

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const [a, b] of SKELETON) {
    if (vis[a] < MIN_VIS || vis[b] < MIN_VIS) continue;
    const hot = allHot || (tracked.has(a) && tracked.has(b));
    ctx.strokeStyle = hot ? color : NEUTRAL;
    ctx.lineWidth = (hot ? 7 : 3.5) * s;
    ctx.beginPath();
    ctx.moveTo(...mx(pts[a]));
    ctx.lineTo(...mx(pts[b]));
    ctx.stroke();
  }
  // Head ring between the ears/nose.
  if (vis[0] >= MIN_VIS && vis[7] >= MIN_VIS && vis[8] >= MIN_VIS) {
    const r = Math.max(14 * s, Math.hypot(pts[7][0] - pts[8][0], pts[7][1] - pts[8][1]) * 0.75);
    const [cx, cy] = mx([(pts[7][0] + pts[8][0]) / 2, (pts[7][1] + pts[8][1]) / 2]);
    ctx.strokeStyle = allHot ? color : NEUTRAL;
    ctx.lineWidth = 4 * s;
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.stroke();
  }
  for (let i = 11; i < pts.length; i++) {
    if (vis[i] < MIN_VIS || (i > 16 && i < 23) || i > 28) continue; // skip hands/feet detail
    const hot = allHot || tracked.has(i);
    ctx.fillStyle = "#0B0E13";
    ctx.strokeStyle = hot ? color : NEUTRAL;
    ctx.lineWidth = 3.5 * s;
    ctx.beginPath();
    ctx.arc(...mx(pts[i]), (hot ? 8 : 5) * s, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  // Angle arc + readout pill at the primary joint vertex.
  if (input.side && input.angleJoints && input.angle != null && !Number.isNaN(input.angle)) {
    const ids = input.angleJoints.map((n) => SIDES[input.side!][n]);
    if (ids.some((i) => vis[i] < MIN_VIS)) return;
    const [a, b, c] = ids.map((i) => mx(pts[i]));
    const r = 40 * s;
    const a1 = Math.atan2(a[1] - b[1], a[0] - b[0]);
    const a2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    ctx.strokeStyle = "rgba(255,255,255,0.9)";
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.arc(b[0], b[1], r, a1, a1 + d, d < 0);
    ctx.stroke();

    const label = `${Math.round(input.angle)}°`;
    ctx.font = `600 ${Math.round(26 * s)}px "Space Grotesk", Inter, system-ui, sans-serif`;
    const tw = ctx.measureText(label).width;
    const pw = tw + 22 * s, ph = 40 * s;
    // Put the pill on the outside of the joint, away from the limbs.
    const mid = a1 + d / 2;
    const ox = b[0] - Math.cos(mid) * (r + pw / 2 + 6 * s);
    const oy = b[1] - Math.sin(mid) * (r + ph / 2);
    const x = Math.min(w - pw - 4, Math.max(4, ox - pw / 2));
    const y = Math.min(h - ph - 4, Math.max(4, oy - ph / 2));
    ctx.fillStyle = "#F2F5F8";
    roundRect(ctx, x, y, pw, ph, 10 * s);
    ctx.fill();
    ctx.fillStyle = "#0B0E13";
    ctx.textBaseline = "middle";
    ctx.fillText(label, x + 11 * s, y + ph / 2 + 1);
    ctx.textBaseline = "alphabetic";
  }
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}
