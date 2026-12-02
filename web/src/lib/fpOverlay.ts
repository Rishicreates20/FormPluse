/**
 * Skeleton overlay painter from the FormPulse design system (SkeletonOverlay):
 * neutral bones, the tracked lever in the state colour, an arc sweeping the
 * interior angle at the vertex with its readout, and the tracked joints.
 * Every constant comes from the overlay-* tokens in fp-tokens.css.
 */

export interface OverlayPoint {
  x: number; // 0..1 across the canvas
  y: number; // 0..1 down the canvas
  visibility?: number;
}

export interface OverlayState {
  angle?: number | null;
  target?: number | null;
  increasing?: boolean;
  fault?: boolean;
  /** Draw everything in the valid colour (framing locked). */
  locked?: boolean;
  lever?: [number, number, number] | null;
  joints?: number[];
}

export interface OverlayTokens {
  bone: string;
  joint: string;
  canvas: string;
  label: string;
  ink: string;
  valid: string;
  fault: string;
  scrim: [string, string, string, string];
  boneW: number;
  leverW: number;
  arcW: number;
  arcR: number;
  jointR: number;
  jointActiveR: number;
  labelH: number;
  visMin: number;
  radius: number;
  font: string;
}

export const SKELETON_EDGES: [number, number][] = [
  [11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16],
  [23, 25], [25, 27], [27, 31], [24, 26], [26, 28], [28, 32],
];
export const TRACKED_JOINTS = [11, 13, 15, 23, 25, 27, 31];

function withAlpha(hex: string, a: number) {
  const m = /^#([0-9a-f]{6})/i.exec(String(hex).trim());
  if (!m) return hex;
  return "#" + m[1] + Math.round(a * 255).toString(16).padStart(2, "0");
}

export function readOverlayTokens(el: Element): OverlayTokens {
  const cs = getComputedStyle(el);
  const g = (n: string, fb: string) => cs.getPropertyValue("--" + n).trim() || fb;
  const num = (n: string, fb: number) => {
    const v = parseFloat(g(n, ""));
    return Number.isNaN(v) ? fb : v;
  };
  const canvas = g("bg-canvas", "#090a0b");
  return {
    bone: g("bone-neutral", "#f4f4f28c"),
    joint: g("joint-ring", "#f4f4f2d9"),
    canvas,
    label: withAlpha(canvas, 0.85),
    ink: g("text-primary", "#f4f4f2"),
    valid: g("state-valid", "#10b981"),
    fault: g("state-fault", "#ef4444"),
    scrim: [g("scrim-0", "#090a0b8c"), g("scrim-20", "#090a0b0d"), g("scrim-75", "#090a0b1a"), g("scrim-100", "#090a0bd1")],
    boneW: num("overlay-bone", 2),
    leverW: num("overlay-lever", 3),
    arcW: num("overlay-arc", 2),
    arcR: num("overlay-arc-radius", 26),
    jointR: num("overlay-joint", 3.5),
    jointActiveR: num("overlay-joint-active", 5),
    labelH: num("overlay-label-height", 22),
    visMin: num("overlay-visibility-min", 0.6),
    radius: num("radius-sm", 4),
    font: g("font-mono", "'JetBrains Mono', monospace"),
  };
}

export function drawOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  pts: OverlayPoint[] | null | undefined,
  st: OverlayState,
  T: OverlayTokens,
  scrim: boolean,
) {
  if (scrim) {
    const grad = ctx.createLinearGradient(0, 0, 0, H);
    grad.addColorStop(0, T.scrim[0]);
    grad.addColorStop(0.2, T.scrim[1]);
    grad.addColorStop(0.75, T.scrim[2]);
    grad.addColorStop(1, T.scrim[3]);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }
  if (!pts || pts.length < 33) return;
  const seen = (p: OverlayPoint | undefined) => !!p && (p.visibility ?? 1) >= T.visMin;
  const inDepth = st.angle != null && st.target != null && (st.increasing ? st.angle >= st.target : st.angle <= st.target);
  const active = st.fault ? T.fault : inDepth || st.locked ? T.valid : T.ink;

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.lineWidth = T.boneW;
  ctx.strokeStyle = st.locked ? T.valid : T.bone;
  for (const [i, j] of SKELETON_EDGES) {
    const a = pts[i], b = pts[j];
    if (!seen(a) || !seen(b)) continue;
    ctx.beginPath();
    ctx.moveTo(a.x * W, a.y * H);
    ctx.lineTo(b.x * W, b.y * H);
    ctx.stroke();
  }

  const lever = st.lever;
  if (lever) {
    const A = pts[lever[0]], B = pts[lever[1]], C = pts[lever[2]];
    if (seen(A) && seen(B) && seen(C)) {
      const ax = A.x * W, ay = A.y * H, bx = B.x * W, by = B.y * H, cx = C.x * W, cy = C.y * H;
      ctx.lineWidth = T.leverW;
      ctx.strokeStyle = active;
      ctx.beginPath();
      ctx.moveTo(ax, ay);
      ctx.lineTo(bx, by);
      ctx.lineTo(cx, cy);
      ctx.stroke();
      // The arc sweeps the interior angle, whichever way the limb faces.
      const a1 = Math.atan2(ay - by, ax - bx), a2 = Math.atan2(cy - by, cx - bx);
      let d = a2 - a1;
      while (d > Math.PI) d -= 2 * Math.PI;
      while (d < -Math.PI) d += 2 * Math.PI;
      ctx.lineWidth = T.arcW;
      ctx.beginPath();
      ctx.arc(bx, by, T.arcR, a1, a1 + d, d < 0);
      ctx.stroke();
      // The readout sits outside the angle, opposite its bisector.
      if (st.angle != null && !Number.isNaN(st.angle)) {
        const bis = a1 + d / 2;
        const label = Math.round(st.angle) + "°";
        ctx.font = "600 12px " + T.font;
        const tw = ctx.measureText(label).width, pw = tw + 12, ph = T.labelH;
        const dist = T.arcR + 8 + pw / 2;
        let px = bx - Math.cos(bis) * dist - pw / 2;
        let py = by - Math.sin(bis) * (T.arcR + 8 + ph / 2) - ph / 2;
        px = Math.max(4, Math.min(W - pw - 4, px));
        py = Math.max(4, Math.min(H - ph - 4, py));
        ctx.fillStyle = T.label;
        ctx.beginPath();
        if (ctx.roundRect) ctx.roundRect(px, py, pw, ph, T.radius);
        else ctx.rect(px, py, pw, ph);
        ctx.fill();
        ctx.lineWidth = 1;
        ctx.strokeStyle = active;
        ctx.stroke();
        ctx.fillStyle = active;
        ctx.textBaseline = "middle";
        ctx.fillText(label, px + 6, py + ph / 2 + 1);
      }
    }
  }

  const vertex = lever ? lever[1] : -1;
  for (const idx of st.joints ?? TRACKED_JOINTS) {
    const p = pts[idx];
    if (!seen(p)) continue;
    const isV = idx === vertex;
    ctx.fillStyle = isV ? active : T.canvas;
    ctx.strokeStyle = isV ? active : st.locked ? T.valid : T.joint;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(p.x * W, p.y * H, isV ? T.jointActiveR : T.jointR, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
}

/**
 * Map landmarks normalised to the video frame into canvas space when the video
 * is shown with object-fit cover or contain (and optionally mirrored).
 */
export function fitPoints(
  pts: OverlayPoint[],
  video: { w: number; h: number },
  box: { w: number; h: number },
  mode: "cover" | "contain",
  mirror: boolean,
): OverlayPoint[] {
  if (!video.w || !video.h || !box.w || !box.h) return pts;
  const s = mode === "cover" ? Math.max(box.w / video.w, box.h / video.h) : Math.min(box.w / video.w, box.h / video.h);
  const dw = video.w * s, dh = video.h * s;
  const ox = (box.w - dw) / 2, oy = (box.h - dh) / 2;
  return pts.map((p) => {
    const x = mirror ? 1 - p.x : p.x;
    return { x: (ox + x * dw) / box.w, y: (oy + p.y * dh) / box.h, visibility: p.visibility };
  });
}
