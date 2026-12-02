package com.formpulse.app.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.addPathNodes
import androidx.compose.ui.unit.dp

/** Line icons (24 px grid, 1.75 px stroke) drawn for FormPulse. Tinted by Icon(). */
object FpIcons {
    private fun line(name: String, vararg paths: String, filled: List<String> = emptyList()): ImageVector {
        val b = ImageVector.Builder(name, 24.dp, 24.dp, 24f, 24f)
        for (d in paths) {
            b.addPath(
                pathData = addPathNodes(d),
                stroke = SolidColor(Color.Black),
                strokeLineWidth = 1.75f,
                strokeLineCap = StrokeCap.Round,
                strokeLineJoin = StrokeJoin.Round,
            )
        }
        for (d in filled) b.addPath(pathData = addPathNodes(d), fill = SolidColor(Color.Black))
        return b.build()
    }

    private const val CIRCLE_10 = "M12 22a10 10 0 1 0 0-20a10 10 0 1 0 0 20z"

    val Pulse = line("pulse", "M3 12h4l3-7 4 14 3-7h4")
    val Settings = line(
        "settings",
        "M12 15a3 3 0 1 0 0-6a3 3 0 1 0 0 6z",
        "M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z",
    )
    val Calendar = line("calendar", "M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2z", "M16 2v4", "M8 2v4", "M3 10h18")
    val Chart = line("chart", "M4 20h16", "M7 17V10", "M12 17V5", "M17 17v-4")
    val User = line("user", "M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2", "M12 11a4 4 0 1 0 0-8a4 4 0 1 0 0 8z")
    val Camera = line(
        "camera",
        "M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3z",
        "M12 16a3 3 0 1 0 0-6a3 3 0 1 0 0 6z",
    )
    val Flip = line("flip", "M3 12a9 9 0 0 1 15-6.7L21 8", "M21 3v5h-5", "M21 12a9 9 0 0 1-15 6.7L3 16", "M3 21v-5h5")
    val Volume = line("volume", "M11 5 6 9H2v6h4l5 4z", "M15.5 8.5a5 5 0 0 1 0 7", "M19 5a10 10 0 0 1 0 14")
    val VolumeOff = line("volumeOff", "M11 5 6 9H2v6h4l5 4z", "M22 9l-6 6", "M16 9l6 6")
    val Close = line("close", "M18 6 6 18", "M6 6l12 12")
    val Back = line("back", "M15 18l-6-6 6-6")
    val Chevron = line("chevron", "M9 18l6-6-6-6")
    val ChevronDown = line("chevronDown", "M6 9l6 6 6-6")
    val Check = line("check", "M20 6 9 17l-5-5")
    val ArrowDown = line("arrowDown", "M12 5v14", "M19 12l-7 7-7-7")
    val ArrowUp = line("arrowUp", "M12 19V5", "M5 12l7-7 7 7")
    val Alert = line("alert", CIRCLE_10, "M12 8v4", "M12 16h.01")
    val Lock = line("lock", "M5 11h14a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z", "M7 11V7a5 5 0 0 1 10 0v4")
    val Clock = line("clock", CIRCLE_10, "M12 6v6l4 2")
    val Lines = line("lines", "M4 6h16", "M4 12h12", "M4 18h8")
    val Sun = line(
        "sun", "M12 16a4 4 0 1 0 0-8a4 4 0 1 0 0 8z",
        "M12 2v2", "M12 20v2", "M4.9 4.9l1.4 1.4", "M17.7 17.7l1.4 1.4", "M2 12h2", "M20 12h2", "M6.3 17.7l-1.4 1.4", "M19.1 4.9l-1.4 1.4",
    )
    val Upload = line("upload", "M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4", "M17 8l-5-5-5 5", "M12 3v12")
    val Video = line("video", "M23 7l-7 5 7 5z", "M3 5h11a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z")
    val Play = line("play", filled = listOf("M7 4.5v15l12.5-7.5z"))
    val Stop = line("stop", filled = listOf("M7 6h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1z"))
    val Trash = line("trash", "M3 6h18", "M8 6V4h8v2", "M19 6l-1 14H6L5 6")

    // Exercise glyphs
    val Squat = line("squat", "M12 6.5a1.75 1.75 0 1 0 0-3.5a1.75 1.75 0 1 0 0 3.5z", "M12 8v5", "M8 10h8", "M12 13l-3 3v5", "M12 13l3 3v5")
    val PushUp = line("pushup", "M5 11.5a1.5 1.5 0 1 0 0-3a1.5 1.5 0 1 0 0 3z", "M7 10.5l14 2", "M10 11v5", "M3 17h18")
    val Curl = line("curl", "M8 3v10a3 3 0 0 0 3 3h6", "M15 13v6", "M19 13v6")
    val Lunge = line("lunge", "M12 5.5a1.75 1.75 0 1 0 0-3.5a1.75 1.75 0 1 0 0 3.5z", "M12 7v6", "M12 13l-4 3v5", "M12 13l5 2v6", "M9 10h6")
    val Press = line("press", "M4 4h16", "M7 4v4l3 3h4l3-3V4", "M12 11v5", "M12 16l-3 5", "M12 16l3 5", "M12 9.5v0")
    val Gauge = line("gauge", "M12 14l4-4", "M3.3 19a10 10 0 1 1 17.4 0")
}
