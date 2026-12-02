package com.formpulse.engine

import java.io.File
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/**
 * Port of web/tests/autodetect.test.ts. Real-clip landmarks are shared with the
 * web tests (web/tests/fixtures); push-up and curl use synthetic skeletons.
 */
class AutoDetectTest {
    private val idx = intArrayOf(11, 12, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28)

    private fun fixture(name: String): List<Pair<Double, Pose?>> {
        val dir = listOf("../../web/tests/fixtures", "../web/tests/fixtures", "web/tests/fixtures").map(::File).first { it.isDirectory }
        val lines = File(dir, name).readLines().filter { it.isNotBlank() }
        val (w, h) = lines[0].split("|")[1].trim().split("x").map { it.toDouble() }
        return lines.drop(1).map { line ->
            val v = line.split(",").map { it.toDouble() }
            if (v.size == 1) return@map v[0] to null
            val points = Array(33) { DoubleArray(2) }
            val world = Array(33) { DoubleArray(3) }
            val vis = DoubleArray(33)
            idx.forEachIndexed { k, j ->
                val o = 1 + k * 6
                points[j] = doubleArrayOf(v[o] * w, v[o + 1] * h)
                world[j] = doubleArrayOf(v[o + 2], v[o + 3], v[o + 4])
                vis[j] = v[o + 5]
            }
            v[0] to Pose(points, vis, world)
        }
    }

    private fun run(frames: List<Pair<Double, Pose?>>): Pair<ExerciseType?, Double?> {
        val d = ExerciseDetector()
        for ((t, p) in frames) {
            val s = d.push(p, t)
            if (s.label != null) return s.label to t
        }
        return null to null
    }

    @Test fun realClips() {
        for ((file, want) in listOf(
            "squat_front.csv" to ExerciseType.SQUAT,
            "lunge_walking_behind.csv" to ExerciseType.LUNGE,
            "press_seated.csv" to ExerciseType.PRESS,
        )) {
            val frames = fixture(file)
            val (label, at) = run(frames)
            assertEquals(want, label, file)
            assertTrue(at!! < 8000, "$file locked late: $at")
            for (skip in 1..5) assertEquals(want, run(frames.filter { it.first >= skip * 1000.0 }).first, "$file joined at ${skip}s")
        }
    }

    @Test fun stretchNeverLocks() = assertNull(run(fixture("rom_forward_fold.csv")).first)

    /** Side-on 3D skeleton (metres, y down). */
    private fun skeleton(torso: Double = 0.0, knee: Double = 175.0, elbow: Double = 170.0, upperArm: Double = 10.0): Pose {
        val pts = Array(33) { DoubleArray(3) }
        fun rad(d: Double) = d * PI / 180
        for ((side, z) in listOf(0 to -0.1, 1 to 0.1)) {
            val hip = doubleArrayOf(0.0, 0.0, z)
            val sh = doubleArrayOf(0.5 * sin(rad(torso)), -0.5 * cos(rad(torso)), z)
            val half = (180 - knee) / 2
            val kn = doubleArrayOf(0.45 * sin(rad(half)), 0.45 * cos(rad(half)), z)
            val an = doubleArrayOf(kn[0] - 0.45 * sin(rad(half)), kn[1] + 0.45 * cos(rad(half)), z)
            val ua = rad(upperArm)
            val el = doubleArrayOf(sh[0] + 0.3 * sin(ua), sh[1] + 0.3 * cos(ua), z)
            val fa = ua + rad(180 - elbow)
            val wr = doubleArrayOf(el[0] + 0.28 * sin(fa), el[1] + 0.28 * cos(fa), z)
            val ids = if (side == 0) intArrayOf(11, 13, 15, 23, 25, 27) else intArrayOf(12, 14, 16, 24, 26, 28)
            listOf(sh, el, wr, hip, kn, an).forEachIndexed { k, p -> pts[ids[k]] = p }
        }
        return Pose(Array(33) { doubleArrayOf(pts[it][0] * 500 + 600, pts[it][1] * 500 + 400) }, DoubleArray(33) { 0.95 }, pts)
    }

    private fun synth(seconds: Double = 8.0, period: Double = 2.0, make: (Double) -> Pose): List<Pair<Double, Pose?>> {
        val out = mutableListOf<Pair<Double, Pose?>>()
        var t = 0.0
        while (t <= seconds * 1000) {
            val phase = (1 - cos(2 * PI * t / 1000 / period)) / 2
            out += t to make(phase)
            t += 33.0
        }
        return out
    }

    @Test fun synthetic() {
        assertEquals(ExerciseType.PUSHUP, run(synth { skeleton(torso = 85.0, upperArm = 0.0, elbow = 170 - 80 * it) }).first)
        assertEquals(ExerciseType.CURL, run(synth { skeleton(elbow = 165 - 120 * it) }).first)
        assertEquals(ExerciseType.PRESS, run(synth { skeleton(elbow = 90 + 75 * (1 - it), upperArm = 95 + 70 * (1 - it)) }).first)
        assertEquals(ExerciseType.SQUAT, run(synth { skeleton(knee = 170 - 80 * it, torso = 25 * it, upperArm = 80.0) }).first)
        assertNull(run(synth { skeleton() }).first)
    }

    @Test fun reversals() {
        assertEquals(1, AutoDetect.reversals(listOf(170.0, 160.0, 120.0, 90.0, 120.0, 165.0), 40.0))
        assertEquals(0, AutoDetect.reversals(listOf(170.0, 160.0, 120.0, 90.0, 95.0, 100.0), 40.0))
        assertEquals(3, AutoDetect.reversals(listOf(170.0, 90.0, 170.0, 90.0, 170.0), 40.0))
    }
}
