// Copies the MediaPipe WASM runtime (and the ES-module bundle for the pose worker) into public/ so it is served from our own
// origin (no third-party CDN at runtime). Runs on postinstall.
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "@mediapipe", "tasks-vision", "wasm");
const dest = join(root, "public", "mediapipe", "wasm");
if (!existsSync(src)) {
  console.warn("copy-wasm: @mediapipe/tasks-vision not installed yet, skipping");
  process.exit(0);
}
mkdirSync(dest, { recursive: true });
cpSync(src, dest, { recursive: true });
// The pose Web Worker (public/workers/pose-worker.mjs) imports the ES-module bundle from here.
cpSync(join(src, "..", "vision_bundle.mjs"), join(dest, "..", "vision_bundle.mjs"));
console.log(`copy-wasm: copied MediaPipe WASM and bundle to ${dirname(dest)}`);
