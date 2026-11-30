/**
 * Port of tests/test_logic.py: kinematics, rep FSM, fault engine, metrics,
 * voice throttle, plus framing guidance. Synthetic skeletons, no camera.
 */
import { describe, expect, it } from "vitest";
import { angleFromVertical, jointAngle, OneEuroFilter, type Vec } from "../src/lib/geometry";
import { Pose, SIDES, NOSE, type JointName, type Side } from "../src/lib/pose";
import {
  BicepCurl, Exercise, graded, Lunge, PushUp, RepCounter, ShoulderPress, Squat,
  type Fault, type FrameResult, type RepEvent,
} from "../src/lib/exercises";
import { VoiceCoach } from "../src/lib/voice";
import { checkFraming } from "../src/lib/framing";

const DT = 1000 / 30;

describe("kinematics", () => {
  it("joint angle 2D and 3D", () => {
    expect(jointAngle([0, 0], [1, 0], [2, 0])).toBeCloseTo(180);
    expect(jointAngle([0, 1], [0, 0], [1, 0])).toBeCloseTo(90);
    expect(jointAngle([0, 1, 0], [0, 0, 0], [0, 0, 1])).toBeCloseTo(90);
    expect(jointAngle([0, 0], [0, 0], [1, 0])).toBeNaN();
  });

  it("angle from vertical", () => {
    expect(angleFromVertical([0, 0], [0, 10])).toBeCloseTo(0);
    expect(angleFromVertical([10, 10], [0, 10])).toBeCloseTo(90);
  });

  it("one-euro filters jitter but follows fast motion", () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;
    const f = new OneEuroFilter(1.0, 0.05);
    const noisy = Array.from({ length: 200 }, () => 100 + 5 * rand());
    const out = noisy.map((x, i) => f.filter([x], i / 30)[0]);
    const std = (xs: number[]) => {
      const m = xs.reduce((a, b) => a + b, 0) / xs.length;
      return Math.sqrt(xs.reduce((a, b) => a + (b - m) ** 2, 0) / xs.length);
    };
    expect(std(out.slice(50))).toBeLessThan(std(noisy.slice(50)) / 2);
    const g = new OneEuroFilter(1.0, 0.05);
    const vals = [
      ...Array.from({ length: 10 }, (_, i) => g.filter([0], i / 30)[0]),
      ...Array.from({ length: 5 }, (_, i) => g.filter([100], (10 + i) / 30)[0]),
    ];
    expect(vals.at(-1)!).toBeGreaterThan(80);
  });
});

// --- rep FSM -----------------------------------------------------------------

const squatCounter = () => new RepCounter(160, 150, 95, 120, 125);

function feed(c: RepCounter, angles: number[]) {
  const events: RepEvent[] = [];
  angles.forEach((a, i) => {
    const e = c.update(a, i * DT);
    if (e) events.push(e);
  });
  return events;
}

const range = (start: number, stop: number, step: number) => {
  const out: number[] = [];
  for (let v = start; step > 0 ? v < stop : v > stop; v += step) out.push(v);
  return out;
};
/** Python's cycle(top, bottom, step): down then back up. */
const cycle = (top: number, bottom: number, step = 5) => [...range(top, bottom, -step), ...range(bottom, top + step, step)];

describe("rep FSM", () => {
  it("valid, partial and aborted reps", () => {
    const c = squatCounter();
    const events = feed(c, [...cycle(170, 85), ...cycle(170, 110), ...cycle(170, 140)]);
    expect(c.reps).toBe(1);
    expect(c.partials).toBe(1);
    expect(events).toEqual(["started", "rep", "started", "partial", "started", "aborted"]);
    const rec = c.records[0];
    expect(rec.valid).toBe(true);
    expect(rec.extremeAngle).toBeLessThanOrEqual(95);
    expect(rec.romDeg).toBeGreaterThanOrEqual(80);
    expect(rec.durationS).toBeGreaterThan(0);
  });

  it("follows the spec's state path", () => {
    const c = squatCounter();
    const seen: string[] = [];
    for (const a of cycle(170, 85)) {
      c.update(a);
      if (seen.at(-1) !== c.state) seen.push(c.state);
    }
    expect(seen).toEqual(["UP", "DESCENDING", "BOTTOM", "ASCENDING", "UP"]);
  });

  it("needs the start position and visibility", () => {
    const c = squatCounter();
    feed(c, [...range(120, 80, -5), ...range(80, 175, 5)]);
    expect(c.reps).toBe(0);
    const c2 = squatCounter();
    for (let i = 0; i < 5; i++) c2.update(170, 0, false);
    expect(c2.state).toBe("IDLE");
  });

  it("ignores jitter near the top", () => {
    const c = squatCounter();
    feed(c, Array(5).fill([170, 155, 165, 152, 170]).flat());
    expect(c.reps + c.partials).toBe(0);
  });

  it("handles increasing movements", () => {
    const c = new RepCounter(95, 110, 165, 140, 140, false);
    feed(c, [...range(80, 176, 5), ...range(175, 79, -5), ...range(80, 156, 5), ...range(155, 79, -5)]);
    expect(c.reps).toBe(1);
    expect(c.partials).toBe(1);
  });
});

// --- synthetic skeletons -------------------------------------------------------

const add = (a: Vec, b: Vec) => a.map((v, i) => v + b[i]);
const scale = (a: Vec, k: number) => a.map((v) => v * k);
const unit = (a: Vec) => scale(a, 1 / Math.hypot(a[0], a[1]));
function rotate(u: Vec, deg: number): Vec {
  const t = (deg * Math.PI) / 180;
  return [u[0] * Math.cos(t) - u[1] * Math.sin(t), u[0] * Math.sin(t) + u[1] * Math.cos(t)];
}

function makePose(joints: Partial<Record<JointName, Vec>>, side: Side = "left"): Pose {
  const pts: Vec[] = Array.from({ length: 33 }, () => [0, 0]);
  const vis = Array(33).fill(0);
  for (const [name, xy] of Object.entries(joints)) {
    const i = SIDES[side][name as JointName];
    pts[i] = xy!;
    vis[i] = 0.99;
  }
  return new Pose(pts, vis);
}

function armPose(elbowDeg: number, elbowOff: Vec = [0, 120], shoulder: Vec = [300, 200], hip: Vec = [300, 450]) {
  const elbow = add(shoulder, elbowOff);
  const u = unit(elbowOff);
  const wrist = add(elbow, scale(rotate(u, -(180 - elbowDeg)), 110));
  return makePose({ shoulder, elbow, wrist, hip });
}

const run = (ex: Exercise, poses: Pose[]): FrameResult[] => poses.map((p, i) => ex.update(p, i * DT));
const repeat = <T,>(xs: T[], n: number) => Array(n).fill(xs).flat() as T[];

describe("exercises", () => {
  it("curl counts clean reps and flags elbow drift", () => {
    let ex: Exercise = new BicepCurl();
    run(ex, repeat(cycle(175, 35, 5).map((a) => armPose(a)), 3));
    expect(ex.reps).toBe(3);
    expect(ex.goodReps).toBe(3);

    ex = new BicepCurl();
    const res = run(ex, cycle(175, 35, 5).map((a) => armPose(a, [90, 85])));
    expect(ex.reps).toBe(1);
    expect(ex.goodReps).toBe(0);
    expect(res.some((r) => r.faults.some((f) => f.code === "ELBOW_DRIFT" && f.severity === "CRITICAL"))).toBe(true);
    expect(ex.summary().fault_breakdown).toEqual({ ELBOW_DRIFT: 1 });
  });

  it("curl partial is an incomplete contraction", () => {
    const ex = new BicepCurl();
    run(ex, cycle(175, 70, 5).map((a) => armPose(a)));
    expect(ex.reps).toBe(0);
    expect(ex.partials).toBe(1);
    expect(ex.events[0].fault_code).toBe("INCOMPLETE_CONTRACTION");
  });

  function squatPose(kneeDeg: number, leanDeg = 10) {
    const ankle: Vec = [300, 600];
    const knee = add(ankle, [40, -150]);
    const v = unit(add(ankle, scale(knee, -1)));
    const hip = add(knee, scale(rotate(v, kneeDeg), 160));
    const lt = (leanDeg * Math.PI) / 180;
    const shoulder = add(hip, [200 * Math.sin(lt), -200 * Math.cos(lt)]);
    return makePose({ ankle, knee, hip, shoulder, foot: add(ankle, [60, 5]) });
  }

  it("squat counts partials and forward lean", () => {
    const ex = new Squat();
    run(ex, cycle(178, 85, 4).map((a) => squatPose(a)));
    expect(ex.reps).toBe(1);
    expect(ex.goodReps).toBe(1);
    run(ex, cycle(178, 110, 4).map((a) => squatPose(a)));
    expect(ex.partials).toBe(1);
    run(ex, cycle(178, 85, 4).map((a) => squatPose(a, 65)));
    const s = ex.summary();
    expect(s.valid_reps).toBe(2);
    expect(s.good_form_reps).toBe(1);
    expect(s.fault_breakdown).toEqual({ SHALLOW_DEPTH: 1, FORWARD_LEAN: 1 });
    expect(s.form_score).toBeCloseTo((100 + 25 + 50) / 3, 1);
    expect(s.avg_rom_deg!).toBeGreaterThan(80);
    expect(s.time_under_tension_sec).toBeGreaterThan(0);
  });

  it("squat flags knee valgus from the front", () => {
    const L = SIDES.left, R = SIDES.right;
    const frontal = (cave: number) => {
      const p = squatPose(170, 5);
      const ankleW = 160, ankleY = 600, cx = 300, kneeW = ankleW * (1 - cave);
      for (const [side, sign] of [[L, 1], [R, -1]] as const) {
        p.points[side.ankle] = [cx + (sign * ankleW) / 2, ankleY];
        p.points[side.knee] = [cx + (sign * kneeW) / 2, ankleY - 150];
        p.points[side.shoulder] = [cx + sign * 90, p.points[L.hip][1] - 200];
        for (const k of ["ankle", "knee", "shoulder"] as const) p.visibility[side[k]] = 0.99;
      }
      return p;
    };
    const ex = new Squat("left", false);
    const angles = cycle(178, 85, 4);
    let i = 0;
    ex.angleFor = () => angles[i++];
    const res = run(ex, angles.map(() => frontal(0.45)));
    expect(res.some((r) => r.faults.some((f) => f.code === "KNEE_VALGUS" && f.severity === "CRITICAL"))).toBe(true);
  });

  function pushupPose(elbowDeg: number, sag: number) {
    const ankle: Vec = [100, 400], shoulder: Vec = [500, 300];
    const hip = add(scale(add(ankle, shoulder), 0.5), [0, sag]);
    const elbow = add(shoulder, [0, 70]);
    const wrist = add(elbow, scale(rotate([0, 1], -(180 - elbowDeg)), 70));
    return makePose({ shoulder, hip, ankle, elbow, wrist });
  }

  it("push-up flags hip sag and pike", () => {
    const ex = new PushUp();
    const res = run(ex, [
      ...cycle(175, 75, 5).map((a) => pushupPose(a, 0)),
      ...cycle(175, 75, 5).map((a) => pushupPose(a, 70)),
      ...cycle(175, 75, 5).map((a) => pushupPose(a, -70)),
    ]);
    expect(ex.reps).toBe(3);
    expect(ex.goodReps).toBe(1);
    const codes = new Set(res.flatMap((r) => r.faults.map((f) => f.code)));
    expect(codes.has("HIP_SAG") && codes.has("HIP_PIKE")).toBe(true);
  });

  function pressPose(elbowDeg: number, leanDeg = 0) {
    const hip: Vec = [300, 450];
    const lt = (leanDeg * Math.PI) / 180;
    const shoulder = add(hip, [-250 * Math.sin(lt), -250 * Math.cos(lt)]);
    const elbow = add(shoulder, [40, 60]);
    const wrist = add(elbow, scale(rotate(unit([40, 60]), elbowDeg - 180), 100));
    return makePose({ shoulder, elbow, wrist, hip });
  }

  it("shoulder press lockout and lumbar hyperextension", () => {
    const ex = new ShoulderPress();
    const full = [...range(80, 176, 5), ...range(175, 79, -5)];
    const short = [...range(80, 146, 5), ...range(145, 79, -5)];
    run(ex, [...[...full, ...short].map((a) => pressPose(a)), ...full.map((a) => pressPose(a, 25))]);
    const s = ex.summary();
    expect([s.valid_reps, s.partial_reps, s.good_form_reps]).toEqual([2, 1, 1]);
    expect(s.fault_breakdown).toEqual({ INCOMPLETE_LOCKOUT: 1, LUMBAR_HYPEREXTENSION: 1 });
  });

  it("lunge uses the more bent knee on either leg", () => {
    const lungePose = (frontDeg: number, front: Side) => {
      const pts: Vec[] = Array.from({ length: 33 }, () => [0, 0]);
      const vis = Array(33).fill(0.99);
      for (const [side, x] of [[SIDES.left, 280], [SIDES.right, 320]] as const) {
        pts[side.hip] = [x, 400];
        pts[side.knee] = [x, 550];
        pts[side.ankle] = [x, 700];
        pts[side.shoulder] = [x, 150];
      }
      const fs = SIDES[front];
      pts[fs.ankle] = add(pts[fs.knee], scale(rotate([0, -1], frontDeg), 150));
      return new Pose(pts, vis);
    };
    const ex = new Lunge("auto", false);
    run(ex, [
      ...cycle(175, 95, 5).map((a) => lungePose(a, "left")),
      ...cycle(175, 95, 5).map((a) => lungePose(a, "right")),
      ...cycle(175, 125, 5).map((a) => lungePose(a, "left")),
    ]);
    expect(ex.reps).toBe(2);
    expect(ex.partials).toBe(1);
  });

  it("a rep cut off at the end of a video still counts", () => {
    const ex = new Squat();
    run(ex, [...range(178, 85, -4), 100, 110].map((a) => squatPose(a)));
    expect(ex.reps).toBe(0);
    expect(ex.finish(5000)).toBe("rep");
    expect(ex.reps).toBe(1);
    const ex2 = new Squat();
    run(ex2, range(178, 120, -4).map((a) => squatPose(a)));
    expect(ex2.finish(5000)).toBeNull();
    expect(ex2.reps).toBe(0);
  });
});

// --- fault engine ------------------------------------------------------------

class Flaky extends Exercise {
  readonly name = "flaky";
  readonly code = "FLAKY";
  readonly thresholds: [number, number, number, number, number] = [160, 140, 45, 75, 80];
  pattern: boolean[] = [];
  protected checkForm(): (Fault | null)[] {
    return this.pattern.shift() ? [{ code: "X", message: "x", severity: "CRITICAL" }] : [];
  }
}

describe("fault engine", () => {
  it("needs 8 frames and decays one per frame", () => {
    const ex = new Flaky();
    ex.pattern = [false, ...repeat([true, false], 10), ...Array(16).fill(true), ...Array(3).fill(false)];
    const res = run(ex, Array.from({ length: ex.pattern.length }, () => armPose(175)));
    const active = res.map((r) => r.faults.length > 0);
    expect(active.slice(0, 21).some(Boolean)).toBe(false);
    expect(active[28]).toBe(true);
    expect(active.at(-1)).toBe(true);
  });

  it("grades warning vs critical", () => {
    expect(graded(10, 20, "C", "m")).toBeNull();
    expect(graded(17, 20, "C", "m")!.severity).toBe("WARNING");
    expect(graded(25, 20, "C", "m")!.severity).toBe("CRITICAL");
  });

  it("reports missing landmarks", () => {
    const ex = new Squat();
    const res = ex.update(null);
    expect(res.visible).toBe(false);
    expect(ex.reps).toBe(0);
  });
});

// --- voice ---------------------------------------------------------------------

describe("voice", () => {
  it("throttles to one cue per 3 s", () => {
    let t = 0;
    const said: string[] = [];
    const v = new VoiceCoach((s) => said.push(s), 3000, () => t);
    expect(v.say("Go lower")).toBe(true);
    t = 1000;
    expect(v.say("Keep your chest up")).toBe(false);
    t = 3100;
    expect(v.say("Keep your chest up")).toBe(true);
    expect(said).toEqual(["Go lower", "Keep your chest up"]);
  });
});

// --- framing -------------------------------------------------------------------

describe("framing guidance", () => {
  /** Normalised side-on standing pose, centred; `top`/`bottom` set the vertical extent. */
  function standing(top = 0.1, bottom = 0.9, facing = false) {
    const pts: Vec[] = Array.from({ length: 33 }, () => [0.5, 0.5]);
    const vis = Array(33).fill(0.95);
    const h = bottom - top;
    const y = (f: number) => top + f * h;
    const half = facing ? 0.08 : 0.01;
    pts[NOSE] = [0.5, y(0)];
    for (const [s, sign] of [[SIDES.left, 1], [SIDES.right, -1]] as const) {
      pts[s.shoulder] = [0.5 + sign * half, y(0.15)];
      pts[s.elbow] = [0.5 + sign * half, y(0.32)];
      pts[s.wrist] = [0.5 + sign * half, y(0.45)];
      pts[s.hip] = [0.5 + sign * half * 0.7, y(0.5)];
      pts[s.knee] = [0.5 + sign * half * 0.7, y(0.75)];
      pts[s.ankle] = [0.5 + sign * half * 0.7, y(1)];
    }
    return { pts, vis };
  }

  it("passes a well-framed side-on pose", () => {
    const { pts, vis } = standing();
    expect(checkFraming("squat", pts, vis)).toEqual({ ok: true, issues: [] });
    expect(checkFraming("curl", pts, vis).ok).toBe(true);
  });

  it("asks to step back when feet are cut off", () => {
    const { pts, vis } = standing(0.1, 1.1);
    const r = checkFraming("squat", pts, vis);
    expect(r.ok).toBe(false);
    expect(r.issues[0]).toMatch(/feet are cut off/);
  });

  it("asks to move closer when tiny", () => {
    const { pts, vis } = standing(0.4, 0.6);
    expect(checkFraming("lunge", pts, vis).issues).toContain("Move closer to the camera");
  });

  it("asks to turn side-on for side-view exercises only", () => {
    const { pts, vis } = standing(0.1, 0.9, true);
    expect(checkFraming("curl", pts, vis).issues).toContain("Turn side-on to the camera");
    expect(checkFraming("squat", pts, vis).ok).toBe(true);
  });

  it("asks the user to step into view with no pose", () => {
    expect(checkFraming("squat", null, null).ok).toBe(false);
  });
});
