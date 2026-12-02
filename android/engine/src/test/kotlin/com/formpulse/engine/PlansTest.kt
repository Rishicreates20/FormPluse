package com.formpulse.engine

import kotlin.test.Test
import kotlin.test.assertEquals
import kotlin.test.assertNull
import kotlin.test.assertTrue

/** Same cases as web/tests/plans.test.ts, so both apps plan and cue the same way. */
class PlansTest {
    private val plan = Plan(
        "p", "Test",
        listOf(PlanStep("squat", 2, 10, 60), PlanStep("pushup", 1, 8, 45)),
    )

    @Test
    fun expandListsEverySetAndDropsTheLastRest() {
        val slots = Plans.expand(plan)
        assertEquals(
            listOf(
                listOf(ExerciseType.SQUAT, 1, 2, 10, 60),
                listOf(ExerciseType.SQUAT, 2, 2, 10, 60),
                listOf(ExerciseType.PUSHUP, 1, 1, 8, 0),
            ),
            slots.map { listOf(it.exercise, it.setInStep, it.setsInStep, it.reps, it.restSec) },
        )
        assertEquals(listOf(0, 1, 2), slots.map { it.index })
    }

    @Test
    fun clampsOutOfRangeNumbers() {
        assertEquals(PlanStep("curl", 1, 50, 0), Plans.normalize(PlanStep("curl", 0, 500, -5)))
        assertEquals(PlanStep("squat", 10, 1, 300), Plans.normalize(PlanStep("burpee", 99, 0, 1000)))
    }

    @Test
    fun builtInPlansAreValid() {
        for (p in Plans.BUILT_IN) {
            assertTrue(Plans.expand(p).isNotEmpty())
            assertEquals(p.steps, p.steps.map(Plans::normalize))
        }
    }

    @Test
    fun statsCountSetsRepsAndMinutes() {
        assertEquals(PlanStats(3, 28, 4), Plans.stats(plan))
    }

    @Test
    fun restCueSchedule() {
        val next = Plans.expand(plan)[2]
        assertEquals("Rest 60 seconds. Next, 8 push-ups.", Plans.restCue(60, 60, next))
        val said = (59 downTo 0).mapNotNull { l -> Plans.restCue(l, 60, next)?.let { l to it } }
        assertEquals(
            listOf(30 to "30 seconds.", 10 to "10 seconds. Get ready for push-ups.", 3 to "3", 2 to "2", 1 to "1"),
            said,
        )
        assertNull(Plans.restCue(14, 15, next))
        assertNull(Plans.restCue(10, 15, next))
        assertEquals("3", Plans.restCue(3, 15, next))
        assertNull(Plans.restCue(3, 5, next))
    }

    @Test
    fun introCues() {
        val slots = Plans.expand(plan)
        assertEquals("First set. 10 squats.", Plans.introCue(slots[0], 3))
        assertEquals("Set 2 of 3. 10 squats.", Plans.introCue(slots[1], 3))
        assertEquals("Last set. 8 push-ups.", Plans.introCue(slots[2], 3))
        assertEquals("shoulder presses", Plans.spoken(ExerciseType.PRESS, 5))
        assertEquals("lunge", Plans.spoken(ExerciseType.LUNGE, 1))
    }

    @Test
    fun totalsSkipSkippedSets() {
        val results = listOf(
            SlotResult(0, "a", 10, 1, 80),
            SlotResult(1, null, skipped = true),
            SlotResult(2, "b", 7, 0, 90),
        )
        assertEquals(RunTotals(2, 1, 17, 1, 85.0), Plans.totals(results))
        assertEquals("Workout complete. 17 good reps across 2 sets. Average form score 85.", Plans.doneCue(results))
    }
}
