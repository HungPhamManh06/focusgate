package com.focusgate.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import kotlinx.coroutines.delay
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import java.time.Duration
import java.time.LocalTime
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/**
 * FocusGate 16.0: Bedtime & Quiet Hours Visual Arc Card on Android GUARD tab.
 * Arc radius is strictly bounded by both canvas width and height so it never
 * overflows or overlaps the 23:00 / 06:00 labels below.
 */
@Composable
fun BedtimeArcCard(
    enabled: Boolean,
    onToggle: (Boolean) -> Unit,
    isVi: Boolean,
) {
    val activeColor = MaterialTheme.colorScheme.primary
    val trackColor = MaterialTheme.colorScheme.surfaceVariant
    val haptic = LocalHapticFeedback.current
    var minuteTick by remember { mutableIntStateOf(0) }

    LaunchedEffect(enabled) {
        if (!enabled) return@LaunchedEffect
        while (true) {
            delay(60_000L)
            minuteTick += 1
        }
    }

    val statusPillText = remember(enabled, isVi, minuteTick) {
        if (!enabled) {
            if (isVi) "Đang tắt" else "Paused"
        } else {
            val now = LocalTime.now()
            val inQuietWindow = now.hour >= 23 || now.hour < 6
            if (inQuietWindow) {
                val minsUntilWake = if (now.hour >= 23) {
                    (24 - now.hour) * 60 - now.minute + 6 * 60
                } else {
                    Duration.between(now, LocalTime.of(6, 0)).toMinutes().toInt().coerceAtLeast(1)
                }
                val hrs = minsUntilWake / 60
                val mins = minsUntilWake % 60
                if (isVi) "🌙 Đang bảo vệ · mở sau ${hrs}g ${mins}p" else "🌙 Active · unlocks in ${hrs}h ${mins}m"
            } else {
                val minsUntilBed = Duration.between(now, LocalTime.of(23, 0)).toMinutes().toInt().coerceAtLeast(1)
                val hrs = minsUntilBed / 60
                val mins = minsUntilBed % 60
                if (isVi) "Sẵn sàng · khóa sau ${hrs}g ${mins}p" else "Armed · locks in ${hrs}h ${mins}m"
            }
        }
    }

    Card(
        modifier = Modifier.fillMaxWidth(),
        border = if (enabled) BorderStroke(1.dp, activeColor.copy(alpha = 0.35f)) else null,
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f).padding(end = 12.dp)) {
                    Text(
                        text = if (isVi) "Cổng Giờ Ngủ (23:00 → 06:00)" else "Bedtime Quiet Arc (23:00 → 06:00)",
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = if (enabled) {
                            if (isVi) "Tự động khóa ứng dụng giải trí ban đêm." else "Automatically locks leisure apps overnight."
                        } else {
                            if (isVi) "Bật để bảo vệ giấc ngủ và tránh lướt khuya." else "Enable to protect sleep and stop late scrolling."
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Spacer(Modifier.height(6.dp))
                    Text(
                        text = statusPillText,
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = if (enabled) activeColor else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(
                                if (enabled) {
                                    MaterialTheme.colorScheme.primaryContainer
                                } else {
                                    MaterialTheme.colorScheme.surfaceVariant
                                },
                            )
                            .padding(horizontal = 9.dp, vertical = 3.dp),
                    )
                }
                Switch(
                    checked = enabled,
                    onCheckedChange = { next ->
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onToggle(next)
                    },
                )
            }

            Spacer(Modifier.height(14.dp))

            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(92.dp),
                contentAlignment = Alignment.BottomCenter,
            ) {
                Canvas(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(88.dp),
                ) {
                    val strokePx = 9.dp.toPx()
                    val stroke = Stroke(width = strokePx, cap = StrokeCap.Round)
                    val maxRadius = minOf(
                        (size.width - strokePx * 2f) * 0.40f,
                        size.height - strokePx * 1.2f,
                    ).coerceAtLeast(24f)
                    val diameter = maxRadius * 2f
                    val left = (size.width - diameter) / 2f
                    val top = size.height - maxRadius - strokePx * 0.5f
                    val arcSize = Size(diameter, diameter)

                    drawArc(
                        color = trackColor,
                        startAngle = 180f,
                        sweepAngle = 180f,
                        useCenter = false,
                        topLeft = Offset(left, top),
                        size = arcSize,
                        style = stroke,
                    )
                    if (enabled) {
                        val nightBrush = Brush.horizontalGradient(
                            colors = listOf(Color(0xFF6366F1), Color(0xFFA855F7), activeColor),
                            startX = left,
                            endX = left + diameter,
                        )
                        drawArc(
                            color = Color(0xFF818CF8).copy(alpha = 0.22f),
                            startAngle = 192f,
                            sweepAngle = 156f,
                            useCenter = false,
                            topLeft = Offset(left, top),
                            size = arcSize,
                            style = Stroke(width = 16.dp.toPx(), cap = StrokeCap.Round),
                        )
                        drawArc(
                            brush = nightBrush,
                            startAngle = 192f,
                            sweepAngle = 156f,
                            useCenter = false,
                            topLeft = Offset(left, top),
                            size = arcSize,
                            style = stroke,
                        )
                        val cx = left + maxRadius
                        val cy = top + maxRadius
                        listOf(192.0, 348.0).forEach { deg ->
                            val rad = deg * (PI / 180.0)
                            val dot = Offset(
                                cx + (maxRadius * cos(rad)).toFloat(),
                                cy + (maxRadius * sin(rad)).toFloat(),
                            )
                            drawCircle(color = Color.White, radius = 3.5.dp.toPx(), center = dot)
                        }
                    } else {
                        drawArc(
                            color = trackColor,
                            startAngle = 192f,
                            sweepAngle = 156f,
                            useCenter = false,
                            topLeft = Offset(left, top),
                            size = arcSize,
                            style = stroke,
                        )
                    }
                }

                val statusSubtitle = remember(enabled, isVi, minuteTick) {
                    if (!enabled) {
                        if (isVi) "Đang tắt" else "Off"
                    } else {
                        val cal = java.util.Calendar.getInstance()
                        val hour = cal.get(java.util.Calendar.HOUR_OF_DAY)
                        val minute = cal.get(java.util.Calendar.MINUTE)
                        if (hour >= 23 || hour < 6) {
                            if (isVi) "🌙 Đang trong giờ ngủ" else "🌙 Quiet hours active"
                        } else {
                            val minsLeft = (23 * 60) - (hour * 60 + minute)
                            val h = minsLeft / 60
                            val m = minsLeft % 60
                            if (isVi) "Còn ${h}g ${m}p đến giờ khóa" else "${h}h ${m}m until lock"
                        }
                    }
                }
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(bottom = 6.dp),
                ) {
                    Text(
                        text = "23:00 – 06:00",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = if (enabled) activeColor else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(
                        text = statusSubtitle,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            Spacer(Modifier.height(8.dp))

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = if (isVi) "🌙 23:00 Khóa" else "🌙 23:00 Lock",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                )
                Text(
                    text = if (isVi) "☀️ 06:00 Mở" else "☀️ 06:00 Wake",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                )
            }
        }
    }
}
