package com.formpulse.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.formpulse.app.data.AppGraph
import com.formpulse.app.data.SetRecord
import com.formpulse.app.data.faultCount
import com.formpulse.app.ui.Bars
import com.formpulse.app.ui.CircleIconButton
import com.formpulse.app.ui.Dot
import com.formpulse.app.ui.EmptyNote
import com.formpulse.app.ui.FpCard
import com.formpulse.app.ui.FpIcons
import com.formpulse.app.ui.IconTile
import com.formpulse.app.ui.MiniStatCard
import com.formpulse.app.ui.OutlineButton
import com.formpulse.app.ui.PrimaryButton
import com.formpulse.app.ui.ScoreRing
import com.formpulse.app.ui.dayLabel
import com.formpulse.app.ui.faultInfo
import com.formpulse.app.ui.fmt0
import com.formpulse.app.ui.fmt1
import com.formpulse.app.ui.fmtClock
import com.formpulse.app.ui.fmtDuration
import com.formpulse.app.ui.isDepthFault
import com.formpulse.app.ui.localDate
import com.formpulse.app.ui.meta
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FpType
import com.formpulse.engine.ExerciseType
import com.formpulse.engine.Severity

@Composable
fun SummaryScreen(id: Long, onBack: () -> Unit, onNextSet: (ExerciseType) -> Unit) {
    val c = Fp.c
    val pending = id < 0
    val rec: SetRecord? = remember(id) { if (pending) AppGraph.pending else AppGraph.history.get(id) }
    var confirmDelete by remember { mutableStateOf(false) }
    if (rec == null) {
        Column(Modifier.fillMaxSize().statusBarsPadding().padding(20.dp)) {
            CircleIconButton(FpIcons.Back, onClick = onBack)
            EmptyNote("This set is no longer available.")
        }
        return
    }
    val m = meta(rec.type)
    val s = rec.summary
    val isRom = rec.isRom
    val fromVideo = rec.source == "video"

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp)) {
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                CircleIconButton(FpIcons.Back, onClick = onBack)
                Spacer(Modifier.width(14.dp))
                Column {
                    Text(
                        if (pending && !fromVideo) "${m.label} ${if (isRom) "session" else "set"} complete" else m.label,
                        style = FpType.title, color = c.text,
                    )
                    val sub = buildString {
                        append(dayLabel(localDate(rec.startedAt)))
                        append(" · ")
                        append(fmtDuration(rec.durationS))
                        if (fromVideo) append(" · ${rec.videoName ?: "video"}")
                    }
                    Text(sub, style = FpType.small, color = c.muted)
                }
            }
            Spacer(Modifier.height(18.dp))
            if (isRom) RomSummary(rec) else RepSummaryBody(rec)
            Spacer(Modifier.height(16.dp))
        }
        Row(Modifier.padding(horizontal = 20.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            if (pending) {
                OutlineButton("Save", Modifier.weight(1f)) {
                    AppGraph.history.add(rec); AppGraph.pending = null; onBack()
                }
                Column(Modifier.weight(1.2f)) {
                    PrimaryButton(if (fromVideo) "Save & train" else "Next set") {
                        AppGraph.history.add(rec); AppGraph.pending = null; onNextSet(rec.type)
                    }
                }
            } else {
                OutlineButton("Delete", Modifier.weight(1f), color = c.faultText) { confirmDelete = true }
                Column(Modifier.weight(1.2f)) {
                    PrimaryButton("Train again", icon = FpIcons.Play) { onNextSet(rec.type) }
                }
            }
        }
    }
    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("Delete this set?") },
            text = { Text("It will be removed from your history on this phone.") },
            confirmButton = { TextButton({ AppGraph.history.delete(rec.id); confirmDelete = false; onBack() }) { Text("Delete", color = c.faultText) } },
            dismissButton = { TextButton({ confirmDelete = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun RepSummaryBody(rec: SetRecord) {
    val c = Fp.c
    val s = rec.summary
    FpCard(Modifier.fillMaxWidth()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            ScoreRing(s.formScore)
            Spacer(Modifier.width(20.dp))
            Column(Modifier.weight(1f)) {
                SummaryLine("Valid reps", "${s.validReps}", c.accentText)
                SummaryLine("Partial reps", "${s.partialReps}", if (s.partialReps > 0) c.partialText else c.muted)
                SummaryLine("Faults flagged", "${rec.faultCount()}", if (rec.faultCount() > 0) c.faultText else c.muted)
            }
        }
    }
    Spacer(Modifier.height(10.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        MiniStatCard("Avg ROM", fmt0(s.avgRomDeg, "°"), Modifier.weight(1f))
        MiniStatCard("Tempo", fmt1(s.avgTempoSec, " s"), Modifier.weight(1f))
        MiniStatCard("Under tension", fmt0(s.timeUnderTensionSec, " s"), Modifier.weight(1f))
    }
    Spacer(Modifier.height(10.dp))
    if (s.reps.isNotEmpty()) {
        FpCard(Modifier.fillMaxWidth()) {
            Text("Rep by rep", style = FpType.label, color = c.text)
            Spacer(Modifier.height(12.dp))
            val maxRom = s.reps.maxOf { it.romDeg }.coerceAtLeast(1.0)
            Bars(
                values = s.reps.map { (0.25 + 0.75 * it.romDeg / maxRom).toFloat() },
                colors = s.reps.map { if (it.valid) c.accent else c.partial },
                modifier = Modifier.fillMaxWidth().height(80.dp),
                gap = if (s.reps.size > 16) 3.dp else 6.dp,
            )
            Spacer(Modifier.height(10.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Dot(c.accent); Spacer(Modifier.width(6.dp))
                Text(if (rec.type == ExerciseType.PRESS) "Full lockout" else "Full depth", style = FpType.small, color = c.text2)
                Spacer(Modifier.width(14.dp))
                Dot(c.partial); Spacer(Modifier.width(6.dp))
                Text("Partial", style = FpType.small, color = c.text2)
            }
        }
    } else {
        FpCard(Modifier.fillMaxWidth()) {
            Text("No reps counted", style = FpType.label, color = c.text)
            Text(
                "Start each rep from the top position with your whole body in view. ${meta(rec.type).downCue.second}.",
                style = FpType.small, color = c.muted,
            )
        }
    }

    // What to work on: faults grouped by code, worst first.
    val groups = s.formEvents.groupBy { it.faultCode }.toList().sortedByDescending { it.second.size }
    if (groups.isNotEmpty()) {
        Spacer(Modifier.height(18.dp))
        Text("What to work on", style = FpType.h2, color = c.text)
        Spacer(Modifier.height(10.dp))
        for ((code, evs) in groups) {
            val info = faultInfo(code)
            val depth = isDepthFault(code)
            val reps = evs.map { it.repNumber }.distinct().sorted().joinToString(", ")
            FpCard(Modifier.fillMaxWidth().padding(bottom = 8.dp), padding = androidx.compose.foundation.layout.PaddingValues(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    IconTile(
                        if (depth) FpIcons.ArrowDown else FpIcons.Alert,
                        if (depth) c.partial else c.fault,
                        (if (depth) c.partial else c.fault).copy(alpha = 0.15f),
                    )
                    Spacer(Modifier.width(12.dp))
                    Column(Modifier.weight(1f)) {
                        Text(info.label, style = FpType.label, color = c.text)
                        Text(
                            "Rep${if (evs.size > 1) "s" else ""} $reps" + if (info.tip.isNotEmpty()) " · ${info.tip}" else "",
                            style = FpType.small, color = c.muted,
                        )
                    }
                    Text("×${evs.size}", color = if (depth) c.partialText else c.faultText, fontWeight = FontWeight.SemiBold)
                }
            }
        }
    } else if (s.validReps > 0) {
        Spacer(Modifier.height(18.dp))
        FpCard(Modifier.fillMaxWidth()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                IconTile(FpIcons.Check, c.accentText, c.sel)
                Spacer(Modifier.width(12.dp))
                Column {
                    Text("Clean set", style = FpType.label, color = c.text)
                    Text("No form faults flagged. Nice work.", style = FpType.small, color = c.muted)
                }
            }
        }
    }

    // Moments to review (video analysis): timestamps of each flagged rep.
    if (rec.source == "video" && s.formEvents.isNotEmpty()) {
        Spacer(Modifier.height(10.dp))
        Text("Moments to review", style = FpType.h2, color = c.text)
        Spacer(Modifier.height(10.dp))
        FpCard(Modifier.fillMaxWidth(), padding = androidx.compose.foundation.layout.PaddingValues(vertical = 6.dp)) {
            s.formEvents.sortedBy { it.timestampMs }.forEach { e ->
                Row(Modifier.padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        fmtClock(e.timestampMs / 1000),
                        modifier = Modifier.clip(RoundedCornerShape(6.dp)).padding(end = 12.dp),
                        color = c.text2, fontSize = 13.sp, fontWeight = FontWeight.Medium,
                    )
                    Dot(if (e.severity == Severity.CRITICAL && !isDepthFault(e.faultCode)) c.fault else c.partial)
                    Spacer(Modifier.width(10.dp))
                    Text("Rep ${e.repNumber} · ${faultInfo(e.faultCode).label}", style = FpType.body, color = c.text)
                }
            }
        }
    }
}

@Composable
private fun SummaryLine(label: String, value: String, color: Color) {
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp)) {
        Text(label, style = FpType.body, color = Fp.c.text2, modifier = Modifier.weight(1f))
        Text(value, style = FpType.label, color = color)
    }
}

@Composable
private fun RomSummary(rec: SetRecord) {
    val c = Fp.c
    val joints = rec.summary.romJoints
    if (joints.isEmpty()) {
        FpCard(Modifier.fillMaxWidth()) {
            Text("No joints tracked", style = FpType.label, color = c.text)
            Text("Keep your whole body in view so each joint can be measured.", style = FpType.small, color = c.muted)
        }
        return
    }
    FpCard(Modifier.fillMaxWidth()) {
        Text("Range reached", style = FpType.label, color = c.text)
        Spacer(Modifier.height(4.dp))
        Text("Min and max angle per joint over the session", style = FpType.small, color = c.muted)
        Spacer(Modifier.height(10.dp))
        val order = listOf("shoulder", "elbow", "hip", "knee").flatMap { j -> listOf("left $j", "right $j") }.filter { it in joints }
        for (k in order) {
            val r = joints.getValue(k)
            Column(Modifier.padding(vertical = 6.dp)) {
                Row {
                    Text(k.replaceFirstChar { it.uppercase() }, style = FpType.body, color = c.text, modifier = Modifier.weight(1f))
                    Text("${fmt0(r.minDeg, "°")} – ${fmt0(r.maxDeg, "°")}", style = FpType.small, color = c.text2)
                    Spacer(Modifier.width(10.dp))
                    Text(fmt0(r.rangeDeg, "°"), style = FpType.label, color = c.accentText)
                }
                Spacer(Modifier.height(6.dp))
                androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth().height(6.dp)) {
                    val w = maxWidth
                    androidx.compose.foundation.layout.Box(Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(3.dp)).background(c.track))
                    androidx.compose.foundation.layout.Box(
                        Modifier.padding(start = w * (r.minDeg / 180.0).toFloat().coerceIn(0f, 1f))
                            .width(w * (r.rangeDeg / 180.0).toFloat().coerceIn(0.01f, 1f)).height(6.dp)
                            .clip(RoundedCornerShape(3.dp)).background(c.accent),
                    )
                }
            }
        }
    }
}

