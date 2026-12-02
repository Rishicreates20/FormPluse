// Pose detection off the main thread. Video Check sends one ImageBitmap per frame
// and gets raw landmarks back; smoothing and rep logic stay on the page.
// The MediaPipe bundle and WASM are copied into /mediapipe by scripts/copy-wasm.mjs.
import { FilesetResolver, PoseLandmarker } from "/mediapipe/vision_bundle.mjs";

let landmarker = null;
const plain = (lms) => lms?.map((l) => ({ x: l.x, y: l.y, z: l.z, visibility: l.visibility }));

self.onmessage = async ({ data }) => {
  const { id } = data;
  try {
    if (data.type === "init") {
      // Module workers can't importScripts, so load the ES-module build of the WASM loader.
      const fileset = await FilesetResolver.forVisionTasks(data.wasmBase, true);
      const make = (delegate) =>
        PoseLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: data.model, delegate },
          runningMode: "VIDEO",
          numPoses: 1,
          minPoseDetectionConfidence: 0.5,
          minPosePresenceConfidence: 0.5,
          minTrackingConfidence: 0.5,
        });
      let delegate = "GPU";
      try {
        landmarker = await make("GPU");
      } catch {
        delegate = "CPU";
        landmarker = await make("CPU");
      }
      self.postMessage({ id, ok: true, delegate });
    } else if (data.type === "frame") {
      const r = landmarker.detectForVideo(data.bitmap, data.ts);
      data.bitmap.close();
      self.postMessage({ id, ok: true, lms: plain(r.landmarks?.[0]), world: plain(r.worldLandmarks?.[0]) });
    } else if (data.type === "close") {
      landmarker?.close();
      self.close();
    }
  } catch (e) {
    data.bitmap?.close?.();
    self.postMessage({ id, ok: false, error: String(e?.message ?? e) });
  }
};
