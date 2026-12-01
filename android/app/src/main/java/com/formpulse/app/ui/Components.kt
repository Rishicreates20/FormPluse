package com.formpulse.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.formpulse.app.pose.PoseFrame
import com.formpulse.app.ui.theme.Fp
import com.formpulse.app.ui.theme.FpType
import com.formpulse.engine.Landmarks
import kotlin.math.max
import kotlin.math.min

val CardShape = RoundedCornerShape(18.dp)

@Composable
fun FpCard(
    modifier: Modifier = Modifier,
    selected: Boolean = false,
    onClick: (() -> Unit)? = null,
    padding: PaddingValues = PaddingValues(16.dp),
    content: @Composable ColumnScope.() -> Unit,
) {
    val c = Fp.c
    var m = modifier
        .clip(CardShape)
        .background(if (selected) c.sel else c.surface)
        .border(if (selected) 2.dp else 1.dp, if (selected) c.accent else c.line, CardShape)
    if (onClick != null) m = m.clickable(onClick = onClick)
    Column(m.padding(padding), content = content)
}

@Composable
fun PrimaryButton(
    text: String,
    modifier: Modifier = Modifier,
    icon: ImageVector? = null,
    enabled: Boolean = true,
    onClick: () -> Unit,
) {
    val c = Fp.c
    Row(
        modifier
            .fillMaxWidth()
            .height(56.dp)
            .clip(RoundedCornerShape(28.dp))
            .background(if (enabled) c.accent else c.surface2)
            .clickable(enabled = enabled, onClick = onClick),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        val fg = if (enabled) Color(0xFF0B0E13) else c.muted
        if (icon != null) {
            Icon(icon, null, tint = fg, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(10.dp))
        }
        Text(text, color = fg, fontSize = 17.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
fun OutlineButton(
    text: String,
    modifier: Modifier = Modifier,
    color: Color = Fp.c.text,
    icon: ImageVector? = null,
    onClick: () -> Unit,
) {
    val c = Fp.c
    Row(
        modifier
            .height(56.dp)
            .clip(RoundedCornerShape(28.dp))
            .border(1.dp, c.line, RoundedCornerShape(28.dp))
            .clickable(onClick = onClick)
            .padding(horizontal = 20.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon, null, tint = color, modifier = Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(text, color = color, fontSize = 16.sp, fontWeight = FontWeight.SemiBold)
    }
}

@Composable
fun CircleIconButton(icon: ImageVector, modifier: Modifier = Modifier, size: Dp = 44.dp, bg: Color = Fp.c.surface, tint: Color = Fp.c.text, onClick: () -> Unit) {
    Box(
        modifier
            .size(size)
            .clip(CircleShape)
            .background(bg)
            .border(1.dp, Fp.c.line, CircleShape)
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp)) }
}

@Composable
fun Logo(modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        Box(
            Modifier.size(32.dp).clip(RoundedCornerShape(8.dp)).background(Fp.c.accent),
            contentAlignment = Alignment.Center,
        ) { Icon(FpIcons.Pulse, null, tint = Color(0xFF0B0E13), modifier = Modifier.size(20.dp)) }
        Spacer(Modifier.width(10.dp))
        Text("FormPulse", style = FpType.h2, color = Fp.c.text, fontWeight = FontWeight.Bold)
    }
}

@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(text.uppercase(), style = FpType.tiny, color = Fp.c.muted, modifier = modifier.padding(top = 18.dp, bottom = 8.dp))
}

@Composable
fun Chip(text: String, selected: Boolean = false, color: Color? = null, onClick: (() -> Unit)? = null) {
    val c = Fp.c
    var m = Modifier
        .clip(RoundedCornerShape(50))
        .background(if (selected) c.accent else c.surface)
        .border(1.dp, if (selected) c.accent else c.line, RoundedCornerShape(50))
    if (onClick != null) m = m.clickable(onClick = onClick)
    Text(
        text,
        modifier = m.padding(horizontal = 14.dp, vertical = 8.dp),
        color = color ?: if (selected) Color(0xFF0B0E13) else c.text2,
        fontSize = 14.sp,
        fontWeight = FontWeight.Medium,
    )
}

/** Small status tag used on the live screen ("Torso OK", "Tempo 2.6 s"). */
@Composable
fun Tag(text: String, fg: Color, bg: Color) {
    Text(
        text,
        modifier = Modifier.clip(RoundedCornerShape(8.dp)).background(bg).padding(horizontal = 8.dp, vertical = 4.dp),
        color = fg, fontSize = 13.sp, fontWeight = FontWeight.Medium,
    )
}

@Composable
fun <T> Segmented(options: List<Pair<T, String>>, selected: T, onSelect: (T) -> Unit) {
    val c = Fp.c
    Row(Modifier.clip(RoundedCornerShape(50)).background(c.bg).padding(3.dp)) {
        for ((v, label) in options) {
            val on = v == selected
            Text(
                label,
                modifier = Modifier
                    .clip(RoundedCornerShape(50))
                    .background(if (on) c.accent else Color.Transparent)
                    .clickable { onSelect(v) }
                    .padding(horizontal = 14.dp, vertical = 6.dp),
                color = if (on) Color(0xFF0B0E13) else c.text2,
                fontSize = 14.sp, fontWeight = FontWeight.Medium,
            )
        }
    }
}

@Composable
fun StatCell(value: String, label: String, modifier: Modifier = Modifier, valueColor: Color = Fp.c.text) {
    Column(modifier) {
        Text(value, style = FpType.number, color = valueColor)
        Text(label, style = FpType.small, color = Fp.c.muted)
    }
}

@Composable
fun MiniStatCard(label: String, value: String, modifier: Modifier = Modifier, sub: String? = null, valueColor: Color = Fp.c.text) {
    FpCard(modifier, padding = PaddingValues(horizontal = 14.dp, vertical = 12.dp)) {
        Text(label, style = FpType.small, color = Fp.c.muted)
        Spacer(Modifier.height(4.dp))
        Text(value, style = FpType.number.copy(fontSize = 24.sp), color = valueColor)
        if (sub != null) Text(sub, style = FpType.small, color = Fp.c.muted)
    }
}

fun scoreColor(score: Double?, good: Color, partial: Color, fault: Color): Color = when {
    score == null -> partial
    score >= 80 -> good
    score >= 60 -> partial
    else -> fault
}

@Composable
fun ScoreBadge(score: Double?, size: Dp = 44.dp) {
    val c = Fp.c
    val col = scoreColor(score, c.accentText, c.partialText, c.faultText)
    Box(
        Modifier.size(size).clip(RoundedCornerShape(12.dp)).background(col.copy(alpha = 0.16f)),
        contentAlignment = Alignment.Center,
    ) { Text(fmt0(score), color = col, fontWeight = FontWeight.Bold, fontSize = 17.sp) }
}

@Composable
fun ScoreRing(score: Double?, modifier: Modifier = Modifier, diameter: Dp = 116.dp) {
    val c = Fp.c
    val col = scoreColor(score, c.accent, c.partial, c.fault)
    Box(modifier.size(diameter), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val sw = 11.dp.toPx()
            val inset = sw / 2
            val sz = Size(size.width - sw, size.height - sw)
            drawArc(c.track, 0f, 360f, false, Offset(inset, inset), sz, style = Stroke(sw))
            drawArc(col, -90f, 360f * ((score ?: 0.0) / 100.0).toFloat(), false, Offset(inset, inset), sz, style = Stroke(sw, cap = StrokeCap.Round))
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(fmt0(score), fontSize = 34.sp, fontWeight = FontWeight.Bold, color = c.text)
            Text("form score", style = FpType.small, color = c.muted)
        }
    }
}

/** Simple line chart; null values are skipped. */
@Composable
fun LineChart(values: List<Double?>, modifier: Modifier = Modifier, min: Double = 0.0, max: Double = 100.0) {
    val c = Fp.c
    Canvas(modifier) {
        val w = size.width
        val h = size.height
        for (g in 0..2) {
            val y = h * g / 2f
            drawLine(c.line, Offset(0f, y), Offset(w, y), strokeWidth = 1f)
        }
        val pts = values.mapIndexedNotNull { i, v ->
            v?.let { Offset(if (values.size <= 1) w else w * i / (values.size - 1f), (h - (h * ((it - min) / (max - min))).toFloat()).coerceIn(0f, h)) }
        }
        if (pts.isEmpty()) return@Canvas
        val path = Path().apply { moveTo(pts[0].x, pts[0].y); pts.drop(1).forEach { lineTo(it.x, it.y) } }
        drawPath(path, c.accent, style = Stroke(2.5.dp.toPx(), cap = StrokeCap.Round))
        drawCircle(c.accent, 4.dp.toPx(), pts.last())
    }
}

@Composable
fun EmptyNote(text: String, modifier: Modifier = Modifier) {
    Text(text, style = FpType.body, color = Fp.c.muted, textAlign = TextAlign.Center, modifier = modifier.fillMaxWidth().padding(24.dp))
}

@Composable
fun SettingRow(title: String, value: String? = null, valueColor: Color = Fp.c.muted, sub: String? = null, chevron: Boolean = true, onClick: (() -> Unit)? = null, trailing: (@Composable RowScope.() -> Unit)? = null) {
    val c = Fp.c
    var m = Modifier.fillMaxWidth()
    if (onClick != null) m = m.clickable(onClick = onClick)
    Row(m.padding(horizontal = 16.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, style = FpType.body, color = c.text, fontWeight = FontWeight.Medium)
            if (sub != null) Text(sub, style = FpType.small, color = c.muted)
        }
        if (value != null) Text(value, style = FpType.small, color = valueColor)
        trailing?.invoke(this)
        if (chevron) {
            Spacer(Modifier.width(6.dp))
            Icon(FpIcons.Chevron, null, tint = c.muted, modifier = Modifier.size(16.dp))
        }
    }
}

@Composable
fun Divider() {
    Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp).height(1.dp).background(Fp.c.line))
}

enum class Tab(val label: String, val icon: ImageVector) {
    TRAIN("Train", FpIcons.Pulse), HISTORY("History", FpIcons.Calendar), PROGRESS("Progress", FpIcons.Chart), PROFILE("Profile", FpIcons.User)
}

@Composable
fun BottomNav(selected: Tab, onSelect: (Tab) -> Unit) {
    val c = Fp.c
    Column(Modifier.fillMaxWidth().background(c.nav)) {
        Box(Modifier.fillMaxWidth().height(1.dp).background(c.line))
        Row(Modifier.fillMaxWidth().navigationBarsPadding().padding(vertical = 8.dp)) {
            for (t in Tab.entries) {
                val on = t == selected
                Column(
                    Modifier.weight(1f).clickable { onSelect(t) }.padding(vertical = 4.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Icon(t.icon, t.label, tint = if (on) c.accentText else c.muted, modifier = Modifier.size(22.dp))
                    Spacer(Modifier.height(3.dp))
                    Text(t.label, fontSize = 12.sp, color = if (on) c.accentText else c.muted, fontWeight = if (on) FontWeight.SemiBold else FontWeight.Normal)
                }
            }
        }
    }
}

/** Faint square grid, the backdrop of the camera screens. */
@Composable
fun GridBackground(modifier: Modifier = Modifier, color: Color = Color(0x14FFFFFF)) {
    Canvas(modifier) {
        val step = 32.dp.toPx()
        var x = 0f
        while (x < size.width) { drawLine(color, Offset(x, 0f), Offset(x, size.height)); x += step }
        var y = 0f
        while (y < size.height) { drawLine(color, Offset(0f, y), Offset(size.width, y)); y += step }
    }
}

/**
 * Skeleton over a FIT_CENTER camera preview (whole frame visible). [highlight] is a landmark index drawn
 * with a larger ring (the joint whose angle is being measured).
 */
@Composable
fun SkeletonOverlay(frame: PoseFrame?, color: Color, modifier: Modifier = Modifier, highlight: Int? = null) {
    val bg = Color(0xFF0B0E13)
    Canvas(modifier) {
        val f = frame ?: return@Canvas
        val norm = f.norm ?: return@Canvas
        val vis = f.visibility ?: return@Canvas
        val iw = f.imageWidth.toFloat()
        val ih = f.imageHeight.toFloat()
        val scale = min(size.width / iw, size.height / ih)
        val dx = (size.width - iw * scale) / 2
        val dy = (size.height - ih * scale) / 2
        fun pt(i: Int) = Offset(dx + norm[2 * i] * iw * scale, dy + norm[2 * i + 1] * ih * scale)
        fun ok(i: Int) = vis[i] >= 0.5f
        val sw = 5.dp.toPx()
        for ((a, b) in Landmarks.SKELETON) {
            if (ok(a) && ok(b)) drawLine(color, pt(a), pt(b), strokeWidth = sw, cap = StrokeCap.Round)
        }
        // Neck + head. Head size comes from the ears when visible (shoulder width
        // overestimates it when the user is close to the camera).
        if (ok(11) && ok(12) && ok(0)) {
            val l = pt(11); val r = pt(12)
            val mid = Offset((l.x + r.x) / 2, (l.y + r.y) / 2)
            val nose = pt(0)
            val earR = if (ok(7) && ok(8)) (pt(7) - pt(8)).getDistance() * 0.62f else (l - r).getDistance() * 0.28f
            val radius = max(earR, 12.dp.toPx())
            val neckTop = Offset(nose.x, nose.y + radius)
            if (neckTop.y < mid.y) drawLine(color, mid, neckTop, strokeWidth = sw, cap = StrokeCap.Round)
            drawCircle(color, radius, nose, style = Stroke(sw))
        }
        for (i in Landmarks.BODY_JOINTS) {
            if (!ok(i)) continue
            val p = pt(i)
            val r = if (i == highlight) 11.dp.toPx() else 7.dp.toPx()
            drawCircle(bg, r, p)
            drawCircle(color, r, p, style = Stroke(3.dp.toPx()))
        }
    }
}

/** Dashed vertical guides for framing on the setup screen. */
@Composable
fun FrameGuides(color: Color, dashed: Boolean, modifier: Modifier = Modifier) {
    Canvas(modifier) {
        val effect = if (dashed) PathEffect.dashPathEffect(floatArrayOf(14f, 12f)) else null
        for (fx in listOf(0.2f, 0.8f)) {
            drawLine(color, Offset(size.width * fx, 0f), Offset(size.width * fx, size.height), strokeWidth = 3.dp.toPx(), pathEffect = effect)
        }
    }
}

/** Vertical bars (e.g. rep-by-rep depth, sets per day). */
@Composable
fun Bars(values: List<Float>, colors: List<Color>, modifier: Modifier = Modifier, emptyColor: Color = Fp.c.line, gap: Dp = 6.dp, radius: Dp = 3.dp) {
    Canvas(modifier) {
        if (values.isEmpty()) return@Canvas
        val g = gap.toPx()
        val bw = (size.width - g * (values.size - 1)) / values.size
        values.forEachIndexed { i, v ->
            val x = i * (bw + g)
            if (v <= 0f) {
                drawRoundRect(emptyColor, Offset(x, size.height - 3.dp.toPx()), Size(bw, 3.dp.toPx()), CornerRadius(2f))
            } else {
                val h = size.height * min(1f, v)
                drawRoundRect(colors[i], Offset(x, size.height - h), Size(bw, h), CornerRadius(radius.toPx()))
            }
        }
    }
}

@Composable
fun Dot(color: Color, size: Dp = 8.dp) {
    Box(Modifier.size(size).clip(CircleShape).background(color))
}

@Composable
fun IconTile(icon: ImageVector, tint: Color, bg: Color, size: Dp = 40.dp) {
    Box(Modifier.size(size).clip(RoundedCornerShape(12.dp)).background(bg), contentAlignment = Alignment.Center) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
    }
}

@Composable
fun BorderedBox(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Box(modifier.border(BorderStroke(1.dp, Fp.c.line), CardShape)) { content() }
}
