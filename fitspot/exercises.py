"""Exercise logic: repetition state machine, form fault engine and set metrics.

Rep state machine (FormPulse spec, squat example):

    IDLE --(angle > up, landmarks visible)--> UP
    UP --(angle < descend)--> DESCENDING            (track the extreme angle)
    DESCENDING --(angle <= bottom)--> BOTTOM
    BOTTOM --(angle > ascend)--> ASCENDING
    ASCENDING --(angle > up)--> REP_COMPLETE -> UP
        extreme <= bottom              -> valid rep
        bottom < extreme <= partial_max -> partial rep ("Shallow depth")

A rep that turns around before BOTTOM goes DESCENDING -> ASCENDING directly
and is scored as partial (or ignored if it barely moved). Movements where the
angle *increases* into the rep (shoulder press) use the same machine with the
angle sign flipped.

Form faults use frame-counter debouncing: the counter goes up by one on each
frame where the fault is seen and down by one otherwise; the fault is active
while the counter is >= 8 (about 250 ms at 30 FPS).
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

from .geometry import angle_from_vertical, joint_angle
from .pose import SIDES, Pose

# Rep phases
IDLE, UP, DESCENDING, BOTTOM, ASCENDING = "IDLE", "UP", "DESCENDING", "BOTTOM", "ASCENDING"
REP_COMPLETE = "REP_COMPLETE"

# Severities
OK, WARNING, CRITICAL = "OK", "WARNING", "CRITICAL"

DEBOUNCE_FRAMES = 8
START_VISIBILITY = 0.75   # landmark confidence needed to leave IDLE
TRACK_VISIBILITY = 0.5    # landmark confidence needed to keep tracking


# ---------------------------------------------------------------------------
# Repetition FSM
# ---------------------------------------------------------------------------

@dataclass
class RepRecord:
    number: int            # rep number among valid reps (0 for partials)
    valid: bool
    extreme_angle: float   # deepest angle reached (min for squats, max for press)
    rom_deg: float         # range of motion: start angle -> extreme angle
    duration_s: float      # time under tension for this rep
    t_end_ms: int
    faults: list = field(default_factory=list)


class RepCounter:
    """Finite state machine over one joint angle.

    Thresholds are given in plain angle degrees. For decreasing movements
    (squat, push-up, curl) they satisfy up > descend > ascend > bottom; for
    increasing movements (press) pass decreasing=False and the reverse order.
    """

    def __init__(self, up, descend, bottom, ascend, partial_max, decreasing=True,
                 rebound=15.0):
        self.sign = 1.0 if decreasing else -1.0
        sg = self.sign
        self.up, self.descend, self.bottom = sg * up, sg * descend, sg * bottom
        self.ascend, self.partial_max = sg * ascend, sg * partial_max
        assert self.up > self.descend > self.bottom and self.ascend > self.bottom
        self.rebound = rebound
        self.state = IDLE
        self.reps = 0
        self.partials = 0
        self.records: list[RepRecord] = []
        self._peak = None      # most extended value while UP (signed space)
        self._extreme = None   # deepest value during the rep (signed space)
        self._t_start = 0.0
        self.last_record: RepRecord | None = None

    def progress(self, angle: float) -> float:
        """0.0 at the start position, 1.0 at full depth."""
        s = self.sign * angle
        return float(np.clip((self.up - s) / (self.up - self.bottom), 0.0, 1.0))

    def update(self, angle: float, t_ms: float = 0.0, visible_for_start: bool = True):
        """Feed one angle sample. Returns "started", "rep", "partial", "aborted" or None."""
        if angle != angle:  # NaN
            return None
        s = self.sign * angle
        st = self.state
        if st == IDLE:
            if s > self.up and visible_for_start:
                self.state, self._peak = UP, s
            return None
        if st == UP:
            self._peak = max(self._peak, s)
            if s < self.descend:
                self.state, self._extreme, self._t_start = DESCENDING, s, t_ms
                return "started"
            return None

        self._extreme = min(self._extreme, s)
        if st == DESCENDING:
            if s <= self.bottom:
                self.state = BOTTOM
            elif s > self._extreme + self.rebound:
                self.state = ASCENDING     # turned around before reaching depth
            return None
        if st == BOTTOM:
            if s > self.ascend:
                self.state = ASCENDING
            return None
        if st == ASCENDING:
            if s <= self.bottom:
                self.state = BOTTOM
            elif s < self._extreme + self.rebound * 0.3 and s < self.descend:
                self.state = DESCENDING    # went back down again
            elif s > self.up:
                return self._complete(s, t_ms)
        return None

    def finish(self, t_ms: float):
        """End of input: count a rep that already reached full depth but was
        cut off before returning to the start (e.g. the video ended)."""
        if self.state in (BOTTOM, ASCENDING) and self._extreme <= self.bottom:
            return self._complete(self.up + 1.0, t_ms)
        return None

    def _complete(self, s, t_ms):
        valid = self._extreme <= self.bottom
        partial = not valid and self._extreme <= self.partial_max
        rec = RepRecord(
            number=0, valid=valid, extreme_angle=self.sign * self._extreme,
            rom_deg=abs(self._peak - self._extreme),
            duration_s=max(0.0, (t_ms - self._t_start) / 1000.0), t_end_ms=int(t_ms))
        self.state, self._peak = UP, s
        if valid:
            self.reps += 1
            rec.number = self.reps
        elif partial:
            self.partials += 1
        else:
            return "aborted"
        self.records.append(rec)
        self.last_record = rec
        return "rep" if valid else "partial"


# ---------------------------------------------------------------------------
# Form faults
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class Fault:
    code: str        # e.g. "KNEE_VALGUS"
    message: str     # short cue shown on screen / spoken
    severity: str    # WARNING (amber) or CRITICAL (red)


def graded(value: float, limit: float, code: str, message: str, warn_ratio: float = 0.8):
    """Fault if value exceeds limit (CRITICAL), or is close to it (WARNING)."""
    if value != value:
        return None
    if value > limit:
        return Fault(code, message, CRITICAL)
    if value > warn_ratio * limit:
        return Fault(code, message, WARNING)
    return None


@dataclass
class FrameResult:
    angle: float | None = None           # primary joint angle (degrees)
    angle_joints: tuple | None = None    # 2D (a, b, c) points of the primary joint
    side: str | None = None
    phase: str = IDLE
    progress: float = 0.0
    faults: list = field(default_factory=list)   # active (debounced) Fault objects
    severity: str = OK                   # worst active severity
    event: str | None = None             # "started" / "rep" / "partial" / "aborted"
    message: str = ""                    # main feedback line
    message_severity: str = OK
    visible: bool = True
    new_cues: list = field(default_factory=list)  # messages worth speaking this frame


class Exercise:
    name = "exercise"
    code = "EXERCISE"
    joints = ("shoulder", "elbow", "wrist")   # primary angle a-b-c, vertex b
    extra_joints: tuple = ()                   # also needed for form checks
    decreasing = True
    # up, descend, bottom, ascend, partial_max
    thresholds = (160.0, 150.0, 95.0, 120.0, 125.0)
    partial_fault = Fault("SHALLOW_DEPTH", "Shallow depth: go lower", CRITICAL)
    start_msg = "Get into the start position"
    message_hold_ms = 1500

    def __init__(self, side: str = "auto", use_3d: bool = True):
        self.side_pref = side
        self.use_3d = use_3d
        up, de, bo, asc, pm = self.thresholds
        self.counter = RepCounter(up, de, bo, asc, pm, decreasing=self.decreasing)
        self._side = None
        self._fault_counter: dict[Fault, int] = {}
        self._active: set[Fault] = set()
        self._rep_faults: dict[str, Fault] = {}
        self._msg, self._msg_sev, self._msg_until = "", OK, -1.0
        self.events: list[dict] = []   # form_events rows (see summary())
        self.good_reps = 0

    # -- per-exercise hook --------------------------------------------------
    def check_form(self, pose: Pose, j: dict, phase: str) -> list:
        """Return raw (undebounced) Fault objects for this frame."""
        return []

    # -- helpers --------------------------------------------------------------
    @property
    def reps(self) -> int:
        return self.counter.reps

    @property
    def partials(self) -> int:
        return self.counter.partials

    def _pick_side(self, pose: Pose):
        needed = self.joints + self.extra_joints
        candidates = [self.side_pref] if self.side_pref in SIDES else list(SIDES)
        best, best_score = None, -1.0
        for s in candidates:
            score = float(min(pose.visibility[SIDES[s][n]] for n in needed))
            if s == self._side:
                score += 0.05   # avoid flip-flopping between sides
            if score > best_score:
                best, best_score = s, score
        return (best, best_score) if best_score >= TRACK_VISIBILITY else (None, best_score)

    def _angle(self, pose: Pose, side: str) -> float:
        ids = [SIDES[side][n] for n in self.joints]
        src = pose.world if (self.use_3d and pose.world is not None) else pose.points
        return joint_angle(*(src[i] for i in ids))

    def _show(self, text, severity, t_ms):
        self._msg, self._msg_sev, self._msg_until = text, severity, t_ms + self.message_hold_ms

    # -- main entry point ---------------------------------------------------
    def update(self, pose: Pose | None, t_ms: float = 0.0) -> FrameResult:
        res = FrameResult(phase=self.counter.state)
        side, score = self._pick_side(pose) if pose is not None else (None, 0.0)
        if side is None:
            res.visible = False
            res.message, res.message_severity = "Move so your whole body side is visible", WARNING
            return res
        self._side = side
        j = {name: pose.xy(i) for name, i in SIDES[side].items()}

        angle = self._angle(pose, side)
        event = self.counter.update(angle, t_ms, visible_for_start=score >= START_VISIBILITY)
        phase = self.counter.state
        in_rep = phase in (DESCENDING, BOTTOM, ASCENDING)

        # Debounced fault engine.
        raw = set(f for f in self.check_form(pose, j, phase) if f) if phase != IDLE else set()
        for f in raw | set(self._fault_counter):
            c = self._fault_counter.get(f, 0)
            self._fault_counter[f] = c + 1 if f in raw else max(0, c - 1)
        self._fault_counter = {f: c for f, c in self._fault_counter.items() if c > 0}
        active = {f for f, c in self._fault_counter.items() if c >= DEBOUNCE_FRAMES}
        for f in active - self._active:
            res.new_cues.append(f.message if f.severity == CRITICAL else None)
        res.new_cues = [m for m in res.new_cues if m]
        self._active = active
        if in_rep or event in ("rep", "partial"):
            for f in active:
                if f.severity == CRITICAL:
                    self._rep_faults.setdefault(f.code, f)

        # Rep events.
        if event == "started":
            self._rep_faults = {f.code: f for f in active if f.severity == CRITICAL}
        elif event in ("rep", "partial"):
            rec = self.counter.last_record
            faults = list(self._rep_faults.values())
            if event == "partial":
                faults.append(self.partial_fault)
            rec.faults = [f.code for f in faults]
            rep_no = rec.number if rec.valid else self.reps + 1
            for f in faults:
                self.events.append(dict(rep_number=rep_no, fault_code=f.code,
                                        severity=f.severity, timestamp_ms=int(t_ms)))
            if event == "rep" and not faults:
                self.good_reps += 1
                self._show(f"Rep {self.reps}: good form!", OK, t_ms)
            elif event == "rep":
                self._show(f"Rep {self.reps}: {faults[0].message}", CRITICAL, t_ms)
            else:
                self._show(self.partial_fault.message, CRITICAL, t_ms)
                res.new_cues.append(self.partial_fault.message)
            self._rep_faults = {}
        elif event == "aborted":
            self._rep_faults = {}

        # Pick what to show: live fault > recent rep message > idle hint.
        ordered = sorted(active, key=lambda f: f.severity != CRITICAL)
        if ordered:
            res.message, res.message_severity = ordered[0].message, ordered[0].severity
        elif t_ms <= self._msg_until:
            res.message, res.message_severity = self._msg, self._msg_sev
        elif phase == IDLE:
            res.message, res.message_severity = self.start_msg, OK
        else:
            res.message, res.message_severity = "Looking good", OK

        res.angle = angle
        res.angle_joints = tuple(j[n] for n in self.joints)
        res.side, res.phase, res.event = side, phase, event
        res.progress = self.counter.progress(angle)
        res.faults = ordered
        res.severity = (CRITICAL if any(f.severity == CRITICAL for f in active)
                        else WARNING if active else OK)
        return res

    def finish(self, t_ms: float) -> str | None:
        """Call when the input ends, so a final rep cut off mid-return still counts."""
        event = self.counter.finish(t_ms)
        if event == "rep":
            rec = self.counter.last_record
            rec.faults = list(self._rep_faults)
            for code, f in self._rep_faults.items():
                self.events.append(dict(rep_number=rec.number, fault_code=code,
                                        severity=f.severity, timestamp_ms=int(t_ms)))
            if not rec.faults:
                self.good_reps += 1
        return event

    # -- set metrics ----------------------------------------------------------
    def summary(self) -> dict:
        """Set summary, shaped like the spec's exercise_sets + form_events rows."""
        recs = self.counter.records
        valid = [r for r in recs if r.valid]
        attempts = len(recs)
        # Form score: clean valid rep = 100, valid rep with faults = 50, partial = 25.
        pts = [100 if (r.valid and not r.faults) else 50 if r.valid else 25 for r in recs]
        breakdown: dict[str, int] = {}
        for e in self.events:
            breakdown[e["fault_code"]] = breakdown.get(e["fault_code"], 0) + 1
        return dict(
            exercise_type=self.code,
            valid_reps=self.reps,
            partial_reps=self.partials,
            good_form_reps=self.good_reps,
            avg_rom_deg=round(float(np.mean([r.rom_deg for r in valid])), 2) if valid else None,
            avg_tempo_sec=round(float(np.mean([r.duration_s for r in valid])), 2) if valid else None,
            time_under_tension_sec=round(float(sum(r.duration_s for r in recs)), 2),
            form_score=round(float(np.mean(pts)), 2) if attempts else None,
            fault_breakdown=breakdown,
            reps=[dict(number=r.number, valid=r.valid, extreme_angle=round(r.extreme_angle, 1),
                       rom_deg=round(r.rom_deg, 1), duration_s=round(r.duration_s, 2),
                       faults=r.faults) for r in recs],
            form_events=self.events,
        )


# ---------------------------------------------------------------------------
# Exercises (MVP v1.0 scope)
# ---------------------------------------------------------------------------

def _torso_len(j):
    return float(np.linalg.norm(j["shoulder"] - j["hip"])) or 1.0


class Squat(Exercise):
    name, code = "Squat", "SQUAT"
    joints = ("hip", "knee", "ankle")
    extra_joints = ("shoulder",)
    thresholds = (160.0, 150.0, 95.0, 120.0, 125.0)
    partial_fault = Fault("SHALLOW_DEPTH", "Shallow depth: go lower", CRITICAL)
    start_msg = "Stand tall, side-on or facing the camera"

    def check_form(self, pose, j, phase):
        faults = [graded(angle_from_vertical(j["shoulder"], j["hip"]), 50,
                         "FORWARD_LEAN", "Keep your chest up")]
        # Knee valgus: needs a front view. If both knees and ankles are visible
        # and the knees are much closer together than the ankles, they're caving in.
        L, R = SIDES["left"], SIDES["right"]
        if pose.visible(L["knee"], R["knee"], L["ankle"], R["ankle"], L["shoulder"], R["shoulder"]):
            shoulder_w = abs(pose.xy(L["shoulder"])[0] - pose.xy(R["shoulder"])[0])
            frontal = shoulder_w > 0.5 * _torso_len(j)
            ankle_w = abs(pose.xy(L["ankle"])[0] - pose.xy(R["ankle"])[0])
            knee_w = abs(pose.xy(L["knee"])[0] - pose.xy(R["knee"])[0])
            if frontal and phase in (DESCENDING, BOTTOM, ASCENDING) and ankle_w > 1:
                # cave = how much narrower the knees are than the ankles (0 = aligned)
                cave = 1.0 - knee_w / ankle_w
                faults.append(graded(cave, 0.25, "KNEE_VALGUS", "Push your knees out"))
        return faults


class PushUp(Exercise):
    name, code = "Push-up", "PUSHUP"
    joints = ("shoulder", "elbow", "wrist")
    extra_joints = ("hip", "ankle")
    thresholds = (160.0, 150.0, 90.0, 120.0, 120.0)
    partial_fault = Fault("SHALLOW_DEPTH", "Lower your chest further", CRITICAL)
    start_msg = "Side-on plank, arms straight"

    def check_form(self, pose, j, phase):
        # Hip-spine alignment should be ~180 deg (shoulder-hip-ankle straight line).
        src = pose.world if (self.use_3d and pose.world is not None) else pose.points
        s = SIDES[self._side]
        line = joint_angle(src[s["shoulder"]], src[s["hip"]], src[s["ankle"]])
        dev = 180.0 - line
        sx, sy = j["shoulder"]
        ax, ay = j["ankle"]
        hx, hy = j["hip"]
        if abs(ax - sx) < 1e-6:
            return []
        line_y = sy + (ay - sy) * (hx - sx) / (ax - sx)
        if hy > line_y:
            return [graded(dev, 25, "HIP_SAG", "Hips sagging: brace your core")]
        return [graded(dev, 25, "HIP_PIKE", "Hips too high: lower them")]


class BicepCurl(Exercise):
    name, code = "Bicep curl", "BICEP_CURL"
    joints = ("shoulder", "elbow", "wrist")
    extra_joints = ("hip",)
    # full extension > 160, contraction < 45
    thresholds = (160.0, 140.0, 45.0, 75.0, 80.0)
    partial_fault = Fault("INCOMPLETE_CONTRACTION", "Curl all the way up", CRITICAL)
    start_msg = "Stand side-on, arm fully straight"

    def check_form(self, pose, j, phase):
        # Upper-arm swing: horizontal elbow drift away from the shoulder,
        # relative to torso length.
        drift = abs(float(j["elbow"][0] - j["shoulder"][0])) / _torso_len(j)
        return [
            graded(drift, 0.25, "ELBOW_DRIFT", "Keep your elbows tucked"),
            graded(angle_from_vertical(j["shoulder"], j["hip"]), 20,
                   "BODY_SWING", "Don't swing your body"),
        ]


class ShoulderPress(Exercise):
    name, code = "Shoulder press", "SHOULDER_PRESS"
    joints = ("shoulder", "elbow", "wrist")
    extra_joints = ("hip",)
    decreasing = False   # elbow angle increases as you press up
    # start (rack) < 118, engage > 125, lockout > 150, return < 135, partial >= 140.
    # Tuned on real footage: MediaPipe's 3D elbow angle reads ~100-110 deg at
    # the rack and ~155-165 deg at a full lockout, especially from the front,
    # so the spec's 95/165 never triggered.
    thresholds = (118.0, 125.0, 150.0, 135.0, 140.0)
    partial_fault = Fault("INCOMPLETE_LOCKOUT", "Lock out fully overhead", CRITICAL)
    start_msg = "Side-on, weights at shoulder height"

    def check_form(self, pose, j, phase):
        # Lumbar hyperextension: leaning the torso back to press.
        return [graded(angle_from_vertical(j["shoulder"], j["hip"]), 15,
                       "LUMBAR_HYPEREXTENSION", "Don't arch your lower back")]


class Lunge(Exercise):
    """Lunges (static or walking), either leg leading.

    The rep angle is the smaller of the two knee angles, i.e. the leg that is
    bending most. Works side-on, front-on or from behind thanks to the 3D
    world landmarks. Thresholds are lower than squats' because a straight leg
    reads ~160-170 deg in 3D and the front knee only needs to reach ~90-110.
    """
    name, code = "Lunge", "LUNGE"
    joints = ("hip", "knee", "ankle")
    extra_joints = ("shoulder",)
    thresholds = (150.0, 140.0, 115.0, 130.0, 130.0)
    partial_fault = Fault("SHALLOW_DEPTH", "Shallow lunge: drop your back knee lower", CRITICAL)
    start_msg = "Stand tall, feet under hips"

    def _pick_side(self, pose):
        legs = ("hip", "knee", "ankle")
        vis = [pose.visibility[SIDES[s][n]] for s in SIDES for n in legs]
        score = float(np.mean(vis))
        if score < TRACK_VISIBILITY:
            return None, score
        side = min(SIDES, key=lambda s: Exercise._angle(self, pose, s))
        return side, score

    def check_form(self, pose, j, phase):
        faults = [graded(angle_from_vertical(j["shoulder"], j["hip"]), 30,
                         "TORSO_LEAN", "Keep your torso upright")]
        # Front-knee valgus (front or back view): the front knee drifting
        # towards the midline, away from the hip-ankle line.
        L, R = SIDES["left"], SIDES["right"]
        if phase in (DESCENDING, BOTTOM) and pose.visible(L["shoulder"], R["shoulder"], L["hip"], R["hip"]):
            shoulder_w = abs(pose.xy(L["shoulder"])[0] - pose.xy(R["shoulder"])[0])
            if shoulder_w > 0.5 * _torso_len(j):
                mid_x = (pose.xy(L["hip"])[0] + pose.xy(R["hip"])[0]) / 2
                hip, knee, ankle = j["hip"], j["knee"], j["ankle"]
                if abs(ankle[1] - hip[1]) > 1:
                    t = (knee[1] - hip[1]) / (ankle[1] - hip[1])
                    line_x = hip[0] + t * (ankle[0] - hip[0])
                    inward = (line_x - knee[0]) * (1 if line_x > mid_x else -1)
                    leg = float(np.linalg.norm(ankle - hip)) or 1.0
                    faults.append(graded(inward / leg, 0.12, "KNEE_VALGUS",
                                         "Keep your front knee over your toes"))
        return faults


EXERCISES = {
    "squat": Squat,
    "pushup": PushUp,
    "curl": BicepCurl,
    "press": ShoulderPress,
    "lunge": Lunge,
}
