package com.formpulse.app.ui

import androidx.compose.ui.graphics.vector.ImageVector
import com.formpulse.engine.ExerciseType
import com.formpulse.engine.Phase
import java.time.Instant
import java.time.LocalDate
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.format.TextStyle
import java.time.temporal.ChronoUnit
import java.util.Locale
import kotlin.math.roundToInt

data class ExerciseMeta(
    val type: ExerciseType,
    val label: String,
    val short: String,
    val joint: String,
    val angleName: String,
    val icon: ImageVector,
    /** "≤" for movements that go down into the rep, "≥" for the press. */
    val targetOp: String,
    val downCue: Pair<String, String>,
    val bottomCue: Pair<String, String>,
    val upCue: Pair<String, String>,
)

val EXERCISES = listOf(
    ExerciseMeta(ExerciseType.SQUAT, "Squat", "Squat", "Knee angle", "Knee angle", FpIcons.Squat, "≤",
        "Lower" to "Sit back, knees over toes", "Good depth" to "Drive up through your heels", "Stand tall" to "Squeeze your glutes at the top"),
    ExerciseMeta(ExerciseType.PUSHUP, "Push-up", "Push-up", "Elbow angle", "Elbow angle", FpIcons.PushUp, "≤",
        "Lower" to "Chest to the floor, body in one line", "Good depth" to "Push the floor away", "Lock out" to "Arms straight, core tight"),
    ExerciseMeta(ExerciseType.CURL, "Bicep curl", "Curl", "Elbow angle", "Elbow angle", FpIcons.Curl, "≤",
        "Curl" to "Elbow pinned to your side", "Squeeze" to "Lower it slowly", "Lower" to "All the way to a straight arm"),
    ExerciseMeta(ExerciseType.LUNGE, "Lunge", "Lunge", "Front knee", "Front knee", FpIcons.Lunge, "≤",
        "Lower" to "Drop your back knee straight down", "Good depth" to "Drive up through your front heel", "Stand tall" to "Torso upright"),
    ExerciseMeta(ExerciseType.PRESS, "Shoulder press", "Press", "Elbow lockout", "Elbow angle", FpIcons.Press, "≥",
        "Press" to "Drive the weights straight up", "Locked out" to "Lower with control", "Lower" to "Back to shoulder height"),
    ExerciseMeta(ExerciseType.ROM, "Range of motion", "ROM", "Stretch · no reps", "Joint angles", FpIcons.Gauge, "",
        "Stretch" to "Move slowly to your end range", "Hold" to "Breathe and hold", "Return" to "Come back with control"),
)

fun meta(type: ExerciseType) = EXERCISES.first { it.type == type }
fun meta(code: String) = meta(ExerciseType.fromCode(code))

fun phaseLabel(type: ExerciseType, phase: Phase): String = when (phase) {
    Phase.IDLE -> "Get ready"
    Phase.UP -> "Ready"
    Phase.DESCENDING -> when (type) { ExerciseType.PRESS -> "Pressing"; ExerciseType.CURL -> "Curling"; else -> "Lowering" }
    Phase.BOTTOM -> when (type) { ExerciseType.PRESS -> "Lockout"; ExerciseType.CURL -> "Top"; else -> "Bottom" }
    Phase.ASCENDING -> when (type) { ExerciseType.PRESS, ExerciseType.CURL -> "Lowering"; else -> "Rising" }
}

data class FaultInfo(val label: String, val tip: String, val depth: Boolean = false)

private val FAULTS = mapOf(
    "SHALLOW_DEPTH" to FaultInfo("Shallow depth", "go deeper", depth = true),
    "FORWARD_LEAN" to FaultInfo("Forward lean", "keep your chest up"),
    "KNEE_VALGUS" to FaultInfo("Knee cave", "push your knees out"),
    "HIP_SAG" to FaultInfo("Hip sag", "brace your core"),
    "HIP_PIKE" to FaultInfo("Hip pike", "lower your hips"),
    "INCOMPLETE_CONTRACTION" to FaultInfo("Incomplete curl", "curl all the way up", depth = true),
    "ELBOW_DRIFT" to FaultInfo("Elbow drift", "keep your elbows tucked"),
    "BODY_SWING" to FaultInfo("Body swing", "don't swing to lift"),
    "TORSO_LEAN" to FaultInfo("Torso lean", "stay upright"),
    "INCOMPLETE_LOCKOUT" to FaultInfo("Incomplete lockout", "lock out overhead", depth = true),
    "LUMBAR_HYPEREXTENSION" to FaultInfo("Leaning back", "don't arch your lower back"),
)

fun faultInfo(code: String) = FAULTS[code]
    ?: FaultInfo(code.lowercase().replace('_', ' ').replaceFirstChar { it.uppercase() }, "")

/** Codes that mean "the rep wasn't deep enough", i.e. a partial rep rather than a form fault. */
fun isDepthFault(code: String) = faultInfo(code).depth

fun fmt0(v: Double?, unit: String = "") = if (v == null || v.isNaN()) "–" else "${v.roundToInt()}$unit"
fun fmt1(v: Double?, unit: String = "") = if (v == null || v.isNaN()) "–" else String.format(Locale.US, "%.1f%s", v, unit)

fun fmtClock(seconds: Long): String = String.format(Locale.US, "%02d:%02d", seconds / 60, seconds % 60)

fun fmtDuration(seconds: Double): String {
    val s = seconds.roundToInt()
    return if (s >= 60) "${s / 60} min ${s % 60} s" else "$s s"
}

fun fmtTut(seconds: Double): String {
    val s = seconds.roundToInt()
    return when {
        s >= 3600 -> "${s / 3600}h ${(s % 3600) / 60}m"
        s >= 60 -> "${s / 60}m"
        else -> "${s}s"
    }
}

fun localDate(epochMs: Long): LocalDate = Instant.ofEpochMilli(epochMs).atZone(ZoneId.systemDefault()).toLocalDate()

/** "Today", "Yesterday", "Thursday", or "Nov 12". */
fun dayLabel(date: LocalDate, today: LocalDate = LocalDate.now()): String {
    val days = ChronoUnit.DAYS.between(date, today)
    return when {
        days == 0L -> "Today"
        days == 1L -> "Yesterday"
        days in 2..6 -> date.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.getDefault())
        else -> date.format(DateTimeFormatter.ofPattern("MMM d"))
    }
}

fun shortDay(date: LocalDate, today: LocalDate = LocalDate.now()): String {
    val days = ChronoUnit.DAYS.between(date, today)
    return when {
        days == 0L -> "Today"
        days == 1L -> "Yesterday"
        days in 2..6 -> date.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.getDefault())
        else -> date.format(DateTimeFormatter.ofPattern("MMM d"))
    }
}
