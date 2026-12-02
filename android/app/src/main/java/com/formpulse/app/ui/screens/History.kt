package com.formpulse.app.ui.screens

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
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
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.formpulse.app.data.AppGraph
import com.formpulse.app.data.SetRecord
import com.formpulse.app.data.dailyScores
import com.formpulse.app.data.faultCount
import com.formpulse.app.data.scoreDelta
import com.formpulse.app.ui.Chip
import com.formpulse.app.ui.EXERCISES
import com.formpulse.app.ui.EmptyNote
import com.formpulse.app.ui.FpCard
import com.formpulse.app.ui.FpIcons
import com.formpulse.app.ui.IconTile
import com.formpulse.app.ui.LineChart
import com.formpulse.app.ui.ScoreBadge
import com.formpulse.app.ui.SectionLabel
import com.formpulse.app.ui.dayLabel
import com.formpulse.app.ui.fmt0
import com.formpulse.app.ui.localDate
import com.formpulse.app.ui.meta
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FpType
import kotlin.math.roundToInt

@Composable
fun HistoryScreen(onOpen: (Long) -> Unit) {
    val c = Fp.c
    val all by AppGraph.history.sets.collectAsStateWithLifecycle()
    var filter by rememberSaveable { mutableStateOf<String?>(null) }
    val sets = if (filter == null) all else all.filter { it.exercise == filter }

    Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState())) {
        Spacer(Modifier.height(16.dp))
        Text("History", style = FpType.display, color = c.text, modifier = Modifier.padding(horizontal = 16.dp))
        Spacer(Modifier.height(14.dp))
        Row(
            Modifier.horizontalScroll(rememberScrollState()).padding(horizontal = 16.dp),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Chip("All", selected = filter == null) { filter = null }
            for (m in EXERCISES) Chip(m.short, selected = filter == m.type.code) { filter = m.type.code }
        }
        Column(Modifier.padding(horizontal = 16.dp)) {
            Spacer(Modifier.height(14.dp))
            FpCard(Modifier.fillMaxWidth()) {
                Row {
                    Text("Form score, last 30 days", style = FpType.label, color = c.text, modifier = Modifier.weight(1f))
                    scoreDelta(sets)?.let { d ->
                        val v = d.roundToInt()
                        Text(if (v >= 0) "+$v" else "$v", color = if (v >= 0) c.accentText else c.faultText, fontWeight = FontWeight.SemiBold)
                    }
                }
                Spacer(Modifier.height(14.dp))
                val daily = dailyScores(sets)
                if (daily.all { it == null }) {
                    Text("Finish a few sets to see your trend.", style = FpType.small, color = c.muted, modifier = Modifier.padding(vertical = 24.dp))
                } else {
                    // Carry the last value forward so the line doesn't break on rest days.
                    var last: Double? = null
                    val filled = daily.map { v ->
                        if (v != null) last = v
                        last
                    }
                    LineChart(filled, Modifier.fillMaxWidth().height(80.dp), min = 0.0, max = 100.0)
                }
            }
            if (sets.isEmpty()) {
                EmptyNote(if (filter == null) "No sets yet. Pick an exercise on Train and start a set." else "No ${meta(filter!!).label.lowercase()} sets yet.")
            }
            sets.groupBy { localDate(it.startedAt) }.forEach { (day, daySets) ->
                SectionLabel(dayLabel(day))
                for (r in daySets) HistoryRow(r) { onOpen(r.id) }
            }
            Spacer(Modifier.height(20.dp))
        }
    }
}

fun subtitle(r: SetRecord): String {
    val s = r.summary
    if (r.isRom) {
        val maxOf = { j: String -> s.romJoints.filterKeys { it.endsWith(j) }.values.maxOfOrNull { it.maxDeg } }
        val parts = listOfNotNull(maxOf("hip")?.let { "Hip max ${fmt0(it, "°")}" }, maxOf("knee")?.let { "knee max ${fmt0(it, "°")}" },
            maxOf("shoulder")?.let { "shoulder max ${fmt0(it, "°")}" })
        return parts.take(2).joinToString(" · ").ifEmpty { "No joints tracked" }
    }
    val f = r.faultCount()
    return "${s.validReps} valid · ${s.partialReps} partial · $f fault${if (f == 1) "" else "s"}"
}

@Composable
fun HistoryRow(r: SetRecord, onClick: () -> Unit) {
    val c = Fp.c
    FpCard(Modifier.fillMaxWidth().padding(bottom = 8.dp), onClick = onClick, padding = PaddingValues(12.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (r.isRom) IconTile(FpIcons.Gauge, c.text, c.surface2, size = 44.dp) else ScoreBadge(r.summary.formScore)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(meta(r.type).label + if (r.source == "video") " · video" else "", style = FpType.label, color = c.text)
                Text(subtitle(r), style = FpType.small, color = c.muted)
            }
            Icon(FpIcons.Chevron, null, tint = c.muted, modifier = Modifier.size(16.dp))
        }
    }
}

