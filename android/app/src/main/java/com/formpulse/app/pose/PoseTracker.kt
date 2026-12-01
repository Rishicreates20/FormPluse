package com.formpulse.app.pose

import android.content.Context
import android.graphics.Bitmap
import com.formpulse.engine.OneEuroFilter
import com.formpulse.engine.Pose
import com.google.mediapipe.framework.image.BitmapImageBuilder
import com.google.mediapipe.tasks.core.BaseOptions
import com.google.mediapipe.tasks.vision.core.RunningMode
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarker
import com.google.mediapipe.tasks.vision.poselandmarker.PoseLandmarkerResult

/** One processed frame: the smoothed pose plus normalized points for drawing. */
class PoseFrame(
    val pose: Pose?,
    /** 33 x (x, y) normalized to 0..1 in the (rotated, mirrored) analysis image. */
    val norm: FloatArray?,
    val visibility: FloatArray?,
    val imageWidth: Int,
    val imageHeight: Int,
    val timestampMs: Long,
    /** Mean luma 0..255 of the frame, for the "good light" check. */
    val brightness: Float = 128f,
)

/**
 * MediaPipe Pose Landmarker wrapper (33 landmarks + 3D world landmarks), with
 * One-Euro smoothing on both, like fitspot/pose.py.
 */
class PoseTracker(
    context: Context,
    private val mode: RunningMode,
    private val onFrame: ((PoseFrame) -> Unit)? = null,
    private val onError: ((Throwable) -> Unit)? = null,
) : AutoCloseable {
    private val fPts = OneEuroFilter(1.5, 0.05)
    private val fWorld = OneEuroFilter(1.5, 5.0)
    private var lastTs = -1L
    private val pendingBrightness = HashMap<Long, Float>()

    private val landmarker: PoseLandmarker = run {
        val base = BaseOptions.builder().setModelAssetPath("pose_landmarker_full.task").build()
        val b = PoseLandmarker.PoseLandmarkerOptions.builder()
            .setBaseOptions(base)
            .setRunningMode(mode)
            .setNumPoses(1)
            .setMinPoseDetectionConfidence(0.5f)
            .setMinPosePresenceConfidence(0.5f)
            .setMinTrackingConfidence(0.5f)
        if (mode == RunningMode.LIVE_STREAM) {
            b.setResultListener { result: PoseLandmarkerResult, image ->
                val ts = result.timestampMs()
                val br = synchronized(pendingBrightness) { pendingBrightness.remove(ts) } ?: 128f
                onFrame?.invoke(convert(result, image.width, image.height, ts, br))
            }
            b.setErrorListener { e -> onError?.invoke(e) }
        }
        PoseLandmarker.createFromOptions(context, b.build())
    }

    private fun nextTs(ts: Long): Long {
        val t = maxOf(ts, lastTs + 1)
        lastTs = t
        return t
    }

    /** Live camera: result arrives on [onFrame]. */
    fun detectAsync(bitmap: Bitmap, timestampMs: Long) {
        val ts = nextTs(timestampMs)
        val br = brightness(bitmap)
        synchronized(pendingBrightness) {
            if (pendingBrightness.size > 30) pendingBrightness.clear()
            pendingBrightness[ts] = br
        }
        landmarker.detectAsync(BitmapImageBuilder(bitmap).build(), ts)
    }

    /** Video file: synchronous. */
    fun detectVideo(bitmap: Bitmap, timestampMs: Long): PoseFrame {
        val ts = nextTs(timestampMs)
        val result = landmarker.detectForVideo(BitmapImageBuilder(bitmap).build(), ts)
        return convert(result, bitmap.width, bitmap.height, ts, 128f)
    }

    private fun convert(result: PoseLandmarkerResult, w: Int, h: Int, ts: Long, br: Float): PoseFrame {
        val lms = result.landmarks()
        if (lms.isEmpty()) {
            fPts.reset(); fWorld.reset()
            return PoseFrame(null, null, null, w, h, ts, br)
        }
        val l = lms[0]
        val n = Pose.COUNT
        val raw = DoubleArray(n * 2)
        val vis = DoubleArray(n)
        for (i in 0 until n) {
            raw[2 * i] = l[i].x().toDouble() * w
            raw[2 * i + 1] = l[i].y().toDouble() * h
            vis[i] = l[i].visibility().orElse(1f).toDouble()
        }
        val t = ts / 1000.0
        val pts = fPts.filter(raw, t)
        var world: Array<DoubleArray>? = null
        val wl = result.worldLandmarks()
        if (wl.isNotEmpty()) {
            val wr = DoubleArray(n * 3)
            for (i in 0 until n) {
                wr[3 * i] = wl[0][i].x().toDouble()
                wr[3 * i + 1] = wl[0][i].y().toDouble()
                wr[3 * i + 2] = wl[0][i].z().toDouble()
            }
            val ws = fWorld.filter(wr, t)
            world = Array(n) { doubleArrayOf(ws[3 * it], ws[3 * it + 1], ws[3 * it + 2]) }
        }
        val pose = Pose(Array(n) { doubleArrayOf(pts[2 * it], pts[2 * it + 1]) }, vis, world)
        val norm = FloatArray(n * 2) { i -> (pts[i] / (if (i % 2 == 0) w else h)).toFloat() }
        return PoseFrame(pose, norm, FloatArray(n) { vis[it].toFloat() }, w, h, ts, br)
    }

    override fun close() {
        runCatching { landmarker.close() }
    }

    companion object {
        /** Mean luma over a coarse grid of pixels. */
        fun brightness(b: Bitmap): Float {
            var sum = 0f
            var count = 0
            val stepX = maxOf(1, b.width / 16)
            val stepY = maxOf(1, b.height / 16)
            var y = stepY / 2
            while (y < b.height) {
                var x = stepX / 2
                while (x < b.width) {
                    val c = b.getPixel(x, y)
                    sum += 0.299f * ((c shr 16) and 0xFF) + 0.587f * ((c shr 8) and 0xFF) + 0.114f * (c and 0xFF)
                    count++
                    x += stepX
                }
                y += stepY
            }
            return if (count == 0) 128f else sum / count
        }
    }
}
