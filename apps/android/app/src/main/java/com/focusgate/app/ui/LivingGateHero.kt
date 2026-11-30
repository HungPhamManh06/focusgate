package com.focusgate.app.ui

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.foundation.clickable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.focusgate.app.ui.theme.FocusGateCrimsonLight
import com.focusgate.app.ui.theme.FocusGateEmerald
import com.focusgate.app.ui.theme.FocusGateEmeraldLight
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

@Composable
fun LivingGateHero(
    planStatus: String?,
    mustDoCompleted: Int,
    mustDoTotal: Int,
    unlocked: Boolean,
    earnedMinutes: Int,
    isVi: Boolean,
    onAddTask: () -> Unit,
    onSync: () -> Unit,
    syncBusy: Boolean,
    themePreset: String = "auto",
    strictMode: Boolean = false,
    isFocusing: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val isOpen = unlocked || planStatus == "completed"
    val haptic = LocalHapticFeedback.current
    var compactHero by remember { mutableStateOf(false) }
    val targetProgress = when {
        isOpen -> 1f
        mustDoTotal > 0 -> (mustDoCompleted.toFloat() / mustDoTotal.toFloat()).coerceIn(0f, 1f)
        else -> 0f
    }
    val animatedProgress by animateFloatAsState(
        targetValue = targetProgress,
        animationSpec = tween(durationMillis = 650, easing = FastOutSlowInEasing),
        label = "gate_arch_progress",
    )
    val accentColor = when {
        isOpen -> FocusGateEmeraldLight
        themePreset == "matcha" -> Color(0xFF74C69D)
        themePreset == "nordic" -> Color(0xFF60A5FA)
        else -> FocusGateCrimsonLight
    }
    val bgBrush = when {
        isOpen -> Brush.verticalGradient(listOf(Color(0xFF0E261F), Color(0xFF131A18)))
        themePreset == "matcha" -> Brush.verticalGradient(listOf(Color(0xFF1A2E22), Color(0xFF121E17)))
        themePreset == "nordic" -> Brush.verticalGradient(listOf(Color(0xFF111C33), Color(0xFF0B1221)))
        else -> Brush.verticalGradient(listOf(Color(0xFF281417), Color(0xFF140D0F)))
    }
    val borderColor = if (isOpen) FocusGateEmerald.copy(alpha = 0.55f) else accentColor.copy(alpha = 0.35f)
    val ctaColor = when {
        isOpen -> FocusGateEmerald
        themePreset == "matcha" -> Color(0xFF3F6A49)
        themePreset == "nordic" -> Color(0xFF2563EB)
        else -> Color(0xFFB91C1C)
    }

    Box(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp)
            .clip(RoundedCornerShape(24.dp))
            .background(bgBrush)
            .border(1.dp, borderColor, RoundedCornerShape(24.dp))
            .padding(if (compactHero) 14.dp else 20.dp),
    ) {
        if (compactHero) {
            val pct = if (isOpen) 100 else (targetProgress * 100).toInt()
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    modifier = Modifier
                        .weight(1f)
                        .clickable {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            compactHero = false
                        },
                ) {
                    Text(
                        text = if (isOpen) {
                            if (isVi) "✓ Cổng đã mở ($pct%)" else "✓ Gate Open ($pct%)"
                        } else {
                            if (isVi) "🔒 Cổng bảo vệ ($mustDoCompleted/$mustDoTotal)" else "🔒 Gate Active ($mustDoCompleted/$mustDoTotal)"
                        },
                        color = accentColor,
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = "▼",
                        color = Color(0xFFB4A3A6),
                        style = MaterialTheme.typography.labelSmall,
                    )
                }
                Button(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onAddTask()
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = ctaColor,
                        contentColor = Color.White,
                    ),
                ) {
                    Text(if (isVi) "+ Việc" else "+ Task", maxLines = 1)
                }
            }
        } else {
        Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            InteractiveGateBuddy(
                size = 56.dp,
                baseMood = when {
                    isFocusing -> RobotMood.FOCUS
                    isOpen -> RobotMood.SUCCESS
                    else -> RobotMood.IDLE
                },
                isVi = isVi,
            )
            Text(
                text = if (isVi) "Thu gọn ▲" else "Compact ▲",
                color = Color(0xFFB4A3A6),
                style = MaterialTheme.typography.labelSmall,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .clickable {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        compactHero = true
                    }
                    .padding(horizontal = 6.dp, vertical = 2.dp),
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // FocusGate Arch Canvas
            Box(
                modifier = Modifier.size(104.dp),
                contentAlignment = Alignment.Center,
            ) {
                Canvas(modifier = Modifier.size(110.dp)) {
                    val w = size.width
                    val h = size.height
                    val padX = w * 0.16f
                    val archW = w - padX * 2f
                    val radius = archW / 2f
                    val centerX = w / 2f
                    val archCenterY = h * 0.48f
                    val bottomY = h * 0.88f

                    // Deep inner sanctuary portal backdrop
                    val portalPath = Path().apply {
                        moveTo(padX + 2f, bottomY)
                        lineTo(padX + 2f, archCenterY)
                        arcTo(
                            rect = androidx.compose.ui.geometry.Rect(
                                Offset(padX + 2f, archCenterY - radius + 2f),
                                Size(archW - 4f, archW - 4f),
                            ),
                            startAngleDegrees = 180f,
                            sweepAngleDegrees = 180f,
                            forceMoveTo = false,
                        )
                        lineTo(w - padX - 2f, bottomY)
                        close()
                    }
                    drawPath(path = portalPath, color = Color.Black.copy(alpha = 0.34f))

                    // Volumetric sanctuary glow inside arch
                    val haloColor = when {
                        isOpen -> FocusGateEmeraldLight
                        animatedProgress > 0f -> accentColor
                        else -> Color(0xFFF59E0B)
                    }
                    drawPath(
                        path = portalPath,
                        brush = Brush.radialGradient(
                            colors = listOf(
                                haloColor.copy(alpha = if (isOpen) 0.42f else 0.30f),
                                haloColor.copy(alpha = 0f),
                            ),
                            center = Offset(centerX, archCenterY + radius * 0.15f),
                            radius = radius * 1.15f,
                        ),
                    )

                    // Sculpted outer stone archway (thick metallic/stone bevel)
                    val trackPath = Path().apply {
                        moveTo(padX, bottomY)
                        lineTo(padX, archCenterY)
                        arcTo(
                            rect = androidx.compose.ui.geometry.Rect(
                                Offset(padX, archCenterY - radius),
                                Size(archW, archW),
                            ),
                            startAngleDegrees = 180f,
                            sweepAngleDegrees = 180f,
                            forceMoveTo = false,
                        )
                        lineTo(w - padX, bottomY)
                    }
                    drawPath(
                        path = trackPath,
                        brush = Brush.linearGradient(
                            colors = if (isOpen) {
                                listOf(Color(0xFFA7F3D0), Color(0xFF10B981), Color(0xFF064E3B))
                            } else {
                                listOf(Color(0xFFE5D5CF).copy(alpha = 0.72f), Color(0xFF8C726B).copy(alpha = 0.45f), Color(0xFF3D2A28))
                            },
                            start = Offset(padX, archCenterY - radius),
                            end = Offset(w - padX, bottomY),
                        ),
                        style = Stroke(width = 10.5f, cap = StrokeCap.Butt),
                    )

                    // Glowing progress energy beam along upper arch
                    if (animatedProgress > 0.01f) {
                        drawArc(
                            brush = Brush.horizontalGradient(
                                colors = if (isOpen) {
                                    listOf(Color(0xFF10B981), Color(0xFF6EE7B7))
                                } else {
                                    listOf(Color(0xFFF59E0B), Color(0xFFEF4444), Color(0xFFFB7185))
                                },
                            ),
                            startAngle = 180f,
                            sweepAngle = 180f * animatedProgress,
                            useCenter = false,
                            topLeft = Offset(padX, archCenterY - radius),
                            size = Size(archW, archW),
                            style = Stroke(width = 5.5f, cap = StrokeCap.Round),
                        )
                    }

                    // Column plinths & sculpted stone threshold
                    val plinthColor = if (isOpen) Color(0xFF10B981) else Color(0xFF6D5550)
                    drawRect(color = plinthColor, topLeft = Offset(padX - 6f, bottomY - 5f), size = Size(12f, 6f))
                    drawRect(color = plinthColor, topLeft = Offset(w - padX - 6f, bottomY - 5f), size = Size(12f, 6f))
                    drawLine(
                        color = if (isOpen) FocusGateEmeraldLight else Color.White.copy(alpha = 0.32f),
                        start = Offset(w * 0.08f, bottomY + 1f),
                        end = Offset(w * 0.92f, bottomY + 1f),
                        strokeWidth = 3.5f,
                        cap = StrokeCap.Round,
                    )

                    // Engraved diamond keystone crest at apex
                    val apexY = archCenterY - radius
                    val crest = Path().apply {
                        moveTo(centerX, apexY - 7f)
                        lineTo(centerX + 5.5f, apexY)
                        lineTo(centerX, apexY + 7f)
                        lineTo(centerX - 5.5f, apexY)
                        close()
                    }
                    drawPath(crest, color = if (isOpen) FocusGateEmeraldLight else Color(0xFFFBBF24))

                    // Faceted gemstone progress crystals with halos
                    val pinCount = mustDoTotal.coerceIn(0, 8)
                    val litCount = if (mustDoTotal > 0) {
                        ((mustDoCompleted.toFloat() / mustDoTotal.toFloat()) * pinCount).toInt()
                    } else 0
                    for (i in 0 until pinCount) {
                        val t = if (pinCount == 1) 0.5f else i.toFloat() / (pinCount - 1).toFloat()
                        val angleRad = (172.0 - t * 164.0) * PI / 180.0
                        val cx = centerX + (cos(angleRad) * radius).toFloat()
                        val cy = archCenterY - (sin(angleRad) * radius).toFloat()
                        val lit = isOpen || i < litCount
                        if (lit) {
                            drawCircle(
                                color = (if (isOpen) FocusGateEmeraldLight else Color(0xFFFBBF24)).copy(alpha = 0.28f),
                                radius = 8.5f,
                                center = Offset(cx, cy),
                            )
                        }
                        drawCircle(
                            color = if (lit) {
                                if (isOpen) FocusGateEmeraldLight else Color(0xFFFBBF24)
                            } else {
                                Color(0xFF2B181A)
                            },
                            radius = if (lit) 4.6f else 3.4f,
                            center = Offset(cx, cy),
                        )
                        if (lit) {
                            drawCircle(
                                color = Color.White.copy(alpha = 0.85f),
                                radius = 1.4f,
                                center = Offset(cx - 1.3f, cy - 1.3f),
                            )
                        }
                    }
                }

                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(top = 18.dp),
                ) {
                    Text(
                        text = if (mustDoTotal > 0) "$mustDoCompleted/$mustDoTotal" else if (isOpen) "✓" else "0",
                        color = Color(0xFFFAF7F5),
                        fontSize = 20.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = if (isOpen) {
                            if (isVi) "ĐÃ MỞ" else "OPEN"
                        } else {
                            if (isVi) "BẮT BUỘC" else "MUST-DO"
                        },
                        color = accentColor,
                        fontSize = 9.sp,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }

            // Right copy + quick actions
            Column(modifier = Modifier.weight(1f)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = if (isOpen) {
                            if (isVi) "Cổng đã mở khóa" else "Gate Unlocked"
                        } else {
                            if (isVi) "Cổng đang bảo vệ" else "Focus Gate Active"
                        },
                        color = accentColor,
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                    )
                    if (mustDoTotal > 0 || isOpen) {
                        val pct = if (isOpen) 100 else (targetProgress * 100).toInt()
                        Text(
                            text = "$pct%",
                            color = accentColor,
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(accentColor.copy(alpha = 0.16f))
                                .padding(horizontal = 7.dp, vertical = 2.dp),
                        )
                    }
                }
                Spacer(Modifier.height(2.dp))
                Text(
                    text = if (isOpen) {
                        if (isVi) "Bạn có thể giải trí thoải mái." else "Enjoy your earned freedom."
                    } else if (mustDoTotal > 0) {
                        val left = (mustDoTotal - mustDoCompleted).coerceAtLeast(0)
                        if (isVi) "Còn $left việc Bắt buộc để mở khóa." else "$left Must-do left to unlock."
                    } else {
                        if (isVi) "Thêm việc để dựng cổng hôm nay." else "Add tasks to build today's gate."
                    },
                    color = Color(0xFFFAF7F5),
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = if (isVi) "Tích lũy: ${earnedMinutes}p" else "Earned time: ${earnedMinutes}m",
                    color = Color(0xFFB4A3A6),
                    style = MaterialTheme.typography.bodySmall,
                )
            }
        }
        Spacer(Modifier.height(14.dp))
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Button(
                onClick = {
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onAddTask()
                },
                modifier = Modifier.weight(1f),
                colors = ButtonDefaults.buttonColors(
                    containerColor = ctaColor,
                    contentColor = Color.White,
                ),
            ) {
                Text(
                    if (isVi) "+ Thêm việc" else "+ Add task",
                    maxLines = 1,
                    softWrap = false,
                )
            }
            OutlinedButton(
                onClick = {
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onSync()
                },
                enabled = !syncBusy,
                modifier = Modifier.weight(1f),
            ) {
                Text(
                    if (syncBusy) "..." else if (isVi) "Đồng bộ" else "Sync",
                    color = Color(0xFFFAF7F5),
                    maxLines = 1,
                    softWrap = false,
                )
            }
        }
        }
        }
    }
}
