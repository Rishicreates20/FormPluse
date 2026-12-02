package com.formpulse.app.ui.theme

import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Typography
import androidx.compose.material3.darkColorScheme
import androidx.compose.material3.lightColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.Immutable
import androidx.compose.runtime.staticCompositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.em
import androidx.compose.ui.unit.sp
import com.formpulse.app.R

/**
 * FormPulse design-system tokens (web/src/styles/fp-tokens.css, mobile/src/theme.js).
 * Obsidian is the default; the camera always stays dark. State colours are only for
 * valid / partial / fault. Surfaces separate by 1px hairlines, never shadows.
 *
 * Field names are kept from the first version of the app: [accent] is now state-valid
 * (good reps, charts), and the solid call-to-action colour is [cta].
 */
@Immutable
data class FpColors(
    val dark: Boolean,
    val bg: Color, val surface: Color, val surface2: Color, val line: Color, val nav: Color,
    val text: Color, val text2: Color, val muted: Color,
    val accent: Color, val accentText: Color, val onAccent: Color, val sel: Color,
    val good: Color, val partial: Color, val partialText: Color, val fault: Color, val faultText: Color,
    val track: Color,
    val cta: Color, val onCta: Color, val active: Color, val strong: Color, val sunken: Color,
    val validSoft: Color, val validBorder: Color, val warnSoft: Color, val warnBorder: Color,
    val faultSoft: Color, val faultBorder: Color,
    val bannerBg: Color, val bannerBorder: Color, val bannerCue: Color, val bannerDetail: Color,
)

private val Valid = Color(0xFF10B981)
private val Warn = Color(0xFFF59E0B)
private val Fault = Color(0xFFEF4444)

val DarkColors = FpColors(
    dark = true,
    bg = Color(0xFF090A0B), surface = Color(0xFF111316), surface2 = Color(0xFF16191D),
    line = Color(0x1AFFFFFF), nav = Color(0xFF090A0B),
    text = Color(0xFFF4F4F2), text2 = Color(0xFFA1A1AA), muted = Color(0xFF71717A),
    accent = Valid, accentText = Color(0xFF34D399), onAccent = Color(0xFF090A0B), sel = Color(0xFF16191D),
    good = Valid, partial = Warn, partialText = Color(0xFFFBBF24), fault = Fault, faultText = Color(0xFFF87171),
    track = Color(0x1AFFFFFF),
    cta = Color(0xFFF4F4F2), onCta = Color(0xFF090A0B), active = Color(0xFFF4F4F2), strong = Color(0x26FFFFFF),
    sunken = Color(0x0DFFFFFF),
    validSoft = Color(0x2610B981), validBorder = Color(0x5910B981), warnSoft = Color(0x26F59E0B), warnBorder = Color(0x59F59E0B),
    faultSoft = Color(0x26EF4444), faultBorder = Color(0x59EF4444),
    bannerBg = Color(0xE6450A0A), bannerBorder = Color(0x66EF4444), bannerCue = Color(0xFFFEE2E2), bannerDetail = Color(0xFFFCA5A5),
)

val LightColors = FpColors(
    dark = false,
    bg = Color(0xFFF4F4F2), surface = Color(0xFFFFFFFF), surface2 = Color(0xFFF8FAFC),
    line = Color(0xFFE2E8F0), nav = Color(0xFFF4F4F2),
    text = Color(0xFF0F172A), text2 = Color(0xFF475569), muted = Color(0xFF94A3B8),
    accent = Valid, accentText = Color(0xFF047857), onAccent = Color(0xFF090A0B), sel = Color(0xFFF8FAFC),
    good = Valid, partial = Warn, partialText = Color(0xFFB45309), fault = Fault, faultText = Color(0xFFB91C1C),
    track = Color(0xFFE2E8F0),
    cta = Color(0xFF0F172A), onCta = Color(0xFFFFFFFF), active = Color(0xFF0F172A), strong = Color(0xFFCBD5E1),
    sunken = Color(0xFFF1F5F9),
    validSoft = Color(0x2610B981), validBorder = Color(0x5910B981), warnSoft = Color(0x26F59E0B), warnBorder = Color(0x59F59E0B),
    faultSoft = Color(0x26EF4444), faultBorder = Color(0x59EF4444),
    bannerBg = Color(0xFFFEF2F2), bannerBorder = Color(0xFFFCA5A5), bannerCue = Color(0xFF7F1D1D), bannerDetail = Color(0xFFB91C1C),
)

val LocalFp = staticCompositionLocalOf { DarkColors }

object Fp {
    val c: FpColors @Composable get() = LocalFp.current
}

/**
 * Brand faces. Aeromove's demo cut only has letters (digits and punctuation are
 * stripped from the bundled file), so numbers in labels fall back to the system face,
 * like the web's unicode-range rule. Live numbers use JetBrains Mono.
 */
object FpFonts {
    val sans = FontFamily(Font(R.font.aeromove, FontWeight.Normal))
    val display = FontFamily(Font(R.font.rexa_bold, FontWeight.Normal))
    val accent = FontFamily(Font(R.font.gopron_italic, FontWeight.Normal, FontStyle.Italic))
    val mono = FontFamily(
        Font(R.font.jetbrains_mono_400, FontWeight.Normal),
        Font(R.font.jetbrains_mono_600, FontWeight.SemiBold),
        Font(R.font.jetbrains_mono_700, FontWeight.Bold),
    )
}

object FpType {
    private val sans = FpFonts.sans
    private val mono = FpFonts.mono

    // Design-system scale (px == dp)
    val repHero = TextStyle(fontFamily = mono, fontWeight = FontWeight.Bold, fontSize = 48.sp, lineHeight = 48.sp, letterSpacing = (-0.03).em)
    val score = TextStyle(fontFamily = mono, fontWeight = FontWeight.Bold, fontSize = 30.sp, lineHeight = 36.sp)
    val metric = TextStyle(fontFamily = mono, fontWeight = FontWeight.Bold, fontSize = 20.sp, lineHeight = 28.sp, letterSpacing = (-0.025).em)
    val liveAngle = TextStyle(fontFamily = mono, fontWeight = FontWeight.SemiBold, fontSize = 13.sp, lineHeight = 16.sp)
    val tick = TextStyle(fontFamily = mono, fontSize = 9.sp, lineHeight = 12.sp)
    val hero = TextStyle(fontFamily = FpFonts.display, fontSize = 34.sp, lineHeight = 36.sp)
    val headline = TextStyle(fontFamily = sans, fontSize = 24.sp, lineHeight = 29.sp)
    val section = TextStyle(fontFamily = sans, fontSize = 11.sp, lineHeight = 15.sp, letterSpacing = 0.1.em)
    val cta = TextStyle(fontFamily = sans, fontSize = 12.sp, lineHeight = 16.sp, letterSpacing = 0.1.em)
    val data = TextStyle(fontFamily = sans, fontSize = 12.sp, lineHeight = 16.sp)
    val micro = TextStyle(fontFamily = sans, fontSize = 11.sp, lineHeight = 16.sp)
    val microPill = TextStyle(fontFamily = sans, fontSize = 10.sp, lineHeight = 12.sp, letterSpacing = 0.08.em)
    val selectorName = TextStyle(fontFamily = sans, fontSize = 14.sp, lineHeight = 20.sp, letterSpacing = 0.025.em)
    val wordmark = TextStyle(fontFamily = FpFonts.accent, fontStyle = FontStyle.Italic, fontSize = 18.sp, lineHeight = 20.sp, letterSpacing = 0.04.em)

    // Names used across the screens, mapped onto the scale
    val display = TextStyle(fontFamily = sans, fontSize = 26.sp, lineHeight = 31.sp)
    val title = TextStyle(fontFamily = sans, fontSize = 20.sp, lineHeight = 25.sp)
    val h2 = TextStyle(fontFamily = sans, fontSize = 17.sp, lineHeight = 22.sp)
    val body = TextStyle(fontFamily = sans, fontSize = 14.sp, lineHeight = 20.sp)
    val label = TextStyle(fontFamily = sans, fontSize = 13.sp, lineHeight = 17.sp, letterSpacing = 0.05.em)
    val small = TextStyle(fontFamily = sans, fontSize = 12.sp, lineHeight = 16.sp)
    val tiny = section
    val number = TextStyle(fontFamily = mono, fontWeight = FontWeight.Bold, fontSize = 26.sp, letterSpacing = (-0.025).em)
}

enum class ThemeMode { DARK, LIGHT, SYSTEM }

private val FpTypography = Typography().let { t ->
    Typography(
        displayLarge = t.displayLarge.copy(fontFamily = FpFonts.sans),
        displayMedium = t.displayMedium.copy(fontFamily = FpFonts.sans),
        displaySmall = t.displaySmall.copy(fontFamily = FpFonts.sans),
        headlineLarge = t.headlineLarge.copy(fontFamily = FpFonts.sans),
        headlineMedium = t.headlineMedium.copy(fontFamily = FpFonts.sans),
        headlineSmall = t.headlineSmall.copy(fontFamily = FpFonts.sans, fontSize = 20.sp),
        titleLarge = t.titleLarge.copy(fontFamily = FpFonts.sans),
        titleMedium = t.titleMedium.copy(fontFamily = FpFonts.sans),
        titleSmall = t.titleSmall.copy(fontFamily = FpFonts.sans),
        bodyLarge = t.bodyLarge.copy(fontFamily = FpFonts.sans, fontSize = 14.sp, lineHeight = 20.sp, letterSpacing = 0.sp),
        bodyMedium = t.bodyMedium.copy(fontFamily = FpFonts.sans),
        bodySmall = t.bodySmall.copy(fontFamily = FpFonts.sans),
        labelLarge = t.labelLarge.copy(fontFamily = FpFonts.sans),
        labelMedium = t.labelMedium.copy(fontFamily = FpFonts.sans),
        labelSmall = t.labelSmall.copy(fontFamily = FpFonts.sans),
    )
}

@Composable
fun FormPulseTheme(mode: ThemeMode, forceDark: Boolean = false, content: @Composable () -> Unit) {
    val dark = forceDark || when (mode) {
        ThemeMode.DARK -> true
        ThemeMode.LIGHT -> false
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    val c = if (dark) DarkColors else LightColors
    val scheme = if (dark) {
        darkColorScheme(primary = c.cta, onPrimary = c.onCta, background = c.bg, surface = c.surface,
            onSurface = c.text, onBackground = c.text, surfaceVariant = c.surface2, outline = c.line,
            onSurfaceVariant = c.text2, error = c.fault, surfaceContainerHigh = c.surface, surfaceContainer = c.surface,
            secondary = c.accent)
    } else {
        lightColorScheme(primary = c.cta, onPrimary = c.onCta, background = c.bg, surface = c.surface,
            onSurface = c.text, onBackground = c.text, surfaceVariant = c.surface2, outline = c.line,
            onSurfaceVariant = c.text2, error = c.fault, surfaceContainerHigh = c.surface, surfaceContainer = c.surface,
            secondary = c.accent)
    }
    CompositionLocalProvider(LocalFp provides c) {
        MaterialTheme(colorScheme = scheme, typography = FpTypography, content = content)
    }
}
