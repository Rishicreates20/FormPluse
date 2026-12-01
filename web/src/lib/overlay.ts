/**
 * Canvas overlay: 33-point skeleton with confidence filtering, severity colour
 * coding (green / amber / red) and a live angle arc + readout at the tracked joint.
 * HUD text (reps, toasts) lives in React so it never renders mirrored.
 */
import type { Vec } from "./geometry";
import type { FrameResult, Severity } from "./exercises";
import { SIDES, SKELETON, type JointName } from "./pose";
import type { PoseFrame } from "./poseEngine";

export const SEVERITY_COLOR: Record<Severity, string> = {
  OK: "#22c55e",
  WARNING: "#f59e0b",
  CRITICAL: "#ef4444",
};
const NEUTRAL = "rgba(255,255,255,0.75)";
const MIN_VIS = 0.5;

export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  frame: PoseFrame | null,
  res: FrameResult | null,
  trackedJoints: JointName[],
  mirrored: boolean,
) {
  const { width: w, height: h } = ctx.canvas;
  ctx.clearRect(0, 0, w, h);
  if (!frame) return;
  const s = Math.min(w, h) / 720;
  const mx = (p: Vec): [number, number] => [mirrored ? w - p[0] : p[0], p[1]];
  const pts = frame.pose.points;
  const vis = frame.visibility;

  const color = res && res.visible ? SEVERITY_COLOR[res.severity] : NEUTRAL;
  const tracked = new Set<number>();
  if (res?.side) for (const n of trackedJoints) tracked.add(SIDES[res.side][n]);

  ctx.lineCap = "round";
  for (const [a, b] of SKELETON) {
    if (vis[a] < MIN_VIS || vis[b] < MIN_VIS) continue;
    const hot = tracked.has(a) && tracked.has(b);
    ctx.strokeStyle = hot ? color : NEUTRAL;
    ctx.lineWidth = (hot ? 7 : 3) * s;
    ctx.beginPath();
    ctx.moveTo(...mx(pts[a]));
    ctx.lineTo(...mx(pts[b]));
    ctx.stroke();
  }
  for (let i = 11; i < pts.length; i++) {
    if (vis[i] < MIN_VIS) continue;
    const hot = tracked.has(i);
    ctx.fillStyle = hot ? color : "#ffffff";
    ctx.beginPath();
    ctx.arc(...mx(pts[i]), (hot ? 8 : 4) * s, 0, Math.PI * 2);
    ctx.fill();
  }

  // Angle arc + numeric readout at the vertex of the primary joint.
  if (res?.angleJoints && res.angle != null && !Number.isNaN(res.angle)) {
    const [a, b, c] = res.angleJoints.map(mx);
    const r = 42 * s;
    const a1 = Math.atan2(a[1] - b[1], a[0] - b[0]);
    const a2 = Math.atan2(c[1] - b[1], c[0] - b[0]);
    let d = a2 - a1;
    while (d > Math.PI) d -= 2 * Math.PI;
    while (d < -Math.PI) d += 2 * Math.PI;
    ctx.fillStyle = color + "55";
    ctx.strokeStyle = color;
    ctx.lineWidth = 3 * s;
    ctx.beginPath();
    ctx.moveTo(b[0], b[1]);
    ctx.arc(b[0], b[1], r, a1, a1 + d, d < 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    const label = `${Math.round(res.angle)}°`;
    ctx.font = `600 ${Math.round(22 * s)}px ui-sans-serif, system-ui, sans-serif`;
    const tw = ctx.measureText(label).width;
    const lx = b[0] + r + 8 * s;
    const ly = b[1] - 8 * s;
    ctx.fillStyle = "rgba(10,10,15,0.75)";
    ctx.fillRect(lx - 6 * s, ly - 22 * s, tw + 12 * s, 30 * s);
    ctx.fillStyle = "#fff";
    ctx.fillText(label, lx, ly);
  }
}
