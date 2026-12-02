/**
 * Preview-only data from the FormPulse design system: a synthetic side-on
 * squat run through the spec's SquatFormEngine, and a 12-rep sample set.
 * Used on Home to show the live HUD and Set Review; never saved as user data.
 */
import type { OverlayPoint } from "./fpOverlay";
import type { FaultMark, RepRecord, TelemetrySnapshot } from "./telemetry";

interface P3 extends OverlayPoint {
  z?: number;
}

function jointAngle(a: P3, b: P3, c: P3) {
  const ux = a.x - b.x, uy = a.y - b.y, uz = (a.z ?? 0) - (b.z ?? 0);
  const vx = c.x - b.x, vy = c.y - b.y, vz = (c.z ?? 0) - (b.z ?? 0);
  const mu = Math.hypot(ux, uy, uz), mv = Math.hypot(vx, vy, vz);
  if (mu * mv < 1e-6) return 180;
  return (Math.acos(Math.min(1, Math.max(-1, (ux * vx + uy * vy + uz * vz) / (mu * mv)))) * 180) / Math.PI;
}

function torsoLean(sh: P3, hip: P3) {
  const dx = sh.x - hip.x, dy = hip.y - sh.y, dz = (sh.z ?? 0) - (hip.z ?? 0);
  return (Math.atan2(Math.hypot(dx, dz), Math.max(1e-6, Math.abs(dy))) * 180) / Math.PI;
}

class SquatFormEngine {
  phase = "READY";
  validReps = 0;
  partialReps = 0;
  minAngle = 180;
  repStart = 0;
  repFaults = new Set<string>();
  history: RepRecord[] = [];
  torsoFrames = 0;
  constructor(private setNumber: number) {}

  frame(world: P3[], t: number): TelemetrySnapshot {
    const knee = jointAngle(world[23], world[25], world[27]);
    const torso = torsoLean(world[11], world[23]);
    const conf = Math.min(world[23].visibility ?? 0, world[25].visibility ?? 0, world[27].visibility ?? 0);
    const inRep = this.phase !== "READY";
    this.torsoFrames = inRep && torso > 45 ? this.torsoFrames + 1 : Math.max(0, this.torsoFrames - 1);
    let fault: TelemetrySnapshot["activeFault"] = null;
    if (this.torsoFrames >= 8) {
      this.repFaults.add("TORSO_LEAN");
      fault = { code: "TORSO_LEAN", cue: "CHEST UP", detail: `Torso ${Math.round(torso)}° (limit 45°)` };
    }
    switch (this.phase) {
      case "READY":
        if (knee < 150 && conf >= 0.7) {
          this.phase = "LOWERING";
          this.minAngle = knee;
          this.repStart = t;
          this.repFaults.clear();
        }
        break;
      case "LOWERING":
        this.minAngle = Math.min(this.minAngle, knee);
        if (knee <= 95) this.phase = "BOTTOM";
        else if (knee > this.minAngle + 15) this.phase = "DRIVING";
        break;
      case "BOTTOM":
        this.minAngle = Math.min(this.minAngle, knee);
        if (knee > 110) this.phase = "DRIVING";
        break;
      case "DRIVING":
        if (knee >= 160) {
          const rec: RepRecord = {
            repNumber: this.validReps + this.partialReps + 1,
            minAngle: Math.round(this.minAngle),
            tempoSec: Number(Math.max(0.4, (t - this.repStart) / 1000).toFixed(1)),
            timestampSec: Math.round(t / 1000),
            isValid: this.minAngle <= 95,
            faults: [],
          };
          if (rec.isValid) this.validReps++;
          else {
            this.partialReps++;
            this.repFaults.add("SHALLOW_DEPTH");
          }
          rec.faults = [...this.repFaults];
          this.history.push(rec);
          this.phase = "READY";
          this.minAngle = 180;
        }
        break;
    }
    return {
      exercise: "SQUAT",
      setNumber: this.setNumber,
      elapsedSec: Math.floor(t / 1000),
      validReps: this.validReps,
      partialReps: this.partialReps,
      phase: this.phase,
      primaryAngle: knee,
      targetAngle: 95,
      startAngle: 170,
      torsoAngle: torso,
      torsoLimit: 45,
      kneesAligned: true,
      tempoSec: this.phase === "READY" ? 0 : Math.max(0, (t - this.repStart) / 1000),
      confidence: conf,
      activeFault: fault,
    };
  }
}

const DEMO_REPS = [
  { bottom: 90, lean: 0.36 }, { bottom: 88, lean: 0.36 }, { bottom: 108, lean: 0.33 },
  { bottom: 91, lean: 0.48 }, { bottom: 89, lean: 0.36 }, { bottom: 93, lean: 0.36 },
];
const REP_MS = 3000;
const smooth = (t: number) => {
  t = Math.min(1, Math.max(0, t));
  return t * t * (3 - 2 * t);
};

function demoKnee(t: number) {
  const rep = DEMO_REPS[Math.floor(t / REP_MS) % DEMO_REPS.length];
  const u = (t % REP_MS) / REP_MS, top = 172, b = rep.bottom;
  let k: number;
  if (u < 0.12) k = top;
  else if (u < 0.5) k = top - (top - b) * smooth((u - 0.12) / 0.38);
  else if (u < 0.6) k = b;
  else if (u < 0.92) k = b + (top - b) * smooth((u - 0.6) / 0.32);
  else k = top;
  return { knee: k, lean: rep.lean };
}

export function squatPose(kneeDeg: number, leanK = 0.36, aspect = 9 / 16) {
  const rad = Math.PI / 180, bend = 180 - kneeDeg;
  const phiS = bend * 0.45 * rad, phiT = bend * 0.55 * rad;
  const L = 0.135, ax = 0.42 * aspect, ay = 0.71;
  const Ank = [ax, ay];
  const Kn = [ax + L * Math.sin(phiS), ay - L * Math.cos(phiS)];
  const Hp = [Kn[0] - L * Math.sin(phiT), Kn[1] - L * Math.cos(phiT)];
  const tau = (8 + bend * leanK) * rad;
  const Sh = [Hp[0] + 1.2 * L * Math.sin(tau), Hp[1] - 1.2 * L * Math.cos(tau)];
  const arm = (35 + bend * 0.55) * rad;
  const El = [Sh[0] + 0.6 * L * Math.sin(arm), Sh[1] + 0.6 * L * Math.cos(arm)];
  const Wr = [El[0] + 0.56 * L * Math.sin(arm + 8 * rad), El[1] + 0.56 * L * Math.cos(arm + 8 * rad)];
  const Ft = [ax + 0.36 * L, ay + 0.006], Hl = [ax - 0.14 * L, ay + 0.004];
  const Ns = [Sh[0] + 0.45 * L * Math.sin(tau) + 0.016, Sh[1] - 0.45 * L * Math.cos(tau)];
  const pts: P3[] = Array.from({ length: 33 }, () => ({ x: Hp[0], y: Hp[1], z: 0, visibility: 0 }));
  const near: Record<number, number[]> = { 0: Ns, 11: Sh, 13: El, 15: Wr, 23: Hp, 25: Kn, 27: Ank, 29: Hl, 31: Ft };
  const far: Record<number, number[]> = { 12: Sh, 14: El, 16: Wr, 24: Hp, 26: Kn, 28: Ank, 30: Hl, 32: Ft };
  for (const k of Object.keys(near)) pts[+k] = { x: near[+k][0], y: near[+k][1], z: 0, visibility: 0.97 };
  for (const k of Object.keys(far)) pts[+k] = { x: far[+k][0] - 0.012, y: far[+k][1] - 0.004, z: 0, visibility: 0.9 };
  return { world: pts, image: pts.map((p) => ({ x: p.x / aspect, y: p.y, visibility: p.visibility })) };
}

export function createSquatDemo(setNumber = 3, maxReps = 12) {
  let simT = 0, last: number | null = null, engine: SquatFormEngine | null = null;
  let aspect = 9 / 16;
  const reset = () => {
    simT = 0;
    engine = new SquatFormEngine(setNumber);
  };
  return {
    setAspect(a: number) {
      if (a > 0) aspect = a;
    },
    frame(nowMs: number) {
      if (!engine) reset();
      // At most 50 ms per frame, so a throttled tab slows the demo instead of skipping reps.
      if (last !== null) simT += Math.min(50, Math.max(0, nowMs - last));
      last = nowMs;
      const d = demoKnee(simT);
      const pose = squatPose(d.knee, d.lean, aspect);
      const tel = engine!.frame(pose.world, simT);
      if (tel.validReps + tel.partialReps >= maxReps && tel.phase === "READY") reset();
      return { telemetry: tel, landmarks: pose.image };
    },
  };
}

export const SAMPLE_REPS: RepRecord[] = [
  { repNumber: 1, isValid: true, minAngle: 92, tempoSec: 2.1, faults: [], timestampSec: 4 },
  { repNumber: 2, isValid: true, minAngle: 90, tempoSec: 2.0, faults: [], timestampSec: 10 },
  { repNumber: 3, isValid: false, minAngle: 108, tempoSec: 1.7, faults: ["SHALLOW_DEPTH"], timestampSec: 16 },
  { repNumber: 4, isValid: true, minAngle: 89, tempoSec: 2.2, faults: [], timestampSec: 22 },
  { repNumber: 5, isValid: true, minAngle: 91, tempoSec: 2.0, faults: [], timestampSec: 28 },
  { repNumber: 6, isValid: true, minAngle: 93, tempoSec: 2.1, faults: [], timestampSec: 34 },
  { repNumber: 7, isValid: true, minAngle: 88, tempoSec: 2.3, faults: [], timestampSec: 40 },
  { repNumber: 8, isValid: true, minAngle: 94, tempoSec: 2.0, faults: [], timestampSec: 46 },
  { repNumber: 9, isValid: true, minAngle: 90, tempoSec: 2.4, faults: ["TORSO_LEAN"], timestampSec: 52 },
  { repNumber: 10, isValid: true, minAngle: 91, tempoSec: 2.5, faults: ["TORSO_LEAN"], timestampSec: 58 },
  { repNumber: 11, isValid: true, minAngle: 93, tempoSec: 2.6, faults: ["TORSO_LEAN"], timestampSec: 64 },
  { repNumber: 12, isValid: false, minAngle: 112, tempoSec: 1.9, faults: ["SHALLOW_DEPTH"], timestampSec: 70 },
];

export const SAMPLE_FAULTS: FaultMark[] = [
  { timestampSec: 15.2, code: "SHALLOW_DEPTH", label: "Shallow depth" },
  { timestampSec: 51.0, code: "TORSO_LEAN", label: "Torso lean" },
  { timestampSec: 57.1, code: "TORSO_LEAN", label: "Torso lean" },
  { timestampSec: 63.3, code: "TORSO_LEAN", label: "Torso lean" },
  { timestampSec: 69.4, code: "SHALLOW_DEPTH", label: "Shallow depth" },
];
