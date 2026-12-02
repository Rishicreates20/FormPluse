package com.formpulse.app.ui.screens

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.formpulse.app.data.AppGraph
import com.formpulse.app.data.WeekBucket
import com.formpulse.app.data.bestStreak
import com.formpulse.app.data.dailyScores
import com.formpulse.app.data.exerciseRollup
import com.formpulse.app.data.inLastDays
import com.formpulse.app.data.streakDays
import com.formpulse.app.data.weekStats
import com.formpulse.app.data.weeklyBuckets
import com.formpulse.app.ui.Chip
import com.formpulse.app.ui.EmptyNote
import com.formpulse.app.ui.FpCard
import com.formpulse.app.ui.FpIcons
import com.formpulse.app.ui.MiniStatCard
import com.formpulse.app.ui.OutlineButton
import com.formpulse.app.ui.PrimaryButton
import com.formpulse.app.ui.Segmented
import com.formpulse.app.ui.faultInfo
import com.formpulse.app.ui.fmt0
import com.formpulse.app.ui.isDepthFault
import com.formpulse.app.ui.localDate
import com.formpulse.app.ui.meta
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FpType
import com.formpulse.engine.ExerciseType
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale
import kotlin.math.abs
import kotlin.math.ceil
import kotlin.math.floor
import kotlin.math.log10
import kotlin.math.pow
import kotlin.math.roundToInt

private val DAY_MONTH = DateTimeFormatter.ofPattern("d MMM", Locale.getDefault())
private val DOW = listOf("M", "T", "W", "T", "F", "S", "S")

private fun signed(v: Double): String { val r = v.roundToInt(); return if (r > 0) "+$r" else "$r" }

@Composable
fun ProgressScreen(onLive: () -> Unit, onAnalyze: () -> Unit) {
    val c = Fp.c
    val all by AppGraph.history.sets.collectAsStateWithLifecycle()
    val today = LocalDate.now()
    var filter by rememberSaveable { mutableStateOf<String?>(null) }
    var range by rememberSaveable { mutableStateOf("4W") }

    val repSets = all.filter { !it.isRom }
    val present = ExerciseType.entries.filter { t -> t != ExerciseType.ROM && repSets.any { it.type == t } }
    val list = if (filter == null) repSets else repSets.filter { it.type.code == filter }
    val streak = streakDays(all, today)
    val best = bestStreak(all)
    val thisWeek = weekStats(all, today)
    val weeks = weeklyBuckets(list, 12, today)
    val cur = weeks.last()
    val prev = weeks[weeks.size - 2]
    val trend: List<Pair<String, Double?>> = if (range == "4W") {
        dailyScores(list, 28, today).mapIndexed { i, s -> today.minusDays((27 - i).toLong()).format(DAY_MONTH) to s }
    } else {
        weeks.map { "Week of ${it.monday.format(DAY_MONTH)}" to it.avgScore }
    }
    val scored = trend.mapNotNull { it.second }
    val rollup = exerciseRollup(all, 28, today)
    val recent = inLastDays(list, 28, today)
    val faults = recent.flatMap { r -> r.summary.formEvents.map { it.faultCode } }
        .groupingBy { it }.eachCount().toList().sortedByDescending { it.second }.take(4)
    val faultReps = recent.sumOf { it.summary.validReps + it.summary.partialReps }

    Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
        Spacer(Modifier.height(16.dp))
        Text("Progress", style = FpType.display, color = c.text)
        val activeDays = all.map { localDate(it.startedAt) }.toSet().size
        Text("$activeDays active day${if (activeDays == 1) "" else "s"} · ${all.size} set${if (all.size == 1) "" else "s"}", style = FpType.small, color = c.muted)
        Spacer(Modifier.height(14.dp))

        if (all.isEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.weight(1f)) { PrimaryButton("Start live session", onClick = onLive) }
                OutlineButton("Analyze video", icon = FpIcons.Upload, onClick = onAnalyze)
            }
            EmptyNote("Save a set and your streak, weekly reps and form-score trend start here.")
            return@Column
        }

        // Streak
        FpCard(Modifier.fillMaxWidth()) {
            Text("CURRENT STREAK", style = FpType.section, color = c.text2)
            Row(verticalAlignment = Alignment.Bottom) {
                Text(String.format(Locale.US, "%02d", streak), style = FpType.repHero, color = c.text)
                Spacer(Modifier.width(8.dp))
                Text(if (streak == 1) "DAY" else "DAYS", style = FpType.label, color = c.text2, modifier = Modifier.padding(bottom = 4.dp))
            }
            val trainedToday = all.any { localDate(it.startedAt) == today }
            Text(
                (if (streak == 0) "Save a set today to start a streak" else if (trainedToday) "Trained today · keep it going tomorrow" else "Train today to keep it alive") +
                    " · Best $best day${if (best == 1) "" else "s"}",
                style = FpType.micro, color = c.text2,
            )
            Spacer(Modifier.height(12.dp))
            val todayIdx = today.dayOfWeek.value - 1
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                thisWeek.perDay.forEachIndexed { i, n ->
                    val future = i > todayIdx
                    Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                        val shape = RoundedCornerShape(6.dp)
                        Box(
                            Modifier.fillMaxWidth().height(34.dp).clip(shape)
                                .background(if (n > 0) c.good else if (future) Color.Transparent else c.sunken)
                                .border(1.dp, if (i == todayIdx) c.text else if (n > 0) c.good else c.line, shape),
                            contentAlignment = Alignment.Center,
                        ) { if (n > 0) Text("✓", style = FpType.liveAngle, color = c.onAccent) }
                        Spacer(Modifier.height(4.dp))
                        Text(DOW[i], style = FpType.tick, color = c.text2)
                    }
                }
            }
        }

        // Exercise filter
        if (present.size > 1) {
            Spacer(Modifier.height(14.dp))
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip("All", selected = filter == null) { filter = null }
                for (t in present) Chip(meta(t).short, selected = filter == t.code) { filter = if (filter == t.code) null else t.code }
            }
        }

        // This week
        Spacer(Modifier.height(14.dp))
        Text("THIS WEEK" + (filter?.let { " · " + meta(ExerciseType.fromCode(it)).label.uppercase() } ?: ""), style = FpType.section, color = c.text2)
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            MiniStatCard("Valid reps", "${cur.validReps}", Modifier.weight(1f), sub = "${prev.validReps} last week")
            MiniStatCard(
                "Form score", fmt0(cur.avgScore), Modifier.weight(1f),
                sub = if (cur.avgScore != null && prev.avgScore != null) "${signed(cur.avgScore - prev.avgScore)} vs last week" else "no data last week",
                valueColor = c.accentText,
            )
        }
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            MiniStatCard("Sets", "${cur.sets}", Modifier.weight(1f), sub = "${cur.partialReps} partial reps")
            MiniStatCard("Active days", "${cur.activeDays}/7", Modifier.weight(1f), sub = "${prev.activeDays} last week")
        }

        // Weekly reps
        Spacer(Modifier.height(14.dp))
        FpCard(Modifier.fillMaxWidth()) {
            var pick by remember(weeks) { mutableStateOf<Int?>(null) }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("WEEKLY REPS · 12 WEEKS", style = FpType.section, color = c.text2, modifier = Modifier.weight(1f))
                Legend(c.text, "Valid"); Spacer(Modifier.width(10.dp)); Legend(c.partial, "Partial")
            }
            val sel = pick?.let { weeks[it] }
            Text(
                if (sel != null) "Week of ${sel.monday.format(DAY_MONTH)} · ${sel.validReps} valid · ${sel.partialReps} partial · ${sel.sets} sets"
                else "${weeks.sumOf { it.validReps }} valid reps · tap a bar for details",
                style = FpType.small, color = c.text, modifier = Modifier.padding(top = 4.dp, bottom = 10.dp),
            )
            WeeklyBars(weeks, pick) { pick = if (pick == it) null else it }
            Spacer(Modifier.height(6.dp))
            Row {
                Text(weeks.first().monday.format(DAY_MONTH).uppercase(), style = FpType.tick, color = c.text2, modifier = Modifier.weight(1f))
                Text("THIS WEEK", style = FpType.tick, color = c.text2)
            }
        }

        // Form score trend
        Spacer(Modifier.height(14.dp))
        FpCard(Modifier.fillMaxWidth()) {
            var pick by remember(trend) { mutableStateOf<Int?>(null) }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text("FORM SCORE TREND", style = FpType.section, color = c.text2)
                    Row(verticalAlignment = Alignment.Bottom) {
                        Text(fmt0(scored.lastOrNull()), style = FpType.metric, color = c.text)
                        if (scored.size >= 2 && (scored.last() - scored.first()).roundToInt() != 0) {
                            val d = scored.last() - scored.first()
                            Spacer(Modifier.width(8.dp))
                            Text("${signed(d)} over ${if (range == "4W") "4" else "12"} weeks", style = FpType.small,
                                color = if (d > 0) c.accentText else c.partialText, modifier = Modifier.padding(bottom = 4.dp))
                        }
                    }
                }
                Segmented(listOf("4W" to "4W", "12W" to "12W"), range) { range = it }
            }
            val sel = pick?.let { trend[it] }
            Text(
                if (sel?.second != null) "${sel.first} · form score ${fmt0(sel.second)}" else "Tap the chart for a day's score",
                style = FpType.small, color = c.text, modifier = Modifier.padding(top = 4.dp, bottom = 10.dp),
            )
            if (scored.isEmpty()) {
                EmptyNote("No scored sets in this range.")
            } else {
                ScoreChart(trend.map { it.second }, pick) { pick = it }
            }
        }

        // By exercise
        Spacer(Modifier.height(14.dp))
        Text("BY EXERCISE · 28 DAYS", style = FpType.section, color = c.text2)
        Spacer(Modifier.height(8.dp))
        if (rollup.isEmpty()) {
            Text("No sets in the last 28 days.", style = FpType.small, color = c.muted)
        }
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            for (r in rollup) {
                FpCard(Modifier.fillMaxWidth(), selected = filter == r.exercise, onClick = { filter = if (filter == r.exercise) null else r.exercise }) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(meta(ExerciseType.fromCode(r.exercise)).label.uppercase(), style = FpType.label, color = c.text)
                            Text("${r.sets} set${if (r.sets == 1) "" else "s"} · ${r.validReps} valid · last ${r.lastDay.format(DAY_MONTH)}", style = FpType.micro, color = c.text2)
                        }
                        r.scoreDelta?.takeIf { it.roundToInt() != 0 }?.let { d ->
                            Text(signed(d), style = FpType.small, color = if (d > 0) c.accentText else c.partialText)
                            Spacer(Modifier.width(10.dp))
                        }
                        Text(fmt0(r.avgScore), style = FpType.metric, color = c.text, textAlign = TextAlign.End, modifier = Modifier.width(44.dp))
                    }
                }
            }
        }

        // Faults
        Spacer(Modifier.height(14.dp))
        FpCard(Modifier.fillMaxWidth()) {
            Text("MOST COMMON FAULTS · 28 DAYS", style = FpType.section, color = c.text2)
            Spacer(Modifier.height(6.dp))
            if (faults.isEmpty()) Text("No form faults in the last 28 days.", style = FpType.small, color = c.accentText)
            val top = faults.firstOrNull()?.second ?: 1
            for ((code, n) in faults) {
                val warn = isDepthFault(code)
                Column(Modifier.padding(vertical = 6.dp)) {
                    Row {
                        Text(faultInfo(code).label, style = FpType.body, color = c.text, modifier = Modifier.weight(1f))
                        Text("$n of $faultReps reps", style = FpType.small, color = if (warn) c.partialText else c.faultText)
                    }
                    Spacer(Modifier.height(6.dp))
                    Box(Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(2.dp)).background(c.track)) {
                        Box(Modifier.fillMaxWidth(n.toFloat() / top).height(4.dp).clip(RoundedCornerShape(2.dp)).background(if (warn) c.partial else c.fault))
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.weight(1f)) { PrimaryButton("Start live session", onClick = onLive) }
            OutlineButton("Analyze video", icon = FpIcons.Upload, onClick = onAnalyze)
        }
        Spacer(Modifier.height(20.dp))
    }
}

@Composable
private fun Legend(color: Color, label: String) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Box(Modifier.size(8.dp).clip(RoundedCornerShape(2.dp)).background(color))
        Spacer(Modifier.width(4.dp))
        Text(label, style = FpType.micro, color = Fp.c.text2)
    }
}

/** Stacked weekly bars: valid reps with partial reps on top. Tap a bar to select it. */
@Composable
private fun WeeklyBars(weeks: List<WeekBucket>, selected: Int?, onPick: (Int) -> Unit) {
    val c = Fp.c
    val max = maxOf(10, weeks.maxOf { it.validReps + it.partialReps })
    val step = 10.0.pow(floor(log10(max.toDouble())))
    val yMax = (ceil(max / step) * step).toFloat()
    Canvas(
        Modifier.fillMaxWidth().height(140.dp).pointerInput(weeks) {
            detectTapGestures { o -> onPick((o.x / (size.width / weeks.size)).toInt().coerceIn(0, weeks.size - 1)) }
        },
    ) {
        val h = size.height
        for (f in listOf(0f, 0.5f, 1f)) {
            val y = h - h * f
            drawLine(c.line, Offset(0f, y), Offset(size.width, y), strokeWidth = 1.dp.toPx())
        }
        val slot = size.width / weeks.size
        val bw = (slot - 6.dp.toPx()).coerceIn(4.dp.toPx(), 26.dp.toPx())
        val gap = 2.dp.toPx()
        val r = CornerRadius(2.dp.toPx())
        weeks.forEachIndexed { i, b ->
            val a = if (selected == null || selected == i) 1f else 0.45f
            val x = slot * i + (slot - bw) / 2
            val vh = h * b.validReps / yMax
            val ph = h * b.partialReps / yMax
            if (vh > 0) drawRoundRect(c.text.copy(alpha = a), Offset(x, h - vh), Size(bw, vh), r)
            if (ph > 0) {
                val top = h - vh - (if (vh > 0) gap else 0f) - ph
                drawRoundRect(c.partial.copy(alpha = a), Offset(x, top), Size(bw, maxOf(ph, 2.dp.toPx())), r)
            }
            if (vh <= 0 && ph <= 0) drawRoundRect(c.line, Offset(x, h - 3.dp.toPx()), Size(bw, 3.dp.toPx()), r)
        }
    }
}

/** Form score 0-100 as a line through the days or weeks that have a score. */
@Composable
private fun ScoreChart(values: List<Double?>, selected: Int?, onPick: (Int) -> Unit) {
    val c = Fp.c
    val xOf = { i: Int, w: Float -> if (values.size <= 1) w / 2 else w * i / (values.size - 1f) }
    Canvas(
        Modifier.fillMaxWidth().height(140.dp).padding(horizontal = 6.dp).pointerInput(values) {
            detectTapGestures { o ->
                val idx = values.indices.filter { values[it] != null }.minByOrNull { abs(xOf(it, size.width.toFloat()) - o.x) }
                if (idx != null) onPick(idx)
            }
        },
    ) {
        val w = size.width
        val h = size.height
        for (g in 0..2) {
            val y = h * g / 2f
            drawLine(c.line, Offset(0f, y), Offset(w, y), strokeWidth = 1.dp.toPx())
        }
        val pts = values.mapIndexedNotNull { i, v -> v?.let { i to Offset(xOf(i, w), h - h * (it / 100.0).toFloat()) } }
        if (pts.size > 1) {
            val path = Path().apply { moveTo(pts[0].second.x, pts[0].second.y); pts.drop(1).forEach { lineTo(it.second.x, it.second.y) } }
            drawPath(path, c.good, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round))
        }
        selected?.let { s ->
            val x = xOf(s, w)
            drawLine(c.strong, Offset(x, 0f), Offset(x, h), strokeWidth = 1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(6f, 6f)))
        }
        for ((i, p) in pts) {
            drawCircle(c.surface, if (i == selected) 7.dp.toPx() else 5.5.dp.toPx(), p)
            drawCircle(c.good, if (i == selected) 5.dp.toPx() else 3.5.dp.toPx(), p)
        }
    }
}
