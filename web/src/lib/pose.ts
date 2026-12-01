/** BlazePose landmark layout and a frame-level Pose container (port of fitspot/pose.py). */
import type { Vec } from "./geometry";

export const NOSE = 0;
export const L_SHOULDER = 11, R_SHOULDER = 12;
export const L_ELBOW = 13, R_ELBOW = 14;
export const L_WRIST = 15, R_WRIST = 16;
export const L_HIP = 23, R_HIP = 24;
export const L_KNEE = 25, R_KNEE = 26;
export const L_ANKLE = 27, R_ANKLE = 28;
export const L_FOOT = 31, R_FOOT = 32;

export type JointName = "shoulder" | "elbow" | "wrist" | "hip" | "knee" | "ankle" | "foot";
export type Side = "left" | "right";

export const SIDES: Record<Side, Record<JointName, number>> = {
  left: { shoulder: L_SHOULDER, elbow: L_ELBOW, wrist: L_WRIST, hip: L_HIP, knee: L_KNEE, ankle: L_ANKLE, foot: L_FOOT },
  right: { shoulder: R_SHOULDER, elbow: R_ELBOW, wrist: R_WRIST, hip: R_HIP, knee: R_KNEE, ankle: R_ANKLE, foot: R_FOOT },
};
export const SIDE_NAMES: Side[] = ["left", "right"];

/** Skeleton edges for drawing (body only; face points skipped). */
export const SKELETON: [number, number][] = [
  [11, 12], [11, 13], [13, 15], [12, 14], [14, 16],
  [15, 17], [15, 19], [15, 21], [17, 19],
  [16, 18], [16, 20], [16, 22], [18, 20],
  [11, 23], [12, 24], [23, 24],
  [23, 25], [25, 27], [27, 29], [29, 31], [27, 31],
  [24, 26], [26, 28], [28, 30], [30, 32], [28, 32],
];

/**
 * Landmarks for one person in one frame.
 *   points: 33 pixel coordinates [x, y]
 *   visibility: 33 confidences 0..1
 *   world: optional 33 world landmarks [x, y, z] in metres, hip-centred.
 */
export class Pose {
  constructor(
    public points: Vec[],
    public visibility: number[],
    public world: Vec[] | null = null,
  ) {}

  xy(i: number): Vec {
    return this.points[i];
  }

  visible(idxs: number[], thresh = 0.5): boolean {
    return idxs.every((i) => this.visibility[i] >= thresh);
  }
}
