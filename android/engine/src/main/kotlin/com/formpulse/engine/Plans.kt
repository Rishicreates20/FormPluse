package com.formpulse.engine

import kotlinx.serialization.Serializable
import kotlin.math.roundToInt

/*
 * Guided workout plans, a port of web/src/lib/plans.ts. A plan is a list of
 * steps (exercise × sets × reps, with rest after each set). Running a plan
 * walks through every set in order with a rest timer and voice cues between.
 * Field names match the web app's JSON so plans sync between the two.
 */

/** [exercise] is the web app's id: squat, pushup, curl, press or lunge. */
@Serializable
data class PlanStep(val exercise: String, val sets: Int, val reps: Int, val restSec: Int)

@Serializable
data class Plan(
    val id: String,
    val name: String,
    val steps: List<PlanStep>,
    val builtIn: Boolean = false,
    /** Deleted plans stay as hidden tombstones so the deletion syncs. */
    val archived: Boolean = false,
    val updatedAt: Long = 0L,
    val synced: Boolean = false,
)

/** One set inside a running workout. */
data class SetSlot(
    val index: Int,
    val stepIndex: Int,
    val exercise: ExerciseType,
    val setInStep: Int,
    val setsInStep: Int,
    val reps: Int,
    /** Rest after this set; 0 after the last set of the workout. */
    val restSec: Int,
)

@Serializable
data class SlotResult(
    val slot: Int,
    val setId: String? = null,
    val validReps: Int = 0,
    val partialReps: Int = 0,
    val formScore: Int? = null,
    val skipped: Boolean = false,
)

@Serializable
data class WorkoutRun(
    val id: String,
    val planId: String,
    val planName: String,
    val startedAt: Long,
    val finishedAt: Long? = null,
    val totalSets: Int,
    val results: List<SlotResult> = emptyList(),
    val synced: Boolean = false,
)

data class PlanStats(val sets: Int, val reps: Int, val estMinutes: Int)

data class RunTotals(val done: Int, val skipped: Int, val valid: Int, val partial: Int, val avgScore: Double?)

object Plans {
    val SETS = 1..10
    val REPS = 1..50
    val REST = 0..300
    const val MAX_STEPS = 12
    const val MAX_NAME = 60
    val REST_CHOICES = listOf(0, 15, 30, 45, 60, 75, 90, 120, 180)
    val PLAN_EXERCISES = listOf(ExerciseType.SQUAT, ExerciseType.PUSHUP, ExerciseType.CURL, ExerciseType.PRESS, ExerciseType.LUNGE)

    fun webId(t: ExerciseType): String = when (t) {
        ExerciseType.SQUAT -> "squat"
        ExerciseType.PUSHUP -> "pushup"
        ExerciseType.CURL -> "curl"
        ExerciseType.PRESS -> "press"
        ExerciseType.LUNGE -> "lunge"
        ExerciseType.ROM -> "rom"
    }

    fun typeOf(webId: String): ExerciseType? = when (webId) {
        "squat" -> ExerciseType.SQUAT
        "pushup" -> ExerciseType.PUSHUP
        "curl" -> ExerciseType.CURL
        "press" -> ExerciseType.PRESS
        "lunge" -> ExerciseType.LUNGE
        else -> null
    }

    private fun step(t: ExerciseType, sets: Int, reps: Int, rest: Int) = PlanStep(webId(t), sets, reps, rest)

    val BUILT_IN: List<Plan> = listOf(
        Plan("builtin-starter", "Full body starter", listOf(
            step(ExerciseType.SQUAT, 2, 10, 60), step(ExerciseType.PUSHUP, 2, 8, 60), step(ExerciseType.LUNGE, 2, 10, 60),
        ), builtIn = true),
        Plan("builtin-legs", "Leg day", listOf(
            step(ExerciseType.SQUAT, 3, 12, 75), step(ExerciseType.LUNGE, 3, 10, 75),
        ), builtIn = true),
        Plan("builtin-upper", "Upper body", listOf(
            step(ExerciseType.PUSHUP, 3, 10, 60), step(ExerciseType.PRESS, 3, 10, 60), step(ExerciseType.CURL, 3, 12, 45),
        ), builtIn = true),
        Plan("builtin-quick", "Quick ten", listOf(
            step(ExerciseType.SQUAT, 1, 15, 30), step(ExerciseType.PUSHUP, 1, 10, 30), step(ExerciseType.CURL, 1, 12, 30), step(ExerciseType.LUNGE, 1, 10, 30),
        ), builtIn = true),
    )

    fun normalize(s: PlanStep) = PlanStep(
        exercise = if (typeOf(s.exercise) != null) s.exercise else "squat",
        sets = s.sets.coerceIn(SETS), reps = s.reps.coerceIn(REPS), restSec = s.restSec.coerceIn(REST),
    )

    /** Flatten a plan into the ordered list of sets a run walks through. */
    fun expand(plan: Plan): List<SetSlot> {
        val out = ArrayList<SetSlot>()
        plan.steps.forEachIndexed { stepIndex, raw ->
            val s = normalize(raw)
            val type = typeOf(s.exercise)!!
            for (i in 1..s.sets) out += SetSlot(out.size, stepIndex, type, i, s.sets, s.reps, s.restSec)
        }
        if (out.isNotEmpty()) out[out.lastIndex] = out.last().copy(restSec = 0)
        return out
    }

    /** Rough length: about 3 s per rep, plus rest and ~15 s of setup per set. */
    fun stats(plan: Plan): PlanStats {
        val slots = expand(plan)
        val reps = slots.sumOf { it.reps }
        val sec = slots.sumOf { it.reps * 3 + it.restSec + 15 }
        return PlanStats(slots.size, reps, maxOf(1, (sec / 60.0).roundToInt()))
    }

    /** Plural, lower-case name for voice cues ("10 squats"). */
    fun spoken(t: ExerciseType, reps: Int): String {
        val one = when (t) {
            ExerciseType.SQUAT -> "squat"
            ExerciseType.PUSHUP -> "push-up"
            ExerciseType.CURL -> "curl"
            ExerciseType.PRESS -> "shoulder press"
            ExerciseType.LUNGE -> "lunge"
            ExerciseType.ROM -> "stretch"
        }
        if (reps == 1) return one
        return if (t == ExerciseType.PRESS) "shoulder presses" else one + "s"
    }

    /** Cue spoken when the camera locks on before a set. */
    fun introCue(slot: SetSlot, total: Int): String {
        val which = when {
            slot.index == total - 1 -> "Last set"
            slot.index == 0 -> "First set"
            else -> "Set ${slot.index + 1} of $total"
        }
        return "$which. ${slot.reps} ${spoken(slot.exercise, slot.reps)}."
    }

    /**
     * Voice cue for a rest-timer tick, called once per whole second with the
     * seconds left. The first 4 s after the opening line stay quiet.
     */
    fun restCue(left: Int, total: Int, next: SetSlot?): String? {
        if (left <= 0) return null
        if (left == total) {
            val rest = "Rest $total seconds."
            return if (next != null) "$rest Next, ${next.reps} ${spoken(next.exercise, next.reps)}." else rest
        }
        if (total - left < 4) return null
        if (left == 30 && total >= 50) return "30 seconds."
        if (left == 10 && total >= 20) return if (next != null) "10 seconds. Get ready for ${spoken(next.exercise, 2)}." else "10 seconds."
        if (left <= 3) return "$left"
        return null
    }

    fun totals(results: List<SlotResult>): RunTotals {
        val done = results.filter { !it.skipped }
        val scores = done.mapNotNull { it.formScore }
        return RunTotals(
            done = done.size,
            skipped = results.size - done.size,
            valid = done.sumOf { it.validReps },
            partial = done.sumOf { it.partialReps },
            avgScore = if (scores.isEmpty()) null else scores.average(),
        )
    }

    fun doneCue(results: List<SlotResult>): String {
        val t = totals(results)
        val score = t.avgScore?.let { " Average form score ${it.roundToInt()}." } ?: ""
        return "Workout complete. ${t.valid} good reps across ${t.done} ${if (t.done == 1) "set" else "sets"}.$score"
    }
}
