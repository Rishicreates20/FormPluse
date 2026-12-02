package com.formpulse.app.pose

import android.content.Context
import android.graphics.Bitmap
import android.media.MediaMetadataRetriever
import android.net.Uri
import com.formpulse.engine.Exercise
import com.formpulse.engine.ExerciseDetector
import com.formpulse.engine.ExerciseType
import com.formpulse.engine.Pose
import com.formpulse.engine.RomTracker
import com.formpulse.engine.SetSummary
import com.google.mediapipe.tasks.vision.core.RunningMode
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

data class VideoProgress(
    val frame: Int,
    val total: Int,
    val reps: Int,
    val partials: Int,
    val faults: Int,
    val stage: Int,
    val preview: PoseFrame?,
)

data class VideoResult(val summary: SetSummary, val durationS: Double, val fps: Double, val type: ExerciseType)

/**
 * Analyses a saved video on the device, frame by frame at up to 30 FPS, with the
 * same engine as the live camera. Frames are decoded in memory and never stored.
 */
class VideoAnalyzer(private val context: Context) {

    /**
     * type null = auto-detect: poses are buffered until the detector names the
     * exercise, then replayed into it, so the result matches a manual pick.
     */
    suspend fun analyze(uri: Uri, type: ExerciseType?, use3d: Boolean, onProgress: (VideoProgress) -> Unit): VideoResult {
        val mmr = MediaMetadataRetriever()
        mmr.setDataSource(context, uri)
        try {
            val durationMs = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_DURATION)?.toLongOrNull() ?: 0L
            val frameCount = mmr.extractMetadata(MediaMetadataRetriever.METADATA_KEY_VIDEO_FRAME_COUNT)?.toIntOrNull() ?: 0
            require(durationMs > 0) { "Couldn't read the video's length" }
            val fps = if (frameCount > 0) frameCount * 1000.0 / durationMs else 30.0
            val step = maxOf(1, Math.round(fps / 30.0).toInt())
            this.use3d = use3d
            detected = type
            detector = if (type == null) ExerciseDetector() else null
            buffer.clear()
            exercise = type?.create(use3d)
            val rom = if (type == ExerciseType.ROM) RomTracker(use3d) else null
            PoseTracker(context, RunningMode.VIDEO).use { tracker ->
                val indices = if (frameCount > 0) (0 until frameCount step step).toList() else emptyList()
                if (indices.isNotEmpty()) {
                    indices.forEachIndexed { n, i ->
                        currentCoroutineContext().ensureActive()
                        val bmp = runCatching { mmr.getFrameAtIndex(i) }.getOrNull() ?: return@forEachIndexed
                        val tMs = (i * 1000.0 / fps)
                        process(tracker, scaled(bmp), tMs, rom)?.let { f ->
                            report(onProgress, n, indices.size, exercise, f)
                        }
                    }
                } else {
                    // No frame count in the container: seek by time at 30 FPS.
                    val total = (durationMs / 33).toInt()
                    for (n in 0 until total) {
                        currentCoroutineContext().ensureActive()
                        val tUs = n * 33_333L
                        val bmp = mmr.getFrameAtTime(tUs, MediaMetadataRetriever.OPTION_CLOSEST) ?: continue
                        process(tracker, scaled(bmp), tUs / 1000.0, rom)?.let { f ->
                            report(onProgress, n, total, exercise, f)
                        }
                    }
                }
            }
            val found = detected ?: throw IllegalStateException("couldn't tell which exercise this is. Pick it from the list and try again")
            val ex = exercise
            ex?.finish(durationMs.toDouble())
            val summary = ex?.summary() ?: rom!!.summary()
            return VideoResult(summary, durationMs / 1000.0, fps, found)
        } finally {
            runCatching { mmr.release() }
        }
    }

    private var use3d = true
    private var exercise: Exercise? = null
    private var detected: ExerciseType? = null
    private var detector: ExerciseDetector? = null
    private val buffer = ArrayList<Pair<Pose?, Double>>()

    private fun process(tracker: PoseTracker, bmp: Bitmap, tMs: Double, rom: RomTracker?): PoseFrame? {
        val f = tracker.detectVideo(bmp, tMs.toLong())
        val d = detector
        if (d != null) {
            buffer += f.pose to tMs
            val label = d.push(f.pose, tMs).label
            if (label != null) {
                val ex = label.create(use3d)!!
                for ((pose, t) in buffer) ex.update(pose, t)
                buffer.clear()
                detector = null
                detected = label
                exercise = ex
            }
        } else {
            exercise?.update(f.pose, tMs) ?: rom?.update(f.pose)
        }
        return f
    }

    private fun report(onProgress: (VideoProgress) -> Unit, n: Int, total: Int, exercise: com.formpulse.engine.Exercise?, f: PoseFrame) {
        val frac = (n + 1).toDouble() / total
        onProgress(
            VideoProgress(
                frame = n + 1, total = total,
                reps = exercise?.reps ?: 0, partials = exercise?.partials ?: 0,
                faults = exercise?.events?.size ?: 0,
                stage = when { frac < 0.05 -> 0; frac < 0.6 -> 1; frac < 0.98 -> 2; else -> 3 },
                preview = f,
            ),
        )
    }

    /** Downscale to at most 720 px on the long side: plenty for pose, much faster. */
    private fun scaled(b: Bitmap): Bitmap {
        val long = maxOf(b.width, b.height)
        val src = if (b.config != Bitmap.Config.ARGB_8888) b.copy(Bitmap.Config.ARGB_8888, false) else b
        if (long <= 720) return src
        val k = 720f / long
        return Bitmap.createScaledBitmap(src, (src.width * k).toInt(), (src.height * k).toInt(), true)
    }
}
