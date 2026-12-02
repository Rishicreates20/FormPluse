package com.formpulse.engine

import kotlinx.serialization.Serializable
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt

/*
 * Exercise logic: repetition state machine, form fault engine and set metrics.
 * Line-by-line port of fitspot/exercises.py; keep thresholds in sync with it.
 *
 *   IDLE --(angle > up, landmarks visible)--> UP
 *   UP --(angle < descend)--> DESCENDING            (track the extreme angle)
 *   DESCENDING --(angle <= bottom)--> BOTTOM
 *   BOTTOM --(angle > ascend)--> ASCENDING
 *   ASCENDING --(angle > up)--> rep complete -> UP
 *
 * Movements where the angle increases into the rep (shoulder press) use the same
 * machine with the sign flipped. Faults are debounced over 8 frames.
 */

enum class Phase { IDLE, UP, DESCENDING, BOTTOM, ASCENDING }

enum class Severity { OK, WARNING, CRITICAL }

enum class RepEvent { STARTED, REP, PARTIAL, ABORTED }

const val DEBOUNCE_FRAMES = 8
const val START_VISIBILITY = 0.75
const val TRACK_VISIBILITY = 0.5

class RepRecord(
    var number: Int,
    val valid: Boolean,
    val extremeAngle: Double,
    val romDeg: Double,
    val durationS: Double,
    val tEndMs: Long,
    var faults: List<String> = emptyList(),
)

/** Finite state machine over one joint angle (thresholds in plain degrees). */
class RepCounter(
    up: Double, descend: Double, bottom: Double, ascend: Double, partialMax: Double,
    decreasing: Boolean = true,
    private val rebound: Double = 15.0,
) {
    private val sign = if (decreasing) 1.0 else -1.0
    private val up = sign * up
    private val descend = sign * descend
    private val bottom = sign * bottom
    private val ascend = sign * ascend
    private val partialMax = sign * partialMax

    init {
        require(this.up > this.descend && this.descend > this.bottom && this.ascend > this.bottom)
    }

    var state = Phase.IDLE
        private set
    var reps = 0
        private set
    var partials = 0
        private set
    val records = mutableListOf<RepRecord>()
    var lastRecord: RepRecord? = null
        private set
    private var peak = 0.0
    private var extreme = 0.0
    private var tStart = 0.0

    /** 0 at the start position, 1 at full depth. */
    fun progress(angle: Double): Double {
        val s = sign * angle
        return ((up - s) / (up - bottom)).coerceIn(0.0, 1.0)
    }

    fun update(angle: Double, tMs: Double = 0.0, visibleForStart: Boolean = true): RepEvent? {
        if (angle.isNaN()) return null
        val s = sign * angle
        when (state) {
            Phase.IDLE -> {
                if (s > up && visibleForStart) { state = Phase.UP; peak = s }
                return null
            }
            Phase.UP -> {
                peak = max(peak, s)
                if (s < descend) {
                    state = Phase.DESCENDING; extreme = s; tStart = tMs
                    return RepEvent.STARTED
                }
                return null
            }
            else -> {}
        }
        extreme = min(extreme, s)
        when (state) {
            Phase.DESCENDING -> {
                if (s <= bottom) state = Phase.BOTTOM
                else if (s > extreme + rebound) state = Phase.ASCENDING
            }
            Phase.BOTTOM -> if (s > ascend) state = Phase.ASCENDING
            Phase.ASCENDING -> {
                if (s <= bottom) state = Phase.BOTTOM
                else if (s < extreme + rebound * 0.3 && s < descend) state = Phase.DESCENDING
                else if (s > up) return complete(s, tMs)
            }
            else -> {}
        }
        return null
    }

    /** End of input: count a rep that reached full depth but was cut off on the way back. */
    fun finish(tMs: Double): RepEvent? {
        if ((state == Phase.BOTTOM || state == Phase.ASCENDING) && extreme <= bottom) {
            return complete(up + 1.0, tMs)
        }
        return null
    }

    private fun complete(s: Double, tMs: Double): RepEvent {
        val valid = extreme <= bottom
        val partial = !valid && extreme <= partialMax
        val rec = RepRecord(
            number = 0, valid = valid, extremeAngle = sign * extreme,
            romDeg = abs(peak - extreme), durationS = max(0.0, (tMs - tStart) / 1000.0),
            tEndMs = tMs.toLong(),
        )
        state = Phase.UP; peak = s
        when {
            valid -> { reps += 1; rec.number = reps }
            partial -> partials += 1
            else -> return RepEvent.ABORTED
        }
        records += rec
        lastRecord = rec
        return if (valid) RepEvent.REP else RepEvent.PARTIAL
    }
}

data class Fault(val code: String, val message: String, val severity: Severity)

/** Fault if value exceeds limit (CRITICAL), or is close to it (WARNING). */
fun graded(value: Double, limit: Double, code: String, message: String, warnRatio: Double = 0.8): Fault? {
    if (value.isNaN()) return null
    if (value > limit) return Fault(code, message, Severity.CRITICAL)
    if (value > warnRatio * limit) return Fault(code, message, Severity.WARNING)
    return null
}

class FrameResult(
    var angle: Double? = null,
    var side: Side? = null,
    var phase: Phase = Phase.IDLE,
    var progress: Double = 0.0,
    var faults: List<Fault> = emptyList(),
    var severity: Severity = Severity.OK,
    var event: RepEvent? = null,
    var message: String = "",
    var messageSeverity: Severity = Severity.OK,
    var visible: Boolean = true,
    val newCues: MutableList<String> = mutableListOf(),
)

@Serializable
data class RepSummary(
    val number: Int,
    val valid: Boolean,
    val extremeAngle: Double,
    val romDeg: Double,
    val durationS: Double,
    val tEndMs: Long = 0,
    val faults: List<String> = emptyList(),
)

@Serializable
data class FormEvent(val repNumber: Int, val faultCode: String, val severity: Severity, val timestampMs: Long)

@Serializable
data class JointRange(val minDeg: Double, val maxDeg: Double) {
    val rangeDeg: Double get() = maxDeg - minDeg
}

@Serializable
data class SetSummary(
    val exerciseType: String,
    val validReps: Int = 0,
    val partialReps: Int = 0,
    val goodFormReps: Int = 0,
    val avgRomDeg: Double? = null,
    val avgTempoSec: Double? = null,
    val timeUnderTensionSec: Double = 0.0,
    val formScore: Double? = null,
    val faultBreakdown: Map<String, Int> = emptyMap(),
    val reps: List<RepSummary> = emptyList(),
    val formEvents: List<FormEvent> = emptyList(),
    /** Range-of-motion mode only: "left knee" -> min/max. */
    val romJoints: Map<String, JointRange> = emptyMap(),
)

private fun r2(x: Double) = (x * 100).roundToInt() / 100.0
private fun r1(x: Double) = (x * 10).roundToInt() / 10.0

enum class ExerciseType(val code: String, val label: String) {
    SQUAT("SQUAT", "Squat"),
    PUSHUP("PUSHUP", "Push-up"),
    CURL("BICEP_CURL", "Bicep curl"),
    LUNGE("LUNGE", "Lunge"),
    PRESS("SHOULDER_PRESS", "Shoulder press"),
    ROM("ROM", "Range of motion");

    fun create(use3d: Boolean = true): Exercise? = when (this) {
        SQUAT -> Squat(use3d = use3d)
        PUSHUP -> PushUp(use3d = use3d)
        CURL -> BicepCurl(use3d = use3d)
        LUNGE -> Lunge(use3d = use3d)
        PRESS -> ShoulderPress(use3d = use3d)
        ROM -> null
    }

    companion object {
        fun fromCode(code: String) = entries.firstOrNull { it.code == code } ?: SQUAT
    }
}

open class Exercise(
    val sidePref: Side? = null,
    val use3d: Boolean = true,
) {
    open val type: ExerciseType = ExerciseType.SQUAT
    open val joints: Triple<Joint, Joint, Joint> = Triple(Joint.SHOULDER, Joint.ELBOW, Joint.WRIST)
    open val extraJoints: List<Joint> = emptyList()
    open val decreasing = true
    /** up, descend, bottom, ascend, partialMax */
    open val thresholds = doubleArrayOf(160.0, 150.0, 95.0, 120.0, 125.0)
    open val partialFault = Fault("SHALLOW_DEPTH", "Shallow depth: go lower", Severity.CRITICAL)
    open val startMsg = "Get into the start position"
    private val messageHoldMs = 1500.0

    val counter: RepCounter by lazy {
        val t = thresholds
        RepCounter(t[0], t[1], t[2], t[3], t[4], decreasing = decreasing)
    }

    protected var side: Side? = null
    private var faultCounter = LinkedHashMap<Fault, Int>()
    private var active: Set<Fault> = emptySet()
    private var repFaults = LinkedHashMap<String, Fault>()
    private var msg = ""
    private var msgSev = Severity.OK
    private var msgUntil = -1.0
    val events = mutableListOf<FormEvent>()
    var goodReps = 0
        private set

    val reps get() = counter.reps
    val partials get() = counter.partials

    /** The angle (degrees) that marks full depth, for the UI target marker. */
    val bottomAngle get() = thresholds[2]
    val upAngle get() = thresholds[0]

    open fun checkForm(pose: Pose, j: Map<Joint, DoubleArray>, phase: Phase): List<Fault?> = emptyList()

    protected open fun pickSide(pose: Pose): Pair<Side?, Double> {
        val needed = joints.toList() + extraJoints
        val candidates = if (sidePref != null) listOf(sidePref) else Side.entries
        var best: Side? = null
        var bestScore = -1.0
        for (s in candidates) {
            var score = needed.minOf { pose.visibility[Landmarks.idx(s, it)] }
            if (s == side) score += 0.05
            if (score > bestScore) { best = s; bestScore = score }
        }
        return if (bestScore >= TRACK_VISIBILITY) best to bestScore else null to bestScore
    }

    open fun angle(pose: Pose, side: Side): Double {
        val ids = listOf(joints.first, joints.second, joints.third).map { Landmarks.idx(side, it) }
        val src = if (use3d && pose.world != null) pose.world else pose.points
        return Geometry.jointAngle(src[ids[0]], src[ids[1]], src[ids[2]])
    }

    private fun show(text: String, severity: Severity, tMs: Double) {
        msg = text; msgSev = severity; msgUntil = tMs + messageHoldMs
    }

    fun update(pose: Pose?, tMs: Double = 0.0): FrameResult {
        val res = FrameResult(phase = counter.state)
        val (pickedSide, score) = if (pose != null) pickSide(pose) else null to 0.0
        if (pose == null || pickedSide == null) {
            res.visible = false
            res.message = "Move so your whole body side is visible"
            res.messageSeverity = Severity.WARNING
            return res
        }
        side = pickedSide
        val j = Joint.entries.associateWith { pose.xy(Landmarks.idx(pickedSide, it)) }

        val angle = angle(pose, pickedSide)
        val event = counter.update(angle, tMs, visibleForStart = score >= START_VISIBILITY)
        val phase = counter.state
        val inRep = phase == Phase.DESCENDING || phase == Phase.BOTTOM || phase == Phase.ASCENDING

        // Debounced fault engine.
        val raw: Set<Fault> = if (phase != Phase.IDLE) checkForm(pose, j, phase).filterNotNull().toSet() else emptySet()
        val keys = LinkedHashSet<Fault>(raw).apply { addAll(faultCounter.keys) }
        for (f in keys) {
            val c = faultCounter[f] ?: 0
            faultCounter[f] = if (f in raw) c + 1 else max(0, c - 1)
        }
        faultCounter = LinkedHashMap(faultCounter.filterValues { it > 0 })
        val nowActive = faultCounter.filterValues { it >= DEBOUNCE_FRAMES }.keys.toSet()
        for (f in nowActive - active) if (f.severity == Severity.CRITICAL) res.newCues += f.message
        active = nowActive
        if (inRep || event == RepEvent.REP || event == RepEvent.PARTIAL) {
            for (f in nowActive) if (f.severity == Severity.CRITICAL) repFaults.putIfAbsent(f.code, f)
        }

        when (event) {
            RepEvent.STARTED -> {
                repFaults = LinkedHashMap()
                for (f in nowActive) if (f.severity == Severity.CRITICAL) repFaults[f.code] = f
            }
            RepEvent.REP, RepEvent.PARTIAL -> {
                val rec = counter.lastRecord!!
                val faults = repFaults.values.toMutableList()
                if (event == RepEvent.PARTIAL) faults += partialFault
                rec.faults = faults.map { it.code }
                val repNo = if (rec.valid) rec.number else reps + 1
                for (f in faults) events += FormEvent(repNo, f.code, f.severity, tMs.toLong())
                when {
                    event == RepEvent.REP && faults.isEmpty() -> {
                        goodReps += 1
                        show("Rep $reps: good form!", Severity.OK, tMs)
                    }
                    event == RepEvent.REP -> show("Rep $reps: ${faults[0].message}", Severity.CRITICAL, tMs)
                    else -> {
                        show(partialFault.message, Severity.CRITICAL, tMs)
                        res.newCues += partialFault.message
                    }
                }
                repFaults = LinkedHashMap()
            }
            RepEvent.ABORTED -> repFaults = LinkedHashMap()
            null -> {}
        }

        val ordered = nowActive.sortedBy { if (it.severity == Severity.CRITICAL) 0 else 1 }
        when {
            ordered.isNotEmpty() -> { res.message = ordered[0].message; res.messageSeverity = ordered[0].severity }
            tMs <= msgUntil -> { res.message = msg; res.messageSeverity = msgSev }
            phase == Phase.IDLE -> { res.message = startMsg; res.messageSeverity = Severity.OK }
            else -> { res.message = "Looking good"; res.messageSeverity = Severity.OK }
        }
        res.angle = angle
        res.side = pickedSide
        res.phase = phase
        res.event = event
        res.progress = counter.progress(angle)
        res.faults = ordered
        res.severity = when {
            nowActive.any { it.severity == Severity.CRITICAL } -> Severity.CRITICAL
            nowActive.isNotEmpty() -> Severity.WARNING
            else -> Severity.OK
        }
        return res
    }

    /** Call when input ends, so a final rep cut off mid-return still counts. */
    fun finish(tMs: Double): RepEvent? {
        val event = counter.finish(tMs)
        if (event == RepEvent.REP) {
            val rec = counter.lastRecord!!
            rec.faults = repFaults.keys.toList()
            for ((code, f) in repFaults) events += FormEvent(rec.number, code, f.severity, tMs.toLong())
            if (rec.faults.isEmpty()) goodReps += 1
        }
        return event
    }

    fun summary(): SetSummary {
        val recs = counter.records
        val valid = recs.filter { it.valid }
        // Form score: clean valid rep = 100, valid rep with faults = 50, partial = 25.
        val pts = recs.map { if (it.valid && it.faults.isEmpty()) 100.0 else if (it.valid) 50.0 else 25.0 }
        val breakdown = LinkedHashMap<String, Int>()
        for (e in events) breakdown[e.faultCode] = (breakdown[e.faultCode] ?: 0) + 1
        return SetSummary(
            exerciseType = type.code,
            validReps = reps,
            partialReps = partials,
            goodFormReps = goodReps,
            avgRomDeg = if (valid.isNotEmpty()) r2(valid.map { it.romDeg }.average()) else null,
            avgTempoSec = if (valid.isNotEmpty()) r2(valid.map { it.durationS }.average()) else null,
            timeUnderTensionSec = r2(recs.sumOf { it.durationS }),
            formScore = if (recs.isNotEmpty()) r2(pts.average()) else null,
            faultBreakdown = breakdown,
            reps = recs.map {
                RepSummary(it.number, it.valid, r1(it.extremeAngle), r1(it.romDeg), r2(it.durationS), it.tEndMs, it.faults)
            },
            formEvents = events.toList(),
        )
    }
}

private fun torsoLen(j: Map<Joint, DoubleArray>): Double =
    Geometry.dist(j.getValue(Joint.SHOULDER), j.getValue(Joint.HIP)).takeIf { it > 0 } ?: 1.0

class Squat(sidePref: Side? = null, use3d: Boolean = true) : Exercise(sidePref, use3d) {
    override val type = ExerciseType.SQUAT
    override val joints = Triple(Joint.HIP, Joint.KNEE, Joint.ANKLE)
    override val extraJoints = listOf(Joint.SHOULDER)
    override val thresholds = doubleArrayOf(160.0, 150.0, 95.0, 120.0, 125.0)
    override val partialFault = Fault("SHALLOW_DEPTH", "Shallow depth: go lower", Severity.CRITICAL)
    override val startMsg = "Stand tall, side-on or facing the camera"

    override fun checkForm(pose: Pose, j: Map<Joint, DoubleArray>, phase: Phase): List<Fault?> {
        val faults = mutableListOf(
            graded(Geometry.angleFromVertical(j.getValue(Joint.SHOULDER), j.getValue(Joint.HIP)), 50.0,
                "FORWARD_LEAN", "Keep your chest up"),
        )
        val l = { jt: Joint -> Landmarks.idx(Side.LEFT, jt) }
        val r = { jt: Joint -> Landmarks.idx(Side.RIGHT, jt) }
        if (pose.visible(l(Joint.KNEE), r(Joint.KNEE), l(Joint.ANKLE), r(Joint.ANKLE), l(Joint.SHOULDER), r(Joint.SHOULDER))) {
            val shoulderW = abs(pose.xy(l(Joint.SHOULDER))[0] - pose.xy(r(Joint.SHOULDER))[0])
            val frontal = shoulderW > 0.5 * torsoLen(j)
            val ankleW = abs(pose.xy(l(Joint.ANKLE))[0] - pose.xy(r(Joint.ANKLE))[0])
            val kneeW = abs(pose.xy(l(Joint.KNEE))[0] - pose.xy(r(Joint.KNEE))[0])
            val inRep = phase == Phase.DESCENDING || phase == Phase.BOTTOM || phase == Phase.ASCENDING
            if (frontal && inRep && ankleW > 1) {
                val cave = 1.0 - kneeW / ankleW
                faults += graded(cave, 0.25, "KNEE_VALGUS", "Push your knees out")
            }
        }
        return faults
    }
}

class PushUp(sidePref: Side? = null, use3d: Boolean = true) : Exercise(sidePref, use3d) {
    override val type = ExerciseType.PUSHUP
    override val joints = Triple(Joint.SHOULDER, Joint.ELBOW, Joint.WRIST)
    override val extraJoints = listOf(Joint.HIP, Joint.ANKLE)
    override val thresholds = doubleArrayOf(160.0, 150.0, 90.0, 120.0, 120.0)
    override val partialFault = Fault("SHALLOW_DEPTH", "Lower your chest further", Severity.CRITICAL)
    override val startMsg = "Side-on plank, arms straight"

    override fun checkForm(pose: Pose, j: Map<Joint, DoubleArray>, phase: Phase): List<Fault?> {
        val s = side ?: return emptyList()
        val src = if (use3d && pose.world != null) pose.world else pose.points
        val line = Geometry.jointAngle(
            src[Landmarks.idx(s, Joint.SHOULDER)], src[Landmarks.idx(s, Joint.HIP)], src[Landmarks.idx(s, Joint.ANKLE)],
        )
        val dev = 180.0 - line
        val (sx, sy) = j.getValue(Joint.SHOULDER)
        val (ax, ay) = j.getValue(Joint.ANKLE)
        val (hx, hy) = j.getValue(Joint.HIP)
        if (abs(ax - sx) < 1e-6) return emptyList()
        val lineY = sy + (ay - sy) * (hx - sx) / (ax - sx)
        return if (hy > lineY) listOf(graded(dev, 25.0, "HIP_SAG", "Hips sagging: brace your core"))
        else listOf(graded(dev, 25.0, "HIP_PIKE", "Hips too high: lower them"))
    }
}

class BicepCurl(sidePref: Side? = null, use3d: Boolean = true) : Exercise(sidePref, use3d) {
    override val type = ExerciseType.CURL
    override val joints = Triple(Joint.SHOULDER, Joint.ELBOW, Joint.WRIST)
    override val extraJoints = listOf(Joint.HIP)
    override val thresholds = doubleArrayOf(160.0, 140.0, 45.0, 75.0, 80.0)
    override val partialFault = Fault("INCOMPLETE_CONTRACTION", "Curl all the way up", Severity.CRITICAL)
    override val startMsg = "Stand side-on, arm fully straight"

    override fun checkForm(pose: Pose, j: Map<Joint, DoubleArray>, phase: Phase): List<Fault?> {
        val drift = abs(j.getValue(Joint.ELBOW)[0] - j.getValue(Joint.SHOULDER)[0]) / torsoLen(j)
        return listOf(
            graded(drift, 0.25, "ELBOW_DRIFT", "Keep your elbows tucked"),
            graded(Geometry.angleFromVertical(j.getValue(Joint.SHOULDER), j.getValue(Joint.HIP)), 20.0,
                "BODY_SWING", "Don't swing your body"),
        )
    }
}

class ShoulderPress(sidePref: Side? = null, use3d: Boolean = true) : Exercise(sidePref, use3d) {
    override val type = ExerciseType.PRESS
    override val joints = Triple(Joint.SHOULDER, Joint.ELBOW, Joint.WRIST)
    override val extraJoints = listOf(Joint.HIP)
    override val decreasing = false
    // Tuned on real footage (see fitspot/exercises.py).
    override val thresholds = doubleArrayOf(118.0, 125.0, 150.0, 135.0, 140.0)
    override val partialFault = Fault("INCOMPLETE_LOCKOUT", "Lock out fully overhead", Severity.CRITICAL)
    override val startMsg = "Side-on, weights at shoulder height"

    override fun checkForm(pose: Pose, j: Map<Joint, DoubleArray>, phase: Phase): List<Fault?> = listOf(
        graded(Geometry.angleFromVertical(j.getValue(Joint.SHOULDER), j.getValue(Joint.HIP)), 15.0,
            "LUMBAR_HYPEREXTENSION", "Don't arch your lower back"),
    )
}

/** Lunges (static or walking), either leg leading: the rep angle is the more bent knee. */
class Lunge(sidePref: Side? = null, use3d: Boolean = true) : Exercise(sidePref, use3d) {
    override val type = ExerciseType.LUNGE
    override val joints = Triple(Joint.HIP, Joint.KNEE, Joint.ANKLE)
    override val extraJoints = listOf(Joint.SHOULDER)
    override val thresholds = doubleArrayOf(150.0, 140.0, 115.0, 130.0, 130.0)
    override val partialFault = Fault("SHALLOW_DEPTH", "Shallow lunge: drop your back knee lower", Severity.CRITICAL)
    override val startMsg = "Stand tall, feet under hips"

    override fun pickSide(pose: Pose): Pair<Side?, Double> {
        val legs = listOf(Joint.HIP, Joint.KNEE, Joint.ANKLE)
        val score = Side.entries.flatMap { s -> legs.map { pose.visibility[Landmarks.idx(s, it)] } }.average()
        if (score < TRACK_VISIBILITY) return null to score
        val best = Side.entries.minBy { s -> angle(pose, s).let { if (it.isNaN()) Double.MAX_VALUE else it } }
        return best to score
    }

    override fun checkForm(pose: Pose, j: Map<Joint, DoubleArray>, phase: Phase): List<Fault?> {
        val faults = mutableListOf(
            graded(Geometry.angleFromVertical(j.getValue(Joint.SHOULDER), j.getValue(Joint.HIP)), 30.0,
                "TORSO_LEAN", "Keep your torso upright"),
        )
        val l = { jt: Joint -> Landmarks.idx(Side.LEFT, jt) }
        val r = { jt: Joint -> Landmarks.idx(Side.RIGHT, jt) }
        if ((phase == Phase.DESCENDING || phase == Phase.BOTTOM) &&
            pose.visible(l(Joint.SHOULDER), r(Joint.SHOULDER), l(Joint.HIP), r(Joint.HIP))
        ) {
            val shoulderW = abs(pose.xy(l(Joint.SHOULDER))[0] - pose.xy(r(Joint.SHOULDER))[0])
            if (shoulderW > 0.5 * torsoLen(j)) {
                val midX = (pose.xy(l(Joint.HIP))[0] + pose.xy(r(Joint.HIP))[0]) / 2
                val hip = j.getValue(Joint.HIP)
                val knee = j.getValue(Joint.KNEE)
                val ankle = j.getValue(Joint.ANKLE)
                if (abs(ankle[1] - hip[1]) > 1) {
                    val t = (knee[1] - hip[1]) / (ankle[1] - hip[1])
                    val lineX = hip[0] + t * (ankle[0] - hip[0])
                    val inward = (lineX - knee[0]) * (if (lineX > midX) 1 else -1)
                    val leg = Geometry.dist(ankle, hip).takeIf { it > 0 } ?: 1.0
                    faults += graded(inward / leg, 0.12, "KNEE_VALGUS", "Keep your front knee over your toes")
                }
            }
        }
        return faults
    }
}

/** Range-of-motion mode for stretches: no reps, min/max per joint on both sides. */
class RomTracker(val use3d: Boolean = true, private val visThresh: Double = 0.6) {
    companion object {
        val ROM_JOINTS = linkedMapOf(
            "shoulder" to Triple(Joint.HIP, Joint.SHOULDER, Joint.ELBOW),
            "elbow" to Triple(Joint.SHOULDER, Joint.ELBOW, Joint.WRIST),
            "hip" to Triple(Joint.SHOULDER, Joint.HIP, Joint.KNEE),
            "knee" to Triple(Joint.HIP, Joint.KNEE, Joint.ANKLE),
        )
    }

    val stats = sortedMapOf<String, DoubleArray>()
    var framesTracked = 0
        private set
    var current: Map<String, Double> = emptyMap()
        private set

    fun update(pose: Pose?): Map<String, Double> {
        val cur = LinkedHashMap<String, Double>()
        if (pose == null) { current = cur; return cur }
        val src = if (use3d && pose.world != null) pose.world else pose.points
        for (side in Side.entries) {
            for ((name, abc) in ROM_JOINTS) {
                val ids = listOf(abc.first, abc.second, abc.third).map { Landmarks.idx(side, it) }
                if (ids.minOf { pose.visibility[it] } < visThresh) continue
                val ang = Geometry.jointAngle(src[ids[0]], src[ids[1]], src[ids[2]])
                if (ang.isNaN()) continue
                val key = "${side.name.lowercase()} $name"
                cur[key] = ang
                val s = stats.getOrPut(key) { doubleArrayOf(ang, ang) }
                s[0] = min(s[0], ang); s[1] = max(s[1], ang)
            }
        }
        if (cur.isNotEmpty()) framesTracked += 1
        current = cur
        return cur
    }

    fun summary(): SetSummary = SetSummary(
        exerciseType = ExerciseType.ROM.code,
        romJoints = stats.mapValues { (_, v) -> JointRange(r1(v[0]), r1(v[1])) },
    )
}
