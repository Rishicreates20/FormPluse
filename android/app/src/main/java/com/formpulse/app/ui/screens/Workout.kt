package com.formpulse.app.ui.screens

import android.app.Application
import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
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
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.HasDefaultViewModelProviderFactory
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.ViewModelStore
import androidx.lifecycle.ViewModelStoreOwner
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import androidx.lifecycle.viewmodel.compose.LocalViewModelStoreOwner
import androidx.lifecycle.viewmodel.compose.viewModel
import com.formpulse.app.data.AppGraph
import com.formpulse.app.session.GuidedSet
import com.formpulse.app.session.WorkoutStage
import com.formpulse.app.session.WorkoutViewModel
import com.formpulse.app.ui.Badge
import com.formpulse.app.ui.CircleIconButton
import com.formpulse.app.ui.FpCard
import com.formpulse.app.ui.FpIcons
import com.formpulse.app.ui.MiniStatCard
import com.formpulse.app.ui.OutlineButton
import com.formpulse.app.ui.PrimaryButton
import com.formpulse.app.ui.SectionLabel
import com.formpulse.app.ui.fmt0
import com.formpulse.app.ui.fmtClock
import com.formpulse.app.ui.meta
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FpType
import com.formpulse.engine.Plans
import java.util.Locale

private fun pad2(n: Int) = String.format(Locale.US, "%02d", n)

/** A guided workout: intro, then set → rest → set … → summary. Always dark. */
@Composable
fun WorkoutScreen(planId: String, onExit: () -> Unit, onOpenSet: (Long) -> Unit) {
    val vm: WorkoutViewModel = viewModel()
    LaunchedEffect(planId) { vm.load(planId) }
    val ui by vm.ui.collectAsStateWithLifecycle()
    val settings by AppGraph.settings.state.collectAsStateWithLifecycle()
    val c = Fp.c
    val plan = ui.plan

    if (plan == null) {
        Column(Modifier.fillMaxSize().background(c.bg).statusBarsPadding().padding(16.dp)) {
            CircleIconButton(FpIcons.Back, size = 40.dp, onClick = onExit)
            Spacer(Modifier.height(24.dp))
            Text("This plan isn't on this phone.", style = FpType.body, color = c.text2)
        }
        return
    }

    val stage = ui.stage
    val run = ui.run
    val current = ui.current
    if (stage is WorkoutStage.Set && run != null && current != null) {
        // Each set gets its own view-model store so the camera and pose model are released after it.
        PerSetOwner(stage.attempt) {
            SessionScreen(
                routeType = current.exercise,
                guide = GuidedSet("SET ${current.index + 1}/${ui.slots.size}", current.reps, Plans.introCue(current, ui.slots.size)),
                onSkip = { vm.skip() },
                onClose = { vm.pause() },
                onFinished = {
                    val rec = AppGraph.pending
                    if (rec != null) {
                        AppGraph.saveSet(rec)
                        AppGraph.pending = null
                        vm.setFinished(rec)
                    } else vm.pause()
                },
            )
        }
        return
    }

    BackHandler {
        when (stage) {
            is WorkoutStage.Rest, WorkoutStage.Paused -> vm.finish()
            else -> onExit()
        }
    }

    Column(Modifier.fillMaxSize().background(c.bg).statusBarsPadding().navigationBarsPadding()) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            CircleIconButton(FpIcons.Close, size = 40.dp) {
                if (stage is WorkoutStage.Rest || stage == WorkoutStage.Paused) vm.finish() else onExit()
            }
            Spacer(Modifier.weight(1f))
            Text(plan.name.uppercase(), style = FpType.label, color = c.text)
            Spacer(Modifier.weight(1f))
            CircleIconButton(if (settings.spokenCues) FpIcons.Volume else FpIcons.VolumeOff, size = 40.dp) { vm.setVoice(!settings.spokenCues) }
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
            when {
                stage == WorkoutStage.Done && run != null -> Summary(ui.slots, run, onOpenSet)
                (stage is WorkoutStage.Rest || stage == WorkoutStage.Paused) && run != null && current != null -> {
                    Column(Modifier.fillMaxWidth().padding(vertical = 24.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        if (stage is WorkoutStage.Rest) {
                            Text("REST", style = FpType.section, color = c.text2)
                            Text(
                                fmtClock(stage.left.toLong()), color = if (stage.left <= 3) c.accentText else c.text,
                                style = FpType.repHero.copy(fontSize = 88.sp, lineHeight = 92.sp),
                            )
                            Spacer(Modifier.height(10.dp))
                            val frac = if (stage.total > 0) stage.left.toFloat() / stage.total else 0f
                            Box(Modifier.fillMaxWidth(0.8f).height(4.dp).clip(RoundedCornerShape(2.dp)).background(c.track)) {
                                Box(Modifier.fillMaxWidth(frac.coerceIn(0f, 1f)).height(4.dp).background(c.text))
                            }
                            Spacer(Modifier.height(14.dp))
                            OutlineButton("+15 s") { vm.addRest(15) }
                        } else {
                            Text("PAUSED", style = FpType.section, color = c.text2)
                            Text("${pad2(run.results.size)}/${pad2(ui.slots.size)}", color = c.text, style = FpType.repHero.copy(fontSize = 72.sp, lineHeight = 76.sp))
                            Text("SETS DONE", style = FpType.micro, color = c.text2)
                        }
                    }
                    FpCard(Modifier.fillMaxWidth()) {
                        Text("UP NEXT · SET ${current.index + 1} OF ${ui.slots.size}", style = FpType.section, color = c.text2)
                        Spacer(Modifier.height(6.dp))
                        Row(verticalAlignment = Alignment.Bottom) {
                            Column(Modifier.weight(1f)) {
                                Text(meta(current.exercise).label.uppercase(), style = FpType.title, color = c.text)
                                Text("SET ${current.setInStep} OF ${current.setsInStep}", style = FpType.micro, color = c.text2)
                            }
                            Text(pad2(current.reps), style = FpType.metric, color = c.text)
                            Text(" REPS", style = FpType.micro, color = c.text2)
                        }
                    }
                    run.results.lastOrNull()?.takeIf { !it.skipped }?.let { last ->
                        val slot = ui.slots[last.slot]
                        Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 12.dp)) {
                            Text("LAST SET · ${meta(slot.exercise).label.uppercase()}", style = FpType.micro, color = c.text2, modifier = Modifier.weight(1f))
                            Text(
                                "${pad2(last.validReps)}/${pad2(slot.reps)}",
                                style = FpType.liveAngle, color = if (last.validReps >= slot.reps) c.accentText else c.partialText,
                            )
                            last.formScore?.let { Text(" · FORM $it", style = FpType.micro, color = c.text2) }
                        }
                    }
                }
                else -> Intro(ui.slots.size, plan)
            }
            Spacer(Modifier.height(12.dp))
        }
        Column(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            when (stage) {
                WorkoutStage.Intro -> PrimaryButton("Start workout", icon = FpIcons.Play) { vm.start() }
                is WorkoutStage.Rest -> {
                    PrimaryButton("Skip rest · start set", icon = FpIcons.Play) { vm.startNextSet() }
                    OutlineButton("End workout", Modifier.fillMaxWidth()) { vm.finish() }
                }
                WorkoutStage.Paused -> {
                    PrimaryButton("Resume · start set", icon = FpIcons.Play) { vm.startNextSet() }
                    OutlineButton("End workout", Modifier.fillMaxWidth()) { vm.finish() }
                }
                WorkoutStage.Done -> PrimaryButton("Done") { onExit() }
                else -> {}
            }
        }
    }
    if (stage == WorkoutStage.Done && run != null && run.results.isEmpty()) LaunchedEffect(Unit) { onExit() }
}

@Composable
private fun Intro(total: Int, plan: com.formpulse.engine.Plan) {
    val c = Fp.c
    val st = Plans.stats(plan)
    Text("GUIDED WORKOUT", style = FpType.section, color = c.text2)
    Text(plan.name, style = FpType.headline, color = c.text)
    Text("${st.sets} sets · ${st.reps} reps · about ${st.estMinutes} min", style = FpType.data, color = c.text2)
    Spacer(Modifier.height(14.dp))
    FpCard(Modifier.fillMaxWidth()) {
        for (s in plan.steps) {
            val t = Plans.typeOf(s.exercise) ?: continue
            Row(Modifier.fillMaxWidth().padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(meta(t).label.uppercase(), style = FpType.label, color = c.text)
                    Text(if (s.restSec > 0) "${s.restSec} S REST" else "NO REST", style = FpType.micro, color = c.text2)
                }
                Text("${s.sets}×${s.reps}", style = FpType.metric, color = c.text)
            }
        }
    }
    Spacer(Modifier.height(12.dp))
    Text(
        "Prop the phone where it sees your whole body for every movement. Each set starts by itself once you're in frame, and ends at the target.",
        style = FpType.data, color = c.text2,
    )
    if (total == 0) Text("This plan has no sets.", style = FpType.data, color = c.faultText)
}

@Composable
private fun Summary(slots: List<com.formpulse.engine.SetSlot>, run: com.formpulse.engine.WorkoutRun, onOpenSet: (Long) -> Unit) {
    val c = Fp.c
    val t = Plans.totals(run.results)
    val mins = ((run.finishedAt ?: System.currentTimeMillis()) - run.startedAt) / 1000
    Text("WORKOUT COMPLETE · ${fmtClock(mins)}", style = FpType.section, color = c.text2)
    Text(run.planName, style = FpType.headline, color = c.text)
    Spacer(Modifier.height(12.dp))
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        MiniStatCard("Sets", "${pad2(t.done)}/${pad2(slots.size)}", Modifier.weight(1f))
        MiniStatCard("Valid reps", pad2(t.valid), Modifier.weight(1f), sub = if (t.partial > 0) "${t.partial} partial" else null)
        MiniStatCard("Form", fmt0(t.avgScore), Modifier.weight(1f), valueColor = if (t.avgScore != null) c.accentText else c.muted)
    }
    SectionLabel("Sets")
    FpCard(Modifier.fillMaxWidth()) {
        for (slot in slots) {
            val r = run.results.firstOrNull { it.slot == slot.index }
            val setId = r?.setId?.toLongOrNull()
            Row(
                Modifier.fillMaxWidth().then(if (setId != null) Modifier.clickable { onOpenSet(setId) } else Modifier).padding(vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(meta(slot.exercise).label.uppercase(), style = FpType.label, color = c.text)
                    Text("SET ${slot.setInStep} OF ${slot.setsInStep} · TARGET ${pad2(slot.reps)}", style = FpType.micro, color = c.text2)
                }
                when {
                    r == null -> Badge("NOT DONE", fg = c.text2)
                    r.skipped -> Badge("SKIPPED", fg = c.text2)
                    else -> Badge("${pad2(r.validReps)} VALID", fg = if (r.validReps >= slot.reps) c.text else c.partialText)
                }
                Spacer(Modifier.width(10.dp))
                Text(r?.formScore?.toString() ?: "–", style = FpType.metric, color = if (r?.formScore == null) c.muted else c.text)
            }
        }
    }
}

@Composable
private fun PerSetOwner(key: Long, content: @Composable () -> Unit) {
    val app = LocalContext.current.applicationContext as Application
    val owner = remember(key) {
        object : ViewModelStoreOwner, HasDefaultViewModelProviderFactory {
            override val viewModelStore = ViewModelStore()
            override val defaultViewModelProviderFactory: ViewModelProvider.Factory = ViewModelProvider.AndroidViewModelFactory.getInstance(app)
        }
    }
    DisposableEffect(owner) { onDispose { owner.viewModelStore.clear() } }
    CompositionLocalProvider(LocalViewModelStoreOwner provides owner) { content() }
}
