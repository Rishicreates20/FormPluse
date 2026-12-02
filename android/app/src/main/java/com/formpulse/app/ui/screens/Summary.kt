package com.formpulse.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.material3.Icon
import com.formpulse.app.ui.Badge
import com.formpulse.app.ui.CardShape
import com.formpulse.app.ui.scoreColor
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
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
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
                    AppGraph.saveSet(rec); AppGraph.pending = null; onBack()
                }
                Column(Modifier.weight(1.2f)) {
                    PrimaryButton(if (fromVideo) "Save & train" else "Next set") {
                        AppGraph.saveSet(rec); AppGraph.pending = null; onNextSet(rec.type)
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
            text = { Text("It will be removed from your history on this phone, and from your account if you're signed in.") },
            confirmButton = { TextButton({ AppGraph.deleteSet(rec); confirmDelete = false; onBack() }) { Text("Delete", color = c.faultText) } },
            dismissButton = { TextButton({ confirmDelete = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun RepSummaryBody(rec: SetRecord) {
    val c = Fp.c
    val s = rec.summary
    // Header: SET COMPLETE + form score, hairline below.
    Row(Modifier.fillMaxWidth().padding(bottom = 14.dp), verticalAlignment = Alignment.Bottom) {
        Column(Modifier.weight(1f)) {
            Text("SET REVIEW", style = FpType.section, color = c.text2)
        }
        Column(horizontalAlignment = Alignment.End) {
            Text(fmt0(s.formScore), style = FpType.score, color = scoreColor(s.formScore, c.accentText, c.partialText, c.faultText))
            Text("FORM SCORE", style = FpType.section, color = c.text2)
        }
    }
    Box(Modifier.fillMaxWidth().height(1.dp).background(c.line))
    Spacer(Modifier.height(14.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        MiniStatCard("Valid", s.validReps.toString().padStart(2, '0'), Modifier.weight(1f))
        MiniStatCard("Partial", s.partialReps.toString().padStart(2, '0'), Modifier.weight(1f), valueColor = if (s.partialReps > 0) c.partialText else c.text2)
    }
    Spacer(Modifier.height(8.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        MiniStatCard("Avg ROM", fmt0(s.avgRomDeg, "°"), Modifier.weight(1f))
        MiniStatCard("Tempo", fmt1(s.avgTempoSec, "s"), Modifier.weight(1f))
        MiniStatCard("TUT", fmt0(s.timeUnderTensionSec, "s"), Modifier.weight(1f))
    }
    Spacer(Modifier.height(12.dp))
    val faulted = s.formEvents.map { it.repNumber }.toSet()
    if (s.reps.isNotEmpty()) {
        FpCard(Modifier.fillMaxWidth()) {
            Row {
                Text("REP-BY-REP ROM", style = FpType.micro, color = c.text2, modifier = Modifier.weight(1f))
                Text("${s.reps.size} REPS", style = FpType.micro, color = c.text2)
            }
            Spacer(Modifier.height(12.dp))
            val maxRom = s.reps.maxOf { it.romDeg }.coerceAtLeast(1.0)
            val showTicks = s.reps.size <= 14
            Row(Modifier.fillMaxWidth().height(if (showTicks) 96.dp else 72.dp), horizontalArrangement = Arrangement.spacedBy(if (s.reps.size > 16) 3.dp else 6.dp), verticalAlignment = Alignment.Bottom) {
                for (r in s.reps) {
                    val col = when { !r.valid -> c.partial; r.number in faulted -> c.fault; else -> c.accent }
                    Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally) {
                        if (showTicks) Text(fmt0(r.romDeg, "°"), style = FpType.tick, color = c.text2, maxLines = 1)
                        Spacer(Modifier.height(4.dp))
                        Box(Modifier.fillMaxWidth().height(56.dp).clip(RoundedCornerShape(2.dp)).background(c.sunken), contentAlignment = Alignment.BottomCenter) {
                            Box(Modifier.fillMaxWidth().fillMaxHeight((r.romDeg / maxRom).toFloat().coerceIn(0.12f, 1f)).clip(RoundedCornerShape(2.dp)).background(col))
                        }
                        Spacer(Modifier.height(4.dp))
                        if (showTicks) Text("${r.number}", style = FpType.tick, color = c.muted)
                    }
                }
            }
            Spacer(Modifier.height(10.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Dot(c.accent, 6.dp); Spacer(Modifier.width(6.dp))
                Text("Clean", style = FpType.micro, color = c.text2)
                Spacer(Modifier.width(14.dp))
                Dot(c.fault, 6.dp); Spacer(Modifier.width(6.dp))
                Text("Fault", style = FpType.micro, color = c.text2)
                Spacer(Modifier.width(14.dp))
                Dot(c.partial, 6.dp); Spacer(Modifier.width(6.dp))
                Text("Partial", style = FpType.micro, color = c.text2)
            }
        }
    } else {
        FpCard(Modifier.fillMaxWidth()) {
            Text("NO REPS COUNTED", style = FpType.label, color = c.text)
            Text(
                "Start each rep from the top position with your whole body in view. ${meta(rec.type).downCue.second}.",
                style = FpType.body, color = c.text2,
            )
        }
    }

    // Form diagnostics: faults grouped by code, worst first.
    val groups = s.formEvents.groupBy { it.faultCode }.toList().sortedByDescending { it.second.size }
    Spacer(Modifier.height(20.dp))
    Text("FORM DIAGNOSTICS", style = FpType.section, color = c.text2)
    Spacer(Modifier.height(8.dp))
    if (groups.isNotEmpty()) {
        for ((code, evs) in groups) {
            val info = faultInfo(code)
            val depth = isDepthFault(code)
            val reps = evs.map { it.repNumber }.distinct().sorted()
            FpCard(Modifier.fillMaxWidth().padding(bottom = 8.dp)) {
                Row(verticalAlignment = Alignment.Top) {
                    Column(Modifier.weight(1f)) {
                        Text(info.label, style = FpType.label, color = c.text)
                        if (info.tip.isNotEmpty()) Text(info.tip.replaceFirstChar { it.uppercase() }, style = FpType.body, color = c.text2)
                    }
                    Spacer(Modifier.width(12.dp))
                    Badge(
                        (if (reps.size == 1) "Rep " else "Reps ") + reps.joinToString(", "),
                        fg = if (depth) c.partialText else c.faultText,
                        bg = if (depth) c.warnSoft else c.faultSoft,
                        border = if (depth) c.warnBorder else c.faultBorder,
                    )
                }
            }
        }
    } else {
        Row(
            Modifier.fillMaxWidth().clip(CardShape).background(c.validSoft).border(1.dp, c.validBorder, CardShape).padding(14.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Icon(FpIcons.Check, null, tint = c.accentText, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(8.dp))
            Text(
                if (s.validReps > 0) "Clean set — zero biomechanical faults flagged." else "No faults flagged.",
                style = FpType.data, color = c.accentText,
            )
        }
    }

    // Moments to review (video analysis): timestamps of each flagged rep.
    if (rec.source == "video" && s.formEvents.isNotEmpty()) {
        Spacer(Modifier.height(10.dp))
        Text("MOMENTS TO REVIEW", style = FpType.section, color = c.text2)
        Spacer(Modifier.height(10.dp))
        FpCard(Modifier.fillMaxWidth(), padding = androidx.compose.foundation.layout.PaddingValues(vertical = 6.dp)) {
            s.formEvents.sortedBy { it.timestampMs }.forEach { e ->
                Row(Modifier.padding(horizontal = 14.dp, vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(
                        fmtClock(e.timestampMs / 1000),
                        modifier = Modifier.clip(RoundedCornerShape(6.dp)).padding(end = 12.dp),
                        color = c.text2, style = FpType.liveAngle,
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
        Text("JOINT RANGES", style = FpType.section, color = c.text2)
        Spacer(Modifier.height(4.dp))
        Text("Min and max angle per joint over the session", style = FpType.small, color = c.muted)
        Spacer(Modifier.height(10.dp))
        val order = listOf("shoulder", "elbow", "hip", "knee").flatMap { j -> listOf("left $j", "right $j") }.filter { it in joints }
        for (k in order) {
            val r = joints.getValue(k)
            Column(Modifier.padding(vertical = 6.dp)) {
                Row {
                    Text(k.replaceFirstChar { it.uppercase() }, style = FpType.body, color = c.text, modifier = Modifier.weight(1f))
                    Text("${fmt0(r.minDeg, "°")} – ${fmt0(r.maxDeg, "°")}", style = FpType.liveAngle, color = c.text)
                    Spacer(Modifier.width(10.dp))
                    Text(fmt0(r.rangeDeg, "°"), style = FpType.liveAngle, color = c.accentText)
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

