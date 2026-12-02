package com.formpulse.app.session

import android.app.Application
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import com.formpulse.app.data.AppGraph
import com.formpulse.app.data.SetRecord
import com.formpulse.engine.Plan
import com.formpulse.engine.Plans
import com.formpulse.engine.SetSlot
import com.formpulse.engine.SlotResult
import com.formpulse.engine.WorkoutRun
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import kotlinx.coroutines.flow.update
import kotlinx.coroutines.launch
import kotlin.math.ceil
import kotlin.math.roundToInt

sealed interface WorkoutStage {
    data object Intro : WorkoutStage
    /** [attempt] changes each time a set (re)starts, so the camera screen is fresh. */
    data class Set(val attempt: Long) : WorkoutStage
    data class Rest(val endsAt: Long, val total: Int, val left: Int) : WorkoutStage
    data object Paused : WorkoutStage
    data object Done : WorkoutStage
}

data class WorkoutUi(
    val plan: Plan? = null,
    val slots: List<SetSlot> = emptyList(),
    val run: WorkoutRun? = null,
    val stage: WorkoutStage = WorkoutStage.Intro,
) {
    val current: SetSlot? get() = run?.let { slots.getOrNull(it.results.size) }
}

/** Walks through a plan: set, rest with voice cues, next set, summary. */
class WorkoutViewModel(app: Application) : AndroidViewModel(app) {
    private val _ui = MutableStateFlow(WorkoutUi())
    val ui: StateFlow<WorkoutUi> = _ui.asStateFlow()
    private val voice = Voice(app).apply { enabled = AppGraph.settings.state.value.spokenCues }
    private var timer: Job? = null

    fun load(planId: String) {
        if (_ui.value.plan != null) return
        val plan = AppGraph.plans.find(planId) ?: return
        _ui.value = WorkoutUi(plan = plan, slots = Plans.expand(plan))
    }

    fun setVoice(on: Boolean) {
        voice.enabled = on
        AppGraph.settings.update { it.copy(spokenCues = on) }
    }

    fun start() {
        val plan = _ui.value.plan ?: return
        val run = WorkoutRun(
            id = System.currentTimeMillis().toString(36) + (1000..9999).random().toString(36),
            planId = plan.id, planName = plan.name, startedAt = System.currentTimeMillis(), totalSets = _ui.value.slots.size,
        )
        _ui.update { it.copy(run = run, stage = WorkoutStage.Set(System.nanoTime())) }
    }

    /** The live set finished: save it, then rest or finish. */
    fun setFinished(rec: SetRecord) {
        val slot = _ui.value.current ?: return
        val s = rec.summary
        record(SlotResult(slot.index, rec.cloudId, s.validReps, s.partialReps, s.formScore?.roundToInt()), lead = "Set done. ")
    }

    fun skip() {
        val slot = _ui.value.current ?: return
        record(SlotResult(slot.index, skipped = true), lead = "")
    }

    fun pause() {
        timer?.cancel()
        _ui.update { it.copy(stage = WorkoutStage.Paused) }
    }

    fun startNextSet() {
        timer?.cancel()
        _ui.update { it.copy(stage = WorkoutStage.Set(System.nanoTime())) }
    }

    fun addRest(sec: Int) {
        val st = _ui.value.stage as? WorkoutStage.Rest ?: return
        runRest(st.endsAt + sec * 1000L, st.total + sec, announce = false)
    }

    private fun record(result: SlotResult, lead: String) {
        val cur = _ui.value
        val run = cur.run ?: return
        val next = run.copy(results = run.results + result)
        _ui.update { it.copy(run = next) }
        val slot = cur.slots[result.slot]
        val upcoming = cur.slots.getOrNull(next.results.size)
        when {
            upcoming == null -> finish()
            result.skipped || slot.restSec <= 0 -> startNextSet()
            else -> {
                runRest(System.currentTimeMillis() + slot.restSec * 1000L, slot.restSec, announce = true, lead = lead)
            }
        }
    }

    private fun runRest(endsAt: Long, total: Int, announce: Boolean, lead: String = "") {
        timer?.cancel()
        fun left() = maxOf(0, ceil((endsAt - System.currentTimeMillis()) / 1000.0).toInt())
        var last = left()
        _ui.update { it.copy(stage = WorkoutStage.Rest(endsAt, total, last)) }
        timer = viewModelScope.launch {
            if (announce) {
                // Let the camera screen close (it stops speech) before the opening line.
                delay(300)
                Plans.restCue(total, total, _ui.value.current)?.let { voice.say(lead + it, force = true) }
            }
            while (true) {
                val l = left()
                if (l != last) {
                    last = l
                    Plans.restCue(l, total, _ui.value.current)?.let { voice.say(it, force = true) }
                }
                _ui.update { it.copy(stage = WorkoutStage.Rest(endsAt, total, l)) }
                if (l <= 0) break
                delay(200)
            }
            startNextSet()
        }
    }

    fun finish() {
        timer?.cancel()
        val run = _ui.value.run ?: return
        val done = run.copy(finishedAt = System.currentTimeMillis())
        _ui.update { it.copy(run = done, stage = WorkoutStage.Done) }
        if (done.results.isEmpty()) return
        AppGraph.plans.saveRun(done)
        AppGraph.account.pushRunInBackground(done)
        viewModelScope.launch {
            delay(300)
            voice.say(Plans.doneCue(done.results), force = true)
        }
    }

    override fun onCleared() {
        timer?.cancel()
        voice.close()
    }
}
