package com.formpulse.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp

/** Design tokens shared with the web and Expo apps (mobile/src/theme.js). */
@Immutable
data class FpColors(
    val dark: Boolean,
    val bg: Color, val surface: Color, val surface2: Color, val line: Color, val nav: Color,
    val text: Color, val text2: Color, val muted: Color,
    val accent: Color, val accentText: Color, val onAccent: Color, val sel: Color,
    val good: Color, val partial: Color, val partialText: Color, val fault: Color, val faultText: Color,
    val track: Color,
)

val DarkColors = FpColors(
    dark = true,
    bg = Color(0xFF0B0E13), surface = Color(0xFF151A22), surface2 = Color(0xFF1E2530),
    line = Color(0xFF2A3240), nav = Color(0xFF11151C),
    text = Color(0xFFF2F5F8), text2 = Color(0xFFC9D1DB), muted = Color(0xFF9AA6B5),
    accent = Color(0xFFC8F04A), accentText = Color(0xFFC8F04A), onAccent = Color(0xFF0B0E13), sel = Color(0xFF1B2210),
    good = Color(0xFFC8F04A), partial = Color(0xFFFFB547), partialText = Color(0xFFFFB547),
    fault = Color(0xFFFF7A66), faultText = Color(0xFFFF7A66), track = Color(0xFF222A35),
)

val LightColors = FpColors(
    dark = false,
    bg = Color(0xFFF4F5F1), surface = Color(0xFFFFFFFF), surface2 = Color(0xFFEEF0EA),
    line = Color(0xFFDCDFD6), nav = Color(0xFFFFFFFF),
    text = Color(0xFF12161C), text2 = Color(0xFF3F4854), muted = Color(0xFF566070),
    accent = Color(0xFFC8F04A), accentText = Color(0xFF3F6600), onAccent = Color(0xFF12161C), sel = Color(0xFFEEF8D2),
    good = Color(0xFF3F6600), partial = Color(0xFFE39A1E), partialText = Color(0xFF8F5A00),
    fault = Color(0xFFD9533F), faultText = Color(0xFFB8382A), track = Color(0xFFEBEDE6),
)

val LocalFp = staticCompositionLocalOf { DarkColors }

object Fp {
    val c: FpColors @Composable get() = LocalFp.current
}

object FpType {
    val display = TextStyle(fontSize = 30.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.02).em, lineHeight = 34.sp)
    val title = TextStyle(fontSize = 24.sp, fontWeight = FontWeight.Bold, letterSpacing = (-0.01).em)
    val h2 = TextStyle(fontSize = 19.sp, fontWeight = FontWeight.SemiBold)
    val body = TextStyle(fontSize = 15.sp, lineHeight = 21.sp)
    val label = TextStyle(fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
    val small = TextStyle(fontSize = 13.sp, lineHeight = 17.sp)
    val tiny = TextStyle(fontSize = 11.sp, fontWeight = FontWeight.SemiBold, letterSpacing = 0.08.em)
    val number = TextStyle(fontSize = 28.sp, fontWeight = FontWeight.SemiBold, letterSpacing = (-0.02).em)
}

enum class ThemeMode { DARK, LIGHT, SYSTEM }

@Composable
fun FormPulseTheme(mode: ThemeMode, forceDark: Boolean = false, content: @Composable () -> Unit) {
    val dark = forceDark || when (mode) {
        ThemeMode.DARK -> true
        ThemeMode.LIGHT -> false
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    val c = if (dark) DarkColors else LightColors
    val scheme = if (dark) {
        darkColorScheme(primary = c.accent, onPrimary = c.onAccent, background = c.bg, surface = c.surface,
            onSurface = c.text, onBackground = c.text, surfaceVariant = c.surface2, outline = c.line,
            error = c.fault, surfaceContainerHigh = c.surface2, surfaceContainer = c.surface)
    } else {
        lightColorScheme(primary = c.accentText, onPrimary = Color.White, background = c.bg, surface = c.surface,
            onSurface = c.text, onBackground = c.text, surfaceVariant = c.surface2, outline = c.line,
            error = c.fault, surfaceContainerHigh = c.surface, surfaceContainer = c.surface)
    }
    CompositionLocalProvider(LocalFp provides c) {
        MaterialTheme(colorScheme = scheme, content = content)
    }
}
