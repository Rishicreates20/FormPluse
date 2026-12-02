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
import androidx.compose.ui.draw.alpha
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

val CardShape = RoundedCornerShape(8.dp)
val PillShape = RoundedCornerShape(50)

@Composable
fun FpCard(
    modifier: Modifier = Modifier,
    selected: Boolean = false,
    onClick: (() -> Unit)? = null,
    padding: PaddingValues = PaddingValues(14.dp),
    content: @Composable ColumnScope.() -> Unit,
) {
    val c = Fp.c
    var m = modifier
        .clip(CardShape)
        .background(if (selected) c.sel else c.surface)
        .border(1.dp, if (selected) c.active else c.line, CardShape)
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
            .height(48.dp)
            .alpha(if (enabled) 1f else 0.4f)
            .clip(CardShape)
            .background(c.cta)
            .clickable(enabled = enabled, onClick = onClick)
            .padding(horizontal = 20.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon, null, tint = c.onCta, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(text.uppercase(), color = c.onCta, style = FpType.cta, maxLines = 1)
    }
}

/** Secondary ActionButton: surface fill, strong hairline. */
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
            .height(48.dp)
            .clip(CardShape)
            .background(c.surface)
            .border(1.dp, if (color == c.faultText) c.faultBorder else c.strong, CardShape)
            .clickable(onClick = onClick)
            .padding(horizontal = 20.dp),
        horizontalArrangement = Arrangement.Center,
        verticalAlignment = Alignment.CenterVertically,
    ) {
        if (icon != null) {
            Icon(icon, null, tint = color, modifier = Modifier.size(16.dp))
            Spacer(Modifier.width(8.dp))
        }
        Text(text.uppercase(), color = color, style = FpType.cta, maxLines = 1)
    }
}

@Composable
fun CircleIconButton(icon: ImageVector, modifier: Modifier = Modifier, size: Dp = 44.dp, bg: Color = Fp.c.surface, tint: Color = Fp.c.text, onClick: () -> Unit) {
    Box(
        modifier
            .size(size)
            .clip(RoundedCornerShape(8.dp))
            .background(bg)
            .border(1.dp, Fp.c.line, RoundedCornerShape(8.dp))
            .clickable(onClick = onClick),
        contentAlignment = Alignment.Center,
    ) { Icon(icon, null, tint = tint, modifier = Modifier.size(18.dp)) }
}

/** The logo mark: slate tile, white L-lever, green joint. Fixed colours in every theme. */
@Composable
fun BrandMark(size: Dp = 24.dp) {
    Canvas(Modifier.size(size)) {
        val u = this.size.width / 24f
        drawRoundRect(Color(0xFF111316), cornerRadius = CornerRadius(6 * u))
        drawRoundRect(Color(0x24FFFFFF), topLeft = Offset(0.5f * u, 0.5f * u), size = Size(23 * u, 23 * u), cornerRadius = CornerRadius(5.5f * u), style = Stroke(u))
        val path = Path().apply { moveTo(7 * u, 6 * u); lineTo(7 * u, 16 * u); lineTo(17 * u, 16 * u) }
        drawPath(path, Color(0xFFF4F4F2), style = Stroke(2 * u, cap = StrokeCap.Round, join = androidx.compose.ui.graphics.StrokeJoin.Round))
        drawCircle(Color(0xFF10B981), 2.5f * u, Offset(7 * u, 16 * u))
    }
}

@Composable
fun Logo(modifier: Modifier = Modifier) {
    Row(modifier, verticalAlignment = Alignment.CenterVertically) {
        BrandMark()
        Spacer(Modifier.width(10.dp))
        Text("FORMPULSE", style = FpType.wordmark, color = Fp.c.text)
    }
}

/** StatusPill: sunken capsule, status dot, uppercase micro label. */
@Composable
fun StatusPill(label: String, value: String? = null, dot: Color = Fp.c.good, modifier: Modifier = Modifier) {
    val c = Fp.c
    Row(
        modifier.height(24.dp).clip(PillShape).background(c.sunken).border(1.dp, c.line, PillShape).padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Box(Modifier.size(6.dp).clip(CircleShape).background(dot))
        Spacer(Modifier.width(6.dp))
        Text(label.uppercase(), style = FpType.microPill, color = c.text2, maxLines = 1)
        if (value != null) Text(" · " + value.uppercase(), style = FpType.microPill, color = c.text, maxLines = 1)
    }
}

/** Small bordered badge (target, SIDE/FRONT, rep numbers). */
@Composable
fun Badge(text: String, fg: Color = Fp.c.text, bg: Color = Fp.c.sunken, border: Color = Fp.c.line) {
    Text(
        text,
        modifier = Modifier.clip(RoundedCornerShape(4.dp)).background(bg).border(1.dp, border, RoundedCornerShape(4.dp))
            .padding(horizontal = 8.dp, vertical = 2.dp),
        color = fg, style = FpType.micro, maxLines = 1,
    )
}

/** FaultBanner-style note (errors) or a valid-soft note (confirmations). */
@Composable
fun Banner(text: String, fault: Boolean = true, modifier: Modifier = Modifier) {
    val c = Fp.c
    val bg = if (fault) c.bannerBg else c.validSoft
    val border = if (fault) c.bannerBorder else c.validBorder
    val fg = if (fault) c.bannerCue else c.accentText
    Row(
        modifier.fillMaxWidth().clip(CardShape).background(bg).border(1.dp, border, CardShape).padding(horizontal = 14.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(if (fault) FpIcons.Alert else FpIcons.Check, null, tint = fg, modifier = Modifier.size(16.dp))
        Spacer(Modifier.width(10.dp))
        Text(text, style = FpType.data, color = fg)
    }
}

@Composable
fun SectionLabel(text: String, modifier: Modifier = Modifier) {
    Text(text.uppercase(), style = FpType.section, color = Fp.c.text2, modifier = modifier.padding(top = 20.dp, bottom = 8.dp))
}

@Composable
fun Chip(text: String, selected: Boolean = false, color: Color? = null, onClick: (() -> Unit)? = null) {
    val c = Fp.c
    var m = Modifier
        .clip(CardShape)
        .background(if (selected) c.cta else c.surface)
        .border(1.dp, if (selected) c.cta else c.line, CardShape)
    if (onClick != null) m = m.clickable(onClick = onClick)
    Text(
        text,
        modifier = m.padding(horizontal = 14.dp, vertical = 8.dp),
        color = color ?: if (selected) c.onCta else c.text2,
        style = FpType.data,
    )
}

/** Small status tag used on the live screen ("Torso OK", "Tempo 2.6 s"). */
@Composable
fun Tag(text: String, fg: Color, bg: Color) {
    Text(
        text,
        modifier = Modifier.clip(RoundedCornerShape(4.dp)).background(bg).padding(horizontal = 8.dp, vertical = 4.dp),
        color = fg, style = FpType.data,
    )
}

@Composable
fun <T> Segmented(options: List<Pair<T, String>>, selected: T, onSelect: (T) -> Unit) {
    val c = Fp.c
    Row(Modifier.clip(CardShape).background(c.sunken).border(1.dp, c.line, CardShape).padding(3.dp)) {
        for ((v, label) in options) {
            val on = v == selected
            Text(
                label.uppercase(),
                modifier = Modifier
                    .clip(RoundedCornerShape(6.dp))
                    .background(if (on) c.cta else Color.Transparent)
                    .clickable { onSelect(v) }
                    .padding(horizontal = 14.dp, vertical = 6.dp),
                color = if (on) c.onCta else c.text2,
                style = FpType.cta,
            )
        }
    }
}

@Composable
fun StatCell(value: String, label: String, modifier: Modifier = Modifier, valueColor: Color = Fp.c.text) {
    Column(modifier) {
        Text(label.uppercase(), style = FpType.section, color = Fp.c.text2, maxLines = 1)
        Spacer(Modifier.height(2.dp))
        Text(value, style = FpType.metric.copy(fontSize = 24.sp, lineHeight = 30.sp), color = valueColor)
    }
}

@Composable
fun MiniStatCard(label: String, value: String, modifier: Modifier = Modifier, sub: String? = null, valueColor: Color = Fp.c.text) {
    FpCard(modifier, padding = PaddingValues(horizontal = 14.dp, vertical = 12.dp)) {
        Text(label.uppercase(), style = FpType.section, color = Fp.c.text2, maxLines = 1)
        Spacer(Modifier.height(4.dp))
        Text(value, style = FpType.metric, color = valueColor, maxLines = 1)
        if (sub != null) Text(sub, style = FpType.micro, color = Fp.c.text2)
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
        Modifier.size(size).clip(RoundedCornerShape(6.dp)).background(col.copy(alpha = 0.15f))
            .border(1.dp, col.copy(alpha = 0.35f), RoundedCornerShape(6.dp)),
        contentAlignment = Alignment.Center,
    ) { Text(fmt0(score), color = col, style = FpType.liveAngle.copy(fontSize = 15.sp)) }
}

@Composable
fun ScoreRing(score: Double?, modifier: Modifier = Modifier, diameter: Dp = 116.dp) {
    val c = Fp.c
    val col = scoreColor(score, c.accent, c.partial, c.fault)
    Box(modifier.size(diameter), contentAlignment = Alignment.Center) {
        Canvas(Modifier.fillMaxSize()) {
            val sw = 6.dp.toPx()
            val inset = sw / 2
            val sz = Size(size.width - sw, size.height - sw)
            drawArc(c.track, 0f, 360f, false, Offset(inset, inset), sz, style = Stroke(sw))
            drawArc(col, -90f, 360f * ((score ?: 0.0) / 100.0).toFloat(), false, Offset(inset, inset), sz, style = Stroke(sw, cap = StrokeCap.Round))
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            Text(fmt0(score), style = FpType.score.copy(fontSize = 34.sp, lineHeight = 38.sp), color = c.text)
            Text("FORM SCORE", style = FpType.section, color = c.text2)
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
            drawLine(c.line, Offset(0f, y), Offset(w, y), strokeWidth = 1.dp.toPx())
        }
        val pts = values.mapIndexedNotNull { i, v ->
            v?.let { Offset(if (values.size <= 1) w else w * i / (values.size - 1f), (h - (h * ((it - min) / (max - min))).toFloat()).coerceIn(0f, h)) }
        }
        if (pts.isEmpty()) return@Canvas
        val path = Path().apply { moveTo(pts[0].x, pts[0].y); pts.drop(1).forEach { lineTo(it.x, it.y) } }
        drawPath(path, c.accent, style = Stroke(2.dp.toPx(), cap = StrokeCap.Round))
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
            Text(title, style = FpType.body, color = c.text)
            if (sub != null) Text(sub, style = FpType.data, color = c.text2)
        }
        if (value != null) Text(value, style = FpType.data, color = valueColor, maxLines = 1, modifier = Modifier.padding(start = 12.dp).weight(1f, fill = false))
        trailing?.invoke(this)
        if (chevron) {
            Spacer(Modifier.width(6.dp))
            Icon(FpIcons.Chevron, null, tint = c.muted, modifier = Modifier.size(16.dp))
        }
    }
}

@Composable
fun Divider() {
    Box(Modifier.fillMaxWidth().height(1.dp).background(Fp.c.line))
}

enum class Tab(val label: String, val icon: ImageVector) {
    TRAIN("Train", FpIcons.Pulse), PLANS("Plans", FpIcons.Lines), HISTORY("History", FpIcons.Calendar), PROGRESS("Progress", FpIcons.Chart), PROFILE("Profile", FpIcons.User)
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
                    Icon(t.icon, t.label, tint = if (on) c.text else c.muted, modifier = Modifier.size(20.dp))
                    Spacer(Modifier.height(4.dp))
                    Text(t.label.uppercase(), style = FpType.microPill, color = if (on) c.text else c.muted)
                    Spacer(Modifier.height(4.dp))
                    Box(Modifier.width(16.dp).height(2.dp).clip(PillShape).background(if (on) c.accent else Color.Transparent))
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
    Box(Modifier.size(size).clip(CardShape).background(bg), contentAlignment = Alignment.Center) {
        Icon(icon, null, tint = tint, modifier = Modifier.size(18.dp))
    }
}

@Composable
fun BorderedBox(modifier: Modifier = Modifier, content: @Composable () -> Unit) {
    Box(modifier.border(BorderStroke(1.dp, Fp.c.line), CardShape)) { content() }
}
