package com.formpulse.app.ui.screens

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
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
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.RadioButton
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.formpulse.app.data.AppGraph
import com.formpulse.app.data.streakDays
import com.formpulse.app.ui.CircleIconButton
import com.formpulse.app.ui.Divider
import com.formpulse.app.ui.FpCard
import com.formpulse.app.ui.FpIcons
import com.formpulse.app.ui.MiniStatCard
import com.formpulse.app.ui.SectionLabel
import com.formpulse.app.ui.SettingRow
import com.formpulse.app.ui.localDate
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FpType
import com.formpulse.app.ui.theme.ThemeMode
import java.time.format.DateTimeFormatter
import java.util.Locale

@Composable
fun ProfileScreen(onSettings: () -> Unit, onSignIn: () -> Unit) {
    val c = Fp.c
    val settings by AppGraph.settings.state.collectAsStateWithLifecycle()
    val sets by AppGraph.history.sets.collectAsStateWithLifecycle()
    var editName by remember { mutableStateOf(false) }
    var pickGoal by remember { mutableStateOf(false) }
    var pickLevel by remember { mutableStateOf(false) }
    val name = settings.name.ifBlank { "Athlete" }
    val initials = name.split(" ").filter { it.isNotBlank() }.take(2).joinToString("") { it.first().uppercase() }
    val streak = streakDays(sets)

    Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp)) {
        Spacer(Modifier.height(16.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Profile", style = FpType.display, color = c.text, modifier = Modifier.weight(1f))
            CircleIconButton(FpIcons.Sun) {
                AppGraph.settings.update {
                    it.copy(theme = when (it.theme) { ThemeMode.DARK -> ThemeMode.LIGHT; ThemeMode.LIGHT -> ThemeMode.SYSTEM; ThemeMode.SYSTEM -> ThemeMode.DARK })
                }
            }
        }
        Spacer(Modifier.height(16.dp))
        FpCard(Modifier.fillMaxWidth()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(
                    Modifier.size(60.dp).clip(CircleShape).background(c.sel).border(2.dp, c.accent, CircleShape),
                    contentAlignment = Alignment.Center,
                ) { Text(initials.ifEmpty { "A" }, color = c.accentText, fontWeight = FontWeight.Bold, fontSize = 20.sp) }
                Spacer(Modifier.width(14.dp))
                Column(Modifier.weight(1f)) {
                    Text(name, style = FpType.h2, color = c.text)
                    Text("Training on this phone", style = FpType.small, color = c.text2)
                    Text(
                        "Member since " + localDate(settings.memberSince).format(DateTimeFormatter.ofPattern("MMMM yyyy", Locale.getDefault())),
                        style = FpType.small, color = c.muted,
                    )
                }
                Text(
                    "Edit",
                    modifier = Modifier.clip(RoundedCornerShape(50)).background(c.surface2).clickable { editName = true }
                        .padding(horizontal = 14.dp, vertical = 8.dp),
                    color = c.text, fontWeight = FontWeight.SemiBold,
                )
            }
        }
        Spacer(Modifier.height(10.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            MiniStatCard("Total sets", "${sets.size}", Modifier.weight(1f))
            MiniStatCard("Valid reps", String.format(Locale.getDefault(), "%,d", sets.sumOf { it.summary.validReps }), Modifier.weight(1f))
            MiniStatCard("Streak", "$streak day${if (streak == 1) "" else "s"}", Modifier.weight(1f), valueColor = c.accentText)
        }
        SectionLabel("Account")
        FpCard(Modifier.fillMaxWidth(), padding = PaddingValues(0.dp)) {
            SettingRow("Account", "Not signed in", onClick = onSignIn)
            Divider()
            SettingRow("Sync across devices", "Off", onClick = onSignIn)
        }
        SectionLabel("Training")
        FpCard(Modifier.fillMaxWidth(), padding = PaddingValues(0.dp)) {
            SettingRow("Weekly goal", "${settings.weeklyGoal} sets", onClick = { pickGoal = true })
            Divider()
            SettingRow("Experience level", settings.experience, onClick = { pickLevel = true })
            Divider()
            SettingRow("App settings", "Theme, cues, camera", onClick = onSettings)
        }
        Spacer(Modifier.height(24.dp))
    }

    if (editName) {
        var text by remember { mutableStateOf(settings.name) }
        AlertDialog(
            onDismissRequest = { editName = false },
            title = { Text("Your name") },
            text = { OutlinedTextField(text, { text = it }, singleLine = true) },
            confirmButton = { TextButton({ AppGraph.settings.update { it.copy(name = text.trim()) }; editName = false }) { Text("Save") } },
            dismissButton = { TextButton({ editName = false }) { Text("Cancel") } },
        )
    }
    if (pickGoal) {
        ChoiceDialog("Weekly goal", listOf(5, 10, 15, 20, 25, 30).map { "$it sets" }, "${settings.weeklyGoal} sets", { pickGoal = false }) { v ->
            AppGraph.settings.update { it.copy(weeklyGoal = v.substringBefore(" ").toInt()) }
        }
    }
    if (pickLevel) {
        ChoiceDialog("Experience level", listOf("Beginner", "Intermediate", "Advanced"), settings.experience, { pickLevel = false }) { v ->
            AppGraph.settings.update { it.copy(experience = v) }
        }
    }
}

@Composable
fun ChoiceDialog(title: String, options: List<String>, selected: String, onDismiss: () -> Unit, onPick: (String) -> Unit) {
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text(title) },
        text = {
            Column {
                for (o in options) {
                    Row(
                        Modifier.fillMaxWidth().clickable { onPick(o); onDismiss() }.padding(vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        RadioButton(o == selected, { onPick(o); onDismiss() })
                        Text(o)
                    }
                }
            }
        },
        confirmButton = { TextButton(onDismiss) { Text("Close") } },
    )
}
