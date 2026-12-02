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
import androidx.compose.material3.Icon
import androidx.compose.material3.Switch
import androidx.compose.material3.SwitchDefaults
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
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import com.formpulse.app.data.AppGraph
import com.formpulse.app.data.CameraView
import com.formpulse.app.ui.CardShape
import com.formpulse.app.ui.CircleIconButton
import com.formpulse.app.ui.Divider
import com.formpulse.app.ui.FpCard
import com.formpulse.app.ui.FpIcons
import com.formpulse.app.ui.SectionLabel
import com.formpulse.app.ui.SettingRow
import com.formpulse.app.ui.theme.DarkColors
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FpColors
import com.formpulse.app.ui.theme.FpType
import com.formpulse.app.ui.theme.LightColors
import com.formpulse.app.ui.theme.ThemeMode

@Composable
fun SettingsScreen(onBack: () -> Unit) {
    val c = Fp.c
    val s by AppGraph.settings.state.collectAsStateWithLifecycle()
    var confirm by remember { mutableStateOf(false) }

    Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState()).padding(horizontal = 16.dp)) {
        Spacer(Modifier.height(12.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            CircleIconButton(FpIcons.Back, onClick = onBack)
            Spacer(Modifier.width(14.dp))
            Text("Settings", style = FpType.display, color = c.text)
        }
        SectionLabel("Appearance")
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            for ((mode, label) in listOf(ThemeMode.DARK to "Dark", ThemeMode.LIGHT to "Light", ThemeMode.SYSTEM to "System")) {
                val on = s.theme == mode
                Column(
                    Modifier.weight(1f).clip(CardShape).background(if (on) c.sel else c.surface)
                        .border(1.dp, if (on) c.active else c.line, CardShape)
                        .clickable { AppGraph.settings.update { it.copy(theme = mode) } }.padding(8.dp),
                ) {
                    ThemePreview(mode)
                    Spacer(Modifier.height(8.dp))
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(label, style = FpType.label, color = c.text, modifier = Modifier.weight(1f))
                        Box(
                            Modifier.size(18.dp).clip(CircleShape).border(2.dp, if (on) c.active else c.muted, CircleShape),
                            contentAlignment = Alignment.Center,
                        ) { if (on) Box(Modifier.size(8.dp).clip(CircleShape).background(c.active)) }
                    }
                }
            }
        }
        Text(
            "Dark is easiest on the eyes in a gym. Camera screens stay dark in every theme so cues are easy to read over video.",
            style = FpType.small, color = c.muted, modifier = Modifier.padding(top = 8.dp),
        )
        SectionLabel("Workout")
        FpCard(Modifier.fillMaxWidth(), padding = PaddingValues(0.dp)) {
            SettingRow("Spoken cues", sub = "Rep counts and form tips out loud", chevron = false) {
                Switch(
                    s.spokenCues, { v -> AppGraph.settings.update { it.copy(spokenCues = v) } },
                    colors = SwitchDefaults.colors(checkedTrackColor = c.accent, checkedThumbColor = Color.White),
                )
            }
            Divider()
            SettingRow("Joint angles", if (s.use3d) "3D world" else "2D image", chevron = false,
                onClick = { AppGraph.settings.update { it.copy(use3d = !it.use3d) } })
            Divider()
            SettingRow("Default camera view", if (s.defaultView == CameraView.SIDE) "Side" else "Front", chevron = false,
                onClick = { AppGraph.settings.update { it.copy(defaultView = if (it.defaultView == CameraView.SIDE) CameraView.FRONT else CameraView.SIDE) } })
        }
        SectionLabel("Privacy")
        FpCard(Modifier.fillMaxWidth(), padding = PaddingValues(0.dp)) {
            Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                Icon(FpIcons.Lock, null, tint = c.muted, modifier = Modifier.size(16.dp))
                Spacer(Modifier.width(10.dp))
                Text("Video is processed on this phone only", style = FpType.body, color = c.text2)
            }
            Divider()
            Text(
                "Delete workout history", style = FpType.label, color = c.faultText,
                modifier = Modifier.fillMaxWidth().clickable { confirm = true }.padding(16.dp),
            )
        }
        Spacer(Modifier.height(24.dp))
    }
    if (confirm) {
        AlertDialog(
            onDismissRequest = { confirm = false },
            title = { Text("Delete all workout history?") },
            text = { Text("Every saved set on this phone, and in your account if you're signed in, will be removed. This can't be undone.") },
            confirmButton = { TextButton({ AppGraph.clearAll(); confirm = false }) { Text("Delete", color = c.faultText) } },
            dismissButton = { TextButton({ confirm = false }) { Text("Cancel") } },
        )
    }
}

@Composable
private fun ThemePreview(mode: ThemeMode) {
    Row(Modifier.fillMaxWidth().height(52.dp).clip(RoundedCornerShape(10.dp))) {
        when (mode) {
            ThemeMode.DARK -> Half(DarkColors, Modifier.weight(1f).fillMaxSize())
            ThemeMode.LIGHT -> Half(LightColors, Modifier.weight(1f).fillMaxSize())
            ThemeMode.SYSTEM -> {
                Half(LightColors, Modifier.weight(1f).fillMaxSize())
                Half(DarkColors, Modifier.weight(1f).fillMaxSize())
            }
        }
    }
}

@Composable
private fun Half(p: FpColors, modifier: Modifier) {
    Column(modifier.background(p.bg).padding(8.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(Modifier.width(18.dp).height(4.dp).clip(RoundedCornerShape(2.dp)).background(p.line))
            Box(Modifier.width(18.dp).height(4.dp).clip(RoundedCornerShape(2.dp)).background(p.line))
        }
        Spacer(Modifier.height(6.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Box(Modifier.width(12.dp).height(4.dp).clip(RoundedCornerShape(2.dp)).background(p.accent))
            Box(Modifier.width(12.dp).height(4.dp).clip(RoundedCornerShape(2.dp)).background(p.accent))
        }
    }
}
