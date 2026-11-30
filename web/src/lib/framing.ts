/**
 * Camera setup guidance: before a set, check that the needed body parts are in
 * frame, the person is big enough, and (for side-view exercises) side-on.
 * Most bad counts come from bad framing, so this runs live before each set.
 * Points are normalised image coordinates (0..1).
 */
import type { Vec } from "./geometry";
import type { ExerciseId } from "./exercises";
import { NOSE, SIDES } from "./pose";

export interface FramingCheck {
  ok: boolean;
  issues: string[];
}

const L = SIDES.left, R = SIDES.right;
const FULL_BODY = [NOSE, L.shoulder, R.shoulder, L.hip, R.hip, L.knee, R.knee, L.ankle, R.ankle];
const UPPER_BODY = [NOSE, L.shoulder, R.shoulder, L.hip, R.hip, L.elbow, R.elbow, L.wrist, R.wrist];

const NEEDS: Record<ExerciseId, { ids: number[]; anySide: boolean; sideOn: boolean; what: string }> = {
  squat: { ids: FULL_BODY, anySide: true, sideOn: false, what: "head to feet" },
  lunge: { ids: FULL_BODY, anySide: true, sideOn: false, what: "head to feet" },
  pushup: { ids: FULL_BODY, anySide: true, sideOn: true, what: "head to feet" },
  curl: { ids: UPPER_BODY, anySide: true, sideOn: true, what: "head to hips, arms included" },
  press: { ids: UPPER_BODY, anySide: true, sideOn: true, what: "head to hips, hands overhead included" },
};

const MARGIN = 0.02;
const VIS = 0.6;

export function checkFraming(
  exercise: ExerciseId,
  points: Vec[] | null,
  visibility: number[] | null,
  aspect = 1, // frame width / height, to compare x and y distances fairly
): FramingCheck {
  if (!points || !visibility) return { ok: false, issues: ["Step into view"] };
  const need = NEEDS[exercise];
  const issues: string[] = [];
  const inFrame = (i: number) =>
    visibility[i] >= VIS &&
    points[i][0] > MARGIN && points[i][0] < 1 - MARGIN &&
    points[i][1] > MARGIN && points[i][1] < 1 - MARGIN;

  // A side-on body hides the far limbs, so accept either side for paired joints.
  const pairs = new Map<number, number>([
    [L.shoulder, R.shoulder], [L.hip, R.hip], [L.knee, R.knee], [L.ankle, R.ankle],
    [L.elbow, R.elbow], [L.wrist, R.wrist],
  ]);
  const missing = need.ids.filter((i) => {
    if (inFrame(i)) return false;
    const twin = pairs.get(i) ?? [...pairs].find(([, r]) => r === i)?.[0];
    return !(need.anySide && twin !== undefined && inFrame(twin));
  });
  if (missing.length) {
    const lowerMissing = missing.some((i) => [L.knee, R.knee, L.ankle, R.ankle].includes(i));
    const headMissing = missing.includes(NOSE);
    if (lowerMissing && headMissing) issues.push("Step back so your whole body fits");
    else if (lowerMissing) issues.push("Step back or tilt the camera down: your feet are cut off");
    else if (headMissing) issues.push("Tilt the camera up: your head is cut off");
    else issues.push(`Get ${need.what} in frame`);
  }

  // Too small: the visible body should fill a decent part of the frame.
  const ys = need.ids.filter((i) => visibility[i] >= VIS).map((i) => points[i][1]);
  if (!missing.length && ys.length && Math.max(...ys) - Math.min(...ys) < 0.3) {
    issues.push("Move closer to the camera");
  }

  if (need.sideOn && visibility[L.shoulder] >= VIS && visibility[R.shoulder] >= VIS) {
    // Same rule as the engine's frontal test: shoulders wider than half the
    // torso length means the person is facing the camera.
    const px = (i: number) => [points[i][0] * aspect, points[i][1]];
    const mid = (a: number, b: number) => [(px(a)[0] + px(b)[0]) / 2, (px(a)[1] + px(b)[1]) / 2];
    const shoulderW = Math.abs(px(L.shoulder)[0] - px(R.shoulder)[0]);
    const [sx, sy] = mid(L.shoulder, R.shoulder);
    const [hx, hy] = mid(L.hip, R.hip);
    const torso = Math.hypot(sx - hx, sy - hy) || 1e-3;
    if (shoulderW > 0.5 * torso) issues.push("Turn side-on to the camera");
  }

  return { ok: issues.length === 0, issues };
}
