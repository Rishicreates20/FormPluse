package com.formpulse.app.data

import com.formpulse.app.ui.isDepthFault
import com.formpulse.app.ui.localDate
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.temporal.TemporalAdjusters

/** Form faults (excluding "not deep enough", which shows up as partial reps). */
fun SetRecord.faultCount(): Int = summary.formEvents.count { !isDepthFault(it.faultCode) }

data class WeekStats(val sets: Int, val validReps: Int, val avgScore: Double?, val perDay: List<Int>)

fun weekStats(sets: List<SetRecord>, today: LocalDate = LocalDate.now()): WeekStats {
    val monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
    val week = sets.filter { val d = localDate(it.startedAt); !d.isBefore(monday) && !d.isAfter(monday.plusDays(6)) }
    val perDay = (0..6).map { i -> week.count { localDate(it.startedAt) == monday.plusDays(i.toLong()) } }
    val scores = week.mapNotNull { it.summary.formScore }
    return WeekStats(week.size, week.sumOf { it.summary.validReps }, scores.takeIf { it.isNotEmpty() }?.average(), perDay)
}

/** Consecutive days with at least one set, ending today (or yesterday). */
fun streakDays(sets: List<SetRecord>, today: LocalDate = LocalDate.now()): Int {
    val days = sets.map { localDate(it.startedAt) }.toSet()
    var d = if (today in days) today else today.minusDays(1)
    var n = 0
    while (d in days) { n++; d = d.minusDays(1) }
    return n
}

/** Average form score per day for the last [n] days (null where no scored sets). */
fun dailyScores(sets: List<SetRecord>, n: Int = 30, today: LocalDate = LocalDate.now()): List<Double?> =
    (n - 1 downTo 0).map { back ->
        val day = today.minusDays(back.toLong())
        sets.filter { localDate(it.startedAt) == day }.mapNotNull { it.summary.formScore }
            .takeIf { it.isNotEmpty() }?.average()
    }

fun inLastDays(sets: List<SetRecord>, n: Int, today: LocalDate = LocalDate.now()): List<SetRecord> {
    val from = today.minusDays((n - 1).toLong())
    return sets.filter { !localDate(it.startedAt).isBefore(from) }
}

/** Score trend: average of the last half of the window minus the first half. */
fun scoreDelta(sets: List<SetRecord>, n: Int = 30, today: LocalDate = LocalDate.now()): Double? {
    val half = n / 2
    val recent = inLastDays(sets, half, today).mapNotNull { it.summary.formScore }
    val older = inLastDays(sets, n, today).filter { localDate(it.startedAt).isBefore(today.minusDays((half - 1).toLong())) }
        .mapNotNull { it.summary.formScore }
    if (recent.isEmpty() || older.isEmpty()) return null
    return recent.average() - older.average()
}

/** Longest run of consecutive days with at least one set. */
fun bestStreak(sets: List<SetRecord>): Int {
    val days = sets.map { localDate(it.startedAt) }.toSortedSet()
    var best = 0
    var run = 0
    var prev: LocalDate? = null
    for (d in days) {
        run = if (prev != null && prev.plusDays(1) == d) run + 1 else 1
        best = maxOf(best, run)
        prev = d
    }
    return best
}

data class WeekBucket(
    val monday: LocalDate,
    val sets: Int,
    val validReps: Int,
    val partialReps: Int,
    val avgScore: Double?,
    val activeDays: Int,
)

/** The last [weeks] Monday-based weeks, oldest first, the current week last. */
fun weeklyBuckets(sets: List<SetRecord>, weeks: Int = 12, today: LocalDate = LocalDate.now()): List<WeekBucket> {
    val thisMonday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
    return (weeks - 1 downTo 0).map { back ->
        val mon = thisMonday.minusWeeks(back.toLong())
        val sun = mon.plusDays(6)
        val wk = sets.filter { val d = localDate(it.startedAt); !d.isBefore(mon) && !d.isAfter(sun) }
        val scores = wk.mapNotNull { it.summary.formScore }
        WeekBucket(
            monday = mon,
            sets = wk.size,
            validReps = wk.sumOf { it.summary.validReps },
            partialReps = wk.sumOf { it.summary.partialReps },
            avgScore = scores.takeIf { it.isNotEmpty() }?.average(),
            activeDays = wk.map { localDate(it.startedAt) }.toSet().size,
        )
    }
}

data class ExerciseRollup(
    val exercise: String,
    val sets: Int,
    val validReps: Int,
    val avgScore: Double?,
    /** Change in average score against the previous window of the same length. */
    val scoreDelta: Double?,
    val lastDay: LocalDate,
)

/** Per-exercise totals over the last [n] days, most reps first. ROM sessions are left out. */
fun exerciseRollup(sets: List<SetRecord>, n: Int = 28, today: LocalDate = LocalDate.now()): List<ExerciseRollup> {
    val from = today.minusDays((n - 1).toLong())
    val prevFrom = from.minusDays(n.toLong())
    val reps = sets.filter { !it.isRom }
    val cur = reps.filter { val d = localDate(it.startedAt); !d.isBefore(from) && !d.isAfter(today) }
    return cur.groupBy { it.type.code }.map { (code, list) ->
        val prev = reps.filter { it.type.code == code && localDate(it.startedAt).let { d -> !d.isBefore(prevFrom) && d.isBefore(from) } }
        val a = list.mapNotNull { it.summary.formScore }.takeIf { it.isNotEmpty() }?.average()
        val b = prev.mapNotNull { it.summary.formScore }.takeIf { it.isNotEmpty() }?.average()
        ExerciseRollup(
            exercise = code,
            sets = list.size,
            validReps = list.sumOf { it.summary.validReps },
            avgScore = a,
            scoreDelta = if (a != null && b != null) a - b else null,
            lastDay = list.maxOf { localDate(it.startedAt) },
        )
    }.sortedWith(compareByDescending<ExerciseRollup> { it.validReps }.thenByDescending { it.sets })
}

// ---------------------------------------------------------------------------
// Daily goal rings, trends and awards (same rules as web/src/lib/progress.ts)
// ---------------------------------------------------------------------------

data class Goals(val reps: Int = 60, val minutes: Int = 10, val score: Int = 80)

data class DayRings(
    val day: LocalDate,
    val reps: Int,
    val minutes: Double,
    val score: Double?,
    val sets: Int,
    val repsP: Double,
    val minutesP: Double,
    val scoreP: Double,
) {
    val closed: Int get() = listOf(repsP, minutesP, scoreP).count { it >= 1.0 }
}

fun ringsFor(sets: List<SetRecord>, day: LocalDate, goals: Goals): DayRings {
    val reps = sets.sumOf { it.summary.validReps }
    val minutes = sets.sumOf { it.durationS } / 60.0
    val score = sets.mapNotNull { it.summary.formScore }.takeIf { it.isNotEmpty() }?.average()
    return DayRings(
        day, reps, minutes, score, sets.size,
        repsP = if (goals.reps > 0) reps.toDouble() / goals.reps else 0.0,
        minutesP = if (goals.minutes > 0) minutes / goals.minutes else 0.0,
        scoreP = if (score == null || goals.score <= 0) 0.0 else score / goals.score,
    )
}

fun dayRings(sets: List<SetRecord>, day: LocalDate, goals: Goals) =
    ringsFor(sets.filter { localDate(it.startedAt) == day }, day, goals)

/** Monday..Sunday rings for the current week. */
fun weekRings(sets: List<SetRecord>, goals: Goals, today: LocalDate = LocalDate.now()): List<DayRings> {
    val monday = today.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY))
    return (0..6).map { dayRings(sets, monday.plusDays(it.toLong()), goals) }
}

enum class TrendDir { UP, DOWN, FLAT, NONE }

data class Trend(val key: String, val label: String, val unit: String, val recent: Double?, val previous: Double?, val dir: TrendDir)

/** Last 28 days against the 28 before. */
fun trends(sets: List<SetRecord>, today: LocalDate = LocalDate.now()): List<Trend> {
    val midStart = today.minusDays(27)
    val prevStart = midStart.minusDays(28)
    val a = sets.filter { val d = localDate(it.startedAt); !d.isBefore(midStart) && !d.isAfter(today) }
    val b = sets.filter { val d = localDate(it.startedAt); !d.isBefore(prevStart) && d.isBefore(midStart) }
    val hasPrev = b.isNotEmpty()
    fun reps(x: List<SetRecord>) = x.sumOf { it.summary.validReps } / 28.0
    fun mins(x: List<SetRecord>) = x.sumOf { it.durationS } / 60.0 / 28.0
    fun score(x: List<SetRecord>) = x.mapNotNull { it.summary.formScore }.takeIf { it.isNotEmpty() }?.average()
    fun days(x: List<SetRecord>) = x.map { localDate(it.startedAt) }.toSet().size / 28.0 * 7.0
    fun dir(x: Double?, y: Double?, tol: Double): TrendDir = when {
        x == null || y == null || !hasPrev -> TrendDir.NONE
        kotlin.math.abs(x - y) <= maxOf(tol, kotlin.math.abs(y) * 0.05) -> TrendDir.FLAT
        x > y -> TrendDir.UP
        else -> TrendDir.DOWN
    }
    return listOf(
        Trend("reps", "Valid reps", "/day", reps(a), if (hasPrev) reps(b) else null, dir(reps(a), reps(b), 0.5)),
        Trend("minutes", "Active time", "min/day", mins(a), if (hasPrev) mins(b) else null, dir(mins(a), mins(b), 0.1)),
        Trend("score", "Form score", "avg", score(a), if (hasPrev) score(b) else null, dir(score(a), score(b), 1.0)),
        Trend("days", "Training days", "/week", days(a), if (hasPrev) days(b) else null, dir(days(a), days(b), 0.25)),
    )
}

enum class AwardKind { STREAK, REPS, FORM, RINGS, VARIETY }

data class Award(val id: String, val title: String, val detail: String, val mark: String, val kind: AwardKind, val earned: Boolean, val progress: Float)

fun awards(sets: List<SetRecord>, goals: Goals, today: LocalDate = LocalDate.now()): List<Award> {
    val reps = sets.filter { !it.isRom }
    val best = bestStreak(sets)
    val total = reps.sumOf { it.summary.validReps }
    val perfect = reps.any { it.summary.formScore == 100.0 && it.summary.validReps >= 5 }
    val byDay = reps.groupBy { localDate(it.startedAt) }
    val ringDays = byDay.count { (d, rs) -> ringsFor(rs, d, goals).closed == 3 }
    val bestWeek = sets.map { localDate(it.startedAt) }.toSet()
        .groupBy { it.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)) }.values.maxOfOrNull { it.size } ?: 0
    val kinds = reps.map { it.type }.toSet().size
    fun a(id: String, title: String, detail: String, mark: String, kind: AwardKind, value: Int, target: Int) =
        Award(id, title, detail, mark, kind, value >= target, (value.toFloat() / target).coerceIn(0f, 1f))
    return listOf(
        a("first", "First set", "Save your first set", "1", AwardKind.REPS, sets.size, 1),
        a("streak3", "3-day streak", "Train 3 days in a row", "3D", AwardKind.STREAK, best, 3),
        a("streak7", "7-day streak", "Train 7 days in a row", "7D", AwardKind.STREAK, best, 7),
        a("streak30", "30-day streak", "Train 30 days in a row", "30D", AwardKind.STREAK, best, 30),
        a("reps100", "100 reps", "100 valid reps in total", "100", AwardKind.REPS, total, 100),
        a("reps1k", "1,000 reps", "1,000 valid reps in total", "1K", AwardKind.REPS, total, 1000),
        a("reps5k", "5,000 reps", "5,000 valid reps in total", "5K", AwardKind.REPS, total, 5000),
        a("perfect", "Perfect set", "A set of 5+ reps scoring 100", "100%", AwardKind.FORM, if (perfect) 1 else 0, 1),
        a("rings1", "All rings", "Close all three rings in a day", "3/3", AwardKind.RINGS, ringDays, 1),
        a("rings10", "Ring regular", "Close all rings on 10 days", "×10", AwardKind.RINGS, ringDays, 10),
        a("week5", "Five-day week", "Train 5 days in one week", "5/7", AwardKind.STREAK, bestWeek, 5),
        a("variety", "All-rounder", "Train all five exercises", "5X", AwardKind.VARIETY, kinds, 5),
    )
}
