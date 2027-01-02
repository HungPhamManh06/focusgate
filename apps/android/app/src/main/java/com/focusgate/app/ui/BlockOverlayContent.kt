package com.focusgate.app.ui

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import kotlin.math.cos
import kotlin.math.sin
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun BlockOverlayContent(
    appLabel: String,
    allowEmergency: Boolean = true,
    onBackHome: () -> Unit,
    onOpenFocusGate: () -> Unit,
    onEmergency: () -> Unit,
    onQuickFocus15: (() -> Unit)? = null,
    isVi: Boolean = false,
    planSummary: String = "",
    pendingMustDoCount: Int? = null,
    topPriorityTask: String = "",
    strictFrictionMode: Boolean = false,
    isBedtimeMode: Boolean = false,
    isIntentGateMode: Boolean = false,
    onGrantIntentMinutes: ((Int) -> Unit)? = null,
) {
    val showBedtimeTaskReminder =
        com.focusgate.app.policy.BedtimeTaskReminder.shouldShow(isBedtimeMode, pendingMustDoCount)
    val haptic = LocalHapticFeedback.current
    val context = androidx.compose.ui.platform.LocalContext.current
    val rpgSnap = remember(context) { com.focusgate.app.util.MobileRpgEngine.loadSnapshot(context) }
    var intentSecondsLeft by remember(isIntentGateMode) { mutableIntStateOf(if (isIntentGateMode) 5 else 0) }
    var confirmEmergency by remember { mutableStateOf(false) }
    var countdownSeconds by remember { mutableIntStateOf(30) }
    var breathPauseActive by remember { mutableStateOf(false) }
    var breathPauseLeft by remember { mutableIntStateOf(30) }
    var breathCompleted by remember { mutableStateOf(false) }
    var impulseTag by remember { mutableStateOf<String?>(null) }
    var typedPledge by remember { mutableStateOf("") }
    val requiredPledge = if (isVi) "Toi chon xao nhang" else "I choose distraction"
    val pledgeMatched = !strictFrictionMode ||
        typedPledge.trim().equals(requiredPledge, ignoreCase = true)

    val transition = rememberInfiniteTransition(label = "mindful_breath")
    val breathScale by transition.animateFloat(
        initialValue = 0.78f,
        targetValue = 1.08f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 4000),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "breath_scale",
    )

    LaunchedEffect(isIntentGateMode) {
        if (isIntentGateMode) {
            intentSecondsLeft = 5
            while (intentSecondsLeft > 0) {
                delay(1_000L)
                intentSecondsLeft -= 1
            }
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        }
    }

    LaunchedEffect(confirmEmergency) {
        if (confirmEmergency) {
            countdownSeconds = 30
            while (countdownSeconds > 0) {
                delay(1_000L)
                countdownSeconds -= 1
            }
        }
    }

    LaunchedEffect(breathPauseActive) {
        if (breathPauseActive) {
            breathCompleted = false
            breathPauseLeft = 30
            while (breathPauseLeft > 0) {
                delay(1_000L)
                breathPauseLeft -= 1
                val elapsed = 30 - breathPauseLeft
                if (elapsed % 9 == 0 && breathPauseLeft > 0) {
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                }
            }
            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
            breathPauseActive = false
            breathCompleted = true
        }
    }

    // Both the service overlay and the fallback activity must fully obscure the blocked app.
    val compact = androidx.compose.ui.platform.LocalDensity.current.fontScale > 1.2f ||
        androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 360
    val colors = MaterialTheme.colorScheme
    val overlayAccent = colors.primary
    val overlayOnAccent = colors.onPrimary
    val overlayBg = listOf(colors.background.copy(alpha = 1f), colors.surfaceContainerLow.copy(alpha = 1f))

    Box(Modifier.fillMaxSize().background(Brush.verticalGradient(colors = overlayBg))) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .verticalScroll(rememberScrollState())
                .padding(horizontal = if (compact) 16.dp else 28.dp, vertical = if (compact) 16.dp else 36.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.Start,
        ) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Box(
                        modifier = Modifier.size(54.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(52.dp)
                                .scale(breathScale)
                                .clip(CircleShape)
                                .background(overlayAccent.copy(alpha = 0.2f))
                                .border(1.5.dp, overlayAccent, CircleShape),
                        )
                        AiRobotAvatar(
                            size = 42.dp,
                            mood = RobotMood.IDLE,
                        )
                    }
                    Column {
                        Text(
                            text = if (compact) "GateBot" else "GATEBOT · FOCUSGATE",
                            color = overlayAccent,
                            fontSize = 12.sp,
                            letterSpacing = 1.5.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        if (!compact) Text(
                            text = if (isVi) "Hít thở chậm 4 giây, quay lại làm nốt nhé…" else "Take a 4-second breath, let's finish strong…",
                            color = colors.onSurfaceVariant,
                            fontSize = 12.sp,
                        )
                    }
                }
                if (!compact) MiniStoneArchwayEmblem(
                    accentColor = overlayAccent,
                    breathScale = breathScale,
                    modifier = Modifier.size(width = 56.dp, height = 58.dp),
                )
            }

            Text(
                text = if (isVi) "Cổng tập trung đang khóa." else "Focus gate is locked.",
                color = colors.onSurface,
                style = if (compact) MaterialTheme.typography.titleLarge else MaterialTheme.typography.headlineMedium,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(top = 20.dp, bottom = 12.dp),
            )

            Text(
                text = if (isVi) {
                    "“$appLabel” đang tạm nghỉ để bạn hoàn thành cam kết hôm nay."
                } else {
                    "“$appLabel” is paused while you finish today's Must-do commitments."
                },
                color = colors.onSurfaceVariant,
                style = MaterialTheme.typography.bodyLarge,
                textAlign = TextAlign.Start,
            )

            if (showBedtimeTaskReminder) {
                Surface(
                    color = colors.surfaceContainerHigh,
                    shape = RoundedCornerShape(16.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 14.dp)
                        .border(1.dp, colors.primary.copy(alpha = 0.35f), RoundedCornerShape(16.dp)),
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Text(
                            text = if (isVi) {
                                "🌙 Còn $pendingMustDoCount việc Must-do hôm nay"
                            } else {
                                "🌙 $pendingMustDoCount Must-do task${if (pendingMustDoCount == 1) "" else "s"} remain today"
                            },
                            color = colors.primary,
                            fontWeight = FontWeight.SemiBold,
                            style = MaterialTheme.typography.titleSmall,
                        )
                        Text(
                            text = if (isVi) {
                                "Bạn có thể quay lại FocusGate để tiếp tục, hoặc nghỉ 10 phút. Giới hạn sẽ tự bật lại sau giờ nghỉ."
                            } else {
                                "Return to FocusGate to continue, or take a 10-minute break. Restrictions resume automatically when the break ends."
                            },
                            color = colors.onSurfaceVariant,
                            style = MaterialTheme.typography.bodySmall,
                        )
                        Button(
                            onClick = onOpenFocusGate,
                            modifier = Modifier.fillMaxWidth(),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = overlayAccent,
                                contentColor = overlayOnAccent,
                            ),
                        ) {
                            Text(if (isVi) "Quay lại FocusGate" else "Return to FocusGate")
                        }
                        if (allowEmergency) {
                            OutlinedButton(
                                onClick = { confirmEmergency = true },
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(if (isVi) "Nghỉ 10 phút" else "Take a 10-minute break")
                            }
                        }
                    }
                }
            }

            if (topPriorityTask.isNotBlank()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 14.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(overlayAccent.copy(alpha = 0.14f))
                        .border(1.dp, overlayAccent.copy(alpha = 0.4f), RoundedCornerShape(14.dp))
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                ) {
                    Column {
                        Text(
                            text = if (isVi) "VIỆC ƯU TIÊN SỐ 1 ĐANG CHỜ" else "TOP PRIORITY WAITING",
                            color = overlayAccent,
                            fontSize = 10.sp,
                            letterSpacing = 1.2.sp,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = topPriorityTask,
                            color = colors.onSurface,
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier.padding(top = 3.dp),
                        )
                    }
                }
            }

            if (planSummary.isNotBlank()) {
                Box(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 16.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(colors.surfaceContainerHigh)
                        .border(1.dp, colors.outline, RoundedCornerShape(14.dp))
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                ) {
                    Text(
                        text = planSummary,
                        color = colors.onSurface,
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.Medium,
                    )
                }
            }

            Button(
                onClick = onOpenFocusGate,
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 24.dp),
                colors = ButtonDefaults.buttonColors(
                    containerColor = overlayAccent,
                    contentColor = overlayOnAccent,
                ),
            ) {
                Text(
                    if (isVi) "Mở FocusGate & làm nốt việc" else "Open FocusGate & finish tasks",
                    fontWeight = FontWeight.SemiBold,
                )
            }

            TextButton(onClick = onBackHome, modifier = Modifier.fillMaxWidth()) {
                Text(if (isVi) "Về màn hình chính" else "Back to home")
            }
            if (confirmEmergency && allowEmergency) {
                Surface(
                    color = colors.surfaceContainerHigh,
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 14.dp),
                ) {
                    Column(Modifier.padding(16.dp)) {
                        if (isBedtimeMode) {
                            Text(
                                text = if (isVi) "🌙 Đang trong Giờ Ngủ (Bedtime Gate)" else "🌙 Bedtime Gate Active",
                                color = colors.primary,
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                modifier = Modifier.padding(bottom = 6.dp),
                            )
                        }
                        Text(
                            text = if (isVi) "Dùng quyền khẩn cấp 10 phút?" else "Use 10-minute emergency access?",
                            color = colors.onSurface,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = if (strictFrictionMode) {
                                if (isVi) {
                                    "Chế độ Nghiêm khắc: chờ hết 30 giây VÀ gõ chính xác câu \"$requiredPledge\" để xác nhận."
                                } else {
                                    "Strict Friction Mode: wait 30s AND type \"$requiredPledge\" to unlock."
                                }
                            } else if (isVi) {
                                "Chỉ dùng khi thật sự khẩn cấp (tối đa 1 lần/ngày). Chờ hết 30 giây để xác nhận."
                            } else {
                                "Use only for urgent access (max 1/day). Wait 30 seconds to confirm."
                            },
                            color = colors.onSurfaceVariant,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.padding(top = 6.dp),
                        )
                        if (strictFrictionMode) {
                            OutlinedTextField(
                                value = typedPledge,
                                onValueChange = { typedPledge = it },
                                singleLine = true,
                                placeholder = {
                                    Text(requiredPledge, color = colors.onSurfaceVariant)
                                },
                                colors = OutlinedTextFieldDefaults.colors(
                                    focusedTextColor = colors.onSurface,
                                    unfocusedTextColor = colors.onSurface,
                                    focusedBorderColor = colors.error,
                                    unfocusedBorderColor = colors.outline,
                                ),
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 10.dp),
                            )
                        }
                        Column(
                            modifier = Modifier.fillMaxWidth().padding(top = 10.dp),
                            horizontalAlignment = Alignment.End,
                        ) {
                            TextButton(onClick = {
                                confirmEmergency = false
                                typedPledge = ""
                            }) {
                                Text(if (isVi) "Hủy" else "Cancel", color = colors.onSurfaceVariant)
                            }
                            Button(
                                onClick = {
                                    confirmEmergency = false
                                    typedPledge = ""
                                    onEmergency()
                                },
                                enabled = countdownSeconds == 0 && pledgeMatched,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = colors.error,
                                    contentColor = colors.onError,
                                ),
                            ) {
                                Text(
                                    if (countdownSeconds > 0) {
                                        if (isVi) "Chờ ${countdownSeconds}s" else "Wait ${countdownSeconds}s"
                                    } else {
                                        if (isVi) "Xác nhận mở 10p" else "Allow 10m"
                                    },
                                )
                            }
                        }
                    }
                }
            } else if (!allowEmergency) {
                Text(
                    text = if (isVi) {
                        "Chế độ nghiêm ngặt đang bật (không thể mở khẩn cấp hôm nay)."
                    } else {
                        "Strict mode active (emergency access unavailable today)."
                    },
                    color = colors.onSurfaceVariant,
                    style = MaterialTheme.typography.bodySmall,
                    modifier = Modifier.padding(top = 12.dp),
                )
            } else if (!showBedtimeTaskReminder) {
                TextButton(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        confirmEmergency = true
                    },
                    modifier = Modifier.padding(top = 8.dp),
                ) {
                    Text(
                        text = if (isVi) "Truy cập khẩn cấp (10 phút)" else "Emergency access (10 min)",
                        color = colors.onSurfaceVariant,
                    )
                }
            }

            if (onQuickFocus15 != null) {
                OutlinedButton(
                    onClick = onQuickFocus15,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 10.dp),
                ) {
                    Text(
                        if (isVi) "⚡ Bắt đầu tập trung ngay 15p" else "⚡ Start 15m Focus Sprint now",
                        color = overlayAccent,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }

            androidx.compose.foundation.layout.FlowRow(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                val chips = if (isVi) {
                    listOf("bored" to "Chán", "habit" to "Thói quen", "info" to "Tìm tin")
                } else {
                    listOf("bored" to "Bored", "habit" to "Habit", "info" to "Quick check")
                }
                chips.forEach { (id, label) ->
                    val picked = impulseTag == id
                    TextButton(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            if (!picked) {
                                com.focusgate.app.util.AgentPreferences.incrementImpulseCount(context, id)
                            }
                            impulseTag = if (picked) null else id
                        },
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(if (picked) overlayAccent.copy(alpha = 0.28f) else colors.onSurface.copy(alpha = 0.06f)),
                    ) {
                        Text(
                            text = if (picked) "✓ $label" else label,
                            color = if (picked) colors.onSurface else colors.onSurfaceVariant,
                            fontSize = 11.sp,
                        )
                    }
                }
            }

            OutlinedButton(
                onClick = {
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    breathPauseActive = !breathPauseActive
                },
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 10.dp),
            ) {
                Text(
                    text = if (breathPauseActive) {
                        val cyclePos = (30 - breathPauseLeft) % 9
                        val phaseText = when {
                            cyclePos < 2 -> if (isVi) "Hít vào mũi (2s)…" else "Inhale nose (2s)…"
                            cyclePos < 3 -> if (isVi) "Hít bồi thêm (1s)…" else "Top-up inhale (1s)…"
                            else -> if (isVi) "Thở dài chậm (6s)…" else "Long slow exhale (6s)…"
                        }
                        "🌬️ $phaseText (${breathPauseLeft}s)"
                    } else if (breathCompleted) {
                        if (isVi) "✓ Đã cắt cơn bốc đồng · Quay lại làm việc nhé!" else "✓ Impulse calmed · Ready to refocus!"
                    } else {
                        if (isVi) "🌬️ Thở dài 2-1-6 (30s) cắt cơn lướt mạng" else "🌬️ 30s Physiological Sigh (Break Impulse)"
                    },
                    color = if (breathPauseActive || breathCompleted) overlayAccent else colors.onSurface,
                    fontWeight = if (breathPauseActive || breathCompleted) FontWeight.SemiBold else FontWeight.Normal,
                )
            }
            if (breathPauseActive) {
                androidx.compose.material3.LinearProgressIndicator(
                    progress = { (30 - breathPauseLeft).toFloat() / 30f },
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 6.dp)
                        .clip(RoundedCornerShape(999.dp)),
                    color = overlayAccent,
                    trackColor = colors.onSurface.copy(alpha = 0.12f),
                )
            }

            // v92.0 Block-to-Loot Boss Counter-Attack Banner + 5s Mindful Intent Gate
            Surface(
                color = colors.onSurface.copy(alpha = 0.06f),
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 12.dp)
                    .border(1.dp, overlayAccent.copy(alpha = 0.35f), RoundedCornerShape(16.dp)),
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    val bossName = if (isVi) rpgSnap.bossSpec.nameVi else rpgSnap.bossSpec.nameEn
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = "${rpgSnap.bossSpec.emoji} $bossName",
                            color = colors.onSurface,
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                        )
                        Text(
                            text = "🛡️ ${rpgSnap.resistStreakToday} · ${rpgSnap.bossHp}/${rpgSnap.bossMaxHp} HP",
                            color = overlayAccent,
                            fontWeight = FontWeight.SemiBold,
                            fontSize = 11.5.sp,
                        )
                    }
                    androidx.compose.material3.LinearProgressIndicator(
                        progress = {
                            (rpgSnap.bossHp.toFloat() / rpgSnap.bossMaxHp.coerceAtLeast(1).toFloat())
                                .coerceIn(0f, 1f)
                        },
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(999.dp)),
                        color = colors.error,
                        trackColor = colors.onSurface.copy(alpha = 0.14f),
                    )
                    Button(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            onBackHome()
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = overlayAccent,
                            contentColor = overlayOnAccent,
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Text(
                            text = if (isIntentGateMode) {
                                if (isVi) "🛡️ Thôi không lướt nữa (+10 🪙 · Boss -50 HP)"
                                else "🛡️ Skip scrolling (+10 🪙 · Boss -50 HP)"
                            } else {
                                if (isVi) "🛡️ Quay đầu tập trung (+15 🪙 · Boss -80 HP · +WIS)"
                                else "🛡️ Counter-Attack & Refocus (+15 🪙 · Boss -80 HP)"
                            },
                            fontWeight = FontWeight.Bold,
                            fontSize = 12.5.sp,
                            textAlign = TextAlign.Center,
                        )
                    }
                    if (isIntentGateMode && onGrantIntentMinutes != null) {
                        Text(
                            text = if (intentSecondsLeft > 0) {
                                if (isVi) "⏳ Cổng Ý Định: hít thở ${intentSecondsLeft}s trước khi chọn thời gian lướt…"
                                else "⏳ Mindful Intent Gate: pause ${intentSecondsLeft}s before choosing a limit…"
                            } else {
                                if (isVi) "Bạn thực sự cần dùng $appLabel trong bao lâu?"
                                else "How many minutes do you intentionally need $appLabel?"
                            },
                            color = colors.onSurfaceVariant,
                            fontSize = 11.5.sp,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            listOf(2, 5, 10).forEach { mins ->
                                OutlinedButton(
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        onGrantIntentMinutes(mins)
                                    },
                                    enabled = intentSecondsLeft == 0,
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Text(
                                        text = if (isVi) "${mins}p" else "${mins}m",
                                        color = if (intentSecondsLeft == 0) colors.onSurface else colors.onSurfaceVariant,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                            }
                        }
                    }
                }
            }

        }
    }
}

@Composable
private fun MiniStoneArchwayEmblem(
    accentColor: Color,
    breathScale: Float,
    modifier: Modifier = Modifier,
) {
    Canvas(modifier = modifier) {
        val w = size.width
        val h = size.height
        val cx = w / 2f
        val archCy = h * 0.44f
        val rOut = w * 0.43f
        val rIn = w * 0.25f
        val baseY = h * 0.88f

        // Breathing ambient aura inside archway
        drawCircle(
            brush = Brush.radialGradient(
                colors = listOf(
                    accentColor.copy(alpha = 0.42f * breathScale.coerceIn(0.75f, 1.1f)),
                    accentColor.copy(alpha = 0.08f),
                    Color.Transparent,
                ),
                center = Offset(cx, archCy + h * 0.06f),
                radius = rOut * 1.15f,
            ),
            radius = rOut * 1.15f,
            center = Offset(cx, archCy + h * 0.06f),
        )

        // Left & right stone pillars
        val pillarW = rOut - rIn
        val pillarH = baseY - archCy
        val stoneFill = Color(0xFF473A38)
        val stoneEdge = Color(0xFF1F1616)
        val stoneHighlight = Color(0xFF6B5854)

        drawRoundRect(
            color = stoneFill,
            topLeft = Offset(cx - rOut, archCy),
            size = Size(pillarW, pillarH),
            cornerRadius = CornerRadius(2f, 2f),
        )
        drawRoundRect(
            color = stoneFill,
            topLeft = Offset(cx + rIn, archCy),
            size = Size(pillarW, pillarH),
            cornerRadius = CornerRadius(2f, 2f),
        )

        // 7 sculpted voussoir arch stones
        val segments = 7
        val stepRad = Math.PI / segments
        for (i in 0 until segments) {
            val a0 = Math.PI + i * stepRad
            val a1 = Math.PI + (i + 1) * stepRad
            val isKeystone = i == 3
            val ro = if (isKeystone) rOut * 1.08f else rOut
            val ri = if (isKeystone) rIn * 0.96f else rIn
            val path = Path().apply {
                moveTo(cx + (ro * cos(a0)).toFloat(), archCy + (ro * sin(a0)).toFloat())
                lineTo(cx + (ro * cos(a1)).toFloat(), archCy + (ro * sin(a1)).toFloat())
                lineTo(cx + (ri * cos(a1)).toFloat(), archCy + (ri * sin(a1)).toFloat())
                lineTo(cx + (ri * cos(a0)).toFloat(), archCy + (ri * sin(a0)).toFloat())
                close()
            }
            drawPath(
                path = path,
                color = if (isKeystone) stoneHighlight else stoneFill,
            )
            drawPath(
                path = path,
                color = stoneEdge,
                style = Stroke(width = 1.1f),
            )
        }

        // Glowing inner arch rim
        drawArc(
            color = accentColor.copy(alpha = 0.85f),
            startAngle = 180f,
            sweepAngle = 180f,
            useCenter = false,
            topLeft = Offset(cx - rIn, archCy - rIn),
            size = Size(rIn * 2f, rIn * 2f),
            style = Stroke(width = 2.2f),
        )

        // Base plinths
        drawRoundRect(
            color = stoneHighlight,
            topLeft = Offset(cx - rOut - 3f, baseY),
            size = Size(pillarW + 6f, h * 0.08f),
            cornerRadius = CornerRadius(2.5f, 2.5f),
        )
        drawRoundRect(
            color = stoneHighlight,
            topLeft = Offset(cx + rIn - 3f, baseY),
            size = Size(pillarW + 6f, h * 0.08f),
            cornerRadius = CornerRadius(2.5f, 2.5f),
        )
    }
}
