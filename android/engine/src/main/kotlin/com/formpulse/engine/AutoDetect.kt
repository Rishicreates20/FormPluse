package com.formpulse.engine

import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.floor
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sqrt

/**
 * Exercise auto-detect from pose landmarks. Port of web/src/lib/autodetect.ts;
 * keep the two in sync.
 *
 * Watches the last few seconds of poses and names which of the five rep
 * exercises is being done:
 *
 *   body horizontal (torso >= 55 deg from vertical) + elbows moving   -> push-up
 *   knees moving (>= 35 deg range)
 *       feet staggered front-to-back or knees bending unevenly         -> lunge
 *       otherwise                                                      -> squat
 *   arms moving, upright
 *       upper arm goes well above shoulder height                      -> shoulder press
 *       upper arm stays down by the side                               -> bicep curl
 *
 * A label locks only after it has held for HOLD_MS and the moving joint has
 * gone through one full down-and-up cycle (one rep).
 */
object AutoDetect {
    const val WINDOW_MS = 5000.0
    const val MIN_WINDOW_MS = 1500.0
    const val HOLD_MS = 800.0
    const val VIS = 0.5
    /** Knees/ankles often read 0.2-0.5 visibility even in frame; out of frame is < 0.1. */
    const val LEG_VIS = 0.2

    private const val PUSHUP_TORSO_DEG = 55.0
    private const val LEG_RANGE_DEG = 35.0
    private const val ARM_RANGE_DEG = 35.0
    private const val PRESS_UPPER_ARM_DEG = 120.0
    private const val CURL_UPPER_ARM_DEG = 65.0
    private const val LUNGE_SCORE = 2.0

    private const val L_SH = 11; private const val R_SH = 12; private const val L_EL = 13; private const val R_EL = 14
    private const val L_WR = 15; private const val R_WR = 16; private const val L_HIP = 23; private const val R_HIP = 24
    private const val L_KN = 25; private const val R_KN = 26; private const val L_AN = 27; private const val R_AN = 28

    class Sample(
        val t: Double,
        val knee: Double,
        val kneeDiff: Double,
        val stagger: Double,
        val elbow: DoubleArray,
        val upperArm: DoubleArray,
        val torso: Double,
    )

    data class Verdict(val label: ExerciseType?, val cycled: Boolean, val hint: String)

    private fun v3(p: DoubleArray) = doubleArrayOf(p[0], p[1], if (p.size > 2) p[2] else 0.0)
    private fun sub(a: DoubleArray, b: DoubleArray) = doubleArrayOf(a[0] - b[0], a[1] - b[1], a[2] - b[2])
    private fun len(a: DoubleArray) = sqrt(a[0] * a[0] + a[1] * a[1] + a[2] * a[2])
    private fun mid(a: DoubleArray, b: DoubleArray) = doubleArrayOf((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2)

    /** Angle between v and straight down (+y; image and world y grow downwards). */
    private fun fromDown(v: DoubleArray): Double {
        val n = len(v)
        return if (n < 1e-6) Double.NaN else Math.toDegrees(acos((v[1] / n).coerceIn(-1.0, 1.0)))
    }

    fun quantile(xs: List<Double>, q: Double): Double {
        val s = xs.filter { !it.isNaN() }.sorted()
        if (s.isEmpty()) return Double.NaN
        val i = (s.size - 1) * q
        val lo = floor(i).toInt()
        return s[lo] + (s[min(lo + 1, s.size - 1)] - s[lo]) * (i - lo)
    }

    private fun range(xs: List<Double>) = quantile(xs, 0.9) - quantile(xs, 0.1)

    /** Per-frame features. Uses 3D world landmarks when present, else 2D points. */
    fun sampleOf(pose: Pose, t: Double): Sample? {
        val v = pose.visibility
        fun p(i: Int) = v3(pose.world?.get(i) ?: pose.points[i])
        fun seen(vararg idx: Int) = idx.all { v[it] >= VIS }
        fun seenLeg(vararg idx: Int) = idx.all { v[it] >= LEG_VIS }
        if (!seen(L_HIP, R_HIP) || !(seen(L_SH) || seen(R_SH))) return null

        val legL = seenLeg(L_HIP, L_KN, L_AN)
        val legR = seenLeg(R_HIP, R_KN, R_AN)
        val kL = if (legL) Geometry.jointAngle(p(L_HIP), p(L_KN), p(L_AN)) else Double.NaN
        val kR = if (legR) Geometry.jointAngle(p(R_HIP), p(R_KN), p(R_AN)) else Double.NaN
        val knee = if (legL && legR) min(kL, kR) else if (legL) kL else kR

        var stagger = Double.NaN
        if (legL && legR) {
            val hip = sub(p(R_HIP), p(L_HIP))
            val h = hypot(hip[0], hip[2])
            val legLen = (len(sub(p(L_HIP), p(L_KN))) + len(sub(p(L_KN), p(L_AN))) +
                len(sub(p(R_HIP), p(R_KN))) + len(sub(p(R_KN), p(R_AN)))) / 2
            if (h > 1e-6 && legLen > 1e-6) {
                val sx = -hip[2] / h
                val sz = hip[0] / h
                val da = sub(p(L_AN), p(R_AN))
                stagger = abs(da[0] * sx + da[2] * sz) / legLen
            }
        }

        fun arm(sh: Int, el: Int, wr: Int): Pair<Double, Double> =
            if (seen(sh, el, wr)) Geometry.jointAngle(p(sh), p(el), p(wr)) to fromDown(sub(p(el), p(sh)))
            else Double.NaN to Double.NaN
        val (eL, uL) = arm(L_SH, L_EL, L_WR)
        val (eR, uR) = arm(R_SH, R_EL, R_WR)

        val sh = if (seen(L_SH, R_SH)) mid(p(L_SH), p(R_SH)) else if (seen(L_SH)) p(L_SH) else p(R_SH)
        val torso = 180 - fromDown(sub(sh, mid(p(L_HIP), p(R_HIP))))
        // Shoulders below the hips: a tracking glitch, no supported exercise does that.
        if (!(torso <= 120)) return null

        return Sample(t, knee, if (legL && legR) abs(kL - kR) else Double.NaN, stagger,
            doubleArrayOf(eL, eR), doubleArrayOf(uL, uR), torso)
    }

    /**
     * Direction reversals with hysteresis: the movement first travels `hysteresis`
     * one way to set a direction; each later swing of at least that much back is
     * one reversal. >= 1 means the joint went through its range both ways.
     */
    fun reversals(xs: List<Double>, hysteresis: Double): Int {
        var n = 0
        var dir = 0
        var hi = Double.NaN
        var lo = Double.NaN
        for (x in xs) {
            if (x.isNaN()) continue
            if (hi.isNaN()) { hi = x; lo = x; continue }
            when {
                dir == 0 -> {
                    hi = max(hi, x); lo = min(lo, x)
                    if (x - lo >= hysteresis) { dir = 1; hi = x } else if (hi - x >= hysteresis) { dir = -1; lo = x }
                }
                dir > 0 -> { hi = max(hi, x); if (hi - x >= hysteresis) { n++; dir = -1; lo = x } }
                else -> { lo = min(lo, x); if (x - lo >= hysteresis) { n++; dir = 1; hi = x } }
            }
        }
        return n
    }

    fun classifyWindow(s: List<Sample>): Verdict {
        fun none(hint: String) = Verdict(null, false, hint)
        if (s.size < 10 || s.last().t - s.first().t < MIN_WINDOW_MS) return none("Start your reps")

        val torso = quantile(s.map { it.torso }, 0.5)
        val knee = s.map { it.knee }
        val kneeRange = range(knee)
        val armRanges = (0..1).map { i -> range(s.map { it.elbow[i] }) }
        val arm = if ((armRanges[1].takeIf { !it.isNaN() } ?: 0.0) > (armRanges[0].takeIf { !it.isNaN() } ?: 0.0)) 1 else 0
        val elbow = s.map { it.elbow[arm] }
        val upper = s.map { it.upperArm[arm] }
        val elbowRange = armRanges[arm].takeIf { !it.isNaN() } ?: 0.0
        val upperRange = range(upper)
        fun cycle(xs: List<Double>, r: Double) = reversals(xs, max(20.0, r * 0.6)) >= 1

        if (torso >= PUSHUP_TORSO_DEG) {
            return if (elbowRange >= ARM_RANGE_DEG) Verdict(ExerciseType.PUSHUP, cycle(elbow, elbowRange), "Push-up")
            else none("Keep going")
        }
        if (kneeRange >= LEG_RANGE_DEG) {
            val deep = quantile(knee, 0.2)
            val bottom = s.filter { it.knee <= deep }
            val score = quantile(bottom.map { it.stagger }, 0.5) / 0.15 + quantile(bottom.map { it.kneeDiff }, 0.5) / 15
            val label = if (score >= LUNGE_SCORE) ExerciseType.LUNGE else ExerciseType.SQUAT
            return Verdict(label, cycle(knee, kneeRange), label.label)
        }
        if (elbowRange >= ARM_RANGE_DEG || upperRange >= ARM_RANGE_DEG) {
            val top = quantile(upper, 0.9)
            if (top >= PRESS_UPPER_ARM_DEG && elbowRange >= 30) return Verdict(ExerciseType.PRESS, cycle(elbow, elbowRange), "Shoulder press")
            if (top < CURL_UPPER_ARM_DEG && elbowRange >= 40) return Verdict(ExerciseType.CURL, cycle(elbow, elbowRange), "Bicep curl")
            return none("Keep going")
        }
        return none("Start your reps")
    }
}

data class DetectState(
    /** Locked exercise; stays set once decided. */
    val label: ExerciseType?,
    /** Current best guess before locking. */
    val candidate: ExerciseType?,
    /** 0..1 progress towards locking. */
    val progress: Double,
    val hint: String,
)

class ExerciseDetector(
    private val windowMs: Double = AutoDetect.WINDOW_MS,
    private val holdMs: Double = AutoDetect.HOLD_MS,
) {
    private val samples = ArrayDeque<AutoDetect.Sample>()
    private var stable: ExerciseType? = null
    private var stableSince = 0.0
    var label: ExerciseType? = null
        private set

    fun push(pose: Pose?, tMs: Double): DetectState {
        label?.let { return DetectState(it, it, 1.0, "") }
        val smp = pose?.let { AutoDetect.sampleOf(it, tMs) }
        if (smp != null) samples.addLast(smp)
        while (samples.isNotEmpty() && tMs - samples.first().t > windowMs) samples.removeFirst()
        if (smp == null && samples.isEmpty()) {
            stable = null
            return DetectState(null, null, 0.0, "Step into view")
        }
        val v = AutoDetect.classifyWindow(samples.toList())
        if (v.label != stable) {
            stable = v.label
            stableSince = tMs
        }
        val held = if (v.label != null) min(1.0, (tMs - stableSince) / holdMs) else 0.0
        if (v.label != null && v.cycled && held >= 1) label = v.label
        val progress = if (v.label == null) 0.0 else if (v.cycled) 0.5 + held / 2 else 0.4
        return DetectState(label, v.label, progress, v.hint)
    }
}
