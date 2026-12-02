/* @ds-bundle: {"format":4,"namespace":"FormPulse","components":[{"name":"ActionButton"},{"name":"StatusPill"},{"name":"MetricTile"},{"name":"RomGaugeBar"},{"name":"FaultBanner"},{"name":"RepDepthStrip"},{"name":"ExerciseSelectorCard"},{"name":"VideoTimelineScrubber"},{"name":"LiveWorkoutHud"},{"name":"SetSummary"},{"name":"Icon"},{"name":"BrandMark"},{"name":"FramingGuide"},{"name":"SessionBar"},{"name":"SkeletonOverlay"},{"name":"FormDiagnostics"},{"name":"UploadZone"},{"name":"AppBar"},{"name":"ClipTile"}]} */
(function () {
  "use strict";
  var R = window.React;
  if (!R) { return; }
  var h = R.createElement;
  var useRef = R.useRef, useEffect = R.useEffect, useState = R.useState;

  var DEG = "°";
  var SEP = "·";
  var LE = "≤";

  function cx() {
    var out = [];
    for (var i = 0; i < arguments.length; i++) { if (arguments[i]) { out.push(arguments[i]); } }
    return out.join(" ");
  }
  function omit(obj, keys) {
    var o = {};
    for (var k in obj) { if (Object.prototype.hasOwnProperty.call(obj, k) && keys.indexOf(k) < 0) { o[k] = obj[k]; } }
    return o;
  }
  function pad2(n) { return String(Math.max(0, Math.floor(n || 0))).padStart(2, "0"); }
  function formatTime(sec) { var s = Math.max(0, Math.floor(sec || 0)); return pad2(Math.floor(s / 60)) + ":" + pad2(s % 60); }
  function prefersReducedMotion() {
    try { return !!(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches); } catch (e) { return false; }
  }
  function now() { return (typeof performance !== "undefined" && performance.now) ? performance.now() : Date.now(); }

  /* ================= Engine (ported from the spec: oneEuroFilter.ts, kinematics.ts, repFsm.ts) ================= */

  class LowPassFilter {
    constructor() { this.y = null; this.s = null; }
    filter(value, alpha) {
      if (this.y === null || this.s === null) { this.s = value; } else { this.s = alpha * value + (1 - alpha) * this.s; }
      this.y = value;
      return this.s;
    }
    lastValue() { return this.y; }
  }

  class OneEuroFilter {
    constructor(freq, minCutoff, beta, dCutoff) {
      this.freq = freq == null ? 30 : freq;
      this.minCutoff = minCutoff == null ? 1.2 : minCutoff;
      this.beta = beta == null ? 0.04 : beta;
      this.dCutoff = dCutoff == null ? 1.0 : dCutoff;
      this.xFilter = new LowPassFilter();
      this.dxFilter = new LowPassFilter();
      this.lastTimeMs = null;
    }
    alpha(cutoff) { var te = 1.0 / this.freq; var tau = 1.0 / (2 * Math.PI * cutoff); return 1.0 / (1.0 + tau / te); }
    filter(value, timestampMs) {
      if (this.lastTimeMs !== null && timestampMs > this.lastTimeMs) { this.freq = 1000 / (timestampMs - this.lastTimeMs); }
      this.lastTimeMs = timestampMs;
      var prevX = this.xFilter.lastValue();
      var dValue = prevX === null ? 0 : (value - prevX) * this.freq;
      var edValue = this.dxFilter.filter(dValue, this.alpha(this.dCutoff));
      var cutoff = this.minCutoff + this.beta * Math.abs(edValue);
      return this.xFilter.filter(value, this.alpha(cutoff));
    }
  }

  class LandmarkSmoother {
    constructor() { this.filters = new Map(); }
    smoothLandmarks(landmarks, timestampMs) {
      var self = this;
      return landmarks.map(function (pt, idx) {
        return {
          x: self.getOrCreate(idx + "_x").filter(pt.x, timestampMs),
          y: self.getOrCreate(idx + "_y").filter(pt.y, timestampMs),
          z: self.getOrCreate(idx + "_z").filter(pt.z || 0, timestampMs),
          visibility: pt.visibility
        };
      });
    }
    getOrCreate(key) {
      var f = this.filters.get(key);
      if (!f) { f = new OneEuroFilter(30, 1.2, 0.04, 1.0); this.filters.set(key, f); }
      return f;
    }
  }

  function calculateJointAngle(a, b, c) {
    var ux = a.x - b.x, uy = a.y - b.y, uz = (a.z || 0) - (b.z || 0);
    var vx = c.x - b.x, vy = c.y - b.y, vz = (c.z || 0) - (b.z || 0);
    var dot = ux * vx + uy * vy + uz * vz;
    var magU = Math.hypot(ux, uy, uz), magV = Math.hypot(vx, vy, vz);
    if (magU * magV < 1e-6) { return 180; }
    var cosTheta = Math.min(1, Math.max(-1, dot / (magU * magV)));
    return (Math.acos(cosTheta) * 180) / Math.PI;
  }

  function calculateTorsoLeanAngle(shoulder, hip) {
    var dx = shoulder.x - hip.x, dy = hip.y - shoulder.y, dz = (shoulder.z || 0) - (hip.z || 0);
    return (Math.atan2(Math.hypot(dx, dz), Math.max(1e-6, Math.abs(dy))) * 180) / Math.PI;
  }

  function isKneeAligned(leftHip, leftKnee, leftAnkle, rightHip, rightKnee, rightAnkle) {
    var ankleWidth = Math.abs(leftAnkle.x - rightAnkle.x);
    var kneeWidth = Math.abs(leftKnee.x - rightKnee.x);
    if (ankleWidth < 1e-4) { return true; }
    return kneeWidth / ankleWidth >= 0.78;
  }

  class SquatFormEngine {
    constructor(opts) {
      opts = opts || {};
      this.phase = "READY";
      this.validReps = 0;
      this.partialReps = 0;
      this.minAngleInRep = 180;
      this.repStartMs = 0;
      this.setStartMs = opts.startMs != null ? opts.startMs : now();
      this.setNumber = opts.setNumber || 1;
      this.currentRepFaults = new Set();
      this.repHistory = [];
      this.torsoFaultFrames = 0;
      this.valgusFaultFrames = 0;
      this.DEBOUNCE_THRESHOLD = 8;
      this.START_ANGLE = 160;
      this.DESCEND_TRIGGER = 150;
      this.VALID_DEPTH_MAX = 95;
      this.PARTIAL_DEPTH_MAX = 125;
      this.TORSO_LEAN_LIMIT = 45;
    }
    processFrame(worldLandmarks, imageLandmarks, nowMs) {
      var shoulder = worldLandmarks[11], hip = worldLandmarks[23], knee = worldLandmarks[25], ankle = worldLandmarks[27];
      var kneeAngle = calculateJointAngle(hip, knee, ankle);
      var torsoAngle = calculateTorsoLeanAngle(shoulder, hip);
      var kneesAligned = isKneeAligned(imageLandmarks[23], imageLandmarks[25], imageLandmarks[27], imageLandmarks[24], imageLandmarks[26], imageLandmarks[28]);
      var confidence = Math.min(hip.visibility == null ? 0 : hip.visibility, knee.visibility == null ? 0 : knee.visibility, ankle.visibility == null ? 0 : ankle.visibility);

      var inActiveRep = this.phase !== "READY";
      if (inActiveRep && torsoAngle > this.TORSO_LEAN_LIMIT) { this.torsoFaultFrames++; } else { this.torsoFaultFrames = Math.max(0, this.torsoFaultFrames - 1); }
      if (inActiveRep && !kneesAligned) { this.valgusFaultFrames++; } else { this.valgusFaultFrames = Math.max(0, this.valgusFaultFrames - 1); }

      var activeFault = null;
      if (this.torsoFaultFrames >= this.DEBOUNCE_THRESHOLD) {
        this.currentRepFaults.add("TORSO_LEAN");
        activeFault = { code: "TORSO_LEAN", cue: "CHEST UP", detail: "Torso " + Math.round(torsoAngle) + DEG + " (limit " + this.TORSO_LEAN_LIMIT + DEG + ")" };
      } else if (this.valgusFaultFrames >= this.DEBOUNCE_THRESHOLD) {
        this.currentRepFaults.add("KNEE_VALGUS");
        activeFault = { code: "KNEE_VALGUS", cue: "PUSH KNEES OUT", detail: "Knee cave detected" };
      }

      switch (this.phase) {
        case "READY":
          if (kneeAngle < this.DESCEND_TRIGGER && confidence >= 0.7) {
            this.phase = "LOWERING"; this.minAngleInRep = kneeAngle; this.repStartMs = nowMs; this.currentRepFaults.clear();
          }
          break;
        case "LOWERING":
          this.minAngleInRep = Math.min(this.minAngleInRep, kneeAngle);
          if (kneeAngle <= this.VALID_DEPTH_MAX) { this.phase = "BOTTOM"; }
          else if (kneeAngle > this.minAngleInRep + 15) { this.phase = "DRIVING"; }
          break;
        case "BOTTOM":
          this.minAngleInRep = Math.min(this.minAngleInRep, kneeAngle);
          if (kneeAngle > this.VALID_DEPTH_MAX + 15) { this.phase = "DRIVING"; }
          break;
        case "DRIVING":
          if (kneeAngle >= this.START_ANGLE) {
            var tempoSec = Math.max(0.4, (nowMs - this.repStartMs) / 1000);
            var totalReps = this.validReps + this.partialReps + 1;
            var rec = { repNumber: totalReps, minAngle: Math.round(this.minAngleInRep), tempoSec: Number(tempoSec.toFixed(1)), timestampSec: Math.round((nowMs - this.setStartMs) / 1000) };
            if (this.minAngleInRep <= this.VALID_DEPTH_MAX) {
              this.validReps++;
              rec.isValid = true; rec.faults = Array.from(this.currentRepFaults);
              this.repHistory.push(rec);
            } else if (this.minAngleInRep <= this.PARTIAL_DEPTH_MAX) {
              this.partialReps++;
              this.currentRepFaults.add("SHALLOW_DEPTH");
              rec.isValid = false; rec.faults = Array.from(this.currentRepFaults);
              this.repHistory.push(rec);
            }
            this.phase = "READY";
            this.minAngleInRep = 180;
          }
          break;
      }

      return {
        exercise: "SQUAT",
        setNumber: this.setNumber,
        elapsedSec: Math.floor((nowMs - this.setStartMs) / 1000),
        validReps: this.validReps,
        partialReps: this.partialReps,
        phase: this.phase,
        primaryAngle: kneeAngle,
        targetAngle: this.VALID_DEPTH_MAX,
        startAngle: 170,
        torsoAngle: torsoAngle,
        torsoLimit: this.TORSO_LEAN_LIMIT,
        kneesAligned: kneesAligned,
        tempoSec: this.phase === "READY" ? 0 : Math.max(0, (nowMs - this.repStartMs) / 1000),
        confidence: confidence,
        activeFault: activeFault
      };
    }
    getRepHistory() { return this.repHistory; }
  }

  /* ================= Skeleton overlay drawing ================= */

  var SKELETON_EDGES = [[11, 12], [11, 23], [12, 24], [23, 24], [11, 13], [13, 15], [12, 14], [14, 16], [23, 25], [25, 27], [27, 31], [24, 26], [26, 28], [28, 32]];
  var TRACKED_JOINTS = [11, 13, 15, 23, 25, 27, 31];

  function withAlpha(hex, a) {
    var m = /^#([0-9a-f]{6})/i.exec(String(hex).trim());
    if (!m) { return hex; }
    return "#" + m[1] + Math.round(a * 255).toString(16).padStart(2, "0");
  }

  function readOverlayTokens(el) {
    var cs = getComputedStyle(el);
    function g(n, fb) { var v = cs.getPropertyValue("--" + n).trim(); return v || fb; }
    function num(n, fb) { var v = parseFloat(g(n, "")); return isNaN(v) ? fb : v; }
    var canvas = g("bg-canvas", "#090a0b");
    return {
      bone: g("bone-neutral", "#f4f4f28c"), joint: g("joint-ring", "#f4f4f2d9"), canvas: canvas, label: withAlpha(canvas, 0.85),
      ink: g("text-primary", "#f4f4f2"), valid: g("state-valid", "#10b981"), fault: g("state-fault", "#ef4444"),
      scrim: [g("scrim-0", "#090a0b8c"), g("scrim-20", "#090a0b0d"), g("scrim-75", "#090a0b1a"), g("scrim-100", "#090a0bd1")],
      boneW: num("overlay-bone", 2), leverW: num("overlay-lever", 3), arcW: num("overlay-arc", 2), arcR: num("overlay-arc-radius", 26),
      jointR: num("overlay-joint", 3.5), jointActiveR: num("overlay-joint-active", 5), labelH: num("overlay-label-height", 22),
      visMin: num("overlay-visibility-min", 0.6), radius: num("radius-sm", 4), font: g("font-mono", "'JetBrains Mono', monospace")
    };
  }

  function drawOverlay(ctx, W, H, pts, st, T, scrim) {
    if (scrim) {
      var grad = ctx.createLinearGradient(0, 0, 0, H);
      grad.addColorStop(0, T.scrim[0]); grad.addColorStop(0.2, T.scrim[1]); grad.addColorStop(0.75, T.scrim[2]); grad.addColorStop(1, T.scrim[3]);
      ctx.fillStyle = grad; ctx.fillRect(0, 0, W, H);
    }
    if (!pts || pts.length < 33) { return; }
    function seen(p) { return p && (p.visibility == null ? 1 : p.visibility) >= T.visMin; }
    var isFault = !!st.fault;
    var inDepth = st.angle != null && st.target != null && (st.increasing ? st.angle >= st.target : st.angle <= st.target);
    var active = isFault ? T.fault : inDepth ? T.valid : T.ink;

    ctx.lineCap = "round"; ctx.lineJoin = "round";
    ctx.lineWidth = T.boneW; ctx.strokeStyle = T.bone;
    SKELETON_EDGES.forEach(function (e) {
      var a = pts[e[0]], b = pts[e[1]];
      if (!seen(a) || !seen(b)) { return; }
      ctx.beginPath(); ctx.moveTo(a.x * W, a.y * H); ctx.lineTo(b.x * W, b.y * H); ctx.stroke();
    });

    var lever = st.lever || [23, 25, 27];
    var A = pts[lever[0]], B = pts[lever[1]], C = pts[lever[2]];
    if (seen(A) && seen(B) && seen(C)) {
      var ax = A.x * W, ay = A.y * H, bx = B.x * W, by = B.y * H, cx2 = C.x * W, cy = C.y * H;
      ctx.lineWidth = T.leverW; ctx.strokeStyle = active;
      ctx.beginPath(); ctx.moveTo(ax, ay); ctx.lineTo(bx, by); ctx.lineTo(cx2, cy); ctx.stroke();
      /* Arc sweeps the interior angle, whichever way the limb faces. */
      var a1 = Math.atan2(ay - by, ax - bx), a2 = Math.atan2(cy - by, cx2 - bx);
      var d = a2 - a1;
      while (d > Math.PI) { d -= 2 * Math.PI; }
      while (d < -Math.PI) { d += 2 * Math.PI; }
      ctx.lineWidth = T.arcW;
      ctx.beginPath(); ctx.arc(bx, by, T.arcR, a1, a1 + d, d < 0); ctx.stroke();
      /* Angle label sits outside the angle, opposite its bisector. */
      if (st.angle != null) {
        var bis = a1 + d / 2;
        var label = Math.round(st.angle) + DEG;
        ctx.font = "600 12px " + T.font;
        var tw = ctx.measureText(label).width, pw = tw + 12, ph = T.labelH;
        var dist = T.arcR + 8 + pw / 2;
        var px = bx - Math.cos(bis) * dist - pw / 2, py = by - Math.sin(bis) * (T.arcR + 8 + ph / 2) - ph / 2;
        px = Math.max(4, Math.min(W - pw - 4, px)); py = Math.max(4, Math.min(H - ph - 4, py));
        ctx.fillStyle = T.label;
        ctx.beginPath();
        if (ctx.roundRect) { ctx.roundRect(px, py, pw, ph, T.radius); } else { ctx.rect(px, py, pw, ph); }
        ctx.fill();
        ctx.lineWidth = 1; ctx.strokeStyle = active; ctx.stroke();
        ctx.fillStyle = active; ctx.textBaseline = "middle";
        ctx.fillText(label, px + 6, py + ph / 2 + 1);
      }
    }

    var vertex = lever[1];
    var joints = st.joints || TRACKED_JOINTS;
    joints.forEach(function (idx) {
      var p = pts[idx];
      if (!seen(p)) { return; }
      var isV = idx === vertex;
      ctx.fillStyle = isV ? active : T.canvas;
      ctx.strokeStyle = isV ? active : T.joint;
      ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(p.x * W, p.y * H, isV ? T.jointActiveR : T.jointR, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
    });
  }

  /* ================= Demo: a synthetic side-on squat fed through SquatFormEngine ================= */

  var DEMO_REPS = [
    { bottom: 90, lean: 0.36 }, { bottom: 88, lean: 0.36 }, { bottom: 108, lean: 0.33 },
    { bottom: 91, lean: 0.48 }, { bottom: 89, lean: 0.36 }, { bottom: 93, lean: 0.36 }
  ];
  var REP_MS = 3000;
  function smoothstep(t) { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); }
  function demoKnee(tMs) {
    var i = Math.floor(tMs / REP_MS), rep = DEMO_REPS[i % DEMO_REPS.length];
    var u = (tMs % REP_MS) / REP_MS, top = 172, b = rep.bottom, k;
    if (u < 0.12) { k = top; }
    else if (u < 0.5) { k = top - (top - b) * smoothstep((u - 0.12) / 0.38); }
    else if (u < 0.6) { k = b; }
    else if (u < 0.92) { k = b + (top - b) * smoothstep((u - 0.6) / 0.32); }
    else { k = top; }
    return { knee: k, lean: rep.lean };
  }
  function squatPose(kneeDeg, leanK, aspect) {
    aspect = aspect || 9 / 16;
    var rad = Math.PI / 180, bend = 180 - kneeDeg;
    var phiS = bend * 0.45 * rad, phiT = bend * 0.55 * rad;
    /* Body fits between the top readouts and the bottom dock of a 9:16 HUD (y 0.26 to 0.72). */
    var L = 0.135, ax = 0.42 * aspect, ay = 0.71;
    var Ank = [ax, ay];
    var Kn = [ax + L * Math.sin(phiS), ay - L * Math.cos(phiS)];
    var Hp = [Kn[0] - L * Math.sin(phiT), Kn[1] - L * Math.cos(phiT)];
    var tau = (8 + bend * (leanK == null ? 0.36 : leanK)) * rad;
    var Sh = [Hp[0] + 1.2 * L * Math.sin(tau), Hp[1] - 1.2 * L * Math.cos(tau)];
    var arm = (35 + bend * 0.55) * rad;
    var El = [Sh[0] + 0.6 * L * Math.sin(arm), Sh[1] + 0.6 * L * Math.cos(arm)];
    var Wr = [El[0] + 0.56 * L * Math.sin(arm + 8 * rad), El[1] + 0.56 * L * Math.cos(arm + 8 * rad)];
    var Ft = [ax + 0.36 * L, ay + 0.006], Hl = [ax - 0.14 * L, ay + 0.004];
    var Ns = [Sh[0] + 0.45 * L * Math.sin(tau) + 0.016, Sh[1] - 0.45 * L * Math.cos(tau)];
    var pts = [];
    for (var i = 0; i < 33; i++) { pts.push({ x: Hp[0], y: Hp[1], z: 0, visibility: 0 }); }
    var near = { 0: Ns, 11: Sh, 13: El, 15: Wr, 23: Hp, 25: Kn, 27: Ank, 29: Hl, 31: Ft };
    var far = { 12: Sh, 14: El, 16: Wr, 24: Hp, 26: Kn, 28: Ank, 30: Hl, 32: Ft };
    Object.keys(near).forEach(function (k) { pts[+k] = { x: near[k][0], y: near[k][1], z: 0, visibility: 0.97 }; });
    Object.keys(far).forEach(function (k) { pts[+k] = { x: far[k][0] - 0.012, y: far[k][1] - 0.004, z: 0, visibility: 0.9 }; });
    return {
      world: pts,
      image: pts.map(function (p) { return { x: p.x / aspect, y: p.y, z: 0, visibility: p.visibility }; })
    };
  }
  function createSquatDemo(opts) {
    opts = opts || {};
    var aspect = opts.aspect || 9 / 16, setNumber = opts.setNumber || 3, maxReps = opts.maxReps || 12;
    /* Simulated time advances at most 50ms per frame, so a throttled tab slows the demo instead of skipping reps. */
    var simT = 0, last = null, engine = null;
    function reset() { simT = 0; engine = new SquatFormEngine({ startMs: 0, setNumber: setNumber }); }
    return {
      setAspect: function (a) { if (a > 0) { aspect = a; } },
      frame: function (nowMs) {
        if (engine === null) { reset(); }
        if (last !== null) { simT += Math.min(50, Math.max(0, nowMs - last)); }
        last = nowMs;
        var d = demoKnee(simT);
        var pose = squatPose(d.knee, d.lean, aspect);
        var tel = engine.processFrame(pose.world, pose.image, simT);
        if (tel.validReps + tel.partialReps >= maxReps && tel.phase === "READY") { reset(); }
        return { telemetry: tel, landmarks: pose.image, history: engine.getRepHistory() };
      }
    };
  }

  var SAMPLE_REPS = [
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
    { repNumber: 12, isValid: false, minAngle: 112, tempoSec: 1.9, faults: ["SHALLOW_DEPTH"], timestampSec: 70 }
  ];

  /* ================= Icons (lucide path data, 24 viewBox) and brand mark ================= */

  var ICONS = {
    Camera: [["path", { d: "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z" }], ["circle", { cx: 12, cy: 13, r: 3 }]],
    Volume2: [["path", { d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" }], ["path", { d: "M16 9a5 5 0 0 1 0 6" }], ["path", { d: "M19.364 18.364a9 9 0 0 0 0-12.728" }]],
    VolumeX: [["path", { d: "M11 4.702a.705.705 0 0 0-1.203-.498L6.413 7.587A1.4 1.4 0 0 1 5.416 8H3a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h2.416a1.4 1.4 0 0 1 .997.413l3.383 3.384A.705.705 0 0 0 11 19.298z" }], ["line", { x1: 22, x2: 16, y1: 9, y2: 15 }], ["line", { x1: 16, x2: 22, y1: 9, y2: 15 }]],
    Upload: [["path", { d: "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" }], ["polyline", { points: "17 8 12 3 7 8" }], ["line", { x1: 12, x2: 12, y1: 3, y2: 15 }]],
    SlidersHorizontal: [["line", { x1: 21, x2: 14, y1: 4, y2: 4 }], ["line", { x1: 10, x2: 3, y1: 4, y2: 4 }], ["line", { x1: 21, x2: 12, y1: 12, y2: 12 }], ["line", { x1: 8, x2: 3, y1: 12, y2: 12 }], ["line", { x1: 21, x2: 16, y1: 20, y2: 20 }], ["line", { x1: 12, x2: 3, y1: 20, y2: 20 }], ["line", { x1: 14, x2: 14, y1: 2, y2: 6 }], ["line", { x1: 8, x2: 8, y1: 10, y2: 14 }], ["line", { x1: 16, x2: 16, y1: 18, y2: 22 }]],
    RotateCcw: [["path", { d: "M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8" }], ["path", { d: "M3 3v5h5" }]],
    Check: [["path", { d: "M20 6 9 17l-5-5" }]],
    AlertTriangle: [["path", { d: "m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3" }], ["path", { d: "M12 9v4" }], ["path", { d: "M12 17h.01" }]],
    X: [["path", { d: "M18 6 6 18" }], ["path", { d: "m6 6 12 12" }]]
  };

  function Icon(props) {
    var nodes = ICONS[props.name] || [];
    var a = {
      className: cx("fp-icon", props.className), viewBox: "0 0 24 24", fill: "none", stroke: "currentColor",
      strokeWidth: props.strokeWidth || 1.75, strokeLinecap: "round", strokeLinejoin: "round"
    };
    if (props.size) { a.width = props.size; a.height = props.size; a.style = { width: props.size, height: props.size }; }
    if (props.label) { a.role = "img"; a["aria-label"] = props.label; } else { a["aria-hidden"] = "true"; }
    return h("svg", a, nodes.map(function (n, i) { return h(n[0], Object.assign({ key: i }, n[1])); }));
  }

  function BrandMark(props) {
    var s = props.size || 24;
    return h("svg", { width: s, height: s, viewBox: "0 0 24 24", fill: "none", role: "img", "aria-label": props.label || "FormPulse", className: props.className },
      h("rect", { width: 24, height: 24, rx: 6, fill: "#111316", stroke: "rgba(255,255,255,0.14)" }),
      h("path", { d: "M7 6V16H17", stroke: "#F4F4F2", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }),
      h("circle", { cx: 7, cy: 16, r: 2.5, fill: "#10B981" }));
  }

  /* ================= The 8 primitives ================= */

  function ActionButton(props) {
    var variant = props.variant || "primary";
    var rest = omit(props, ["variant", "size", "fullWidth", "icon", "iconOnly", "className", "children", "label"]);
    rest.className = cx("fp-btn", "fp-btn-" + variant, props.size === "sm" && "fp-btn-sm", props.size === "compact" && "fp-btn-compact micro", props.iconOnly && "fp-btn-icon", props.fullWidth && "fp-btn-full", props.size === "compact" ? null : "cta", props.className);
    if (props.iconOnly) { rest["aria-label"] = props.label; rest.title = props.label; }
    if (!rest.href && !rest.type) { rest.type = "button"; }
    return h(rest.href ? "a" : "button", rest, props.icon ? h(Icon, { name: props.icon }) : null, props.iconOnly ? null : props.children);
  }

  function StatusPill(props) {
    var dc = props.dotColor || "valid";
    var known = { valid: 1, warn: 1, fault: 1, neutral: 1 };
    return h("span", { className: cx("fp-root fp-pill micro-pill", props.className) },
      h("span", { className: cx("fp-dot", known[dc] && dc !== "neutral" && "fp-dot-" + dc), style: known[dc] ? undefined : { background: dc }, "aria-hidden": "true" }),
      h("span", null, props.label),
      props.monoValue != null ? h(R.Fragment, null, h("span", { "aria-hidden": "true" }, SEP), h("span", { className: "fp-pill-value" }, props.monoValue)) : null);
  }

  var TONE_CLASS = { valid: "fp-valid", warn: "fp-warn", fault: "fp-fault", muted: "fp-secondary" };

  function MetricTile(props) {
    var hero = props.size === "hero";
    return h("div", { className: cx("fp-root fp-tile", props.surface === "solid" ? "fp-card" : "fp-glass", props.align === "right" && "fp-tile-right", props.className) },
      h("div", { className: "fp-tile-label section-header" }, props.label),
      h("div", { className: cx("fp-tile-value", hero ? "rep-hero" : "metric", TONE_CLASS[props.tone]) }, props.value),
      props.sublabel != null ? h("div", { className: "fp-tile-sub micro" }, props.sublabel) : null);
  }

  function RomGaugeBar(props) {
    var start = props.startAngle != null ? props.startAngle : 170;
    var target = props.targetAngle != null ? props.targetAngle : 95;
    var angle = props.currentAngle != null ? props.currentAngle : start;
    var inc = props.increasing != null ? !!props.increasing : target > start;
    var span = Math.abs(start - target) * 1.25;
    var prog = function (a) { return Math.min(100, Math.max(0, ((inc ? a - start : start - a) / span) * 100)); };
    var pct = prog(angle), marker = prog(target);
    var reached = inc ? angle >= target : angle <= target;
    return h("div", { className: cx("fp-root fp-rom", props.className) },
      h("div", { className: "fp-rom-head data" },
        h("span", null, (props.label || "KNEE") + " ", h("strong", { className: "live-angle" }, Math.round(angle) + DEG)),
        h("span", { className: reached ? "fp-valid" : undefined }, "TARGET " + (inc ? "≥ " : LE + " ") + target + DEG)),
      h("div", { className: "fp-rom-track", role: "progressbar", "aria-label": (props.label || "Knee") + " range of motion", "aria-valuemin": 0, "aria-valuemax": 100, "aria-valuenow": Math.round(pct) },
        h("div", { className: cx("fp-rom-fill", reached && "is-target"), style: { width: pct + "%" } }),
        h("div", { className: "fp-rom-marker", style: { left: marker + "%" }, "aria-hidden": "true" })));
  }

  function FaultBanner(props) {
    if (props.visible === false || !props.cue) { return null; }
    var warn = props.tone === "warn";
    return h("div", { className: cx("fp-root fp-banner", warn && "fp-banner-warn", props.className), role: "alert" },
      h("div", { className: "fp-banner-lead" }, h(Icon, { name: "AlertTriangle" }), h("span", { className: "fp-banner-cue label" }, props.cue)),
      props.detail ? h("span", { className: "fp-banner-detail data" }, props.detail) : null);
  }

  function RepDepthStrip(props) {
    var reps = props.reps || [];
    var target = props.targetAngle != null ? props.targetAngle : 95;
    var start = props.startAngle != null ? props.startAngle : 170;
    return h("div", { className: cx("fp-root fp-card fp-strip", props.className) },
      h("div", { className: "fp-strip-head micro" }, h("span", null, props.title || "REP-BY-REP DEPTH"), h("span", null, "TARGET " + LE + " " + target + DEG)),
      h("div", { className: "fp-strip-bars", role: "list" },
        reps.map(function (r) {
          var pct = Math.min(100, Math.max(25, ((start - r.minAngle) / 90) * 100));
          var state = !r.isValid ? "partial" : (r.faults && r.faults.length) ? "fault" : "clean";
          return h("div", { key: r.repNumber, className: "fp-strip-rep", role: "listitem", "aria-label": "Rep " + r.repNumber + ", " + r.minAngle + " degrees, " + state },
            h("span", { className: "fp-strip-angle tick" }, r.minAngle + DEG),
            h("div", { className: "fp-strip-well" }, h("div", { className: cx("fp-strip-bar", state === "partial" && "is-partial", state === "fault" && "is-fault"), style: { height: pct + "%" } })),
            h("span", { className: "fp-strip-index micro" }, r.repNumber));
        })));
  }

  function ExerciseSelectorCard(props) {
    return h("button", { type: "button", className: cx("fp-root fp-select", props.className), "aria-pressed": props.selected ? "true" : "false", onClick: props.onSelect },
      h("div", { style: { minWidth: 0 } },
        h("div", { className: "fp-select-name selector-name" }, props.name),
        h("div", { className: "fp-select-joint data fp-sans" }, props.jointLabel)),
      h("div", { className: "fp-select-badges micro" },
        h("span", { className: "fp-badge fp-badge-fill" }, props.targetBadge),
        h("span", { className: "fp-badge" }, props.recommendedView)));
  }

  function VideoTimelineScrubber(props) {
    var dur = Math.max(0.001, props.durationSec || 0);
    var cur = Math.min(dur, Math.max(0, props.currentSec || 0));
    var reps = props.reps || [], faults = props.faults || [];
    var trackRef = useRef(null);
    function seek(s) { if (props.onSeek) { props.onSeek(Math.min(dur, Math.max(0, s))); } }
    function onDown(e) {
      var el = trackRef.current; if (!el) { return; }
      var r = el.getBoundingClientRect();
      seek(((e.clientX - r.left) / r.width) * dur);
    }
    function onKey(e) {
      var step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1 }[e.key];
      if (step) { e.preventDefault(); seek(cur + step); } else if (e.key === "Home") { e.preventDefault(); seek(0); } else if (e.key === "End") { e.preventDefault(); seek(dur); }
    }
    var pct = function (s) { return Math.min(100, Math.max(0, (s / dur) * 100)) + "%"; };
    return h("div", { className: cx("fp-root fp-card fp-scrub", props.className) },
      h("div", { className: "fp-scrub-head micro" },
        h("span", null, formatTime(cur) + " / " + formatTime(dur)),
        h("span", null, reps.length + " REPS " + SEP + " " + faults.length + " FAULTS")),
      h("div", { ref: trackRef, className: "fp-scrub-track", role: "slider", tabIndex: 0, "aria-label": "Playback position", "aria-valuemin": 0, "aria-valuemax": Math.round(dur), "aria-valuenow": Math.round(cur), "aria-valuetext": formatTime(cur), onPointerDown: onDown, onKeyDown: onKey },
        reps.map(function (r) {
          var end = r.timestampSec, begin = Math.max(0, end - (r.tempoSec || 1));
          var st = !r.isValid ? "is-partial" : (r.faults && r.faults.length) ? "is-fault" : null;
          return h("div", { key: r.repNumber, className: cx("fp-scrub-rep", st), style: { left: pct(begin), width: "calc(" + pct(end - begin) + " - 2px)" } });
        }),
        h("div", { className: "fp-scrub-head-pos", style: { left: pct(cur) } })),
      h("div", { className: "fp-scrub-dots" },
        faults.map(function (f, i) {
          return h("button", { key: i, type: "button", className: "fp-scrub-dot", style: { left: pct(f.timestampSec) }, "aria-label": "Jump to " + (f.label || f.code) + " at " + formatTime(f.timestampSec), title: (f.label || f.code) + " " + SEP + " " + formatTime(f.timestampSec), onClick: function () { seek(f.timestampSec); } });
        })),
      h("div", { className: "fp-scrub-legend micro" },
        h("span", null, h("span", { className: "fp-dot fp-dot-valid" }), "Clean"),
        h("span", null, h("span", { className: "fp-dot fp-dot-warn" }), "Partial"),
        h("span", null, h("span", { className: "fp-dot", style: { background: "var(--state-fault)" } }), "Faulted")));
  }

  /* ================= Composed parts ================= */

  function FramingGuide(props) {
    var locked = !!props.locked, front = props.view === "front";
    var nss = { vectorEffect: "non-scaling-stroke" };
    function ln(x1, y1, x2, y2, k) { return h("line", Object.assign({ key: k, className: "fp-guide-line", x1: x1, y1: y1, x2: x2, y2: y2 }, nss)); }
    var c = 9;
    var lines = [
      ln(18, 8, 18 + c, 8, "a"), ln(18, 8, 18, 8 + c, "b"), ln(82, 8, 82 - c, 8, "c"), ln(82, 8, 82, 8 + c, "d"),
      ln(18, 92, 18 + c, 92, "e"), ln(18, 92, 18, 92 - c, "f"), ln(82, 92, 82 - c, 92, "g"), ln(82, 92, 82, 92 - c, "h"),
      ln(44, 12, 56, 12, "head"), ln(50, 10.5, 50, 13.5, "head2"),
      ln(30, 86, 70, 86, "floor"), ln(30, 84.5, 30, 87.5, "f1"), ln(70, 84.5, 70, 87.5, "f2")
    ];
    if (front) { lines.push(ln(50, 16, 50, 82, "axis")); }
    var title = props.title || (locked ? "Ready" : "Step back 1 m");
    var detail = props.detail || (locked ? "Stand tall to lock baseline" : "Ankles clipped");
    return h("div", { className: cx("fp-root fp-guide", locked && "is-locked", props.className), "data-theme": "dark", style: props.style },
      h("svg", { viewBox: "0 0 100 100", preserveAspectRatio: "none", "aria-hidden": "true" }, lines),
      props.message === false ? null : h("div", { className: "fp-glass fp-guide-msg data", role: "status" },
        h("span", { className: cx("fp-dot fp-dot-lg", locked ? "fp-dot-valid" : "fp-dot-warn"), "aria-hidden": "true" }),
        h("strong", null, title), h("span", { className: "fp-guide-sep", "aria-hidden": "true" }, "—"), h("span", { className: "fp-secondary" }, detail)));
  }

  function SessionBar(props) {
    var muted = !!props.muted;
    return h("header", { className: cx("fp-root fp-sessionbar", props.className), "data-theme": "dark" },
      h(ActionButton, { variant: "ghost", iconOnly: true, icon: "X", label: props.closeLabel || "Close session", onClick: props.onClose }),
      h("div", { className: "fp-sessionbar-title live-angle" },
        h("span", { className: "fp-dot fp-dot-lg fp-dot-valid", "aria-hidden": "true" }),
        h("span", null, props.exercise || "SQUAT"),
        h("span", { className: "fp-sep", "aria-hidden": "true" }, SEP),
        h("span", { className: "fp-secondary" }, "SET " + (props.setNumber || 1)),
        h("span", { className: "fp-sep", "aria-hidden": "true" }, SEP),
        h("span", { className: "fp-secondary" }, formatTime(props.elapsedSec))),
      h("div", { className: "fp-sessionbar-tools" },
        h(StatusPill, { label: "ON-DEVICE", monoValue: (props.fps != null ? props.fps : 60) + " FPS" }),
        h(ActionButton, { variant: "ghost", size: "compact", icon: muted ? "VolumeX" : "Volume2", "aria-pressed": muted ? "false" : "true", "aria-label": "Voice cues", onClick: props.onToggleMute }, muted ? "MUTED" : "TTS")));
  }

  function SkeletonOverlay(props) {
    var ref = useRef(null);
    var propsRef = useRef(props);
    propsRef.current = props;
    var paintRef = useRef(null);
    var live = !!props.landmarksRef;

    useEffect(function () {
      var canvas = ref.current;
      if (!canvas) { return undefined; }
      var raf = 0, tokens = null, n = 0;
      function paint() {
        var p = propsRef.current;
        var ctx = canvas.getContext("2d");
        if (!ctx) { return; }
        var w = canvas.clientWidth, hh = canvas.clientHeight, dpr = window.devicePixelRatio || 1;
        if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) { canvas.width = Math.round(w * dpr); canvas.height = Math.round(hh * dpr); }
        if (!tokens || n++ % 30 === 0) { tokens = readOverlayTokens(canvas); }
        ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
        ctx.clearRect(0, 0, w, hh);
        var pts = p.landmarksRef ? p.landmarksRef.current : p.landmarks;
        var s = p.telemetryRef ? p.telemetryRef.current : null;
        var st = s ? { angle: s.primaryAngle, target: s.targetAngle, fault: !!s.activeFault } : { angle: p.angle, target: p.targetAngle, fault: !!p.fault };
        st.lever = p.lever; st.joints = p.joints; st.increasing = p.increasing;
        drawOverlay(ctx, w, hh, pts, st, tokens, !!p.scrim);
      }
      paintRef.current = paint;
      function loop() { paint(); raf = requestAnimationFrame(loop); }
      if (live) { raf = requestAnimationFrame(loop); } else { paint(); }
      var ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(function () { paint(); }) : null;
      if (ro) { ro.observe(canvas); }
      var fonts = document.fonts && document.fonts.ready;
      if (fonts && fonts.then) { fonts.then(function () { tokens = null; paint(); }); }
      return function () { cancelAnimationFrame(raf); if (ro) { ro.disconnect(); } };
    }, [live]);

    useEffect(function () { if (!live && paintRef.current) { paintRef.current(); } });

    return h("canvas", { ref: ref, className: cx("fp-overlay", props.className), role: "img", "aria-label": props.label || "Pose skeleton with tracked joint angle", style: props.style });
  }

  var FAULT_LABELS = {
    TORSO_LEAN: { title: "Torso lean > 45" + DEG, cue: "Brace core and keep chest proud out of the hole" },
    SHALLOW_DEPTH: { title: "Depth > 95" + DEG + " target", cue: "Sink hips below parallel before driving up", tone: "warn" },
    KNEE_VALGUS: { title: "Knee cave (valgus)", cue: "Drive knees outward over second toe" },
    FORWARD_LEAN: { title: "Forward lean", cue: "Keep your chest up" },
    HIP_SAG: { title: "Hip sag", cue: "Brace your core so shoulder, hip and ankle stay in line" },
    HIP_PIKE: { title: "Hip pike", cue: "Lower your hips into one line" },
    INCOMPLETE_CONTRACTION: { title: "Contraction > 45" + DEG, cue: "Curl all the way up", tone: "warn" },
    ELBOW_DRIFT: { title: "Elbow drift", cue: "Keep your elbows tucked" },
    BODY_SWING: { title: "Torso swing", cue: "Keep the torso still through the curl" },
    INCOMPLETE_LOCKOUT: { title: "Lockout < 165" + DEG, cue: "Lock out fully overhead", tone: "warn" },
    LUMBAR_HYPEREXTENSION: { title: "Lower-back arch", cue: "Keep ribs down; don't lean back to press" }
  };

  function groupFaults(reps) {
    var order = [], groups = {};
    (reps || []).forEach(function (r) {
      (r.faults || []).forEach(function (f) {
        if (!groups[f]) { groups[f] = []; order.push(f); }
        groups[f].push(r.repNumber);
      });
    });
    return order.map(function (code) { return { code: code, reps: groups[code] }; });
  }

  function FormDiagnostics(props) {
    var labels = Object.assign({}, FAULT_LABELS, props.labels || {});
    var groups = props.faults || groupFaults(props.reps);
    return h("section", { className: cx("fp-root fp-diag", props.className) },
      h("div", { className: "fp-diag-head section-header" }, props.title || "FORM DIAGNOSTICS"),
      groups.length === 0
        ? h("div", { className: "fp-clean data" }, h(Icon, { name: "Check" }), "Clean set — zero biomechanical faults flagged.")
        : groups.map(function (g) {
          var meta = labels[g.code] || { title: g.code, cue: "" };
          var tone = g.tone || meta.tone;
          return h("div", { key: g.code, className: "fp-card fp-diag-row" },
            h("div", { style: { minWidth: 0 } },
              h("div", { className: "fp-diag-title label" }, meta.title),
              meta.cue ? h("div", { className: "fp-diag-cue body fp-sans" }, meta.cue) : null),
            h("span", { className: cx("fp-badge micro", tone === "warn" ? "fp-badge-warn" : "fp-badge-fault") }, (g.reps.length === 1 ? "Rep " : "Reps ") + g.reps.join(", ")));
        }));
  }

  function UploadZone(props) {
    var o = useState(false), over = o[0], setOver = o[1];
    var f = useState(null), file = f[0], setFile = f[1];
    function take(list) { var fl = list && list[0]; if (!fl) { return; } setFile(fl); if (props.onFile) { props.onFile(fl); } }
    return h("label", {
      className: cx("fp-root fp-upload", over && "is-over", props.className),
      onDragOver: function (e) { e.preventDefault(); setOver(true); },
      onDragLeave: function () { setOver(false); },
      onDrop: function (e) { e.preventDefault(); setOver(false); take(e.dataTransfer && e.dataTransfer.files); }
    },
      h("input", { id: props.id || "fp-upload-input", type: "file", accept: props.accept || "video/mp4,video/webm", "aria-label": "Workout video", onChange: function (e) { take(e.target.files); } }),
      h("span", { className: "fp-secondary" }, h(Icon, { name: "Upload" })),
      h("span", { className: "label" }, props.children || ("Drop MP4 or WebM " + SEP + " Max 10 min " + SEP + " Single athlete")),
      file
        ? h("span", { className: "micro fp-upload-file" }, file.name + " " + SEP + " " + (file.size / 1048576).toFixed(1) + " MB")
        : h("span", { className: "fp-btn fp-btn-secondary fp-btn-sm cta", "aria-hidden": "true" }, "Choose file"));
  }

  function AppBar(props) {
    var links = props.links || [{ label: "Live", href: "#live" }, { label: "Upload", href: "#upload" }, { label: "History", href: "#history" }, { label: "Settings", href: "#settings" }];
    return h("header", { className: cx("fp-root fp-appbar", props.className) },
      h("div", { className: "fp-appbar-lead" },
        h("a", { className: "fp-brand", href: props.homeHref || "#" }, h(BrandMark, { size: 24, label: "FormPulse home" }), h("span", { className: "fp-wordmark live-angle" }, "FormPulse")),
        h("nav", { className: "fp-nav micro", "aria-label": "Primary" },
          links.map(function (l) { return h("a", { key: l.label, href: l.href, "aria-current": l.label === props.active ? "page" : undefined }, l.label); }))),
      h("div", { className: "fp-appbar-tools" },
        h(StatusPill, { label: "ON-DEVICE", monoValue: (props.fps != null ? props.fps : 60) + " FPS" }),
        h(ActionButton, { size: "sm", onClick: props.onStart }, props.ctaLabel || "Start Set")));
  }

  function ClipTile(props) {
    var vref = useRef(null);
    var reduce = prefersReducedMotion();
    var p = useState(!reduce && props.autoPlay !== false), playing = p[0], setPlaying = p[1];
    useEffect(function () {
      var v = vref.current; if (!v) { return; }
      v.muted = true;
      if (playing) { var pr = v.play(); if (pr && pr.catch) { pr.catch(function () { setPlaying(false); }); } } else { v.pause(); }
    }, [playing]);
    var ratio = props.width && props.height ? (props.height / props.width) * 100 : 177.78;
    return h("figure", { className: cx("fp-root fp-clip", props.className), "data-theme": "dark", style: props.style },
      h("div", { className: "fp-clip-frame", style: { paddingTop: ratio + "%" } },
        h("video", { ref: vref, src: props.src, poster: props.poster, muted: true, loop: true, playsInline: true, preload: "metadata", "aria-label": props.title })),
      h("figcaption", { className: "fp-clip-caption" },
        h("div", { className: "fp-clip-caption-lead" },
          h("span", { className: "fp-clip-title label" }, props.title),
          props.meta ? h("span", { className: "fp-clip-meta micro" }, props.meta) : null),
        h("button", { type: "button", className: "fp-clip-toggle micro", "aria-label": (playing ? "Pause " : "Play ") + (props.title || "clip"), onClick: function () { setPlaying(!playing); } }, playing ? "PAUSE" : "PLAY")));
  }

  /* ================= Screens ================= */

  var IDLE_TELEMETRY = {
    exercise: "SQUAT", setNumber: 1, elapsedSec: 0, validReps: 0, partialReps: 0, phase: "READY",
    primaryAngle: 172, targetAngle: 95, startAngle: 170, torsoAngle: 9, torsoLimit: 45,
    kneesAligned: true, tempoSec: 0, confidence: 0.97, activeFault: null
  };

  function LiveWorkoutHud(props) {
    var tel = props.telemetry || IDLE_TELEMETRY;
    var telRef = useRef(tel);
    telRef.current = tel;
    var f = useState(props.fps != null ? props.fps : 60), fps = f[0], setFps = f[1];
    var fixedFps = props.fps != null;
    useEffect(function () {
      if (fixedFps) { return undefined; }
      var raf = 0, last = now(), count = 0;
      function tick(t) { count++; if (t - last >= 1000) { setFps(count); count = 0; last = t; } raf = requestAnimationFrame(tick); }
      raf = requestAnimationFrame(tick);
      return function () { cancelAnimationFrame(raf); };
    }, [fixedFps]);
    var media = (props.videoRef || props.videoSrc)
      ? h("video", { ref: props.videoRef, src: props.videoSrc, poster: props.poster, className: "fp-hud-media", playsInline: true, muted: true, autoPlay: !!props.videoSrc, loop: !!props.videoSrc })
      : null;
    var torsoOver = tel.torsoAngle > tel.torsoLimit;
    return h("div", { className: cx("fp-root fp-hud", props.className), "data-theme": "dark", style: props.style },
      media,
      h(SkeletonOverlay, { landmarksRef: props.landmarksRef, landmarks: props.landmarks, telemetryRef: telRef, scrim: true, lever: props.lever }),
      h(SessionBar, { exercise: tel.exercise, setNumber: tel.setNumber, elapsedSec: tel.elapsedSec, fps: fixedFps ? props.fps : fps, muted: props.isMuted, onToggleMute: props.onToggleMute, onClose: props.onClose }),
      h("div", { className: "fp-hud-top" },
        h(MetricTile, { label: "Valid Reps", value: pad2(tel.validReps), size: "hero", sublabel: tel.partialReps > 0 ? h("span", { className: "fp-warn" }, tel.partialReps + " partial") : "0 partial" }),
        h(MetricTile, { label: "Phase", value: tel.phase, align: "right", sublabel: (tel.tempoSec || 0).toFixed(1) + "s tempo" })),
      h("div", { className: "fp-hud-bottom" },
        h(FaultBanner, { visible: !!tel.activeFault, cue: tel.activeFault && tel.activeFault.cue, detail: tel.activeFault && tel.activeFault.detail }),
        h("div", { className: "fp-glass fp-dock" },
          h(RomGaugeBar, { label: props.joint || "KNEE", currentAngle: tel.primaryAngle, startAngle: tel.startAngle, targetAngle: tel.targetAngle }),
          h("div", { className: "fp-dock-foot micro" },
            h("span", null, "Torso ", h("span", { className: torsoOver ? "fp-fault" : "fp-primary" }, Math.round(tel.torsoAngle) + DEG)),
            h("span", null, "Knees ", h("span", { className: tel.kneesAligned ? "fp-valid" : "fp-fault" }, tel.kneesAligned ? "ALIGNED" : "VALGUS")),
            h("span", null, "Conf " + Math.round(tel.confidence * 100) + "%"))),
        h(ActionButton, { variant: "primary", fullWidth: true, onClick: props.onEndSet }, "■ End Set")));
  }

  function SetSummary(props) {
    var reps = props.reps || [];
    var validCount = reps.filter(function (r) { return r.isValid; }).length;
    var partialCount = reps.length - validCount;
    var start = props.startAngle != null ? props.startAngle : 170;
    var avgRom = reps.length ? Math.round(reps.reduce(function (a, r) { return a + (start - r.minAngle); }, 0) / reps.length) : 0;
    var avgTempo = reps.length ? (reps.reduce(function (a, r) { return a + r.tempoSec; }, 0) / reps.length).toFixed(1) : "0.0";
    var exercise = (props.exercise || "SQUAT").toUpperCase();
    return h("div", { className: cx("fp-root fp-summary", props.className), "data-theme": "dark", style: props.style },
      h("div", { className: "fp-summary-inner" },
        h("div", { className: "fp-summary-head" },
          h("div", null,
            h("div", { className: "section-header fp-secondary" }, "SET COMPLETE"),
            h("h1", { className: "title" }, exercise + " " + SEP + " SET " + (props.setNumber || 1) + " " + SEP + " " + formatTime(props.durationSec))),
          h("div", { className: "fp-summary-score" },
            h("div", { className: "score fp-valid" }, props.formScore != null ? props.formScore : "--"),
            h("div", { className: "section-header fp-secondary" }, "FORM SCORE"))),
        h("div", { className: "fp-metrics" },
          h(MetricTile, { surface: "solid", label: "Valid", value: pad2(validCount) }),
          h(MetricTile, { surface: "solid", label: "Partial", value: pad2(partialCount), tone: partialCount > 0 ? "warn" : "muted" }),
          h(MetricTile, { surface: "solid", label: "Avg ROM", value: avgRom + DEG }),
          h(MetricTile, { surface: "solid", label: "Tempo", value: avgTempo + "s" })),
        h(RepDepthStrip, { reps: reps, targetAngle: props.targetAngle, startAngle: start }),
        h(FormDiagnostics, { reps: reps, labels: props.faultLabels }),
        h("div", { className: "fp-summary-actions" },
          h(ActionButton, { variant: "secondary", onClick: props.onSaveSet }, "Save Set"),
          h(ActionButton, { variant: "primary", onClick: props.onNextSet }, "Next Set →"))));
  }

  /* ================= Micro-audio (spec: rep-tick 60ms 880Hz sine, fault-thud 90ms 220Hz muted pulse) ================= */

  var audioCtx = null;
  function playCue(kind) {
    try {
      var AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) { return; }
      audioCtx = audioCtx || new AC();
      var t = audioCtx.currentTime, fault = kind === "fault";
      var osc = audioCtx.createOscillator(), gain = audioCtx.createGain();
      osc.type = "sine";
      osc.frequency.value = fault ? 220 : 880;
      var len = fault ? 0.09 : 0.06, peak = fault ? 0.18 : 0.12;
      gain.gain.setValueAtTime(0, t);
      gain.gain.linearRampToValueAtTime(peak, t + 0.004);
      gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
      osc.connect(gain); gain.connect(audioCtx.destination);
      osc.start(t); osc.stop(t + len + 0.01);
    } catch (e) { /* audio is optional */ }
  }

  /* Demo wrapper: drives LiveWorkoutHud from the synthetic squat. Previews only. */
  function LiveHudDemo(props) {
    var rootRef = useRef(null);
    var lmRef = useRef(null);
    var t = useState(null), tel = t[0], setTel = t[1];
    var m = useState(false), muted = m[0], setMuted = m[1];
    useEffect(function () {
      var el = rootRef.current;
      function aspect() { return el ? el.clientWidth / Math.max(1, el.clientHeight) : 9 / 16; }
      var sim = createSquatDemo({ aspect: aspect(), setNumber: props.setNumber || 3 });
      if (prefersReducedMotion() || props.still) {
        lmRef.current = squatPose(92, 0.36, aspect()).image;
        setTel(Object.assign({}, IDLE_TELEMETRY, { setNumber: props.setNumber || 3, elapsedSec: 41, validReps: 6, partialReps: 1, phase: "BOTTOM", primaryAngle: 92, torsoAngle: 41, tempoSec: 1.4 }));
        return undefined;
      }
      var raf = 0, n = 0;
      function loop(ts) {
        sim.setAspect(aspect());
        var fr = sim.frame(ts);
        lmRef.current = fr.landmarks;
        if (n++ % 3 === 0) { setTel(fr.telemetry); }
        raf = requestAnimationFrame(loop);
      }
      raf = requestAnimationFrame(loop);
      return function () { cancelAnimationFrame(raf); };
    }, []);
    return h("div", { ref: rootRef, style: { height: "100%", width: "100%" } },
      h(LiveWorkoutHud, { telemetry: tel || IDLE_TELEMETRY, landmarksRef: lmRef, isMuted: muted, onToggleMute: function () { setMuted(!muted); }, fps: props.fps }));
  }

  var SAMPLE_FAULTS = [
    { timestampSec: 15.2, code: "SHALLOW_DEPTH", label: "Shallow depth" },
    { timestampSec: 51.0, code: "TORSO_LEAN", label: "Torso lean" },
    { timestampSec: 57.1, code: "TORSO_LEAN", label: "Torso lean" },
    { timestampSec: 63.3, code: "TORSO_LEAN", label: "Torso lean" },
    { timestampSec: 69.4, code: "SHALLOW_DEPTH", label: "Shallow depth" }
  ];

  var api = {
    Icon: Icon, BrandMark: BrandMark,
    ActionButton: ActionButton, StatusPill: StatusPill, MetricTile: MetricTile, RomGaugeBar: RomGaugeBar,
    FaultBanner: FaultBanner, RepDepthStrip: RepDepthStrip, ExerciseSelectorCard: ExerciseSelectorCard, VideoTimelineScrubber: VideoTimelineScrubber,
    FramingGuide: FramingGuide, SessionBar: SessionBar, SkeletonOverlay: SkeletonOverlay, FormDiagnostics: FormDiagnostics,
    UploadZone: UploadZone, AppBar: AppBar, ClipTile: ClipTile, LiveWorkoutHud: LiveWorkoutHud, SetSummary: SetSummary,
    engine: {
      LowPassFilter: LowPassFilter, OneEuroFilter: OneEuroFilter, LandmarkSmoother: LandmarkSmoother,
      calculateJointAngle: calculateJointAngle, calculateTorsoLeanAngle: calculateTorsoLeanAngle, isKneeAligned: isKneeAligned,
      SquatFormEngine: SquatFormEngine, drawOverlay: drawOverlay, readOverlayTokens: readOverlayTokens,
      SKELETON_EDGES: SKELETON_EDGES, FAULT_LABELS: FAULT_LABELS, ICONS: ICONS, formatTime: formatTime, playCue: playCue
    },
    demo: { squatPose: squatPose, createSquatDemo: createSquatDemo, LiveHudDemo: LiveHudDemo, sampleReps: SAMPLE_REPS, sampleFaults: SAMPLE_FAULTS }
  };
  window.FormPulse = Object.assign(window.FormPulse || {}, api);
})();
