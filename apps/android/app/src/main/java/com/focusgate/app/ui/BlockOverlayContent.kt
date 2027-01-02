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
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.lerp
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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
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
    val bot = com.focusgate.app.util.GateBot.settings(context)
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

    val scroll = rememberScrollState()
    LaunchedEffect(confirmEmergency) {
        if (confirmEmergency) {
            androidx.compose.runtime.withFrameNanos { }
            scroll.animateScrollTo(scroll.maxValue)
        }
    }
    val compact = androidx.compose.ui.platform.LocalDensity.current.fontScale > 1.2f ||
        androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 360
    val colors = MaterialTheme.colorScheme
    val dark = colors.background.luminance() < .45f
    val overlayAccent = if (dark) Color(0xFF97EBD8) else Color(0xFF006B5B)
    val overlayOnAccent = if (dark) Color(0xFF092F2A) else Color.White
    val glass = colors.surface.copy(alpha = .64f)
    val edge = colors.onSurface.copy(alpha = .12f)
    // The activity and overlay must fully obscure the blocked app, including behind glass.
    val base = colors.background.copy(alpha = 1f)
    val background = Brush.verticalGradient(
        listOf(lerp(base, Color(0xFF7296ED), .18f), lerp(base, overlayAccent, .06f), base),
    )
    Box(Modifier.fillMaxSize().background(background), contentAlignment = Alignment.TopCenter) {
        Column(
            modifier = Modifier
                .windowInsetsPadding(WindowInsets.safeDrawing)
                .widthIn(max = 520.dp)
                .fillMaxSize()
                .verticalScroll(scroll)
                .padding(horizontal = if (compact) 16.dp else 22.dp, vertical = 20.dp),
            verticalArrangement = Arrangement.Center,
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Row(
                modifier = Modifier
                    .clip(CircleShape)
                    .background(glass)
                    .border(1.dp, edge, CircleShape)
                    .padding(start = 8.dp, end = 18.dp, top = 2.dp, bottom = 2.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                if (bot.enabled("block") && bot.enabled("mascot")) GateBotEmblem(Modifier.size(38.dp))
                Text("FocusGate", color = colors.onSurface, fontSize = 15.sp, fontWeight = FontWeight.SemiBold)
            }
            Canvas(Modifier.padding(top = 16.dp).size(if (compact) 62.dp else 80.dp)) {
                val u = size.width / 80f
                drawCircle(overlayAccent.copy(alpha = .12f), radius = 36 * u * breathScale)
                drawCircle(overlayAccent.copy(alpha = .32f), radius = 39 * u, style = Stroke(u))
                drawArc(overlayAccent, 180f, 180f, false, Offset(30*u, 19*u), Size(20*u, 24*u), style = Stroke(4*u))
                drawLine(overlayAccent, Offset(30*u, 31*u), Offset(30*u, 36*u), 4*u)
                drawLine(overlayAccent, Offset(50*u, 31*u), Offset(50*u, 36*u), 4*u)
                drawRoundRect(overlayAccent, Offset(23*u, 34*u), Size(34*u, 27*u), CornerRadius(7*u))
                drawCircle(overlayOnAccent, 3*u, Offset(40*u, 46*u))
                drawLine(overlayOnAccent, Offset(40*u, 46*u), Offset(40*u, 53*u), 3*u)
            }
            Text(
                text = when {
                    isIntentGateMode -> if (isVi) "Dừng một nhịp" else "Take a moment"
                    isBedtimeMode -> if (isVi) "Đến giờ nghỉ" else "Time for rest"
                    else -> if (isVi) "Đang khóa ứng dụng" else "App locked"
                },
                color = colors.onSurface,
                style = if (compact) MaterialTheme.typography.titleLarge else MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
                modifier = Modifier.padding(top = 10.dp, bottom = 4.dp),
            )
            Text(
                text = when {
                    isIntentGateMode -> if (isVi) "Bạn muốn mở $appLabel để làm gì?" else "Why open $appLabel now?"
                    isBedtimeMode -> if (isVi) "$appLabel đang tạm dừng trong giờ ngủ." else "$appLabel is paused for bedtime."
                    isVi -> "$appLabel đang tạm dừng để bạn tập trung."
                    else -> "$appLabel is paused to help you focus."
                },
                color = colors.onSurfaceVariant,
                style = MaterialTheme.typography.bodyMedium,
                textAlign = TextAlign.Center,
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
                                "Còn $pendingMustDoCount việc bắt buộc hôm nay"
                            } else {
                                "$pendingMustDoCount Must-do task${if (pendingMustDoCount == 1) "" else "s"} remain today"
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

            if (topPriorityTask.isNotBlank() || planSummary.isNotBlank()) {
                Column(
                    Modifier.fillMaxWidth().padding(top = 18.dp)
                        .clip(RoundedCornerShape(24.dp))
                        .background(glass)
                        .border(1.dp, edge, RoundedCornerShape(24.dp))
                        .padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    if (topPriorityTask.isNotBlank()) {
                        Text(if (isVi) "VIỆC ƯU TIÊN" else "UP NEXT", color = overlayAccent,
                            style = MaterialTheme.typography.labelMedium, letterSpacing = 1.sp)
                        Text(topPriorityTask, color = colors.onSurface, fontWeight = FontWeight.SemiBold,
                            style = MaterialTheme.typography.titleMedium)
                    }
                    if (planSummary.isNotBlank()) {
                        Text(planSummary, color = colors.onSurfaceVariant, style = MaterialTheme.typography.bodyMedium)
                    }
                }
            }

            if (!showBedtimeTaskReminder) {
                Button(
                    onClick = onOpenFocusGate,
                    modifier = Modifier.fillMaxWidth().padding(top = 16.dp).heightIn(min = 52.dp),
                    colors = ButtonDefaults.buttonColors(containerColor = overlayAccent, contentColor = overlayOnAccent),
                ) {
                    Text(if (isVi) "Quay lại FocusGate" else "Open FocusGate & finish tasks",
                        fontSize = 16.sp, fontWeight = FontWeight.SemiBold, textAlign = TextAlign.Center)
                }
            }

            TextButton(onClick = onBackHome, modifier = Modifier.fillMaxWidth()) {
                Text(if (isVi) "Về màn hình chính" else "Back to home", color = colors.onSurface)
            }
            if (onQuickFocus15 != null) {
                OutlinedButton(
                    onClick = onQuickFocus15,
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 10.dp),
                ) {
                    Text(
                        if (isVi) "Tập trung 15 phút" else "Focus for 15 minutes",
                        color = overlayAccent,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }

            Text(
                if (isVi) "Điều gì khiến bạn mở ứng dụng?" else "What brought you here?",
                style = MaterialTheme.typography.bodyMedium, color = colors.onSurfaceVariant,
                modifier = Modifier.padding(top = 8.dp),
            )
            androidx.compose.foundation.layout.FlowRow(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 12.dp),
                horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
                verticalArrangement = Arrangement.spacedBy(6.dp),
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
                            fontSize = 13.sp,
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
                        "$phaseText (${breathPauseLeft}s)"
                    } else if (breathCompleted) {
                        if (isVi) "✓ Đã cắt cơn bốc đồng · Quay lại làm việc nhé!" else "✓ Impulse calmed · Ready to refocus!"
                    } else {
                        if (!bot.enabled("block")) (if (isVi) "Thở chậm · 30 giây" else "Breathe · 30s")
                        else if (isVi) "Thở cùng GateBot · 30 giây" else "Breathe with GateBot · 30s"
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
                color = glass,
                shape = RoundedCornerShape(24.dp),
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(top = 12.dp)
                    .border(1.dp, edge, RoundedCornerShape(24.dp)),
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
                            text = bossName,
                            modifier = Modifier.weight(1f).padding(end = 8.dp),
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
                        color = overlayAccent,
                        trackColor = colors.onSurface.copy(alpha = 0.14f),
                    )
                    Button(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            onBackHome()
                        },
                        colors = ButtonDefaults.buttonColors(
                            containerColor = overlayAccent.copy(alpha = .12f),
                            contentColor = overlayAccent,
                        ),
                        modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    ) {
                        Text(
                            text = if (isIntentGateMode) {
                                if (isVi) "Bỏ qua · +10 xu · −50 HP"
                                else "Skip · +10 coins · −50 HP"
                            } else {
                                if (isVi) "Quay lại · +15 xu · −80 HP · +WIS"
                                else "Refocus · +15 coins · −80 HP"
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

        }
    }
}
