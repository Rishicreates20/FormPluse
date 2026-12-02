package com.formpulse.app.ui.screens

import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.formpulse.app.data.AppGraph
import com.formpulse.app.data.weekStats
import com.formpulse.app.ui.Bars
import com.formpulse.app.ui.Badge
import com.formpulse.app.ui.StatusPill
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.ui.graphics.Color
import com.formpulse.app.ui.CircleIconButton
import com.formpulse.app.ui.EXERCISES
import com.formpulse.app.ui.FpCard
import com.formpulse.app.ui.FpIcons
import com.formpulse.app.ui.Logo
import com.formpulse.app.ui.PrimaryButton
import com.formpulse.app.ui.StatCell
import com.formpulse.app.ui.fmt0
import com.formpulse.app.ui.meta
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FpType
import com.formpulse.engine.ExerciseType
import java.time.LocalDate

/** Target zone and joint line from the design system's ExerciseSelectorCard. */
private val SELECTOR = mapOf(
    ExerciseType.SQUAT to Triple("Knee · hip–knee–ankle", "≤ 95°", "SIDE"),
    ExerciseType.PUSHUP to Triple("Elbow · shoulder–elbow–wrist", "≤ 90°", "SIDE"),
    ExerciseType.CURL to Triple("Elbow · shoulder–elbow–wrist", "< 45°", "SIDE"),
    ExerciseType.LUNGE to Triple("Front knee", "≤ 115°", "SIDE"),
    ExerciseType.PRESS to Triple("Elbow lockout", "> 150°", "SIDE"),
    ExerciseType.ROM to Triple("Stretch, no reps", "ROM", "SIDE"),
)

@Composable
fun TrainScreen(onStart: (ExerciseType?) -> Unit, onSettings: () -> Unit, onAnalyze: () -> Unit) {
    val c = Fp.c
    val sets by AppGraph.history.sets.collectAsStateWithLifecycle()
    val settings by AppGraph.settings.state.collectAsStateWithLifecycle()
    val selected = settings.lastExercise
    val auto = settings.autoDetect
    val week = weekStats(sets)
    val todayIdx = LocalDate.now().dayOfWeek.value - 1

    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Logo(Modifier.weight(1f))
                CircleIconButton(FpIcons.Upload, size = 36.dp, onClick = onAnalyze)
                Spacer(Modifier.width(8.dp))
                CircleIconButton(FpIcons.Settings, size = 36.dp, onClick = onSettings)
            }
            Spacer(Modifier.height(20.dp))
            StatusPill("On-device", "30 FPS")
            Spacer(Modifier.height(14.dp))
            Text("Real-time joint tracking.", style = FpType.hero, color = c.text)
            Text("Zero cloud video.", style = FpType.hero, color = c.text2)
            Spacer(Modifier.height(10.dp))
            Text("Count valid reps, catch form breakdown, and audit ROM set by set.", style = FpType.body, color = c.text2)
            Spacer(Modifier.height(20.dp))
            FpCard(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("THIS WEEK", style = FpType.section, color = c.text2, modifier = Modifier.weight(1f))
                    Text("Mon – Sun", style = FpType.micro, color = c.muted)
                }
                Spacer(Modifier.height(12.dp))
                Row {
                    StatCell("${week.sets}", "Sets", Modifier.weight(1f))
                    StatCell("${week.validReps}", "Valid reps", Modifier.weight(1.2f))
                    StatCell(fmt0(week.avgScore), "Avg form", Modifier.weight(1.2f), valueColor = c.accentText)
                }
                Spacer(Modifier.height(14.dp))
                val max = (week.perDay.maxOrNull() ?: 0).coerceAtLeast(1)
                Bars(
                    values = week.perDay.map { it.toFloat() / max },
                    colors = week.perDay.indices.map { if (it <= todayIdx) c.accent else c.line },
                    modifier = Modifier.fillMaxWidth().height(40.dp),
                    gap = 6.dp, radius = 2.dp, emptyColor = c.sunken,
                )
            }
            Spacer(Modifier.height(24.dp))
            Row {
                Text("PICK A MOVEMENT", style = FpType.section, color = c.text2, modifier = Modifier.weight(1f))
                Text("TARGET · VIEW", style = FpType.section, color = c.text2)
            }
            Spacer(Modifier.height(8.dp))
            FpCard(
                Modifier.fillMaxWidth(),
                selected = auto,
                padding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
                onClick = { AppGraph.settings.update { it.copy(autoDetect = true) } },
            ) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("AUTO-DETECT", style = FpType.selectorName, color = c.text)
                        Text("Just start moving · we name the exercise", style = FpType.data, color = c.text2, modifier = Modifier.padding(top = 2.dp))
                    }
                    Spacer(Modifier.width(12.dp))
                    Badge("AUTO")
                    Spacer(Modifier.width(8.dp))
                    Badge("ANY", fg = c.text2, bg = Color.Transparent)
                }
            }
            Spacer(Modifier.height(8.dp))
            for (m in EXERCISES) {
                val on = !auto && m.type == selected
                val (joint, target, view) = SELECTOR.getValue(m.type)
                FpCard(
                    Modifier.fillMaxWidth(),
                    selected = on,
                    padding = PaddingValues(horizontal = 16.dp, vertical = 14.dp),
                    onClick = { AppGraph.settings.update { it.copy(lastExercise = m.type, autoDetect = false) } },
                ) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(m.label.uppercase(), style = FpType.selectorName, color = c.text)
                            Text(joint, style = FpType.data, color = c.text2, modifier = Modifier.padding(top = 2.dp))
                        }
                        Spacer(Modifier.width(12.dp))
                        Badge(target)
                        Spacer(Modifier.width(8.dp))
                        Badge(view, fg = c.text2, bg = Color.Transparent)
                    }
                }
                Spacer(Modifier.height(8.dp))
            }
            Spacer(Modifier.height(6.dp))
        }
        Column(Modifier.padding(horizontal = 16.dp, vertical = 10.dp)) {
            val m = meta(selected)
            PrimaryButton(
                when {
                    auto -> "Start set · auto-detect"
                    selected == ExerciseType.ROM -> "Start range of motion"
                    else -> "Start ${m.label.lowercase()} set"
                },
                icon = FpIcons.Play,
            ) { onStart(if (auto) null else selected) }
            Row(Modifier.fillMaxWidth().padding(top = 10.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                Icon(FpIcons.Lock, null, tint = c.muted, modifier = Modifier.size(12.dp))
                Spacer(Modifier.width(6.dp))
                Text("Runs on your phone. No video leaves the device.", style = FpType.micro, color = c.text2)
            }
        }
    }
}
