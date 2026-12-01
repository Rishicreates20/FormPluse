/**
 * MediaPipe Pose Landmarker running fully in the browser (WASM + WebGL).
 * No video frames leave the device: the model and WASM runtime are the only
 * downloads. Keypoints are smoothed with One-Euro filters, as in fitspot/pose.py.
 */
import { FilesetResolver, PoseLandmarker } from "@mediapipe/tasks-vision";
import { OneEuroFilter, type Vec } from "./geometry";
import { Pose } from "./pose";

export const MODEL_URLS = {
  lite: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/latest/pose_landmarker_lite.task",
  full: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task",
} as const;
export type ModelVariant = keyof typeof MODEL_URLS;

/** WASM files are copied from node_modules into public/ by scripts/copy-wasm.mjs. */
const WASM_BASE = "/mediapipe/wasm";

export interface PoseFrame {
  pose: Pose; // pixel coordinates in the video's intrinsic size (smoothed)
  norm: Vec[]; // normalised 0..1 image coordinates (smoothed)
  visibility: number[];
}

export class PoseEngine {
  private lastTs = -1;
  private fPts = new OneEuroFilter(1.5, 0.05); // pixel space, same settings as the Python engine
  private fWorld = new OneEuroFilter(1.5, 0.05 * 100); // world units are metres
  delegate: "GPU" | "CPU" = "GPU";

  private constructor(private landmarker: PoseLandmarker) {}

  static async create(variant: ModelVariant = "full"): Promise<PoseEngine> {
    const fileset = await FilesetResolver.forVisionTasks(WASM_BASE);
    const make = (delegate: "GPU" | "CPU") =>
      PoseLandmarker.createFromOptions(fileset, {
        baseOptions: { modelAssetPath: MODEL_URLS[variant], delegate },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5,
      });
    try {
      return new PoseEngine(await make("GPU"));
    } catch (err) {
      console.warn("GPU delegate unavailable, falling back to CPU", err);
      const engine = new PoseEngine(await make("CPU"));
      engine.delegate = "CPU";
      return engine;
    }
  }

  /** Run on the current video frame. tMs must increase; it is clamped if not. */
  process(video: HTMLVideoElement, tMs: number): PoseFrame | null {
    const ts = Math.max(Math.round(tMs), this.lastTs + 1);
    this.lastTs = ts;
    const result = this.landmarker.detectForVideo(video, ts);
    const lms = result.landmarks?.[0];
    if (!lms?.length) {
      this.fPts.reset();
      this.fWorld.reset();
      return null;
    }
    const w = video.videoWidth || 1;
    const h = video.videoHeight || 1;
    const t = ts / 1000;
    const flat = this.fPts.filter(lms.flatMap((l) => [l.x * w, l.y * h]), t);
    const points: Vec[] = lms.map((_, i) => [flat[2 * i], flat[2 * i + 1]]);
    const norm: Vec[] = points.map(([x, y]) => [x / w, y / h]);
    const visibility = lms.map((l) => l.visibility ?? 1);
    let world: Vec[] | null = null;
    const wl = result.worldLandmarks?.[0];
    if (wl?.length) {
      const flatW = this.fWorld.filter(wl.flatMap((l) => [l.x, l.y, l.z]), t);
      world = wl.map((_, i) => [flatW[3 * i], flatW[3 * i + 1], flatW[3 * i + 2]]);
    }
    return { pose: new Pose(points, visibility, world), norm, visibility };
  }

  /** Call when switching sources so timestamps and filters start fresh. */
  reset() {
    this.fPts.reset();
    this.fWorld.reset();
  }

  close() {
    this.landmarker.close();
  }
}
