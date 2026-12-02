package com.formpulse.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.formpulse.app.data.AppGraph
import com.formpulse.app.data.dailyScores
import com.formpulse.app.data.inLastDays
import com.formpulse.app.data.scoreDelta
import com.formpulse.app.ui.Bars
import com.formpulse.app.ui.EmptyNote
import com.formpulse.app.ui.FpCard
import com.formpulse.app.ui.FpIcons
import com.formpulse.app.ui.MiniStatCard
import com.formpulse.app.ui.OutlineButton
import com.formpulse.app.ui.PrimaryButton
import com.formpulse.app.ui.faultInfo
import com.formpulse.app.ui.fmt0
import com.formpulse.app.ui.fmt1
import com.formpulse.app.ui.fmtTut
import com.formpulse.app.ui.isDepthFault
import com.formpulse.app.ui.meta
import com.formpulse.app.ui.scoreColor
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FpType
import kotlin.math.roundToInt

@Composable
fun ProgressScreen(onLive: () -> Unit, onAnalyze: () -> Unit) {
    val c = Fp.c
    val all by AppGraph.history.sets.collectAsStateWithLifecycle()
    val sets = inLastDays(all, 30)
    val repSets = sets.filter { !it.isRom }
    val scores = repSets.mapNotNull { it.summary.formScore }
    val valid = repSets.sumOf { it.summary.validReps }
    val partial = repSets.sumOf { it.summary.partialReps }
    val tut = repSets.sumOf { it.summary.timeUnderTensionSec }
    val tempos = repSets.mapNotNull { it.summary.avgTempoSec }
    val mostPartial = repSets.groupBy { it.type }.mapValues { (_, v) -> v.sumOf { it.summary.partialReps } }
        .filterValues { it > 0 }.maxByOrNull { it.value }?.key
    val delta = scoreDelta(all)

    Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
        Spacer(Modifier.height(16.dp))
        Text("Your training", style = FpType.display, color = c.text)
        Text(
            "Last 30 days · ${sets.size} set${if (sets.size == 1) "" else "s"} across ${sets.map { it.exercise }.distinct().size} exercise${if (sets.map { it.exercise }.distinct().size == 1) "" else "s"}",
            style = FpType.small, color = c.muted,
        )
        Spacer(Modifier.height(14.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Box(Modifier.weight(1f)) { PrimaryButton("Start live session", onClick = onLive) }
            OutlineButton("Analyze video", icon = FpIcons.Upload, onClick = onAnalyze)
        }
        Spacer(Modifier.height(14.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            MiniStatCard(
                "Avg form score", fmt0(scores.takeIf { it.isNotEmpty() }?.average()), Modifier.weight(1f),
                sub = delta?.let { d -> val v = d.roundToInt(); if (v >= 0) "up $v vs earlier" else "down ${-v} vs earlier" } ?: "last 30 days",
                valueColor = c.accentText,
            )
            MiniStatCard(
                "Valid reps", "$valid", Modifier.weight(1f),
                sub = if (valid + partial > 0) "${(100.0 * valid / (valid + partial)).roundToInt()}% of all reps" else "no reps yet",
            )
        }
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            MiniStatCard("Partial reps", "$partial", Modifier.weight(1f), sub = mostPartial?.let { "mostly ${meta(it).label.lowercase()}" } ?: "none")
            MiniStatCard(
                "Time under tension", fmtTut(tut), Modifier.weight(1f),
                sub = tempos.takeIf { it.isNotEmpty() }?.let { "avg tempo ${fmt1(it.average(), " s")} / rep" } ?: "–",
            )
        }
        Spacer(Modifier.height(14.dp))
        FpCard(Modifier.fillMaxWidth()) {
            Row {
                Text("Form score by day", style = FpType.label, color = c.text, modifier = Modifier.weight(1f))
                Text("0–100", style = FpType.small, color = c.muted)
            }
            Spacer(Modifier.height(14.dp))
            val daily = dailyScores(all, 30)
            Bars(
                values = daily.map { ((it ?: 0.0) / 100.0).toFloat() },
                colors = daily.map { scoreColor(it, c.accent, c.partial, c.fault) },
                modifier = Modifier.fillMaxWidth().height(110.dp),
                gap = 3.dp, radius = 2.dp,
            )
            Spacer(Modifier.height(8.dp))
            Row {
                Text("30 days ago", style = FpType.small, color = c.muted, modifier = Modifier.weight(1f))
                Text("Today", style = FpType.small, color = c.muted)
            }
        }
        Spacer(Modifier.height(14.dp))
        FpCard(Modifier.fillMaxWidth()) {
            Text("Most common faults", style = FpType.label, color = c.text)
            Spacer(Modifier.height(10.dp))
            val faults = sets.flatMap { r -> r.summary.formEvents.filter { !isDepthFault(it.faultCode) }.map { it.faultCode to r.type } }
                .groupingBy { it }.eachCount().toList().sortedByDescending { it.second }.take(5)
            if (faults.isEmpty()) {
                Text("No form faults in the last 30 days.", style = FpType.small, color = c.muted)
            }
            val top = faults.firstOrNull()?.second ?: 1
            for ((key, n) in faults) {
                val (code, type) = key
                Column(Modifier.padding(vertical = 6.dp)) {
                    Row {
                        Text("${faultInfo(code).label} · ${meta(type).short.lowercase()}", style = FpType.body, color = c.text, modifier = Modifier.weight(1f))
                        Text("$n", style = FpType.label, color = c.text)
                    }
                    Spacer(Modifier.height(6.dp))
                    Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(c.track)) {
                        Box(Modifier.fillMaxWidth(n.toFloat() / top).height(6.dp).clip(RoundedCornerShape(3.dp)).background(c.fault))
                    }
                }
            }
        }
        if (all.isEmpty()) EmptyNote("Your progress shows up here after your first set.")
        Spacer(Modifier.height(20.dp))
    }
}
