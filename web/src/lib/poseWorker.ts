/**
 * Pose Landmarker in a Web Worker, so model start-up and per-frame inference never
 * block the page (taps, scrolling and progress keep updating while a video is analysed).
 * Same output as PoseEngine: landmarks are smoothed here with the same One-Euro filters.
 */
import { OneEuroFilter } from "./geometry";
import { MODEL_URLS, smoothFrame, type ModelVariant, type PoseFrame, type RawLandmark } from "./poseEngine";

type Reply = { id: number; ok: boolean; error?: string; delegate?: "GPU" | "CPU"; lms?: RawLandmark[]; world?: RawLandmark[] };

export class PoseWorkerEngine {
  private lastTs = -1;
  private fPts = new OneEuroFilter(1.5, 0.05);
  private fWorld = new OneEuroFilter(1.5, 0.05 * 100);
  private seq = 0;
  private pending = new Map<number, { resolve: (r: Reply) => void; reject: (e: Error) => void }>();
  delegate: "GPU" | "CPU" = "GPU";

  private constructor(private worker: Worker) {
    worker.onmessage = ({ data }: MessageEvent<Reply>) => {
      const p = this.pending.get(data.id);
      if (!p) return;
      this.pending.delete(data.id);
      if (data.ok) p.resolve(data);
      else p.reject(new Error(data.error ?? "Pose worker failed"));
    };
    worker.onerror = (e) => this.failAll(new Error(e.message || "Pose worker crashed"));
  }

  get filters() {
    return { pts: this.fPts, world: this.fWorld };
  }

  static supported(): boolean {
    return typeof Worker !== "undefined" && typeof createImageBitmap !== "undefined" && typeof OffscreenCanvas !== "undefined";
  }

  static async create(variant: ModelVariant = "full", timeoutMs = 90_000): Promise<PoseWorkerEngine> {
    if (!PoseWorkerEngine.supported()) throw new Error("Web Workers unavailable");
    const engine = new PoseWorkerEngine(new Worker("/workers/pose-worker.mjs", { type: "module" }));
    try {
      const r = await engine.call(
        { type: "init", wasmBase: `${location.origin}/mediapipe/wasm`, model: MODEL_URLS[variant] },
        [],
        timeoutMs,
      );
      engine.delegate = r.delegate ?? "GPU";
      return engine;
    } catch (e) {
      engine.close();
      throw e;
    }
  }

  /** Detect on the video's current frame. tMs must increase; it is clamped if not. */
  async process(video: HTMLVideoElement, tMs: number): Promise<PoseFrame | null> {
    const ts = Math.max(Math.round(tMs), this.lastTs + 1);
    this.lastTs = ts;
    const bitmap = await createImageBitmap(video);
    const r = await this.call({ type: "frame", bitmap, ts }, [bitmap], 30_000);
    return smoothFrame(this, r.lms, r.world, video.videoWidth, video.videoHeight, ts);
  }

  close() {
    try {
      this.worker.postMessage({ type: "close", id: -1 });
    } catch {
      /* already gone */
    }
    setTimeout(() => this.worker.terminate(), 1000);
    this.failAll(new Error("Pose worker closed"));
  }

  private call(msg: Record<string, unknown>, transfer: Transferable[], timeoutMs: number): Promise<Reply> {
    const id = ++this.seq;
    return new Promise<Reply>((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error("Pose worker timed out"));
      }, timeoutMs);
      this.pending.set(id, {
        resolve: (r) => (clearTimeout(timer), resolve(r)),
        reject: (e) => (clearTimeout(timer), reject(e)),
      });
      this.worker.postMessage({ ...msg, id }, transfer);
    });
  }

  private failAll(e: Error) {
    for (const p of this.pending.values()) p.reject(e);
    this.pending.clear();
  }
}
