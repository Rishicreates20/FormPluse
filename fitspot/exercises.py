"""Exercise logic: rep counting state machine + form rules.

Each exercise watches one "primary" joint angle (elbow for curls and push-ups,
knee for squats). A rep is one full cycle:

    START (joint extended) -> TARGET (joint bent past the depth threshold) -> START

If the user starts a rep but returns to START without reaching TARGET, it is a
*partial* rep: it is not counted and the user gets a depth cue instead.

While a rep is in progress each exercise also runs form checks every frame.
A fault only counts if it persists for a few frames (to ignore jitter), and a
rep with any fault is counted but not marked as a "good" rep.
"""
from __future__ import annotations

from dataclasses import dataclass, field

from .geometry import EMA, angle_from_vertical, joint_angle
from .pose import SIDES, Pose

# ---------------------------------------------------------------------------
# Rep counter (pure state machine over an angle stream, easy to unit test)
# ---------------------------------------------------------------------------

WAITING, START, MOVING, TARGET = "waiting", "start", "moving", "target"


class RepCounter:
    """Counts reps for movements where the joint angle *decreases* into the rep.

    start_thresh:  angle >= this means "back in the starting position"
    target_thresh: angle <= this means "reached full depth / full contraction"
    engage:        how far below start_thresh the angle must drop before we
                   consider a rep to have started (hysteresis against jitter)
    """

    def __init__(self, start_thresh: float, target_thresh: float, engage: float = 20.0):
        assert start_thresh > target_thresh
        self.start_thresh = start_thresh
        self.target_thresh = target_thresh
        self.engage = engage
        self.state = WAITING
        self.reps = 0
        self.partials = 0
        self.rep_min = 180.0

    def progress(self, angle: float) -> float:
        """0.0 at the start position, 1.0 at full depth."""
        p = (self.start_thresh - angle) / (self.start_thresh - self.target_thresh)
        return max(0.0, min(1.0, p))

    def update(self, angle: float) -> str | None:
        """Feed one smoothed angle. Returns "rep", "partial", "started" or None."""
        if angle != angle:  # NaN
            return None
        s = self.state
        if s == WAITING:
            # Wait until the user gets into the start position once.
            if angle >= self.start_thresh:
                self.state = START
            return None
        if s == START:
            if angle < self.start_thresh - self.engage:
                self.state, self.rep_min = MOVING, angle
                return "started"
            return None
        self.rep_min = min(self.rep_min, angle)
        if s == MOVING:
            if angle <= self.target_thresh:
                self.state = TARGET
            elif angle >= self.start_thresh:
                self.state = START
                self.partials += 1
                return "partial"
            return None
        if s == TARGET and angle >= self.start_thresh:
            self.state = START
            self.reps += 1
            return "rep"
        return None


# ---------------------------------------------------------------------------
# Exercises
# ---------------------------------------------------------------------------

@dataclass
class FrameResult:
    angle: float | None = None           # smoothed primary angle
    angle_joint: tuple | None = None     # (x, y) where to draw the angle label
    side: str | None = None
    phase: str = WAITING
    progress: float = 0.0
    faults: list[str] = field(default_factory=list)   # active form faults this frame
    event: str | None = None             # "rep" / "partial" / "started" / None
    message: str = ""                    # main feedback line to show
    message_ok: bool = True              # green (True) vs red (False)
    visible: bool = True                 # were the needed joints visible?


class Exercise:
    name = "exercise"
    joints = ("shoulder", "elbow", "wrist")       # primary angle: a-b-c, angle at b
    extra_joints: tuple = ()                       # also needed for form checks
    start_thresh, target_thresh = 160.0, 90.0
    partial_msg = "Go through the full range of motion"
    start_msg = "Get into the start position"
    fault_frames = 4          # a fault must persist this many frames to count
    message_hold = 45         # frames to keep a rep message on screen (~1.5 s)

    def __init__(self, side: str = "auto"):
        self.side_pref = side
        self.counter = RepCounter(self.start_thresh, self.target_thresh)
        self.smoothers = {s: EMA(0.5) for s in SIDES}
        self.good_reps = 0
        self._fault_streak: dict[str, int] = {}
        self._rep_faults: set[str] = set()
        self._msg, self._msg_ok, self._msg_ttl = "", True, 0
        self._side = None

    # -- per-exercise hooks -------------------------------------------------
    def check_form(self, pose: Pose, j: dict, phase: str) -> list[str]:
        """Return raw (undebounced) faults for this frame."""
        return []

    # -- helpers --------------------------------------------------------------
    @property
    def reps(self) -> int:
        return self.counter.reps

    def _pick_side(self, pose: Pose) -> str | None:
        needed = self.joints + self.extra_joints
        candidates = [self.side_pref] if self.side_pref in SIDES else list(SIDES)
        best, best_score = None, -1.0
        for s in candidates:
            idx = [SIDES[s][n] for n in needed]
            score = float(min(pose.visibility[i] for i in idx))
            # Small bonus for the current side to avoid flip-flopping.
            if s == self._side:
                score += 0.05
            if score > best_score:
                best, best_score = s, score
        return best if best_score >= 0.5 else None

    def _set_message(self, text: str, ok: bool, hold: int | None = None):
        self._msg, self._msg_ok = text, ok
        self._msg_ttl = self.message_hold if hold is None else hold

    # -- main entry point ---------------------------------------------------
    def update(self, pose: Pose | None) -> FrameResult:
        res = FrameResult(phase=self.counter.state)
        side = self._pick_side(pose) if pose is not None else None
        if side is None:
            res.visible = False
            res.message, res.message_ok = "Move so your whole body side is visible", False
            return res
        if side != self._side and self._side is not None:
            self.smoothers[side].reset()
        self._side = side
        j = {name: pose.xy(i) for name, i in SIDES[side].items()}

        a, b, c = (j[n] for n in self.joints)
        angle = self.smoothers[side].update(joint_angle(a, b, c))
        event = self.counter.update(angle)

        # Debounced form faults (only while a rep is in progress).
        phase = self.counter.state
        raw = self.check_form(pose, j, phase) if phase in (MOVING, TARGET) else []
        active = []
        for f in set(raw) | set(self._fault_streak):
            self._fault_streak[f] = self._fault_streak.get(f, 0) + 1 if f in raw else 0
            if self._fault_streak[f] >= self.fault_frames:
                active.append(f)
                self._rep_faults.add(f)
        self._fault_streak = {k: v for k, v in self._fault_streak.items() if v > 0}

        if event == "started":
            self._rep_faults = set(active)
        elif event == "rep":
            if self._rep_faults:
                self._set_message(f"Rep {self.reps}: " + sorted(self._rep_faults)[0], ok=False)
            else:
                self.good_reps += 1
                self._set_message(f"Rep {self.reps}: good form!", ok=True)
            self._rep_faults = set()
        elif event == "partial":
            self._set_message(self.partial_msg, ok=False)
            self._rep_faults = set()

        # Choose what to show: live fault > recent rep message > idle hint.
        if active:
            res.message, res.message_ok = active[0], False
        elif self._msg_ttl > 0:
            self._msg_ttl -= 1
            res.message, res.message_ok = self._msg, self._msg_ok
        elif phase == WAITING:
            res.message, res.message_ok = self.start_msg, True
        else:
            res.message, res.message_ok = "Looking good", True

        res.angle, res.angle_joint, res.side = angle, tuple(b), side
        res.phase, res.progress = phase, self.counter.progress(angle)
        res.faults, res.event = active, event
        return res


class BicepCurl(Exercise):
    name = "Bicep curl"
    joints = ("shoulder", "elbow", "wrist")
    extra_joints = ("hip",)
    start_thresh, target_thresh = 150.0, 55.0
    partial_msg = "Curl all the way up"
    start_msg = "Stand side-on, arm straight down"

    def check_form(self, pose, j, phase):
        faults = []
        # Upper arm should stay close to the torso (angle hip-shoulder-elbow small).
        if joint_angle(j["hip"], j["shoulder"], j["elbow"]) > 35:
            faults.append("Keep your elbow pinned to your side")
        # Torso should stay upright (no swinging the weight up).
        if angle_from_vertical(j["shoulder"], j["hip"]) > 20:
            faults.append("Don't swing your body")
        return faults


class Squat(Exercise):
    name = "Squat"
    joints = ("hip", "knee", "ankle")
    extra_joints = ("shoulder",)
    start_thresh, target_thresh = 160.0, 100.0
    partial_msg = "Squat deeper: thighs to parallel"
    start_msg = "Stand side-on to the camera"

    def check_form(self, pose, j, phase):
        faults = []
        # Torso lean: some forward lean is normal, too much loads the lower back.
        if angle_from_vertical(j["shoulder"], j["hip"]) > 50:
            faults.append("Keep your chest up")
        # Knees travelling far past the toes (side view). The toe position tells
        # us which way the person faces.
        if pose.visible(SIDES[self._side]["foot"]):
            facing = 1.0 if j["foot"][0] > j["ankle"][0] else -1.0
            shin = float(((j["knee"] - j["ankle"]) ** 2).sum() ** 0.5)
            overshoot = (j["knee"][0] - j["foot"][0]) * facing
            if overshoot > 0.35 * shin:
                faults.append("Sit back: knees too far past toes")
        return faults


class PushUp(Exercise):
    name = "Push-up"
    joints = ("shoulder", "elbow", "wrist")
    extra_joints = ("hip", "ankle")
    start_thresh, target_thresh = 150.0, 95.0
    partial_msg = "Lower your chest further"
    start_msg = "Side-on plank, arms straight"

    def check_form(self, pose, j, phase):
        faults = []
        line = joint_angle(j["shoulder"], j["hip"], j["ankle"])
        if line < 155:
            # Is the hip below or above the shoulder-ankle line?
            sx, sy = j["shoulder"]
            ax, ay = j["ankle"]
            hx, hy = j["hip"]
            if abs(ax - sx) > 1e-6:
                line_y = sy + (ay - sy) * (hx - sx) / (ax - sx)
                faults.append("Hips sagging: brace your core" if hy > line_y
                              else "Hips too high: lower them")
        return faults


EXERCISES = {
    "curl": BicepCurl,
    "squat": Squat,
    "pushup": PushUp,
}
