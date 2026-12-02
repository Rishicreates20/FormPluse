package com.formpulse.app.session

import android.app.Application
import android.graphics.Bitmap
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.formpulse.app.data.AppGraph
import com.formpulse.app.data.CameraView
import com.formpulse.app.data.SetRecord
import com.formpulse.app.pose.PoseFrame
import com.formpulse.app.pose.PoseTracker
import com.formpulse.engine.DetectState
import com.formpulse.engine.Exercise
import com.formpulse.engine.ExerciseDetector
import com.formpulse.engine.ExerciseType
import com.formpulse.engine.Fault
import com.formpulse.engine.Joint
import com.formpulse.engine.Landmarks
import com.formpulse.engine.Phase
import com.formpulse.engine.Pose
import com.formpulse.engine.RepEvent
import com.formpulse.engine.RomTracker
import com.formpulse.engine.Severity
import com.formpulse.engine.Side
import com.google.mediapipe.tasks.vision.core.RunningMode
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch

enum class Stage { SETUP, COUNTDOWN, LIVE, DONE }

/** A set inside a guided workout: fixed target, intro cue, starts by itself once in frame. */
data class GuidedSet(val label: String, val targetReps: Int, val intro: String)

data class Framing(
    val hasPose: Boolean = false,
    val visibleCount: Int = 0,
    val confidence: Double = 0.0,
    val inFrame: Boolean = false,
    val title: String = "Step into the frame",
    val detail: String = "We can't see you yet",
    val dim: Boolean = false,
)

data class SessionUi(
    val type: ExerciseType = ExerciseType.SQUAT,
    val stage: Stage = Stage.SETUP,
    val countdown: Int = 3,
    val frame: PoseFrame? = null,
    val framing: Framing = Framing(),
    val view: CameraView = CameraView.SIDE,
    val useFront: Boolean = true,
    val voiceOn: Boolean = true,
    val targetReps: Int = 0,
    val reps: Int = 0,
    val partials: Int = 0,
    val phase: Phase = Phase.IDLE,
    val angle: Double? = null,
    val message: String = "",
    val messageSeverity: Severity = Severity.OK,
    val faults: List<Fault> = emptyList(),
    val lastTempo: Double? = null,
    val liveStartMs: Long = 0L,
    val rom: Map<String, Double> = emptyMap(),
    val romStats: Map<String, Pair<Double, Double>> = emptyMap(),
    val error: String? = null,
    val savedId: Long? = null,
    val guide: GuidedSet? = null,
    /** Started in auto-detect mode (type is a placeholder until detected). */
    val auto: Boolean = false,
    /** Live and still working out the exercise. */
    val detecting: Boolean = false,
    val detect: DetectState? = null,
)

class SessionViewModel(app: Application) : AndroidViewModel(app) {
    private val settings = AppGraph.settings.state.value
    private val _ui = MutableStateFlow(
        SessionUi(
            view = settings.defaultView,
            voiceOn = settings.spokenCues,
            targetReps = settings.targetReps,
        ),
    )
    val ui: StateFlow<SessionUi> = _ui.asStateFlow()

    private val voice = Voice(app).apply { enabled = settings.spokenCues }
    private var tracker: PoseTracker? = null
    private var exercise: Exercise? = null
    private var rom: RomTracker? = null
    private var liveStart = 0L
    private var lastTs = 0L
    private var countdownJob: Job? = null
    private var initialised = false
    private var inFrameSince = 0L
    private var detector: ExerciseDetector? = null
    /** Poses seen while detecting, replayed into the exercise once it is known. */
    private val buffer = ArrayDeque<Pair<Pose?, Long>>()

    /** type null = auto-detect: frame the whole body, then name the exercise from the first rep. */
    fun start(type: ExerciseType?, guide: GuidedSet? = null) {
        if (initialised) return
        initialised = true
        _ui.update {
            val base = it.copy(type = type ?: ExerciseType.SQUAT, auto = type == null)
            if (guide != null) base.copy(guide = guide, targetReps = guide.targetReps) else base
        }
        try {
            tracker = PoseTracker(getApplication<Application>(), RunningMode.LIVE_STREAM, ::onFrame) { e ->
                _ui.update { it.copy(error = e.message ?: "Pose tracking failed") }
            }
        } catch (e: Throwable) {
            _ui.update { it.copy(error = "Couldn't load the pose model: ${e.message}") }
        }
    }

    /** Called from the camera analyzer thread with an upright (and mirrored, for selfie) bitmap. */
    fun onBitmap(bitmap: Bitmap, timestampMs: Long) {
        if (_ui.value.stage == Stage.DONE) return
        runCatching { tracker?.detectAsync(bitmap, timestampMs) }
    }

    fun setView(v: CameraView) = _ui.update { it.copy(view = v) }
    fun flipCamera() = _ui.update { it.copy(useFront = !it.useFront) }
    fun setTargetReps(n: Int) {
        _ui.update { it.copy(targetReps = n) }
        AppGraph.settings.update { it.copy(targetReps = n) }
    }

    fun setVoice(on: Boolean) {
        voice.enabled = on
        _ui.update { it.copy(voiceOn = on) }
    }

    fun startCountdown() {
        if (_ui.value.stage != Stage.SETUP) return
        countdownJob = viewModelScope.launch {
            _ui.value.guide?.let {
                _ui.update { u -> u.copy(stage = Stage.COUNTDOWN, countdown = 3) }
                voice.say(it.intro, force = true)
                delay(2200)
            }
            for (n in 3 downTo 1) {
                _ui.update { it.copy(stage = Stage.COUNTDOWN, countdown = n) }
                voice.say("$n", force = true)
                delay(1000)
            }
            beginLive()
        }
    }

    fun cancelCountdown() {
        countdownJob?.cancel()
        _ui.update { it.copy(stage = Stage.SETUP, countdown = 3) }
    }

    private fun beginLive() {
        val type = _ui.value.type
        val use3d = AppGraph.settings.state.value.use3d
        liveStart = lastTs
        if (_ui.value.auto) {
            detector = ExerciseDetector()
            buffer.clear()
            _ui.update { it.copy(stage = Stage.LIVE, liveStartMs = System.currentTimeMillis(), detecting = true) }
            voice.say("Go. Start your first rep", force = true)
            return
        }
        exercise = type.create(use3d)
        if (type == ExerciseType.ROM) rom = RomTracker(use3d)
        _ui.update { it.copy(stage = Stage.LIVE, liveStartMs = System.currentTimeMillis()) }
        voice.say(if (type == ExerciseType.ROM) "Go" else "Go. Start when you're ready", force = true)
    }

    private fun onFrame(f: PoseFrame) {
        lastTs = f.timestampMs
        val cur = _ui.value
        val framing = framing(f, cur.type)
        if (cur.stage != Stage.LIVE) {
            _ui.update { it.copy(frame = f, framing = framing) }
            // Guided sets start by themselves after a second in frame.
            if (cur.guide != null && cur.stage == Stage.SETUP) {
                if (!framing.inFrame) inFrameSince = 0L
                else if (inFrameSince == 0L) inFrameSince = f.timestampMs
                else if (f.timestampMs - inFrameSince > 1000) {
                    inFrameSince = 0L
                    viewModelScope.launch { startCountdown() }
                }
            }
            return
        }
        val t = (f.timestampMs - liveStart).toDouble()
        detector?.let { d ->
            buffer.addLast(f.pose to f.timestampMs)
            while (buffer.isNotEmpty() && f.timestampMs - buffer.first().second > DETECT_BUFFER_MS) buffer.removeFirst()
            val st = d.push(f.pose, t)
            val label = st.label
            if (label == null) {
                _ui.update { it.copy(frame = f, framing = framing, detect = st) }
                return
            }
            // Replay silently so the reps done while detecting still count.
            val ex = label.create(AppGraph.settings.state.value.use3d)!!
            for ((pose, ts) in buffer) ex.update(pose, (ts - liveStart).toDouble())
            buffer.clear()
            detector = null
            exercise = ex
            _ui.update {
                it.copy(type = label, detecting = false, detect = st, frame = f, reps = ex.reps, partials = ex.partials,
                    phase = ex.counter.state)
            }
            voice.say(if (ex.reps > 0) "${label.label}. ${ex.reps} so far" else "${label.label}. Keep going", force = true)
            return
        }
        val ex = exercise
        if (ex != null) {
            val res = ex.update(f.pose, t)
            when (res.event) {
                RepEvent.REP -> voice.say("${ex.reps}", force = true)
                else -> {}
            }
            res.newCues.firstOrNull()?.let { voice.say(it) }
            val tempo = ex.counter.records.lastOrNull { it.valid }?.durationS
            _ui.update {
                it.copy(
                    frame = f, framing = framing, reps = ex.reps, partials = ex.partials, phase = res.phase,
                    angle = res.angle ?: it.angle, message = res.message, messageSeverity = res.messageSeverity,
                    faults = res.faults, lastTempo = tempo,
                )
            }
            val target = cur.targetReps
            if (target > 0 && ex.reps >= target && res.event == RepEvent.REP) {
                viewModelScope.launch {
                    delay(800)
                    voice.say("Set complete", force = true)
                    endSet()
                }
            }
        } else {
            val r = rom ?: return
            r.update(f.pose)
            _ui.update {
                it.copy(frame = f, framing = framing, rom = r.current,
                    romStats = r.stats.mapValues { (_, v) -> v[0] to v[1] })
            }
        }
    }

    /** Finish the set and park it as the pending record for the summary screen. */
    fun endSet(): SetRecord? {
        val cur = _ui.value
        if (cur.stage == Stage.DONE) return AppGraph.pending
        if (cur.stage != Stage.LIVE) {
            countdownJob?.cancel()
            _ui.update { it.copy(stage = Stage.DONE) }
            return null
        }
        val t = (lastTs - liveStart).toDouble()
        val summary = exercise?.let { it.finish(t); it.summary() } ?: rom?.summary() ?: return null
        val now = System.currentTimeMillis()
        val rec = SetRecord(
            id = now, exercise = cur.type.code, startedAt = cur.liveStartMs,
            durationS = (now - cur.liveStartMs) / 1000.0, source = "live", cameraView = cur.view.name,
            summary = summary,
        )
        AppGraph.pending = rec
        _ui.update { it.copy(stage = Stage.DONE, savedId = rec.id) }
        return rec
    }

    override fun onCleared() {
        countdownJob?.cancel()
        tracker?.close()
        voice.close()
    }

    companion object {
        private const val DETECT_BUFFER_MS = 10_000L
        private val HEAD = intArrayOf(Landmarks.NOSE)
        private val ANKLES = intArrayOf(27, 28)
        private val HIPS = intArrayOf(23, 24)
        private val WRISTS = intArrayOf(15, 16)
        private val SHOULDERS = intArrayOf(11, 12)

        fun framing(f: PoseFrame, type: ExerciseType): Framing {
            val norm = f.norm
            val vis = f.visibility
            val dim = f.brightness < 60f
            if (norm == null || vis == null) return Framing(dim = dim)
            fun ok(i: Int) = vis[i] >= 0.6f && norm[2 * i] in 0.02f..0.98f && norm[2 * i + 1] in 0.02f..0.98f
            val count = (0 until 33).count { ok(it) }
            val upperOnly = type == ExerciseType.CURL || type == ExerciseType.PRESS
            val key = if (upperOnly) SHOULDERS + HIPS + WRISTS + intArrayOf(13, 14) + HEAD
            else SHOULDERS + HIPS + intArrayOf(25, 26) + ANKLES + HEAD
            // Either side is enough for side-on views (the far side is often hidden).
            val sideOk = Side.entries.any { s ->
                val joints = if (upperOnly) listOf(Joint.SHOULDER, Joint.ELBOW, Joint.WRIST, Joint.HIP)
                else listOf(Joint.SHOULDER, Joint.HIP, Joint.KNEE, Joint.ANKLE)
                joints.all { ok(Landmarks.idx(s, it)) }
            }
            val conf = key.map { vis[it].toDouble() }.average()
            val enough = count >= if (upperOnly) 16 else 22
            val (title, detail) = when {
                sideOk && enough && (ok(Landmarks.NOSE) || upperOnly) -> "You're in frame" to
                    (if (upperOnly) "Arms straight to start counting" else "Stand tall to start counting")
                !upperOnly && ANKLES.none { ok(it) } -> "Step back about 1 m" to "Your ankles are out of frame"
                upperOnly && WRISTS.none { ok(it) } -> "Step back a little" to "Your hands are out of frame"
                !ok(Landmarks.NOSE) -> "Step back about 1 m" to "Your head is out of frame"
                !enough -> "Step back about 1 m" to "Part of your body is out of frame"
                else -> "Turn side-on to the camera" to "Part of your body is hidden"
            }
            val inFrame = title == "You're in frame"
            return Framing(true, count, conf, inFrame, title, detail, dim)
        }
    }
}
