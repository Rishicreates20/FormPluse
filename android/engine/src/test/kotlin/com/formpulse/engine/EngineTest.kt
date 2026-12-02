package com.formpulse.engine

import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.random.Random
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertFalse
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Port of tests/test_logic.py: synthetic skeletons, no camera or model needed. */
class EngineTest {
    private val dt = 1000.0 / 30

    private fun p(vararg v: Double) = v
    private fun near(a: Double, b: Double, tol: Double = 1e-6) = assertTrue(kotlin.math.abs(a - b) <= tol, "$a != $b")

    @Test fun jointAngles() {
        near(Geometry.jointAngle(p(0.0, 0.0), p(1.0, 0.0), p(2.0, 0.0)), 180.0)
        near(Geometry.jointAngle(p(0.0, 1.0), p(0.0, 0.0), p(1.0, 0.0)), 90.0)
        near(Geometry.jointAngle(p(0.0, 1.0, 0.0), p(0.0, 0.0, 0.0), p(0.0, 0.0, 1.0)), 90.0)
        assertTrue(Geometry.jointAngle(p(0.0, 0.0), p(0.0, 0.0), p(1.0, 0.0)).isNaN())
        near(Geometry.angleFromVertical(p(0.0, 0.0), p(0.0, 10.0)), 0.0)
        near(Geometry.angleFromVertical(p(10.0, 10.0), p(0.0, 10.0)), 90.0)
    }

    @Test fun oneEuroFiltersJitter() {
        val rng = Random(0)
        val f = OneEuroFilter(1.0, 0.05)
        val noisy = List(200) { 100 + (rng.nextDouble() - 0.5) * 10 }
        val out = noisy.mapIndexed { i, x -> f.filter(x, i / 30.0) }
        fun std(l: List<Double>): Double { val m = l.average(); return sqrt(l.sumOf { (it - m) * (it - m) } / l.size) }
        assertTrue(std(out.drop(50)) < std(noisy.drop(50)) / 2)
        val g = OneEuroFilter(1.0, 0.05)
        val vals = (0 until 10).map { g.filter(0.0, it / 30.0) } + (0 until 5).map { g.filter(100.0, (10 + it) / 30.0) }
        assertTrue(vals.last() > 80)
    }

    private fun squatCounter() = RepCounter(160.0, 150.0, 95.0, 120.0, 125.0)

    private fun feed(c: RepCounter, angles: List<Int>): List<RepEvent> =
        angles.mapIndexedNotNull { i, a -> c.update(a.toDouble(), i * dt) }

    private fun cycle(top: Int, bottom: Int, step: Int = 5): List<Int> =
        (top downTo bottom + 1 step step).toList() + (bottom until top + step step step).toList()

    @Test fun fsmValidPartialAborted() {
        val c = squatCounter()
        val ev = feed(c, cycle(170, 85) + cycle(170, 110) + cycle(170, 140))
        assertEquals(1, c.reps); assertEquals(1, c.partials)
        assertEquals(listOf(RepEvent.STARTED, RepEvent.REP, RepEvent.STARTED, RepEvent.PARTIAL, RepEvent.STARTED, RepEvent.ABORTED), ev)
        val rec = c.records[0]
        assertTrue(rec.valid && rec.extremeAngle <= 95 && rec.romDeg >= 80 && rec.durationS > 0)
    }

    @Test fun fsmStatePath() {
        val c = squatCounter()
        val seen = mutableListOf<Phase>()
        for (a in cycle(170, 85)) {
            c.update(a.toDouble())
            if (seen.isEmpty() || seen.last() != c.state) seen += c.state
        }
        assertEquals(listOf(Phase.UP, Phase.DESCENDING, Phase.BOTTOM, Phase.ASCENDING, Phase.UP), seen)
    }

    @Test fun fsmNeedsStartAndVisibility() {
        val c = squatCounter()
        feed(c, (120 downTo 81 step 5).toList() + (80 until 175 step 5).toList())
        assertEquals(0, c.reps)
        val c2 = squatCounter()
        repeat(5) { c2.update(170.0, visibleForStart = false) }
        assertEquals(Phase.IDLE, c2.state)
    }

    @Test fun fsmIgnoresJitter() {
        val c = squatCounter()
        feed(c, List(5) { listOf(170, 155, 165, 152, 170) }.flatten())
        assertEquals(0, c.reps); assertEquals(0, c.partials)
    }

    @Test fun fsmIncreasing() {
        val c = RepCounter(95.0, 110.0, 165.0, 140.0, 140.0, decreasing = false)
        val upDown = (80 until 176 step 5).toList() + (175 downTo 80 step 5).toList()
        val short = (80 until 156 step 5).toList() + (155 downTo 80 step 5).toList()
        feed(c, upDown + short)
        assertEquals(1, c.reps); assertEquals(1, c.partials)
    }

    // --- synthetic skeletons ---
    private fun makePose(joints: Map<Joint, DoubleArray>, side: Side = Side.LEFT): Pose {
        val pose = Pose.empty()
        for ((j, xy) in joints) {
            val i = Landmarks.idx(side, j)
            pose.points[i] = xy.copyOf()
            pose.visibility[i] = 0.99
        }
        return pose
    }

    private fun rotate(u: DoubleArray, deg: Double): DoubleArray {
        val t = deg * PI / 180
        return p(u[0] * cos(t) - u[1] * sin(t), u[0] * sin(t) + u[1] * cos(t))
    }

    private operator fun DoubleArray.plus(o: DoubleArray) = DoubleArray(size) { this[it] + o[it] }
    private operator fun DoubleArray.minus(o: DoubleArray) = DoubleArray(size) { this[it] - o[it] }
    private operator fun DoubleArray.times(k: Double) = DoubleArray(size) { this[it] * k }
    private operator fun Double.times(o: DoubleArray) = o * this
    private fun DoubleArray.norm() = sqrt(sumOf { it * it })
    private fun DoubleArray.unit() = this * (1 / norm())

    private fun armPose(elbowDeg: Number, shoulder: DoubleArray = p(300.0, 200.0), elbowOff: DoubleArray = p(0.0, 120.0), hip: DoubleArray = p(300.0, 450.0)): Pose {
        val elbow = shoulder + elbowOff
        val u = (elbow - shoulder).unit()
        val wrist = elbow + 110.0 * rotate(u, -(180 - elbowDeg.toDouble()))
        return makePose(mapOf(Joint.SHOULDER to shoulder, Joint.ELBOW to elbow, Joint.WRIST to wrist, Joint.HIP to hip))
    }

    private fun run(ex: Exercise, poses: List<Pose>) = poses.mapIndexed { i, pose -> ex.update(pose, i * dt) }

    @Test fun curlCleanAndDrift() {
        var ex: Exercise = BicepCurl()
        run(ex, List(3) { cycle(175, 35).map { armPose(it) } }.flatten())
        assertEquals(3, ex.reps); assertEquals(3, ex.goodReps)
        ex = BicepCurl()
        val res = run(ex, cycle(175, 35).map { armPose(it, elbowOff = p(90.0, 85.0)) })
        assertEquals(1, ex.reps); assertEquals(0, ex.goodReps)
        assertTrue(res.any { r -> r.faults.any { it.code == "ELBOW_DRIFT" && it.severity == Severity.CRITICAL } })
        assertEquals(mapOf("ELBOW_DRIFT" to 1), ex.summary().faultBreakdown)
    }

    @Test fun curlPartial() {
        val ex = BicepCurl()
        run(ex, cycle(175, 70).map { armPose(it) })
        assertEquals(0, ex.reps); assertEquals(1, ex.partials)
        assertEquals("INCOMPLETE_CONTRACTION", ex.events[0].faultCode)
    }

    private fun squatPose(kneeDeg: Number, leanDeg: Double = 10.0): Pose {
        val ankle = p(300.0, 600.0)
        val knee = ankle + p(40.0, -150.0)
        val v = (ankle - knee).unit()
        val hip = knee + 160.0 * rotate(v, kneeDeg.toDouble())
        val lt = leanDeg * PI / 180
        val shoulder = hip + 200.0 * p(sin(lt), -cos(lt))
        return makePose(mapOf(Joint.ANKLE to ankle, Joint.KNEE to knee, Joint.HIP to hip, Joint.SHOULDER to shoulder, Joint.FOOT to ankle + p(60.0, 5.0)))
    }

    @Test fun squatPartialAndLean() {
        val ex = Squat()
        run(ex, cycle(178, 85, 4).map { squatPose(it) })
        assertEquals(1, ex.reps); assertEquals(1, ex.goodReps)
        run(ex, cycle(178, 110, 4).map { squatPose(it) })
        assertEquals(1, ex.partials)
        run(ex, cycle(178, 85, 4).map { squatPose(it, 65.0) })
        val s = ex.summary()
        assertEquals(2, s.validReps); assertEquals(1, s.goodFormReps)
        assertEquals(mapOf("SHALLOW_DEPTH" to 1, "FORWARD_LEAN" to 1), s.faultBreakdown)
        near(s.formScore!!, (100 + 25 + 50) / 3.0, 0.01)
        assertTrue(s.avgRomDeg!! > 80 && s.timeUnderTensionSec > 0)
    }

    @Test fun squatKneeValgusFrontView() {
        val angles = cycle(178, 85, 4)
        val it = angles.iterator()
        val ex = object : Exercise(Side.LEFT, false) {
            val sq = Squat(Side.LEFT, false)
            override val joints = sq.joints
            override val extraJoints = sq.extraJoints
            override val thresholds = sq.thresholds
            override fun angle(pose: Pose, side: Side) = it.next().toDouble()
            override fun checkForm(pose: Pose, j: Map<Joint, DoubleArray>, phase: Phase) = sq.checkForm(pose, j, phase)
        }
        val poses = angles.map {
            val pose = squatPose(170, 5.0)
            val cave = 0.45
            val ankleW = 160.0; val ankleY = 600.0; val cx = 300.0
            val kneeW = ankleW * (1 - cave)
            val hipY = pose.points[Landmarks.idx(Side.LEFT, Joint.HIP)][1]
            for ((side, sign) in listOf(Side.LEFT to 1, Side.RIGHT to -1)) {
                pose.points[Landmarks.idx(side, Joint.ANKLE)] = p(cx + sign * ankleW / 2, ankleY)
                pose.points[Landmarks.idx(side, Joint.KNEE)] = p(cx + sign * kneeW / 2, ankleY - 150)
                pose.points[Landmarks.idx(side, Joint.SHOULDER)] = p(cx + sign * 90, hipY - 200)
                for (j in listOf(Joint.ANKLE, Joint.KNEE, Joint.SHOULDER)) pose.visibility[Landmarks.idx(side, j)] = 0.99
            }
            pose
        }
        val res = run(ex, poses)
        assertTrue(res.any { r -> r.faults.any { f -> f.code == "KNEE_VALGUS" && f.severity == Severity.CRITICAL } })
    }

    private fun pushupPose(elbowDeg: Number, sag: Double): Pose {
        val ankle = p(100.0, 400.0); val shoulder = p(500.0, 300.0)
        val hip = (ankle + shoulder) * 0.5 + p(0.0, sag)
        val elbow = shoulder + p(0.0, 70.0)
        val wrist = elbow + 70.0 * rotate(p(0.0, 1.0), -(180 - elbowDeg.toDouble()))
        return makePose(mapOf(Joint.SHOULDER to shoulder, Joint.HIP to hip, Joint.ANKLE to ankle, Joint.ELBOW to elbow, Joint.WRIST to wrist))
    }

    @Test fun pushupSagAndPike() {
        val ex = PushUp()
        val res = run(ex, cycle(175, 75).map { pushupPose(it, 0.0) } + cycle(175, 75).map { pushupPose(it, 70.0) } + cycle(175, 75).map { pushupPose(it, -70.0) })
        assertEquals(3, ex.reps); assertEquals(1, ex.goodReps)
        val codes = res.flatMap { r -> r.faults.map { it.code } }.toSet()
        assertTrue(codes.containsAll(setOf("HIP_SAG", "HIP_PIKE")))
    }

    private fun pressPose(elbowDeg: Number, leanDeg: Double = 0.0): Pose {
        val hip = p(300.0, 450.0)
        val lt = leanDeg * PI / 180
        val shoulder = hip + 250.0 * p(-sin(lt), -cos(lt))
        val elbow = shoulder + p(40.0, 60.0)
        val u = (elbow - shoulder).unit()
        val wrist = elbow + 100.0 * rotate(u, elbowDeg.toDouble() - 180)
        return makePose(mapOf(Joint.SHOULDER to shoulder, Joint.ELBOW to elbow, Joint.WRIST to wrist, Joint.HIP to hip))
    }

    @Test fun pressLockoutAndLumbar() {
        val ex = ShoulderPress()
        val full = (80 until 176 step 5).toList() + (175 downTo 80 step 5).toList()
        val short = (80 until 146 step 5).toList() + (145 downTo 80 step 5).toList()
        run(ex, (full + short).map { pressPose(it) } + full.map { pressPose(it, 25.0) })
        val s = ex.summary()
        assertEquals(2, s.validReps); assertEquals(1, s.partialReps); assertEquals(1, s.goodFormReps)
        assertEquals(mapOf("INCOMPLETE_LOCKOUT" to 1, "LUMBAR_HYPEREXTENSION" to 1), s.faultBreakdown)
    }

    @Test fun debounce() {
        val pattern = (listOf(false) + List(10) { listOf(true, false) }.flatten() + List(16) { true } + List(3) { false }).toMutableList()
        val ex = object : Exercise() {
            override val thresholds = doubleArrayOf(160.0, 140.0, 45.0, 75.0, 80.0)
            override fun checkForm(pose: Pose, j: Map<Joint, DoubleArray>, phase: Phase) =
                if (pattern.removeAt(0)) listOf(Fault("X", "x", Severity.CRITICAL)) else emptyList()
        }
        val n = pattern.size
        val active = run(ex, List(n) { armPose(175) }).map { it.faults.isNotEmpty() }
        assertFalse(active.take(21).any { it })
        assertTrue(active[28])
        assertTrue(active.last())
    }

    @Test fun grading() {
        assertNull(graded(10.0, 20.0, "C", "m"))
        assertEquals(Severity.WARNING, graded(17.0, 20.0, "C", "m")!!.severity)
        assertEquals(Severity.CRITICAL, graded(25.0, 20.0, "C", "m")!!.severity)
    }

    @Test fun missingLandmarks() {
        val ex = Squat()
        assertFalse(ex.update(null).visible)
        assertEquals(0, ex.reps)
    }

    @Test fun lungeEitherLeg() {
        fun lungePose(frontDeg: Number, front: Side): Pose {
            val pose = Pose.empty()
            pose.visibility.fill(0.99)
            for ((side, x) in listOf(Side.LEFT to 280.0, Side.RIGHT to 320.0)) {
                pose.points[Landmarks.idx(side, Joint.HIP)] = p(x, 400.0)
                pose.points[Landmarks.idx(side, Joint.KNEE)] = p(x, 550.0)
                pose.points[Landmarks.idx(side, Joint.ANKLE)] = p(x, 700.0)
                pose.points[Landmarks.idx(side, Joint.SHOULDER)] = p(x, 150.0)
            }
            val knee = pose.points[Landmarks.idx(front, Joint.KNEE)]
            pose.points[Landmarks.idx(front, Joint.ANKLE)] = knee + 150.0 * rotate(p(0.0, -1.0), frontDeg.toDouble())
            return pose
        }
        val ex = Lunge(use3d = false)
        run(ex, cycle(175, 95).map { lungePose(it, Side.LEFT) } + cycle(175, 95).map { lungePose(it, Side.RIGHT) } + cycle(175, 125).map { lungePose(it, Side.LEFT) })
        assertEquals(2, ex.reps); assertEquals(1, ex.partials)
    }

    @Test fun repCutOffAtEnd() {
        val ex = Squat()
        run(ex, ((178 downTo 86 step 4).toList() + listOf(100, 110)).map { squatPose(it) })
        assertEquals(0, ex.reps)
        assertEquals(RepEvent.REP, ex.finish(5000.0)); assertEquals(1, ex.reps)
        val ex2 = Squat()
        run(ex2, (178 downTo 121 step 4).map { squatPose(it) })
        assertNull(ex2.finish(5000.0)); assertEquals(0, ex2.reps)
    }

    @Test fun romTracker() {
        val t = RomTracker(use3d = false)
        for (a in listOf(170, 120, 60, 150)) t.update(armPose(a))
        val elbow = t.summary().romJoints.getValue("left elbow")
        near(elbow.minDeg, 60.0, 0.5); near(elbow.maxDeg, 170.0, 0.5)
        assertTrue(t.update(null).isEmpty())
    }
}
