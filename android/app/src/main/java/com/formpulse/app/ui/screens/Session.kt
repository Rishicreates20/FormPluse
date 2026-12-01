package com.formpulse.app.ui.screens

import android.Manifest
import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Checkbox
import androidx.compose.material3.CheckboxDefaults
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.viewModel
import com.formpulse.app.data.AppGraph
import com.formpulse.app.data.CameraView
import com.formpulse.app.pose.PoseFrame
import com.formpulse.app.session.SessionUi
import com.formpulse.app.session.SessionViewModel
import com.formpulse.app.session.Stage
import com.formpulse.app.ui.CameraPreview
import com.formpulse.app.ui.CircleIconButton
import com.formpulse.app.ui.FpIcons
import com.formpulse.app.ui.FrameGuides
import com.formpulse.app.ui.GridBackground
import com.formpulse.app.ui.PrimaryButton
import com.formpulse.app.ui.Segmented
import com.formpulse.app.ui.SkeletonOverlay
import com.formpulse.app.ui.Tag
import com.formpulse.app.ui.fmt0
import com.formpulse.app.ui.fmt1
import com.formpulse.app.ui.fmtClock
import com.formpulse.app.ui.meta
import com.formpulse.app.ui.phaseLabel
import com.formpulse.app.ui.theme.FpType
import com.formpulse.engine.Exercise
import com.formpulse.engine.ExerciseType
import com.formpulse.engine.Joint
import com.formpulse.engine.Landmarks
import com.formpulse.engine.Phase
import com.formpulse.engine.Severity
import com.formpulse.engine.Side
import kotlinx.coroutines.delay

private val Amber = Color(0xFFFFB547)
private val Lime = Color(0xFFC8F04A)
private val Ink = Color(0xFF0B0E13)
private val Panel = Color(0xF2151A22)

/** Live form checks shown as tags: fault codes -> OK label. */
private fun checksFor(type: ExerciseType): List<Pair<List<String>, String>> = when (type) {
    ExerciseType.SQUAT -> listOf(listOf("FORWARD_LEAN") to "Torso OK", listOf("KNEE_VALGUS") to "Knees tracking")
    ExerciseType.PUSHUP -> listOf(listOf("HIP_SAG", "HIP_PIKE") to "Hips in line")
    ExerciseType.CURL -> listOf(listOf("ELBOW_DRIFT") to "Elbows tucked", listOf("BODY_SWING") to "No swing")
    ExerciseType.LUNGE -> listOf(listOf("TORSO_LEAN") to "Torso OK", listOf("KNEE_VALGUS") to "Knee tracking")
    ExerciseType.PRESS -> listOf(listOf("LUMBAR_HYPEREXTENSION") to "Back neutral")
    ExerciseType.ROM -> emptyList()
}

@Composable
fun SessionScreen(type: ExerciseType, onClose: () -> Unit, onFinished: () -> Unit) {
    val context = LocalContext.current
    val vm: SessionViewModel = viewModel()
    LaunchedEffect(type) { vm.start(type) }
    val ui by vm.ui.collectAsStateWithLifecycle()

    var hasCamera by remember {
        mutableStateOf(ContextCompat.checkSelfPermission(context, Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED)
    }
    var asked by remember { mutableStateOf(false) }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { hasCamera = it; asked = true }
    LaunchedEffect(Unit) { if (!hasCamera) launcher.launch(Manifest.permission.CAMERA) }

    LaunchedEffect(ui.stage) {
        if (ui.stage == Stage.DONE) {
            if (AppGraph.pending != null && ui.savedId != null) onFinished() else onClose()
        }
    }
    BackHandler {
        if (ui.stage == Stage.LIVE) vm.endSet() else onClose()
    }

    val setup = ui.stage == Stage.SETUP || ui.stage == Stage.COUNTDOWN
    val skeletonColor = if (setup && !ui.framing.inFrame) Amber else Lime
    Column(
        Modifier.fillMaxSize().background(Ink).statusBarsPadding().navigationBarsPadding().padding(horizontal = 16.dp),
    ) {
        TopBar(ui, type, onClose = { if (ui.stage == Stage.LIVE) vm.endSet() else onClose() }, vm)
        if (setup && hasCamera) {
            Spacer(Modifier.height(10.dp))
            FramingBanner(ui)
        }
        Spacer(Modifier.height(10.dp))
        // The camera gets its own area (whole frame visible, nothing hidden under the
        // panels), so "in frame" means the user can really see their whole body.
        Box(
            Modifier.weight(1f).fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Color(0xFF11151C)),
        ) {
            GridBackground(Modifier.fillMaxSize())
            if (hasCamera) {
                CameraPreview(ui.useFront, Modifier.fillMaxSize()) { bmp, ts -> vm.onBitmap(bmp, ts) }
                Box(Modifier.fillMaxSize().background(Color(0x4D000000)))
                if (setup) FrameGuides(skeletonColor, dashed = !ui.framing.inFrame, modifier = Modifier.fillMaxSize())
                SkeletonOverlay(ui.frame, skeletonColor, Modifier.fillMaxSize())
                if (!setup) {
                    Box(Modifier.fillMaxWidth().padding(10.dp)) {
                        if (type == ExerciseType.ROM) RomPanel(ui) else RepHeader(ui, type)
                    }
                }
            } else {
                Box(Modifier.align(Alignment.Center).padding(16.dp)) {
                    NoCamera(asked) { launcher.launch(Manifest.permission.CAMERA) }
                }
            }
            ui.error?.let {
                Text(it, color = Color.White, style = FpType.small,
                    modifier = Modifier.align(Alignment.Center).padding(24.dp).clip(RoundedCornerShape(12.dp)).background(Color(0xCCFF7A66)).padding(12.dp))
            }
        }
        Spacer(Modifier.height(10.dp))
        if (setup) {
            if (hasCamera) SetupPanel(ui, type, vm)
        } else {
            if (type != ExerciseType.ROM) {
                LivePanel(ui, type)
                Spacer(Modifier.height(10.dp))
            }
            Row(
                Modifier.fillMaxWidth().height(56.dp).clip(RoundedCornerShape(28.dp)).background(Color(0xFFF2F5F8))
                    .clickable { vm.endSet() },
                horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(FpIcons.Stop, null, tint = Ink, modifier = Modifier.size(18.dp))
                Spacer(Modifier.width(10.dp))
                Text("End set", color = Ink, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            }
        }
        Spacer(Modifier.height(10.dp))
    }
}

@Composable
private fun Pill(content: @Composable () -> Unit) {
    Box(Modifier.clip(RoundedCornerShape(50)).background(Panel).padding(horizontal = 16.dp, vertical = 10.dp)) { content() }
}

@Composable
private fun TopBar(ui: SessionUi, type: ExerciseType, onClose: () -> Unit, vm: SessionViewModel) {
    val m = meta(type)
    val panel = Panel
    Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
        if (ui.stage == Stage.LIVE) {
            CircleIconButton(FpIcons.Close, bg = panel, onClick = onClose)
            Spacer(Modifier.weight(1f))
            var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
            LaunchedEffect(Unit) { while (true) { now = System.currentTimeMillis(); delay(500) } }
            Pill {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(Color(0xFFFF5A4E)))
                    Spacer(Modifier.width(8.dp))
                    Text("${m.short} · ${fmtClock(((now - ui.liveStartMs) / 1000).coerceAtLeast(0))}", color = Color.White, fontWeight = FontWeight.SemiBold)
                }
            }
            Spacer(Modifier.weight(1f))
            CircleIconButton(if (ui.voiceOn) FpIcons.Volume else FpIcons.VolumeOff, bg = panel) { vm.setVoice(!ui.voiceOn) }
        } else {
            CircleIconButton(FpIcons.Back, bg = panel, onClick = onClose)
            Spacer(Modifier.weight(1f))
            Pill { Text("Set up · ${m.short}", color = Color.White, fontWeight = FontWeight.SemiBold) }
            Spacer(Modifier.weight(1f))
            CircleIconButton(FpIcons.Flip, bg = panel) { vm.flipCamera() }
        }
    }
}

@Composable
private fun FramingBanner(ui: SessionUi) {
    val ok = ui.framing.inFrame
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).background(if (ok) Lime else Amber).padding(horizontal = 16.dp, vertical = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(if (ok) FpIcons.Check else FpIcons.ArrowUp, null, tint = Ink, modifier = Modifier.size(20.dp))
        Spacer(Modifier.width(12.dp))
        Column {
            Text(ui.framing.title, color = Ink, fontWeight = FontWeight.Bold, fontSize = 16.sp)
            Text(ui.framing.detail, color = Ink.copy(alpha = 0.8f), fontSize = 13.sp)
        }
    }
}

@Composable
private fun DarkPanel(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Box(modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).background(Panel).border(1.dp, Color(0xFF2A3240), RoundedCornerShape(20.dp)).padding(16.dp)) {
        content()
    }
}

private fun primaryAngle(frame: PoseFrame?, ex: Exercise?): Double? {
    val pose = frame?.pose ?: return null
    ex ?: return null
    val side = Side.entries.maxBy { s ->
        listOf(Joint.SHOULDER, Joint.ELBOW, Joint.WRIST, Joint.HIP, Joint.KNEE, Joint.ANKLE).sumOf { pose.visibility[Landmarks.idx(s, it)] }
    }
    return ex.angle(pose, side).takeIf { !it.isNaN() }
}

@Composable
private fun CheckRow(text: String, ok: Boolean) {
    Row(Modifier.padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
        Icon(if (ok) FpIcons.Check else FpIcons.Alert, null, tint = if (ok) Lime else Amber, modifier = Modifier.size(18.dp))
        Spacer(Modifier.width(10.dp))
        Text(text, color = Color(0xFFF2F5F8), fontSize = 15.sp)
    }
}

@Composable
private fun SetupPanel(ui: SessionUi, type: ExerciseType, vm: SessionViewModel) {
    val use3d = AppGraph.settings.state.value.use3d
    val probe = remember(type) { type.create(use3d) }
    val muted = Color(0xFF9AA6B5)
    val inFrame = ui.framing.inFrame || ui.stage == Stage.COUNTDOWN
    DarkPanel {
        if (!inFrame) {
            Column {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Camera view", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 16.sp, modifier = Modifier.weight(1f))
                    Segmented(listOf(CameraView.SIDE to "Side", CameraView.FRONT to "Front"), ui.view) { vm.setView(it) }
                }
                Spacer(Modifier.height(10.dp))
                Text(
                    if (type == ExerciseType.SQUAT || type == ExerciseType.LUNGE)
                        "Side view tracks depth and torso lean best. Use front view to check knee cave."
                    else "Side view gives the cleanest joint angles for this exercise.",
                    color = Color(0xFFC9D1DB), fontSize = 14.sp,
                )
                Spacer(Modifier.height(10.dp))
                CheckRow(if (type == ExerciseType.PUSHUP) "Phone on the floor, side-on" else "Phone upright at hip height", true)
                CheckRow(if (ui.framing.dim) "Room is a bit dark, a lamp in front of you helps" else "Good light on your body", !ui.framing.dim)
                CheckRow("Whole body inside the outline", ui.framing.inFrame)
            }
        } else {
            Column {
                Row {
                    SetupStat("Body visible", "${ui.framing.visibleCount}/33", Lime, Modifier.weight(1f))
                    SetupStat("Confidence", String.format(java.util.Locale.US, "%.2f", ui.framing.confidence), Lime, Modifier.weight(1f))
                    if (type != ExerciseType.ROM) SetupStat(meta(type).angleName, fmt0(primaryAngle(ui.frame, probe), "°"), Color.White, Modifier.weight(1f))
                }
                Spacer(Modifier.height(12.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text("Spoken cues", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                        Text("Hear rep counts and form tips", color = muted, fontSize = 13.sp)
                    }
                    Checkbox(ui.voiceOn, { vm.setVoice(it) }, colors = CheckboxDefaults.colors(checkedColor = Lime, checkmarkColor = Ink, uncheckedColor = muted))
                }
                if (type != ExerciseType.ROM) {
                    Spacer(Modifier.height(8.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text("Target reps", color = Color.White, fontWeight = FontWeight.SemiBold, fontSize = 16.sp)
                            Text("Ends the set automatically", color = muted, fontSize = 13.sp)
                        }
                        TargetPicker(ui.targetReps) { vm.setTargetReps(it) }
                    }
                }
            }
        }
    }
    Spacer(Modifier.height(12.dp))
    when {
        ui.stage == Stage.COUNTDOWN -> PrimaryButton("Start set in ${ui.countdown}", icon = FpIcons.Play) { vm.cancelCountdown() }
        ui.framing.inFrame -> PrimaryButton("Start set", icon = FpIcons.Play) { vm.startCountdown() }
        else -> Box(
            Modifier.fillMaxWidth().height(56.dp).clip(RoundedCornerShape(28.dp)).background(Color(0xFF1E2530))
                .clickable { vm.startCountdown() },
            contentAlignment = Alignment.Center,
        ) { Text(if (ui.framing.hasPose) "Waiting for full body…" else "Looking for you…", color = Color(0xFFC9D1DB), fontSize = 17.sp, fontWeight = FontWeight.Medium) }
    }
}

@Composable
private fun SetupStat(label: String, value: String, color: Color, modifier: Modifier) {
    Column(modifier) {
        Text(label, color = Color(0xFF9AA6B5), fontSize = 13.sp)
        Text(value, color = color, fontSize = 22.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
private fun TargetPicker(value: Int, onPick: (Int) -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        Row(
            Modifier.clip(RoundedCornerShape(12.dp)).background(Ink).border(1.dp, Color(0xFF2A3240), RoundedCornerShape(12.dp))
                .clickable { open = true }.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(if (value == 0) "Off" else "$value", color = Color.White, fontWeight = FontWeight.SemiBold)
            Spacer(Modifier.width(12.dp))
            Icon(FpIcons.ChevronDown, null, tint = Color.White, modifier = Modifier.size(16.dp))
        }
        DropdownMenu(open, { open = false }) {
            for (n in listOf(0, 5, 8, 10, 12, 15, 20)) {
                DropdownMenuItem(text = { Text(if (n == 0) "Off" else "$n reps") }, onClick = { onPick(n); open = false })
            }
        }
    }
}

@Composable
private fun RepHeader(ui: SessionUi, type: ExerciseType) {
    Row(verticalAlignment = Alignment.Top) {
        Column(Modifier.clip(RoundedCornerShape(16.dp)).background(Panel).padding(horizontal = 16.dp, vertical = 10.dp)) {
            Text("Valid reps", color = Color(0xFFC9D1DB), fontSize = 13.sp)
            Text(
                "${ui.reps}",
                color = Lime, fontSize = 64.sp, fontWeight = FontWeight.Bold, lineHeight = 64.sp,
            )
            Text(
                "+${ui.partials} partial" + if (ui.targetReps > 0) " · goal ${ui.targetReps}" else "",
                color = Amber, fontSize = 13.sp, fontWeight = FontWeight.Medium,
            )
        }
        Spacer(Modifier.weight(1f))
        Column(Modifier.clip(RoundedCornerShape(16.dp)).background(Panel).padding(horizontal = 14.dp, vertical = 10.dp), horizontalAlignment = Alignment.End) {
            Text("Phase", color = Color(0xFFC9D1DB), fontSize = 13.sp)
            Text(phaseLabel(type, ui.phase), color = Color.White, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
        }
    }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun LivePanel(ui: SessionUi, type: ExerciseType) {
    val m = meta(type)
    val decreasing = type != ExerciseType.PRESS
    val critical = ui.faults.firstOrNull { it.severity == Severity.CRITICAL }
    val warn = ui.faults.firstOrNull()
    // Cue card: live fault > recent rep message > phase cue.
    val (title, sub, icon, bg) = when {
        critical != null -> Quad(critical.message, "Form check", FpIcons.Alert, Color(0xE6FF7A66))
        warn != null -> Quad(warn.message, "Almost: watch this", FpIcons.Alert, Color(0xE6FFB547))
        ui.message.startsWith("Rep ") -> Quad(ui.message.substringBefore(":"), ui.message.substringAfter(": ").replaceFirstChar { it.uppercase() }, FpIcons.Check, Color(0xE6C8F04A))
        ui.phase == Phase.IDLE -> Quad("Get into position", ui.message, FpIcons.ArrowUp, Color(0xE62A3240))
        ui.phase == Phase.BOTTOM -> Quad(m.bottomCue.first, m.bottomCue.second, if (decreasing) FpIcons.ArrowUp else FpIcons.ArrowDown, Color(0xE62A3240))
        ui.phase == Phase.ASCENDING -> Quad(m.upCue.first, m.upCue.second, if (decreasing) FpIcons.ArrowUp else FpIcons.ArrowDown, Color(0xE62A3240))
        else -> Quad(m.downCue.first, m.downCue.second, if (decreasing) FpIcons.ArrowDown else FpIcons.ArrowUp, Color(0xE62A3240))
    }
    val dark = bg == Color(0xE6C8F04A) || bg == Color(0xE6FFB547)
    val fg = if (dark) Ink else Color.White
    Row(
        Modifier.fillMaxWidth().clip(RoundedCornerShape(18.dp)).background(bg).padding(horizontal = 16.dp, vertical = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(icon, null, tint = fg, modifier = Modifier.size(22.dp))
        Spacer(Modifier.width(14.dp))
        Column {
            Text(title, color = fg, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
            if (sub.isNotBlank()) Text(sub, color = fg.copy(alpha = 0.75f), fontSize = 14.sp)
        }
    }
    Spacer(Modifier.height(10.dp))
    DarkPanel {
        Column {
            val ex = remember(type) { type.create() }!!
            val up = ex.upAngle
            val bottom = ex.bottomAngle
            val s = if (decreasing) 1.0 else -1.0
            val lo = up + 15 * s
            val hi = bottom - 10 * s
            val frac = ui.angle?.let { ((lo - it) / (lo - hi)).coerceIn(0.0, 1.0) } ?: 0.0
            val marker = ((lo - bottom) / (lo - hi)).coerceIn(0.0, 1.0)
            Row {
                Text("${m.angleName} · ${fmt0(ui.angle, "°")}", color = Color(0xFFF2F5F8), fontSize = 14.sp, modifier = Modifier.weight(1f))
                Text("Target ${m.targetOp} ${bottom.toInt()}°", color = Color(0xFFC9D1DB), fontSize = 14.sp)
            }
            Spacer(Modifier.height(10.dp))
            BoxWithConstraints(Modifier.fillMaxWidth().height(14.dp)) {
                val w = maxWidth
                Box(Modifier.align(Alignment.CenterStart).fillMaxWidth().height(8.dp).clip(RoundedCornerShape(4.dp)).background(Color(0xFF2A3240)))
                Box(
                    Modifier.align(Alignment.CenterStart).width(w * frac.toFloat()).height(8.dp).clip(RoundedCornerShape(4.dp))
                        .background(if (frac >= marker) Lime else Color(0xFFC9D1DB)),
                )
                Box(Modifier.offset(x = w * marker.toFloat() - 1.dp).width(2.dp).height(14.dp).background(Color.White))
            }
            Spacer(Modifier.height(12.dp))
            FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                val active = ui.faults.map { it.code }.toSet()
                for ((codes, okLabel) in checksFor(type)) {
                    val hit = ui.faults.firstOrNull { it.code in codes }
                    if (hit == null) Tag(okLabel, Lime, Color(0x33C8F04A))
                    else Tag(com.formpulse.app.ui.faultInfo(hit.code).label, if (hit.severity == Severity.CRITICAL) Color(0xFFFF7A66) else Amber, Color(0x33FF7A66))
                }
                if (active.isEmpty() && ui.lastTempo == null && checksFor(type).isEmpty()) Tag("Tracking", Lime, Color(0x33C8F04A))
                ui.lastTempo?.let { Tag("Tempo ${fmt1(it, " s")}", Color(0xFFF2F5F8), Color(0xFF2A3240)) }
            }
        }
    }
}

private data class Quad(val title: String, val sub: String, val icon: ImageVector, val bg: Color)

@Composable
private fun RomPanel(ui: SessionUi) {
    DarkPanel {
        Column {
            Text("Range of motion", color = Lime, fontWeight = FontWeight.Bold, fontSize = 16.sp)
            Text("Move slowly to your end range. No reps are counted.", color = Color(0xFFC9D1DB), fontSize = 13.sp)
            Spacer(Modifier.height(10.dp))
            Row {
                for ((label, wgt) in listOf("Joint" to 2f, "Now" to 1f, "Min" to 1f, "Max" to 1f)) {
                    Text(label, color = Color(0xFF9AA6B5), fontSize = 12.sp, modifier = Modifier.weight(wgt))
                }
            }
            val keys = listOf("shoulder", "elbow", "hip", "knee").flatMap { j -> listOf("left $j", "right $j") }.filter { it in ui.romStats }
            if (keys.isEmpty()) Text("Waiting for joints…", color = Color(0xFFC9D1DB), fontSize = 14.sp, modifier = Modifier.padding(top = 6.dp))
            for (k in keys) {
                val (lo, hi) = ui.romStats.getValue(k)
                Row(Modifier.padding(vertical = 3.dp)) {
                    Text(k.replaceFirstChar { it.uppercase() }, color = Color.White, fontSize = 14.sp, modifier = Modifier.weight(2f))
                    Text(fmt0(ui.rom[k], "°"), color = Lime, fontSize = 14.sp, modifier = Modifier.weight(1f))
                    Text(fmt0(lo, "°"), color = Color.White, fontSize = 14.sp, modifier = Modifier.weight(1f))
                    Text(fmt0(hi, "°"), color = Color.White, fontSize = 14.sp, modifier = Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun NoCamera(asked: Boolean, onAsk: () -> Unit) {
    DarkPanel {
        Column {
            Text("Camera access needed", color = Color.White, fontWeight = FontWeight.Bold, fontSize = 18.sp)
            Spacer(Modifier.height(6.dp))
            Text(
                if (asked) "FormPulse can't see you without the camera. Allow it here, or in Android Settings > Apps > FormPulse > Permissions."
                else "Frames are processed on this phone and never uploaded.",
                color = Color(0xFFC9D1DB), fontSize = 14.sp,
            )
            Spacer(Modifier.height(14.dp))
            PrimaryButton("Allow camera", onClick = onAsk)
        }
    }
}

