package com.formpulse.app.ui.screens

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.formpulse.app.data.AppGraph
import com.formpulse.app.ui.Badge
import com.formpulse.app.ui.CircleIconButton
import com.formpulse.app.ui.Chip
import com.formpulse.app.ui.EmptyNote
import com.formpulse.app.ui.FpCard
import com.formpulse.app.ui.FpIcons
import com.formpulse.app.ui.OutlineButton
import com.formpulse.app.ui.PrimaryButton
import com.formpulse.app.ui.SectionLabel
import com.formpulse.app.ui.fmt0
import com.formpulse.app.ui.meta
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FpType
import com.formpulse.engine.Plan
import com.formpulse.engine.PlanStep
import com.formpulse.engine.Plans
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.Locale

private fun stepName(s: PlanStep) = Plans.typeOf(s.exercise)?.let { meta(it).label } ?: s.exercise

/** Plans tab: ready-made and custom plans, and recent guided workouts. */
@Composable
fun PlansScreen(onStart: (String) -> Unit, onEdit: (String) -> Unit, onNew: () -> Unit) {
    val c = Fp.c
    val custom by AppGraph.plans.custom.collectAsStateWithLifecycle()
    val runs by AppGraph.plans.runs.collectAsStateWithLifecycle()
    val session by AppGraph.account.session.collectAsStateWithLifecycle()
    val plans = AppGraph.plans.visible(custom)
    val day = remember { DateTimeFormatter.ofPattern("EEE d MMM", Locale.getDefault()) }

    Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
        Spacer(Modifier.height(16.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("GUIDED SETS · REST TIMER · VOICE", style = FpType.section, color = c.text2)
                Text("Plans", style = FpType.headline, color = c.text)
            }
        }
        Spacer(Modifier.height(4.dp))
        Text(
            if (session == null) "Saved on this phone. Sign in to sync plans with the web app." else "Plans and workouts sync with your account.",
            style = FpType.data, color = c.text2,
        )
        Spacer(Modifier.height(14.dp))
        PrimaryButton("New plan", onClick = onNew)
        for (p in plans) {
            Spacer(Modifier.height(10.dp))
            val st = Plans.stats(p)
            FpCard(Modifier.fillMaxWidth()) {
                Row(verticalAlignment = Alignment.Top) {
                    Column(Modifier.weight(1f)) {
                        Text(if (p.builtIn) "FORMPULSE PLAN" else "YOUR PLAN", style = FpType.section, color = c.text2)
                        Text(p.name.uppercase(), style = FpType.selectorName, color = c.text, modifier = Modifier.padding(top = 2.dp))
                    }
                    Text("${st.sets} SETS · ~${st.estMinutes} MIN", style = FpType.micro, color = c.text2)
                }
                Spacer(Modifier.height(10.dp))
                for (s in p.steps) {
                    Row(Modifier.fillMaxWidth().padding(vertical = 3.dp)) {
                        Text(stepName(s), style = FpType.data, color = c.text, modifier = Modifier.weight(1f))
                        Text("${s.sets}×${s.reps} · ${s.restSec}s", style = FpType.liveAngle, color = c.text2)
                    }
                }
                Spacer(Modifier.height(12.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    PrimaryButton("Start", Modifier.weight(1f), icon = FpIcons.Play) { onStart(p.id) }
                    OutlineButton(if (p.builtIn) "Customize" else "Edit", Modifier.weight(1f)) { onEdit(p.id) }
                }
            }
        }
        SectionLabel("Recent workouts")
        if (runs.isEmpty()) {
            EmptyNote("No guided workouts yet. Pick a plan and press Start.")
        } else {
            FpCard(Modifier.fillMaxWidth()) {
                for ((i, r) in runs.take(8).withIndex()) {
                    if (i > 0) Box(Modifier.fillMaxWidth().padding(vertical = 8.dp).height(1.dp).background(c.line))
                    val t = Plans.totals(r.results)
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Column(Modifier.weight(1f)) {
                            Text(r.planName.uppercase(), style = FpType.label, color = c.text)
                            Text(
                                Instant.ofEpochMilli(r.startedAt).atZone(ZoneId.systemDefault()).format(day).uppercase() +
                                    " · ${t.done}/${r.totalSets} SETS" + if (session != null && !r.synced) " · NOT SYNCED" else "",
                                style = FpType.micro, color = c.text2,
                            )
                        }
                        Badge("${t.valid} VALID")
                        Spacer(Modifier.width(10.dp))
                        Text(fmt0(t.avgScore), style = FpType.metric, color = if (t.avgScore == null) c.muted else c.text)
                    }
                }
            }
        }
        Spacer(Modifier.height(20.dp))
    }
}

/** Create a plan, edit one of yours, or save an editable copy of a built-in plan. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun PlanEditorScreen(planId: String?, onBack: () -> Unit, onSaved: (String, Boolean) -> Unit) {
    val c = Fp.c
    val source = remember(planId) { planId?.let { AppGraph.plans.find(it) } }
    val isNew = source == null || source.builtIn
    var draft by remember(planId) {
        mutableStateOf(
            when {
                source == null -> Plan(newPlanId(), "My workout", listOf(PlanStep("squat", 3, 10, 60)))
                source.builtIn -> source.copy(id = newPlanId(), name = "${source.name} (mine)".take(Plans.MAX_NAME), builtIn = false)
                else -> source
            },
        )
    }
    BackHandler(onBack = onBack)
    val valid = draft.name.isNotBlank() && draft.steps.isNotEmpty()
    val st = Plans.stats(draft)

    fun setStep(i: Int, f: (PlanStep) -> PlanStep) {
        draft = draft.copy(steps = draft.steps.mapIndexed { j, s -> if (j == i) Plans.normalize(f(s)) else s })
    }

    fun save(start: Boolean) {
        if (!valid) return
        val plan = draft.copy(name = draft.name.trim().take(Plans.MAX_NAME), steps = draft.steps.map(Plans::normalize), updatedAt = System.currentTimeMillis(), synced = false)
        AppGraph.plans.upsert(plan)
        AppGraph.account.pushPlanInBackground(plan)
        onSaved(plan.id, start)
    }

    Column(Modifier.fillMaxSize().background(c.bg).statusBarsPadding().navigationBarsPadding().imePadding()) {
        Row(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
            CircleIconButton(FpIcons.Back, size = 40.dp, onClick = onBack)
            Spacer(Modifier.width(12.dp))
            Column(Modifier.weight(1f)) {
                Text(if (isNew) "NEW PLAN" else "EDIT PLAN", style = FpType.section, color = c.text2)
                Text("${st.sets} sets · ${st.reps} reps · ~${st.estMinutes} min", style = FpType.data, color = c.text)
            }
        }
        Column(Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
            Text("PLAN NAME", style = FpType.section, color = c.text2, modifier = Modifier.padding(bottom = 6.dp))
            OutlinedTextField(
                draft.name, { draft = draft.copy(name = it.take(Plans.MAX_NAME)) }, Modifier.fillMaxWidth(), singleLine = true,
                shape = RoundedCornerShape(8.dp),
                colors = OutlinedTextFieldDefaults.colors(
                    focusedContainerColor = c.surface, unfocusedContainerColor = c.surface,
                    focusedBorderColor = c.active, unfocusedBorderColor = c.line,
                    focusedTextColor = c.text, unfocusedTextColor = c.text, cursorColor = c.text,
                ),
            )
            SectionLabel("Exercises · in order")
            draft.steps.forEachIndexed { i, s ->
                FpCard(Modifier.fillMaxWidth()) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(String.format(Locale.US, "%02d", i + 1), style = FpType.liveAngle, color = c.text2, modifier = Modifier.weight(1f))
                        SmallIcon(FpIcons.ArrowUp, enabled = i > 0) {
                            draft = draft.copy(steps = draft.steps.toMutableList().also { l -> val t = l[i]; l[i] = l[i - 1]; l[i - 1] = t })
                        }
                        SmallIcon(FpIcons.ArrowDown, enabled = i < draft.steps.lastIndex) {
                            draft = draft.copy(steps = draft.steps.toMutableList().also { l -> val t = l[i]; l[i] = l[i + 1]; l[i + 1] = t })
                        }
                        SmallIcon(FpIcons.Trash, enabled = draft.steps.size > 1) {
                            draft = draft.copy(steps = draft.steps.filterIndexed { j, _ -> j != i })
                        }
                    }
                    Spacer(Modifier.height(8.dp))
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        for (t in Plans.PLAN_EXERCISES) {
                            Chip(meta(t).label, selected = s.exercise == Plans.webId(t)) { setStep(i) { it.copy(exercise = Plans.webId(t)) } }
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    Stepper("Sets", "${s.sets}", { setStep(i) { it.copy(sets = it.sets - 1) } }, { setStep(i) { it.copy(sets = it.sets + 1) } })
                    Stepper("Reps", "${s.reps}", { setStep(i) { it.copy(reps = it.reps - 1) } }, { setStep(i) { it.copy(reps = it.reps + 1) } })
                    Stepper(
                        "Rest", if (s.restSec == 0) "None" else "${s.restSec} s",
                        { setStep(i) { it.copy(restSec = Plans.REST_CHOICES.lastOrNull { r -> r < it.restSec } ?: 0) } },
                        { setStep(i) { it.copy(restSec = Plans.REST_CHOICES.firstOrNull { r -> r > it.restSec } ?: Plans.REST_CHOICES.last()) } },
                    )
                }
                Spacer(Modifier.height(8.dp))
            }
            if (draft.steps.size < Plans.MAX_STEPS) {
                OutlineButton("+ Add exercise", Modifier.fillMaxWidth()) {
                    val used = draft.steps.map { it.exercise }.toSet()
                    val next = Plans.PLAN_EXERCISES.map(Plans::webId).firstOrNull { it !in used } ?: "squat"
                    draft = draft.copy(steps = draft.steps + PlanStep(next, 3, 10, 60))
                }
            }
            if (!isNew) {
                Spacer(Modifier.height(8.dp))
                OutlineButton("Delete plan", Modifier.fillMaxWidth(), color = c.faultText) {
                    val gone = draft.copy(archived = true, updatedAt = System.currentTimeMillis(), synced = false)
                    AppGraph.plans.upsert(gone)
                    AppGraph.account.pushPlanInBackground(gone)
                    onBack()
                }
            }
            Spacer(Modifier.height(16.dp))
        }
        Column(Modifier.padding(horizontal = 16.dp, vertical = 10.dp)) {
            PrimaryButton("Save and start", icon = FpIcons.Play, enabled = valid) { save(true) }
            Spacer(Modifier.height(8.dp))
            OutlineButton("Save plan", Modifier.fillMaxWidth()) { save(false) }
        }
    }
}

private fun newPlanId() = System.currentTimeMillis().toString(36) + (1000..9999).random().toString(36)

@Composable
private fun SmallIcon(icon: androidx.compose.ui.graphics.vector.ImageVector, enabled: Boolean, onClick: () -> Unit) {
    val c = Fp.c
    Box(
        Modifier.padding(start = 6.dp).size(34.dp).clip(RoundedCornerShape(8.dp)).border(1.dp, c.line, RoundedCornerShape(8.dp))
            .clickable(enabled = enabled, onClick = onClick),
        contentAlignment = Alignment.Center,
    ) {
        androidx.compose.material3.Icon(icon, null, tint = if (enabled) c.text else c.muted.copy(alpha = 0.4f), modifier = Modifier.size(16.dp))
    }
}

@Composable
private fun Stepper(label: String, value: String, onMinus: () -> Unit, onPlus: () -> Unit) {
    val c = Fp.c
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(label.uppercase(), style = FpType.section, color = c.text2, modifier = Modifier.weight(1f))
        StepBtn("−", onMinus)
        Text(value, style = FpType.metric, color = c.text, modifier = Modifier.width(76.dp), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
        StepBtn("+", onPlus)
    }
}

@Composable
private fun StepBtn(text: String, onClick: () -> Unit) {
    val c = Fp.c
    Box(
        Modifier.size(40.dp).clip(RoundedCornerShape(8.dp)).background(c.surface2).border(1.dp, c.line, RoundedCornerShape(8.dp)).clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Text(text, style = FpType.metric, color = c.text) }
}
