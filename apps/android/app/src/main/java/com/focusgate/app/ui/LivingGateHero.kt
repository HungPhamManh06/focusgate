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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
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
        themePreset == "espresso" -> Color(0xFF86EFAC)
        themePreset == "matcha" -> Color(0xFF74C69D)
        themePreset == "nordic" -> Color(0xFF60A5FA)
        themePreset == "wellness" -> Color(0xFFFACC15)
        themePreset == "velvet" -> Color(0xFF7B7CFF)
        themePreset == "smarthome" -> Color(0xFF2DD4BF)
        else -> FocusGateCrimsonLight
    }
    val bgBrush = when {
        isOpen -> Brush.verticalGradient(listOf(Color(0xFF0E261F), Color(0xFF131A18)))
        themePreset == "espresso" -> Brush.verticalGradient(listOf(Color(0xFF0D1F13), Color(0xFF060C08)))
        themePreset == "matcha" -> Brush.verticalGradient(listOf(Color(0xFF1A2E22), Color(0xFF121E17)))
        themePreset == "nordic" -> Brush.verticalGradient(listOf(Color(0xFF111C33), Color(0xFF0B1221)))
        themePreset == "wellness" -> Brush.verticalGradient(listOf(Color(0xFF1B4AA6), Color(0xFF102E6B)))
        themePreset == "velvet" -> Brush.verticalGradient(listOf(Color(0xFF141638), Color(0xFF090A1F)))
        themePreset == "smarthome" -> Brush.verticalGradient(listOf(Color(0xFF2F2B27), Color(0xFF1E1C1A)))
        else -> Brush.verticalGradient(listOf(Color(0xFF281417), Color(0xFF140D0F)))
    }
    val borderColor = if (isOpen) FocusGateEmerald.copy(alpha = 0.55f) else accentColor.copy(alpha = 0.35f)
    val ctaColor = when {
        isOpen -> FocusGateEmerald
        themePreset == "espresso" -> Color(0xFF86EFAC)
        themePreset == "matcha" -> Color(0xFF3F6A49)
        themePreset == "nordic" -> Color(0xFF2563EB)
        themePreset == "wellness" -> Color(0xFFFACC15)
        themePreset == "velvet" -> Color(0xFF6366F1)
        themePreset == "smarthome" -> Color(0xFF2DD4BF)
        else -> Color(0xFFB91C1C)
    }
    val ctaContentColor = when {
        isOpen -> Color.White
        themePreset == "espresso" -> Color(0xFF062011)
        themePreset == "wellness" -> Color(0xFF1C1402)
        themePreset == "smarthome" -> Color(0xFF04231E)
        else -> Color.White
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
            Column(modifier = Modifier.fillMaxWidth()) {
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
                                if (isVi) "🔒 Cổng bảo vệ ($mustDoCompleted/$mustDoTotal · $pct%)" else "🔒 Gate Active ($mustDoCompleted/$mustDoTotal · $pct%)"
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
                            contentColor = ctaContentColor,
                        ),
                    ) {
                        Text(if (isVi) "+ Việc" else "+ Task", maxLines = 1)
                    }
                }
                Spacer(Modifier.height(8.dp))
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(4.dp)
                        .clip(RoundedCornerShape(999.dp))
                        .background(Color.White.copy(alpha = 0.12f)),
                ) {
                    Box(
                        modifier = Modifier
                            .fillMaxWidth(animatedProgress.coerceIn(0f, 1f))
                            .height(4.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(accentColor),
                    )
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
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (isFocusing) {
                    Text(
                        text = if (isVi) "⚡ Đang tập trung" else "⚡ Focusing",
                        color = accentColor,
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(accentColor.copy(alpha = 0.16f))
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    )
                }
                if (strictMode && !isOpen) {
                    Text(
                        text = if (isVi) "🛡 Nghiêm ngặt" else "🛡 Strict",
                        color = Color(0xFFFDE68A),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color(0xFFF59E0B).copy(alpha = 0.18f))
                            .padding(horizontal = 8.dp, vertical = 2.dp),
                    )
                }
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
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // FocusGate 30.0: 3D Illuminated Voussoir Stone Archway Canvas
            Box(
                modifier = Modifier.size(116.dp),
                contentAlignment = Alignment.Center,
            ) {
                Canvas(modifier = Modifier.size(116.dp)) {
                    val w = size.width
                    val h = size.height
                    val cx = w * 0.50f
                    val archCy = h * 0.47f
                    val archR = w * 0.305f
                    val bottomY = h * 0.87f

                    val totalBlocks = 13
                    val litBlocks = if (isOpen) {
                        totalBlocks
                    } else {
                        (animatedProgress * totalBlocks).toInt().coerceIn(0, totalBlocks)
                    }

                    // 1. Soft floor shadow & warm light reflection under archway
                    val floorGlowColor = if (isOpen) FocusGateEmeraldLight else Color(0xFFFDE68A)
                    drawOval(
                        brush = Brush.radialGradient(
                            colors = listOf(
                                floorGlowColor.copy(alpha = if (isOpen) 0.42f else if (litBlocks > 0) 0.28f else 0.12f),
                                Color.Transparent,
                            ),
                            center = Offset(cx, bottomY + h * 0.03f),
                            radius = w * 0.46f,
                        ),
                        topLeft = Offset(cx - w * 0.44f, bottomY - h * 0.03f),
                        size = Size(w * 0.88f, h * 0.14f),
                    )
                    drawOval(
                        color = Color.Black.copy(alpha = 0.45f),
                        topLeft = Offset(cx - w * 0.35f, bottomY + h * 0.005f),
                        size = Size(w * 0.70f, h * 0.06f),
                    )

                    // 2. Deep dark portal chamber + volumetric inner glow
                    val portalR = archR - w * 0.04f
                    val portalPath = Path().apply {
                        moveTo(cx - portalR, bottomY)
                        lineTo(cx - portalR, archCy)
                        arcTo(
                            rect = androidx.compose.ui.geometry.Rect(
                                Offset(cx - portalR, archCy - portalR),
                                Size(portalR * 2f, portalR * 2f),
                            ),
                            startAngleDegrees = 180f,
                            sweepAngleDegrees = 180f,
                            forceMoveTo = false,
                        )
                        lineTo(cx + portalR, bottomY)
                        close()
                    }
                    drawPath(path = portalPath, color = Color(0xFF0A0607))
                    drawPath(
                        path = portalPath,
                        brush = Brush.radialGradient(
                            colors = listOf(
                                floorGlowColor.copy(alpha = if (isOpen) 0.40f else if (litBlocks > 0) 0.25f else 0.09f),
                                Color.Transparent,
                            ),
                            center = Offset(cx, archCy + portalR * 0.22f),
                            radius = portalR * 1.25f,
                        ),
                    )

                    // Helper to draw a single 3D sculpted beveled stone block
                    fun drawStoneBlock(
                        bx: Float,
                        by: Float,
                        bw: Float,
                        bh: Float,
                        rotDeg: Float,
                        lit: Boolean,
                    ) {
                        rotate(degrees = rotDeg, pivot = Offset(bx, by)) {
                            val cr = CornerRadius(bw * 0.16f, bw * 0.16f)
                            if (lit) {
                                // Outer luminous stone bloom
                                drawCircle(
                                    brush = Brush.radialGradient(
                                        colors = listOf(
                                            floorGlowColor.copy(alpha = 0.34f),
                                            Color.Transparent,
                                        ),
                                        center = Offset(bx, by),
                                        radius = bw * 1.15f,
                                    ),
                                    radius = bw * 1.15f,
                                    center = Offset(bx, by),
                                )
                            }
                            // 3D Extruded shadow bevel underneath
                            drawRoundRect(
                                color = if (lit) {
                                    if (isOpen) Color(0xFF047857) else Color(0xFF92400E)
                                } else {
                                    Color(0xFF15100F)
                                },
                                topLeft = Offset(bx - bw * 0.54f, by - bh * 0.44f),
                                size = Size(bw * 1.08f, bh * 1.05f),
                                cornerRadius = cr,
                            )
                            // Main sculpted stone face
                            drawRoundRect(
                                brush = Brush.linearGradient(
                                    colors = if (lit) {
                                        if (isOpen) {
                                            listOf(Color(0xFFECFDF5), Color(0xFF6EE7B7), Color(0xFF10B981))
                                        } else {
                                            listOf(Color(0xFFFFFBEB), Color(0xFFFDE68A), Color(0xFFD99B52))
                                        }
                                    } else {
                                        listOf(Color(0xFF7A6962), Color(0xFF4D403C), Color(0xFF2D2422))
                                    },
                                    start = Offset(bx - bw / 2f, by - bh / 2f),
                                    end = Offset(bx + bw / 2f, by + bh / 2f),
                                ),
                                topLeft = Offset(bx - bw / 2f, by - bh / 2f),
                                size = Size(bw, bh),
                                cornerRadius = cr,
                            )
                            // Crisp stone edge rim
                            drawRoundRect(
                                color = if (lit) {
                                    Color(0xFFFFFBEB).copy(alpha = 0.82f)
                                } else {
                                    Color(0xFFFFF4EB).copy(alpha = 0.22f)
                                },
                                topLeft = Offset(bx - bw / 2f, by - bh / 2f),
                                size = Size(bw, bh),
                                cornerRadius = cr,
                                style = Stroke(width = 1.2f),
                            )
                            // Top chisel specular highlight
                            drawLine(
                                color = Color.White.copy(alpha = if (lit) 0.65f else 0.20f),
                                start = Offset(bx - bw * 0.34f, by - bh * 0.34f),
                                end = Offset(bx + bw * 0.34f, by - bh * 0.34f),
                                strokeWidth = 1.4f,
                                cap = StrokeCap.Round,
                            )
                        }
                    }

                    val pW = w * 0.145f
                    val pH = h * 0.108f
                    val pStep = h * 0.118f
                    val baseBlockY = bottomY - h * 0.085f

                    // 3 Left pillar blocks (bottom -> top: idx 0, 1, 2)
                    for (i in 0 until 3) {
                        drawStoneBlock(
                            bx = cx - archR,
                            by = baseBlockY - i * pStep,
                            bw = pW,
                            bh = pH,
                            rotDeg = 0f,
                            lit = i < litBlocks,
                        )
                    }

                    // 7 Arch voussoir blocks (left -> apex keystone -> right: idx 3..9)
                    for (i in 0 until 7) {
                        val idx = 3 + i
                        val t = i.toFloat() / 6f
                        val angleDeg = 166f - t * 152f
                        val rad = angleDeg * PI / 180.0
                        val bx = cx + (cos(rad) * archR).toFloat()
                        val by = archCy - (sin(rad) * archR).toFloat()
                        val isKeystone = i == 3
                        drawStoneBlock(
                            bx = bx,
                            by = by,
                            bw = if (isKeystone) w * 0.148f else w * 0.125f,
                            bh = if (isKeystone) h * 0.155f else h * 0.135f,
                            rotDeg = 90f - angleDeg,
                            lit = idx < litBlocks,
                        )
                    }

                    // 3 Right pillar blocks (top -> bottom: idx 10, 11, 12)
                    for (i in 0 until 3) {
                        val idx = 10 + i
                        drawStoneBlock(
                            bx = cx + archR,
                            by = baseBlockY - (2 - i) * pStep,
                            bw = pW,
                            bh = pH,
                            rotDeg = 0f,
                            lit = idx < litBlocks,
                        )
                    }

                    // 3D Stone Pedestal Plinths (Left & Right Bases)
                    val plinthBrush = Brush.verticalGradient(
                        colors = if (isOpen) {
                            listOf(Color(0xFF6EE7B7), Color(0xFF10B981), Color(0xFF064E3B))
                        } else {
                            listOf(Color(0xFF8C7A72), Color(0xFF564944), Color(0xFF2B2220))
                        },
                    )
                    listOf(cx - archR, cx + archR).forEach { px ->
                        drawRoundRect(
                            brush = plinthBrush,
                            topLeft = Offset(px - pW * 0.64f, bottomY - h * 0.032f),
                            size = Size(pW * 1.28f, h * 0.042f),
                            cornerRadius = CornerRadius(3f, 3f),
                        )
                        drawRoundRect(
                            brush = plinthBrush,
                            topLeft = Offset(px - pW * 0.76f, bottomY + h * 0.004f),
                            size = Size(pW * 1.52f, h * 0.044f),
                            cornerRadius = CornerRadius(3.5f, 3.5f),
                        )
                    }
                }

                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    modifier = Modifier.padding(top = 18.dp),
                ) {
                    Text(
                        text = if (mustDoTotal > 0) "$mustDoCompleted/$mustDoTotal" else if (isOpen) "✓" else "0",
                        color = Color(0xFFFAF7F5),
                        fontSize = 19.sp,
                        fontWeight = FontWeight.Bold,
                    )
                    Text(
                        text = if (isOpen) {
                            if (isVi) "ĐÃ MỞ" else "OPEN"
                        } else {
                            if (isVi) "BẮT BUỘC" else "MUST-DO"
                        },
                        color = if (isOpen) FocusGateEmeraldLight else Color(0xFFFDE68A),
                        fontSize = 8.5.sp,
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
                if (isOpen) {
                    Text(
                        text = if (isVi) "✨ Cổng đã mở · Tự do giải trí" else "✨ Gate Open · Free Leisure",
                        color = Color(0xFF34D399),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color(0xFF10B981).copy(alpha = 0.18f))
                            .padding(horizontal = 9.dp, vertical = 3.dp),
                    )
                    Spacer(Modifier.height(4.dp))
                }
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
                    contentColor = ctaContentColor,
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
