/**
 * Exercise auto-detect on real footage (landmarks extracted with MediaPipe
 * pose_landmarker_full from the clips in tests/fixtures) and on synthetic
 * push-up / curl skeletons, for which there is no real footage yet.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { ExerciseDetector, reversals } from "../src/lib/autodetect";
import { Pose } from "../src/lib/pose";
import type { Vec } from "../src/lib/geometry";

const IDX = [11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28];

/** Fixture CSV -> [tMs, Pose | null][]. */
function loadFixture(name: string): [number, Pose | null][] {
  const lines = readFileSync(join(__dirname, "fixtures", name), "utf8").trim().split("\n");
  const [w, h] = lines[0].split("|")[1].trim().split("x").map(Number);
  return lines.slice(1).map((line) => {
    const v = line.split(",").map(Number);
    if (v.length === 1) return [v[0], null];
    const points: Vec[] = Array.from({ length: 33 }, () => [0, 0]);
    const world: Vec[] = Array.from({ length: 33 }, () => [0, 0, 0]);
    const vis = new Array(33).fill(0);
    IDX.forEach((j, k) => {
      const o = 1 + k * 6;
      points[j] = [v[o] * w, v[o + 1] * h];
      world[j] = [v[o + 2], v[o + 3], v[o + 4]];
      vis[j] = v[o + 5];
    });
    return [v[0], new Pose(points, vis, world)];
  });
}

function run(frames: [number, Pose | null][]) {
  const d = new ExerciseDetector();
  for (const [t, p] of frames) {
    const s = d.push(p, t);
    if (s.label) return { label: s.label, atMs: t };
  }
  return { label: null, atMs: null };
}

describe("auto-detect on real clips", () => {
  it.each([
    ["squat_front.csv", "squat"],
    ["lunge_walking_behind.csv", "lunge"],
    ["press_seated.csv", "press"],
  ])("%s -> %s", (file, want) => {
    const r = run(loadFixture(file));
    expect(r.label).toBe(want);
    expect(r.atMs!).toBeLessThan(8000); // press clip: first full rep ends ~7 s in
  });

  it.each([
    ["squat_front.csv", "squat"],
    ["lunge_walking_behind.csv", "lunge"],
    ["press_seated.csv", "press"],
  ])("%s gives the same answer when joined mid-set", (file, want) => {
    const frames = loadFixture(file);
    for (const skipS of [1, 2, 3, 4, 5]) {
      const r = run(frames.filter(([t]) => t >= skipS * 1000));
      expect([skipS, r.label]).toEqual([skipS, want]);
    }
  });

  it("does not lock onto a stretch", () => {
    expect(run(loadFixture("rom_forward_fold.csv")).label).toBeNull();
  });
});

// --- synthetic skeletons ------------------------------------------------------

/** Side-on 3D skeleton; angles in degrees. Units are metres, y down. */
function skeleton({ torso = 0, knee = 175, elbow = 170, upperArm = 10 }) {
  const pts: number[][] = Array.from({ length: 33 }, () => [0, 0, 0]);
  const rad = (d: number) => (d * Math.PI) / 180;
  for (const [side, z] of [[0, -0.1], [1, 0.1]] as const) {
    const hip = [0, 0, z];
    // trunk tilted forward by `torso` from vertical (towards +x)
    const sh = [hip[0] + 0.5 * Math.sin(rad(torso)), hip[1] - 0.5 * Math.cos(rad(torso)), z];
    // thigh forward, shin back so the knee angle is `knee`
    const half = (180 - knee) / 2;
    const kn = [hip[0] + 0.45 * Math.sin(rad(half)), hip[1] + 0.45 * Math.cos(rad(half)), z];
    const an = [kn[0] - 0.45 * Math.sin(rad(half)), kn[1] + 0.45 * Math.cos(rad(half)), z];
    // upper arm `upperArm` from straight down (rotating forward), forearm bent by elbow
    const ua = rad(upperArm);
    const el = [sh[0] + 0.3 * Math.sin(ua), sh[1] + 0.3 * Math.cos(ua), z];
    const fa = ua + rad(180 - elbow);
    const wr = [el[0] + 0.28 * Math.sin(fa), el[1] + 0.28 * Math.cos(fa), z];
    const [S, E, W, H, K, A] = side === 0 ? [11, 13, 15, 23, 25, 27] : [12, 14, 16, 24, 26, 28];
    pts[S] = sh; pts[E] = el; pts[W] = wr; pts[H] = hip; pts[K] = kn; pts[A] = an;
  }
  return new Pose(pts.map((p) => [p[0] * 500 + 600, p[1] * 500 + 400]), new Array(33).fill(0.95), pts);
}

function synth(make: (phase: number) => Parameters<typeof skeleton>[0], seconds = 8, periodS = 2) {
  const frames: [number, Pose | null][] = [];
  for (let t = 0; t <= seconds * 1000; t += 33) {
    const phase = (1 - Math.cos((2 * Math.PI * t) / 1000 / periodS)) / 2; // 0 top .. 1 bottom
    frames.push([t, skeleton(make(phase))]);
  }
  return frames;
}

describe("auto-detect on synthetic skeletons", () => {
  it("push-up", () => {
    // body horizontal, arms hanging under the shoulders, elbows bending
    expect(run(synth((p) => ({ torso: 85, knee: 175, upperArm: 0, elbow: 170 - 80 * p }))).label).toBe("pushup");
  });
  it("bicep curl", () => {
    expect(run(synth((p) => ({ elbow: 165 - 120 * p, upperArm: 10 }))).label).toBe("curl");
  });
  it("shoulder press", () => {
    expect(run(synth((p) => ({ elbow: 90 + 75 * (1 - p), upperArm: 95 + 70 * (1 - p) }))).label).toBe("press");
  });
  it("squat", () => {
    expect(run(synth((p) => ({ knee: 170 - 80 * p, torso: 25 * p, upperArm: 80 }))).label).toBe("squat");
  });
  it("standing still never locks", () => {
    expect(run(synth(() => ({})))).toEqual({ label: null, atMs: null });
  });
  it("needs a full rep before locking", () => {
    // knees bend once and stay down: no down-and-up cycle
    const frames = synth((p) => ({ knee: 170 - 80 * p }), 1);
    for (let t = 1033; t < 6000; t += 33) frames.push([t, skeleton({ knee: 90 })]);
    expect(run(frames).label).toBeNull();
  });
});

describe("reversals", () => {
  it("counts down-and-up cycles with hysteresis", () => {
    expect(reversals([170, 160, 120, 90, 120, 165], 40)).toBe(1);
    expect(reversals([170, 160, 120, 90, 95, 100], 40)).toBe(0);
    expect(reversals([170, 90, 170, 90, 170], 40)).toBe(3);
    expect(reversals([170, 165, 172, 168], 20)).toBe(0);
  });
});
