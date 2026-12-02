/**
 * Exercise logic: repetition state machine, form fault engine and set metrics.
 * Faithful port of fitspot/exercises.py (the tuned Python engine).
 *
 *   IDLE --(angle > up, landmarks visible)--> UP
 *   UP --(angle < descend)--> DESCENDING            (track the extreme angle)
 *   DESCENDING --(angle <= bottom)--> BOTTOM
 *   BOTTOM --(angle > ascend)--> ASCENDING
 *   ASCENDING --(angle > up)--> REP_COMPLETE -> UP
 *       extreme <= bottom               -> valid rep
 *       bottom < extreme <= partial_max -> partial rep
 *
 * Increasing movements (shoulder press) use the same machine with the sign flipped.
 * Faults are debounced: +1 per frame seen, -1 otherwise, active at >= 8.
 */
import { angleFromVertical, dist, jointAngle, type Vec } from "./geometry";
import { Pose, SIDES, SIDE_NAMES, type JointName, type Side } from "./pose";

export type Phase = "IDLE" | "UP" | "DESCENDING" | "BOTTOM" | "ASCENDING";
export type Severity = "OK" | "WARNING" | "CRITICAL";
export type RepEvent = "started" | "rep" | "partial" | "aborted";

export const DEBOUNCE_FRAMES = 8;
export const START_VISIBILITY = 0.75;
export const TRACK_VISIBILITY = 0.5;

// ---------------------------------------------------------------------------
// Repetition FSM
// ---------------------------------------------------------------------------

export interface RepRecord {
  number: number; // rep number among valid reps (0 for partials)
  valid: boolean;
  extremeAngle: number;
  romDeg: number;
  durationS: number;
  tEndMs: number;
  faults: string[];
}

export class RepCounter {
  readonly sign: number;
  readonly up: number;
  readonly descend: number;
  readonly bottom: number;
  readonly ascend: number;
  readonly partialMax: number;
  state: Phase = "IDLE";
  reps = 0;
  partials = 0;
  records: RepRecord[] = [];
  lastRecord: RepRecord | null = null;
  private peak = 0;
  private extreme = 0;
  private tStart = 0;

  constructor(
    up: number,
    descend: number,
    bottom: number,
    ascend: number,
    partialMax: number,
    decreasing = true,
    readonly rebound = 15,
  ) {
    const sg = (this.sign = decreasing ? 1 : -1);
    this.up = sg * up;
    this.descend = sg * descend;
    this.bottom = sg * bottom;
    this.ascend = sg * ascend;
    this.partialMax = sg * partialMax;
    if (!(this.up > this.descend && this.descend > this.bottom && this.ascend > this.bottom)) {
      throw new Error("RepCounter: inconsistent thresholds");
    }
  }

  /** 0 at the start position, 1 at full depth. */
  progress(angle: number): number {
    const s = this.sign * angle;
    return Math.min(1, Math.max(0, (this.up - s) / (this.up - this.bottom)));
  }

  /** Feed one angle sample. */
  update(angle: number, tMs = 0, visibleForStart = true): RepEvent | null {
    if (Number.isNaN(angle)) return null;
    const s = this.sign * angle;
    const st = this.state;
    if (st === "IDLE") {
      if (s > this.up && visibleForStart) {
        this.state = "UP";
        this.peak = s;
      }
      return null;
    }
    if (st === "UP") {
      this.peak = Math.max(this.peak, s);
      if (s < this.descend) {
        this.state = "DESCENDING";
        this.extreme = s;
        this.tStart = tMs;
        return "started";
      }
      return null;
    }
    this.extreme = Math.min(this.extreme, s);
    if (st === "DESCENDING") {
      if (s <= this.bottom) this.state = "BOTTOM";
      else if (s > this.extreme + this.rebound) this.state = "ASCENDING"; // turned early
      return null;
    }
    if (st === "BOTTOM") {
      if (s > this.ascend) this.state = "ASCENDING";
      return null;
    }
    // ASCENDING
    if (s <= this.bottom) this.state = "BOTTOM";
    else if (s < this.extreme + this.rebound * 0.3 && s < this.descend) this.state = "DESCENDING";
    else if (s > this.up) return this.complete(s, tMs);
    return null;
  }

  /** End of input: count a rep that reached full depth but was cut off. */
  finish(tMs: number): RepEvent | null {
    if ((this.state === "BOTTOM" || this.state === "ASCENDING") && this.extreme <= this.bottom) {
      return this.complete(this.up + 1, tMs);
    }
    return null;
  }

  private complete(s: number, tMs: number): RepEvent {
    const valid = this.extreme <= this.bottom;
    const partial = !valid && this.extreme <= this.partialMax;
    const rec: RepRecord = {
      number: 0,
      valid,
      extremeAngle: this.sign * this.extreme,
      romDeg: Math.abs(this.peak - this.extreme),
      durationS: Math.max(0, (tMs - this.tStart) / 1000),
      tEndMs: Math.round(tMs),
      faults: [],
    };
    this.state = "UP";
    this.peak = s;
    if (valid) {
      this.reps += 1;
      rec.number = this.reps;
    } else if (partial) {
      this.partials += 1;
    } else {
      return "aborted";
    }
    this.records.push(rec);
    this.lastRecord = rec;
    return valid ? "rep" : "partial";
  }
}

// ---------------------------------------------------------------------------
// Form faults
// ---------------------------------------------------------------------------

export interface Fault {
  code: string;
  message: string;
  severity: Exclude<Severity, "OK">;
}

const faultKey = (f: Fault) => `${f.code}|${f.severity}|${f.message}`;

/** CRITICAL if value exceeds limit, WARNING if within warnRatio of it. */
export function graded(value: number, limit: number, code: string, message: string, warnRatio = 0.8): Fault | null {
  if (Number.isNaN(value)) return null;
  if (value > limit) return { code, message, severity: "CRITICAL" };
  if (value > warnRatio * limit) return { code, message, severity: "WARNING" };
  return null;
}

export interface FrameResult {
  angle: number | null;
  angleJoints: [Vec, Vec, Vec] | null;
  side: Side | null;
  phase: Phase;
  progress: number;
  faults: Fault[];
  severity: Severity;
  event: RepEvent | null;
  message: string;
  messageSeverity: Severity;
  visible: boolean;
  newCues: string[];
}

export interface FormEvent {
  rep_number: number;
  fault_code: string;
  severity: string;
  timestamp_ms: number;
}

export type Joints = Record<JointName, Vec>;
type Thresholds = [up: number, descend: number, bottom: number, ascend: number, partialMax: number];

export abstract class Exercise {
  abstract readonly name: string;
  abstract readonly code: string;
  readonly joints: [JointName, JointName, JointName] = ["shoulder", "elbow", "wrist"];
  readonly extraJoints: JointName[] = [];
  readonly decreasing: boolean = true;
  abstract readonly thresholds: Thresholds;
  readonly partialFault: Fault = { code: "SHALLOW_DEPTH", message: "Shallow depth: go lower", severity: "CRITICAL" };
  readonly startMsg: string = "Get into the start position";
  readonly messageHoldMs = 1500;

  private _counter: RepCounter | null = null;
  protected side: Side | null = null;
  private faultCounter = new Map<string, { f: Fault; c: number }>();
  private active = new Map<string, Fault>();
  private repFaults = new Map<string, Fault>();
  private msg = "";
  private msgSev: Severity = "OK";
  private msgUntil = -1;
  events: FormEvent[] = [];
  goodReps = 0;

  constructor(
    readonly sidePref: Side | "auto" = "auto",
    readonly use3d = true,
  ) {}

  /** Lazily built so subclass field initialisers (thresholds) have run. */
  get counter(): RepCounter {
    if (!this._counter) {
      const [up, de, bo, asc, pm] = this.thresholds;
      this._counter = new RepCounter(up, de, bo, asc, pm, this.decreasing);
    }
    return this._counter;
  }

  get reps() {
    return this.counter.reps;
  }
  get partials() {
    return this.counter.partials;
  }

  /** Raw (undebounced) faults for this frame. */
  protected checkForm(_pose: Pose, _j: Joints, _phase: Phase): (Fault | null)[] {
    return [];
  }

  protected pickSide(pose: Pose): [Side | null, number] {
    const needed = [...this.joints, ...this.extraJoints];
    const candidates: Side[] = this.sidePref === "auto" ? SIDE_NAMES : [this.sidePref];
    let best: Side | null = null;
    let bestScore = -1;
    for (const s of candidates) {
      let score = Math.min(...needed.map((n) => pose.visibility[SIDES[s][n]]));
      if (s === this.side) score += 0.05; // avoid flip-flopping
      if (score > bestScore) {
        best = s;
        bestScore = score;
      }
    }
    return bestScore >= TRACK_VISIBILITY ? [best, bestScore] : [null, bestScore];
  }

  /** Median of the last `medianWindow` angles: drops single-frame spikes before the rep FSM. */
  protected medianWindow = 1;
  protected recent: number[] = [];
  protected filterAngle(angle: number): number {
    if (this.medianWindow <= 1 || Number.isNaN(angle)) return angle;
    this.recent.push(angle);
    if (this.recent.length > this.medianWindow) this.recent.shift();
    const sorted = [...this.recent].sort((a, b) => a - b);
    return sorted[sorted.length >> 1];
  }

  angleFor(pose: Pose, side: Side): number {
    const src = this.use3d && pose.world ? pose.world : pose.points;
    const [a, b, c] = this.joints.map((n) => src[SIDES[side][n]]);
    return jointAngle(a, b, c);
  }

  private show(text: string, severity: Severity, tMs: number) {
    this.msg = text;
    this.msgSev = severity;
    this.msgUntil = tMs + this.messageHoldMs;
  }

  update(pose: Pose | null, tMs = 0): FrameResult {
    const counter = this.counter;
    const res: FrameResult = {
      angle: null, angleJoints: null, side: null, phase: counter.state, progress: 0,
      faults: [], severity: "OK", event: null, message: "", messageSeverity: "OK",
      visible: true, newCues: [],
    };
    const [side, score] = pose ? this.pickSide(pose) : [null, 0];
    if (!pose || !side) {
      this.recent = [];
      res.visible = false;
      res.message = "Move so your whole body side is visible";
      res.messageSeverity = "WARNING";
      return res;
    }
    this.side = side;
    const j = Object.fromEntries(
      (Object.keys(SIDES[side]) as JointName[]).map((n) => [n, pose.xy(SIDES[side][n])]),
    ) as Joints;

    const angle = this.filterAngle(this.angleFor(pose, side));
    const event = counter.update(angle, tMs, score >= START_VISIBILITY);
    const phase = counter.state;
    const inRep = phase === "DESCENDING" || phase === "BOTTOM" || phase === "ASCENDING";

    // Debounced fault engine.
    const raw = new Map<string, Fault>();
    if (phase !== "IDLE") {
      for (const f of this.checkForm(pose, j, phase)) if (f) raw.set(faultKey(f), f);
    }
    for (const [k, f] of raw) if (!this.faultCounter.has(k)) this.faultCounter.set(k, { f, c: 0 });
    for (const [k, entry] of this.faultCounter) {
      entry.c = raw.has(k) ? entry.c + 1 : Math.max(0, entry.c - 1);
      if (entry.c <= 0) this.faultCounter.delete(k);
    }
    const active = new Map<string, Fault>();
    for (const [k, { f, c }] of this.faultCounter) if (c >= DEBOUNCE_FRAMES) active.set(k, f);
    for (const [k, f] of active) {
      if (!this.active.has(k) && f.severity === "CRITICAL") res.newCues.push(f.message);
    }
    this.active = active;
    if (inRep || event === "rep" || event === "partial") {
      for (const f of active.values()) {
        if (f.severity === "CRITICAL" && !this.repFaults.has(f.code)) this.repFaults.set(f.code, f);
      }
    }

    // Rep events.
    if (event === "started") {
      this.repFaults = new Map([...active.values()].filter((f) => f.severity === "CRITICAL").map((f) => [f.code, f]));
    } else if (event === "rep" || event === "partial") {
      const rec = counter.lastRecord!;
      const faults = [...this.repFaults.values()];
      if (event === "partial") faults.push(this.partialFault);
      rec.faults = faults.map((f) => f.code);
      const repNo = rec.valid ? rec.number : this.reps + 1;
      for (const f of faults) {
        this.events.push({ rep_number: repNo, fault_code: f.code, severity: f.severity, timestamp_ms: Math.round(tMs) });
      }
      if (event === "rep" && faults.length === 0) {
        this.goodReps += 1;
        this.show(`Rep ${this.reps}: good form!`, "OK", tMs);
      } else if (event === "rep") {
        this.show(`Rep ${this.reps}: ${faults[0].message}`, "CRITICAL", tMs);
      } else {
        this.show(this.partialFault.message, "CRITICAL", tMs);
        res.newCues.push(this.partialFault.message);
      }
      this.repFaults = new Map();
    } else if (event === "aborted") {
      this.repFaults = new Map();
    }

    // What to show: live fault > recent rep message > idle hint.
    const ordered = [...active.values()].sort(
      (a, b) => Number(a.severity !== "CRITICAL") - Number(b.severity !== "CRITICAL"),
    );
    if (ordered.length) {
      res.message = ordered[0].message;
      res.messageSeverity = ordered[0].severity;
    } else if (tMs <= this.msgUntil) {
      res.message = this.msg;
      res.messageSeverity = this.msgSev;
    } else if (phase === "IDLE") {
      res.message = this.startMsg;
    } else {
      res.message = "Looking good";
    }

    res.angle = angle;
    res.angleJoints = this.joints.map((n) => j[n]) as [Vec, Vec, Vec];
    res.side = side;
    res.phase = phase;
    res.event = event;
    res.progress = counter.progress(angle);
    res.faults = ordered;
    res.severity = ordered.some((f) => f.severity === "CRITICAL") ? "CRITICAL" : ordered.length ? "WARNING" : "OK";
    return res;
  }

  /** Call when input ends so a final rep cut off mid-return still counts. */
  finish(tMs: number): RepEvent | null {
    const event = this.counter.finish(tMs);
    if (event === "rep") {
      const rec = this.counter.lastRecord!;
      rec.faults = [...this.repFaults.keys()];
      for (const [code, f] of this.repFaults) {
        this.events.push({ rep_number: rec.number, fault_code: code, severity: f.severity, timestamp_ms: Math.round(tMs) });
      }
      if (!rec.faults.length) this.goodReps += 1;
    }
    return event;
  }

  /** Set summary, shaped like the spec's exercise_sets + form_events rows. */
  summary() {
    const recs = this.counter.records;
    const valid = recs.filter((r) => r.valid);
    const mean = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const round = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
    const pts = recs.map((r) => (r.valid && !r.faults.length ? 100 : r.valid ? 50 : 25));
    const breakdown: Record<string, number> = {};
    for (const e of this.events) breakdown[e.fault_code] = (breakdown[e.fault_code] ?? 0) + 1;
    return {
      exercise_type: this.code,
      valid_reps: this.reps,
      partial_reps: this.partials,
      good_form_reps: this.goodReps,
      avg_rom_deg: valid.length ? round(mean(valid.map((r) => r.romDeg))) : null,
      avg_tempo_sec: valid.length ? round(mean(valid.map((r) => r.durationS))) : null,
      time_under_tension_sec: round(recs.reduce((s, r) => s + r.durationS, 0)),
      form_score: recs.length ? round(mean(pts)) : null,
      fault_breakdown: breakdown,
      reps: recs.map((r) => ({
        number: r.number, valid: r.valid, extreme_angle: round(r.extremeAngle, 1),
        rom_deg: round(r.romDeg, 1), duration_s: round(r.durationS), faults: r.faults,
      })),
      form_events: this.events,
    };
  }
}

export type SetSummary = ReturnType<Exercise["summary"]>;

// ---------------------------------------------------------------------------
// Exercises
// ---------------------------------------------------------------------------

const torsoLen = (j: Joints) => dist(j.shoulder, j.hip) || 1;
const IN_REP: Phase[] = ["DESCENDING", "BOTTOM", "ASCENDING"];

export class Squat extends Exercise {
  readonly name = "Squat";
  readonly code = "SQUAT";
  readonly joints: [JointName, JointName, JointName] = ["hip", "knee", "ankle"];
  readonly extraJoints: JointName[] = ["shoulder"];
  readonly thresholds: Thresholds = [160, 150, 95, 120, 125];
  readonly startMsg = "Stand tall, side-on or facing the camera";

  protected checkForm(pose: Pose, j: Joints, phase: Phase) {
    const faults = [graded(angleFromVertical(j.shoulder, j.hip), 50, "FORWARD_LEAN", "Keep your chest up")];
    const L = SIDES.left, R = SIDES.right;
    if (pose.visible([L.knee, R.knee, L.ankle, R.ankle, L.shoulder, R.shoulder])) {
      const shoulderW = Math.abs(pose.xy(L.shoulder)[0] - pose.xy(R.shoulder)[0]);
      const frontal = shoulderW > 0.5 * torsoLen(j);
      const ankleW = Math.abs(pose.xy(L.ankle)[0] - pose.xy(R.ankle)[0]);
      const kneeW = Math.abs(pose.xy(L.knee)[0] - pose.xy(R.knee)[0]);
      if (frontal && IN_REP.includes(phase) && ankleW > 1) {
        const cave = 1 - kneeW / ankleW;
        faults.push(graded(cave, 0.25, "KNEE_VALGUS", "Push your knees out"));
      }
    }
    return faults;
  }
}

export class PushUp extends Exercise {
  readonly name = "Push-up";
  readonly code = "PUSHUP";
  readonly extraJoints: JointName[] = ["hip", "ankle"];
  readonly thresholds: Thresholds = [160, 150, 90, 120, 120];
  readonly partialFault: Fault = { code: "SHALLOW_DEPTH", message: "Lower your chest further", severity: "CRITICAL" };
  readonly startMsg = "Side-on plank, arms straight";

  protected checkForm(pose: Pose, j: Joints) {
    const src = this.use3d && pose.world ? pose.world : pose.points;
    const s = SIDES[this.side!];
    const dev = 180 - jointAngle(src[s.shoulder], src[s.hip], src[s.ankle]);
    const [sx, sy] = j.shoulder, [ax, ay] = j.ankle, [hx, hy] = j.hip;
    if (Math.abs(ax - sx) < 1e-6) return [];
    const lineY = sy + ((ay - sy) * (hx - sx)) / (ax - sx);
    return hy > lineY
      ? [graded(dev, 25, "HIP_SAG", "Hips sagging: brace your core")]
      : [graded(dev, 25, "HIP_PIKE", "Hips too high: lower them")];
  }
}

export class BicepCurl extends Exercise {
  readonly name = "Bicep curl";
  readonly code = "BICEP_CURL";
  readonly extraJoints: JointName[] = ["hip"];
  readonly thresholds: Thresholds = [160, 140, 45, 75, 80];
  readonly partialFault: Fault = { code: "INCOMPLETE_CONTRACTION", message: "Curl all the way up", severity: "CRITICAL" };
  readonly startMsg = "Stand side-on, arm fully straight";

  protected checkForm(_pose: Pose, j: Joints) {
    const drift = Math.abs(j.elbow[0] - j.shoulder[0]) / torsoLen(j);
    return [
      graded(drift, 0.25, "ELBOW_DRIFT", "Keep your elbows tucked"),
      graded(angleFromVertical(j.shoulder, j.hip), 20, "BODY_SWING", "Don't swing your body"),
    ];
  }
}

export class ShoulderPress extends Exercise {
  readonly name = "Shoulder press";
  readonly code = "SHOULDER_PRESS";
  readonly extraJoints: JointName[] = ["hip"];
  readonly decreasing = false; // elbow angle increases as you press
  // Tuned on real footage: MediaPipe's 3D elbow angle reads ~100-110 deg at
  // the rack and ~155-165 deg at lockout, so the spec's 95/165 never fired.
  readonly thresholds: Thresholds = [118, 125, 150, 135, 140];
  readonly partialFault: Fault = { code: "INCOMPLETE_LOCKOUT", message: "Lock out fully overhead", severity: "CRITICAL" };
  readonly startMsg = "Side-on, weights at shoulder height";

  protected checkForm(_pose: Pose, j: Joints) {
    return [graded(angleFromVertical(j.shoulder, j.hip), 15, "LUMBAR_HYPEREXTENSION", "Don't arch your lower back")];
  }
}

const FRONTAL_FLEX_GAIN = 1.2;

/** Front or back view: the shoulders look wide next to the torso's length. */
function facingCamera(pose: Pose): boolean {
  const L = SIDES.left, R = SIDES.right;
  if (!pose.visible([L.shoulder, R.shoulder, L.hip, R.hip])) return false;
  const [ls, rs, lh, rh] = [L.shoulder, R.shoulder, L.hip, R.hip].map((i) => pose.xy(i));
  const midS: Vec = [(ls[0] + rs[0]) / 2, (ls[1] + rs[1]) / 2];
  const midH: Vec = [(lh[0] + rh[0]) / 2, (lh[1] + rh[1]) / 2];
  return Math.abs(ls[0] - rs[0]) > 0.5 * (dist(midS, midH) || 1);
}

/**
 * Lunges (static or walking), either leg leading. The rep angle is the smaller
 * knee angle. A straight leg reads ~160-170 deg in 3D, hence the lower start.
 */
export class Lunge extends Exercise {
  readonly name = "Lunge";
  readonly code = "LUNGE";
  readonly joints: [JointName, JointName, JointName] = ["hip", "knee", "ankle"];
  readonly extraJoints: JointName[] = ["shoulder"];
  readonly thresholds: Thresholds = [150, 140, 115, 130, 130];
  readonly partialFault: Fault = { code: "SHALLOW_DEPTH", message: "Shallow lunge: drop your back knee lower", severity: "CRITICAL" };
  readonly startMsg = "Stand tall, feet under hips";
  protected medianWindow = 3;

  /**
   * Filmed from the front or behind, knee flexion points along the camera axis and
   * the 3D estimate reads it shallow (deep lunges come out ~110-125 deg). Scale the
   * flexion back up in that view so the same depth thresholds hold from any angle.
   */
  angleFor(pose: Pose, side: Side): number {
    const a = super.angleFor(pose, side);
    if (!this.use3d || !pose.world || !facingCamera(pose)) return a;
    return 180 - (180 - a) * FRONTAL_FLEX_GAIN;
  }

  protected pickSide(pose: Pose): [Side | null, number] {
    const legs: JointName[] = ["hip", "knee", "ankle"];
    const vis = SIDE_NAMES.flatMap((s) => legs.map((n) => pose.visibility[SIDES[s][n]]));
    const score = vis.reduce((a, b) => a + b, 0) / vis.length;
    if (score < TRACK_VISIBILITY) return [null, score];
    const [l, r] = SIDE_NAMES.map((s) => this.angleFor(pose, s));
    return [r < l ? "right" : "left", score];
  }

  protected checkForm(pose: Pose, j: Joints, phase: Phase) {
    const faults = [graded(angleFromVertical(j.shoulder, j.hip), 30, "TORSO_LEAN", "Keep your torso upright")];
    const L = SIDES.left, R = SIDES.right;
    if ((phase === "DESCENDING" || phase === "BOTTOM") && pose.visible([L.shoulder, R.shoulder, L.hip, R.hip])) {
      const shoulderW = Math.abs(pose.xy(L.shoulder)[0] - pose.xy(R.shoulder)[0]);
      if (shoulderW > 0.5 * torsoLen(j)) {
        const midX = (pose.xy(L.hip)[0] + pose.xy(R.hip)[0]) / 2;
        const { hip, knee, ankle } = j;
        if (Math.abs(ankle[1] - hip[1]) > 1) {
          const t = (knee[1] - hip[1]) / (ankle[1] - hip[1]);
          const lineX = hip[0] + t * (ankle[0] - hip[0]);
          const inward = (lineX - knee[0]) * (lineX > midX ? 1 : -1);
          const leg = dist(ankle, hip) || 1;
          faults.push(graded(inward / leg, 0.12, "KNEE_VALGUS", "Keep your front knee over your toes"));
        }
      }
    }
    return faults;
  }
}

export type ExerciseId = "squat" | "curl" | "lunge" | "pushup" | "press";

export interface ExerciseInfo {
  id: ExerciseId;
  label: string;
  beta: boolean;
  setup: string; // camera setup hint
  view: "side" | "any";
  create: (side?: Side | "auto") => Exercise;
}

/** Launch set: squat, curl, lunge. Push-up and press are marked beta. */
export const EXERCISES: ExerciseInfo[] = [
  { id: "squat", label: "Squat", beta: false, view: "any", setup: "Stand side-on or facing the camera, about 2–3 m away, whole body in frame.", create: (s) => new Squat(s) },
  { id: "curl", label: "Bicep curl", beta: false, view: "side", setup: "Stand side-on with your working arm closest to the camera, hips to head in frame.", create: (s) => new BicepCurl(s) },
  { id: "lunge", label: "Lunge", beta: false, view: "any", setup: "Any angle works. Keep your whole body, feet included, in frame.", create: (s) => new Lunge(s) },
  { id: "pushup", label: "Push-up", beta: true, view: "side", setup: "Camera at floor level, side-on, head to feet in frame.", create: (s) => new PushUp(s) },
  { id: "press", label: "Shoulder press", beta: true, view: "side", setup: "Side-on, seated or standing, hips to hands overhead in frame.", create: (s) => new ShoulderPress(s) },
];
