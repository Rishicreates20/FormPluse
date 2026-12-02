package com.formpulse.app.ui.screens

import android.net.Uri
import android.provider.OpenableColumns
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.formpulse.app.data.AppGraph
import com.formpulse.app.data.CameraView
import com.formpulse.app.data.SetRecord
import com.formpulse.app.pose.VideoAnalyzer
import com.formpulse.app.pose.VideoProgress
import com.formpulse.app.ui.CardShape
import com.formpulse.app.ui.Chip
import com.formpulse.app.ui.CircleIconButton
import com.formpulse.app.ui.EXERCISES
import com.formpulse.app.ui.FpCard
import com.formpulse.app.ui.FpIcons
import com.formpulse.app.ui.GridBackground
import com.formpulse.app.ui.OutlineButton
import com.formpulse.app.ui.PrimaryButton
import com.formpulse.app.ui.Segmented
import com.formpulse.app.ui.SectionLabel
import com.formpulse.app.ui.SkeletonOverlay
import com.formpulse.app.ui.StatCell
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FpType
import com.formpulse.engine.ExerciseType
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.Job
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun AnalyzeScreen(onBack: () -> Unit, onResult: () -> Unit) {
    val c = Fp.c
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val settings by AppGraph.settings.state.collectAsStateWithLifecycle()
    val history by AppGraph.history.sets.collectAsStateWithLifecycle()
    var uri by remember { mutableStateOf<Uri?>(null) }
    var name by remember { mutableStateOf("") }
    // null = auto-detect from the movement in the clip.
    var type by remember { mutableStateOf<ExerciseType?>(if (settings.autoDetect) null else settings.lastExercise) }
    var view by remember { mutableStateOf(settings.defaultView) }
    var progress by remember { mutableStateOf<VideoProgress?>(null) }
    var job by remember { mutableStateOf<Job?>(null) }
    var error by remember { mutableStateOf<String?>(null) }

    val picker = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { picked ->
        if (picked != null) {
            uri = picked
            error = null
            name = context.contentResolver.query(picked, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { cur ->
                if (cur.moveToFirst()) cur.getString(0) else null
            } ?: "video"
        }
    }
    val running = job?.isActive == true
    BackHandler { job?.cancel(); onBack() }

    fun start() {
        val u = uri ?: return
        val startedAt = System.currentTimeMillis()
        progress = VideoProgress(0, 1, 0, 0, 0, 0, null)
        job = scope.launch {
            try {
                val result = withContext(Dispatchers.Default) {
                    VideoAnalyzer(context).analyze(u, type, settings.use3d) { p -> progress = p }
                }
                AppGraph.pending = SetRecord(
                    id = startedAt, exercise = result.type.code, startedAt = startedAt, durationS = result.durationS,
                    source = "video", cameraView = view.name, videoName = name, summary = result.summary,
                )
                progress = null
                onResult()
            } catch (e: kotlinx.coroutines.CancellationException) {
                progress = null
                throw e
            } catch (e: Throwable) {
                progress = null
                error = "Couldn't analyze this video: ${e.message ?: e.javaClass.simpleName}"
            }
        }
    }

    Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding()) {
        Row(Modifier.padding(horizontal = 20.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            CircleIconButton(FpIcons.Back) { job?.cancel(); onBack() }
            Spacer(Modifier.width(14.dp))
            Column {
                Text("Analyze a video", style = FpType.title, color = c.text)
                if (running) Text("$name · frame ${progress?.frame ?: 0} / ${progress?.total ?: 0}", style = FpType.small, color = c.muted)
            }
        }
        StepRow(if (running) 2 else if (uri != null) 2 else 1)
        val p = progress
        if (running && p != null) {
            Analyzing(p, type) { job?.cancel(); progress = null }
            return@Column
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
            Spacer(Modifier.height(14.dp))
            Box(
                Modifier.fillMaxWidth().height(170.dp).clip(CardShape).background(c.surface)
                    .border(1.dp, if (uri != null) c.accent else c.line, CardShape)
                    .clickable { picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly)) },
                contentAlignment = Alignment.Center,
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally, modifier = Modifier.padding(16.dp)) {
                    Icon(if (uri != null) FpIcons.Video else FpIcons.Upload, null, tint = c.accentText, modifier = Modifier.size(28.dp))
                    Spacer(Modifier.height(10.dp))
                    Text(if (uri != null) name else "Choose a workout video", style = FpType.label, color = c.text, textAlign = TextAlign.Center)
                    Text(
                        if (uri != null) "Tap to choose a different one" else "MP4 or WebM from your gallery. One person in frame works best.",
                        style = FpType.small, color = c.muted, textAlign = TextAlign.Center,
                    )
                }
            }
            Row(Modifier.padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(FpIcons.Lock, null, tint = c.muted, modifier = Modifier.size(13.dp))
                Spacer(Modifier.width(6.dp))
                Text("Analyzed on this phone. The file is never uploaded.", style = FpType.small, color = c.muted)
            }
            SectionLabel("What's in the video?")
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Chip("Auto-detect", selected = type == null) { type = null }
                for (m in EXERCISES) Chip(m.label, selected = m.type == type) { type = m.type }
            }
            Spacer(Modifier.height(12.dp))
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Filmed from", style = FpType.body, color = c.text, modifier = Modifier.weight(1f))
                Segmented(listOf(CameraView.SIDE to "Side", CameraView.FRONT to "Front"), view) { view = it }
            }
            SectionLabel("For best results")
            FpCard(Modifier.fillMaxWidth()) {
                for (t in listOf("Whole body visible, head to ankles", "Camera kept still on a tripod or shelf", "One exercise per video", "Portrait and landscape both work")) {
                    Row(Modifier.padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                        Icon(FpIcons.Check, null, tint = c.accentText, modifier = Modifier.size(16.dp))
                        Spacer(Modifier.width(10.dp))
                        Text(t, style = FpType.small, color = c.text2)
                    }
                }
            }
            val recent = history.filter { it.source == "video" }.take(3)
            if (recent.isNotEmpty()) {
                SectionLabel("Recent analyses")
                for (r in recent) HistoryRow(r) {}
            }
            error?.let { Text(it, style = FpType.small, color = c.faultText, modifier = Modifier.padding(top = 12.dp)) }
            Spacer(Modifier.height(12.dp))
        }
        Column(Modifier.padding(horizontal = 20.dp, vertical = 12.dp)) {
            PrimaryButton(if (uri == null) "Choose a video to continue" else "Analyze", enabled = true) {
                if (uri == null) picker.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly)) else start()
            }
        }
    }
}

@Composable
private fun StepRow(active: Int) {
    val c = Fp.c
    Row(Modifier.padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
        listOf("Choose video", "Analyze", "Review").forEachIndexed { i, label ->
            val n = i + 1
            val done = n < active
            val on = n == active
            Box(
                Modifier.size(22.dp).clip(CircleShape).background(if (done || on) c.accent else c.surface2),
                contentAlignment = Alignment.Center,
            ) {
                if (done) Icon(FpIcons.Check, null, tint = Color(0xFF090A0B), modifier = Modifier.size(13.dp))
                else Text("$n", fontSize = 12.sp, fontWeight = FontWeight.Bold, color = if (on) Color(0xFF090A0B) else c.muted)
            }
            Spacer(Modifier.width(6.dp))
            Text(label, style = FpType.small, color = if (on) c.text else c.muted)
            if (n < 3) Box(Modifier.padding(horizontal = 8.dp).width(18.dp).height(1.dp).background(c.line))
        }
    }
}

@Composable
private fun Analyzing(p: VideoProgress, type: ExerciseType?, onCancel: () -> Unit) {
    val c = Fp.c
    val frac = if (p.total > 0) p.frame.toFloat() / p.total else 0f
    Column(Modifier.fillMaxSize().padding(horizontal = 16.dp)) {
        Spacer(Modifier.height(14.dp))
        Box(Modifier.fillMaxWidth().height(260.dp).clip(CardShape).background(Color(0xFF090A0B))) {
            GridBackground(Modifier.fillMaxSize())
            SkeletonOverlay(p.preview, c.accent, Modifier.fillMaxSize().padding(8.dp))
        }
        Spacer(Modifier.height(16.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(contentAlignment = Alignment.Center) {
                CircularProgressIndicator(progress = { frac }, modifier = Modifier.size(64.dp), color = c.accent, trackColor = c.track, strokeWidth = 6.dp)
                Text("${(frac * 100).toInt()}%", style = FpType.label, color = c.text)
            }
            Spacer(Modifier.width(16.dp))
            Column {
                Text("Analyzing…", style = FpType.h2, color = c.text)
                Text("Keep FormPulse open while it works.", style = FpType.small, color = c.muted)
            }
        }
        Spacer(Modifier.height(14.dp))
        listOf("Reading video", "Finding body landmarks", "Counting reps and checking form", "Building your summary").forEachIndexed { i, s ->
            Row(Modifier.padding(vertical = 3.dp), verticalAlignment = Alignment.CenterVertically) {
                val done = i < p.stage
                Icon(if (done) FpIcons.Check else FpIcons.Clock, null, tint = if (done) c.accentText else if (i == p.stage) c.text else c.muted, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(10.dp))
                Text(s, style = FpType.body, color = if (i <= p.stage) c.text else c.muted)
            }
        }
        Spacer(Modifier.height(14.dp))
        if (type != ExerciseType.ROM) {
            FpCard(Modifier.fillMaxWidth()) {
                Row {
                    StatCell("${p.reps}", "Reps so far", Modifier.weight(1f), valueColor = c.accentText)
                    StatCell("${p.partials}", "Partial", Modifier.weight(1f), valueColor = c.partialText)
                    StatCell("${p.faults}", "Flags", Modifier.weight(1f), valueColor = c.faultText)
                }
            }
        }
        Spacer(Modifier.weight(1f))
        OutlineButton("Cancel", Modifier.fillMaxWidth().padding(bottom = 12.dp), onClick = onCancel)
    }
}
