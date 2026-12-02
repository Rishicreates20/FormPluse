package com.formpulse.engine

import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.acos
import kotlin.math.sqrt

/** Geometry helpers: joint angles and the One-Euro filter. Port of fitspot/geometry.py. */
object Geometry {
    private const val EPS = 1e-6

    /** Interior angle at vertex B (degrees, 0..180) for A-B-C. Works for 2D or 3D points. */
    fun jointAngle(a: DoubleArray, b: DoubleArray, c: DoubleArray): Double {
        var dot = 0.0; var nu = 0.0; var nv = 0.0
        for (i in a.indices) {
            val u = a[i] - b[i]
            val v = c[i] - b[i]
            dot += u * v; nu += u * u; nv += v * v
        }
        nu = sqrt(nu); nv = sqrt(nv)
        if (nu < EPS || nv < EPS) return Double.NaN
        val cos = (dot / maxOf(nu * nv, EPS)).coerceIn(-1.0, 1.0)
        return Math.toDegrees(acos(cos))
    }

    /** Angle between the 2D segment bottom->top and straight up (image y grows down). */
    fun angleFromVertical(top: DoubleArray, bottom: DoubleArray): Double {
        val vx = top[0] - bottom[0]
        val vy = top[1] - bottom[1]
        val n = sqrt(vx * vx + vy * vy)
        if (n < EPS) return Double.NaN
        val cos = (-vy / n).coerceIn(-1.0, 1.0)
        return Math.toDegrees(acos(cos))
    }

    fun dist(a: DoubleArray, b: DoubleArray): Double {
        var s = 0.0
        for (i in 0 until minOf(a.size, b.size, 2)) s += (a[i] - b[i]) * (a[i] - b[i])
        return sqrt(s)
    }
}

/**
 * One-Euro filter (Casiez et al., 2012) over a fixed-size vector.
 * An EMA whose cutoff adapts to speed: slow -> heavy smoothing, fast -> little lag.
 */
class OneEuroFilter(
    private val minCutoff: Double = 1.0,
    private val beta: Double = 0.05,
    private val dCutoff: Double = 1.0,
) {
    private var xPrev: DoubleArray? = null
    private var dxPrev: DoubleArray? = null
    private var tPrev = 0.0

    private fun alpha(cutoff: Double, dt: Double): Double {
        val tau = 1.0 / (2 * PI * cutoff)
        return 1.0 / (1.0 + tau / dt)
    }

    /** Filter sample [x] taken at time [t] (seconds). Returns a new array. */
    fun filter(x: DoubleArray, t: Double): DoubleArray {
        val xp = xPrev
        val dxp = dxPrev
        if (xp == null || dxp == null || xp.size != x.size) {
            xPrev = x.copyOf(); dxPrev = DoubleArray(x.size); tPrev = t
            return x.copyOf()
        }
        val dt = maxOf(t - tPrev, 1e-3)
        val aD = alpha(dCutoff, dt)
        val out = DoubleArray(x.size)
        val dxNew = DoubleArray(x.size)
        for (i in x.indices) {
            val dx = (x[i] - xp[i]) / dt
            val dxHat = aD * dx + (1 - aD) * dxp[i]
            val cutoff = minCutoff + beta * abs(dxHat)
            val a = alpha(cutoff, dt)
            out[i] = a * x[i] + (1 - a) * xp[i]
            dxNew[i] = dxHat
        }
        xPrev = out; dxPrev = dxNew; tPrev = t
        return out.copyOf()
    }

    fun filter(x: Double, t: Double): Double = filter(doubleArrayOf(x), t)[0]

    fun reset() { xPrev = null; dxPrev = null }
}
