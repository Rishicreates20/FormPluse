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

@Composable
fun TrainScreen(onStart: (ExerciseType) -> Unit, onSettings: () -> Unit, onAnalyze: () -> Unit) {
    val c = Fp.c
    val sets by AppGraph.history.sets.collectAsStateWithLifecycle()
    val settings by AppGraph.settings.state.collectAsStateWithLifecycle()
    val selected = settings.lastExercise
    val week = weekStats(sets)
    val todayIdx = LocalDate.now().dayOfWeek.value - 1

    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp)) {
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Logo(Modifier.weight(1f))
                CircleIconButton(FpIcons.Video, onClick = onAnalyze)
                Spacer(Modifier.width(8.dp))
                CircleIconButton(FpIcons.Settings, onClick = onSettings)
            }
            Spacer(Modifier.height(18.dp))
            FpCard(Modifier.fillMaxWidth()) {
                Row {
                    Text("This week", style = FpType.label, color = c.text, modifier = Modifier.weight(1f))
                    Text("Mon – Sun", style = FpType.small, color = c.muted)
                }
                Spacer(Modifier.height(10.dp))
                Row {
                    StatCell("${week.sets}", "Sets", Modifier.weight(1f))
                    StatCell("${week.validReps}", "Valid reps", Modifier.weight(1.2f))
                    StatCell(fmt0(week.avgScore), "Avg form score", Modifier.weight(1.4f), valueColor = c.accentText)
                }
                Spacer(Modifier.height(14.dp))
                val max = (week.perDay.maxOrNull() ?: 0).coerceAtLeast(1)
                Bars(
                    values = week.perDay.map { it.toFloat() / max },
                    colors = week.perDay.indices.map { if (it <= todayIdx) c.accent else c.line },
                    modifier = Modifier.fillMaxWidth().height(40.dp),
                    gap = 8.dp,
                )
            }
            Spacer(Modifier.height(22.dp))
            Text("Pick an exercise", style = FpType.h2, color = c.text)
            Spacer(Modifier.height(12.dp))
            EXERCISES.chunked(2).forEach { row ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { m ->
                        val on = m.type == selected
                        FpCard(
                            Modifier.weight(1f).height(104.dp),
                            selected = on,
                            onClick = { AppGraph.settings.update { it.copy(lastExercise = m.type) } },
                        ) {
                            Icon(m.icon, null, tint = if (on) c.accentText else c.text, modifier = Modifier.size(22.dp))
                            Spacer(Modifier.weight(1f))
                            Text(m.label, style = FpType.label, color = c.text)
                            Text(m.joint, style = FpType.small, color = c.muted)
                        }
                    }
                }
                Spacer(Modifier.height(10.dp))
            }
            Spacer(Modifier.height(6.dp))
        }
        Column(Modifier.padding(horizontal = 20.dp, vertical = 10.dp)) {
            val m = meta(selected)
            PrimaryButton(
                if (selected == ExerciseType.ROM) "Start range of motion" else "Start ${m.label.lowercase()} set",
                icon = FpIcons.Play,
            ) { onStart(selected) }
            Row(Modifier.fillMaxWidth().padding(top = 10.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                Icon(FpIcons.Lock, null, tint = c.muted, modifier = Modifier.size(13.dp))
                Spacer(Modifier.width(6.dp))
                Text("Runs on your phone. No video leaves the device.", style = FpType.small, color = c.muted)
            }
        }
    }
}
