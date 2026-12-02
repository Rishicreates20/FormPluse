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
