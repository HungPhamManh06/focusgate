package com.focusgate.app.ui

import android.app.Activity
import android.app.NotificationManager
import android.content.Intent
import android.net.Uri
import android.provider.Settings
import android.view.WindowManager
import com.focusgate.app.service.FlipToFocusController
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.MobileRpgEngine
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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.safeDrawing
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

@Composable
fun FocusSanctuaryOverlay(
    taskTitle: String,
    endsAtEpochMs: Long,
    startedAtEpochMs: Long = 0L,
    isOpenEnded: Boolean = false,
    totalDurationMs: Long = 25 * 60_000L,
    themePreset: String = "espresso",
    isVi: Boolean = false,
    onComplete: () -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    var minimalOledMode by remember { mutableStateOf(false) }
    var isFaceDown by remember { mutableStateOf(false) }
    var liftedGraceLeft by remember { mutableStateOf(0) }
    var liftedWasTriggered by remember { mutableStateOf(false) }
    var sanctuaryPausePicking by remember { mutableStateOf(false) }
    val flipEnabled = remember(context) { AgentPreferences.isFlipToFocusEnabled(context) }

    DisposableEffect(context, flipEnabled) {
        if (!flipEnabled) {
            onDispose {}
        } else {
            val ctrl = FlipToFocusController(context) { faceDown ->
                isFaceDown = faceDown
                if (faceDown) {
                    liftedGraceLeft = 0
                    liftedWasTriggered = false
                    sanctuaryPausePicking = false
                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                    val nm = context.getSystemService(NotificationManager::class.java)
                    if (nm != null && nm.isNotificationPolicyAccessGranted) {
                        runCatching {
                            nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
                        }
                    }
                } else {
                    liftedWasTriggered = true
                    liftedGraceLeft = 15
                }
            }
            ctrl.start()
            onDispose { ctrl.stop() }
        }
    }

    LaunchedEffect(liftedGraceLeft, liftedWasTriggered) {
        if (liftedGraceLeft > 0) {
            delay(1_000L)
            liftedGraceLeft -= 1
        } else if (liftedWasTriggered && !com.focusgate.app.util.FocusAlarm.checkDue(context)) {
            // Over 15s without pausing or flipping face-down -> CANCEL the session!
            liftedWasTriggered = false
            AgentPreferences.setActiveFocusRunning(context, false)
            AgentPreferences.setFlipFocusSessionActive(context, false)
            AgentPreferences.setActiveFocusEndsAt(context, 0L)
            com.focusgate.app.util.Notifications.cancelLiveFocusNotification(context)
            FocusGateWidgetProvider.updateAll(context)
            kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.IO).launch {
                runCatching { com.focusgate.app.util.PlanSyncManager.updateActiveRemoteFocusSession(context, "cancel") }
            }
            onDismiss()
        }
    }
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var breathingMode by remember { mutableStateOf(false) }
    var flipClockMode by remember { mutableStateOf(false) }
    val savedBreakEndsAt = remember(context) { AgentPreferences.getBreakEndsAtMs(context) }
    var breakEndsAtMs by remember { mutableLongStateOf(if (savedBreakEndsAt > System.currentTimeMillis()) savedBreakEndsAt else 0L) }
    var breakMode by remember { mutableStateOf(savedBreakEndsAt > System.currentTimeMillis()) }
    var dndActive by remember { mutableStateOf(false) }

    DisposableEffect(Unit) {
        val window = (context as? Activity)?.window
        window?.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
        onDispose {
            window?.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
            runCatching {
                val nm = context.getSystemService(NotificationManager::class.java)
                if (nm != null && nm.isNotificationPolicyAccessGranted && dndActive) {
                    nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL)
                }
            }
        }
    }

    LaunchedEffect(endsAtEpochMs) {
        while (true) {
            nowMs = System.currentTimeMillis()
            delay(1_000L)
        }
    }

    val activeEndsAt = if (breakMode && breakEndsAtMs > 0L) breakEndsAtMs else endsAtEpochMs
    val activeDuration = if (breakMode) 5 * 60_000L else totalDurationMs
    val totalSec = if (!breakMode && isOpenEnded && startedAtEpochMs > 0L) {
        ((nowMs - startedAtEpochMs).coerceAtLeast(0L) / 1000L).toInt()
    } else {
        ((activeEndsAt - nowMs).coerceAtLeast(0L) / 1000L).toInt()
    }
    val mm = totalSec / 60
    val ss = totalSec % 60
    val progress = if (!breakMode && isOpenEnded) {
        ((totalSec % 3600).toFloat() / 3600f).coerceIn(0.04f, 1f)
    } else if (activeDuration > 0L) {
        (1f - (totalSec * 1000f) / activeDuration.toFloat()).coerceIn(0f, 1f)
    } else {
        0f
    }
    val breakDone = breakMode && totalSec == 0

    LaunchedEffect(breakDone) {
        if (breakDone) {
            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
        }
    }

    val bgStops = if (minimalOledMode) {
        listOf(Color.Black, Color.Black, Color.Black)
    } else when (themePreset) {
        "espresso" -> listOf(Color(0xFF09140C), Color(0xFF060A07), Color(0xFF040705))
        "obsidian" -> listOf(Color(0xFF000000), Color(0xFF050508), Color(0xFF000000))
        "matcha" -> listOf(Color(0xFF102218), Color(0xFF0A1610), Color(0xFF060D09))
        "nordic" -> listOf(Color(0xFF0C182D), Color(0xFF08101E), Color(0xFF040812))
        "wellness" -> listOf(Color(0xFF164296), Color(0xFF103378), Color(0xFF0A2254))
        "velvet" -> listOf(Color(0xFF121436), Color(0xFF0B0C24), Color(0xFF060714))
        "smarthome" -> listOf(Color(0xFF040507), Color(0xFF080A0E), Color(0xFF040507))
        else -> listOf(Color(0xFF1C0E11), Color(0xFF110A0C), Color(0xFF080506))
    }
    val accent = if (breakMode) {
        Color(0xFF34D399)
    } else {
        when (themePreset) {
            "espresso" -> Color(0xFF86EFAC)
            "matcha" -> Color(0xFF74C69D)
            "nordic" -> Color(0xFF60A5FA)
            "wellness" -> Color(0xFFFACC15)
            "velvet" -> Color(0xFF7B7CFF)
            "smarthome" -> Color(0xFF2DD4BF)
            else -> Color(0xFFF87171)
        }
    }
    val onAccent = if (breakMode) {
        Color(0xFF042217)
    } else {
        when (themePreset) {
            "espresso" -> Color(0xFF062011)
            "matcha" -> Color(0xFF092215)
            "nordic" -> Color(0xFF081529)
            "wellness" -> Color(0xFF1C1402)
            "smarthome" -> Color(0xFF04231E)
            "velvet" -> Color.White
            else -> Color(0xFF120C0D)
        }
    }

    val infiniteTransition = rememberInfiniteTransition(label = "sanctuary_breath")
    val breathScale by infiniteTransition.animateFloat(
        initialValue = 0.72f,
        targetValue = 1.12f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 4000),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "sanctuary_breath_scale",
    )

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(
            usePlatformDefaultWidth = false,
            decorFitsSystemWindows = false,
        ),
    ) {
        Box(modifier = Modifier.fillMaxSize()) {
            if (themePreset == "smarthome") {
                VisionParticleBackdrop(modifier = Modifier.fillMaxSize())
            }
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .background(
                        if (themePreset == "smarthome") {
                            Brush.verticalGradient(
                                listOf(
                                    Color(0x66040507),
                                    Color(0x44080A0E),
                                    Color(0x77040507),
                                ),
                            )
                        } else {
                            Brush.verticalGradient(bgStops)
                        },
                    )
                    .windowInsetsPadding(WindowInsets.safeDrawing)
                    .padding(horizontal = 24.dp, vertical = 20.dp),
            ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .align(Alignment.TopCenter),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (isVi) "BUỒNG LÁI TẬP TRUNG" else "FOCUS SANCTUARY",
                    color = accent,
                    fontSize = 11.sp,
                    letterSpacing = 1.6.sp,
                    fontWeight = FontWeight.Bold,
                )
                TextButton(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        breakMode = !breakMode
                        if (breakMode) breakEndsAtMs = System.currentTimeMillis() + 5 * 60_000L
                    },
                ) {
                    Text(
                        if (breakMode) {
                            if (isVi) "Về Focus" else "Back to Focus"
                        } else {
                            if (isVi) "Nghỉ 5p" else "5m Break"
                        },
                        color = accent,
                    )
                }
                TextButton(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onDismiss()
                    },
                ) {
                    Text(if (isVi) "Thu nhỏ" else "Minimize", color = Color(0xFFD9CBCD))
                }
            }

            Column(
                modifier = Modifier.align(Alignment.Center),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                if (flipClockMode) {
                    Row(
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        listOf("%02d".format(mm), "%02d".format(ss)).forEach { pair ->
                            Box(
                                modifier = Modifier
                                    .size(width = 112.dp, height = 128.dp)
                                    .clip(RoundedCornerShape(22.dp))
                                    .background(Color.White.copy(alpha = 0.08f))
                                    .border(1.5.dp, accent.copy(alpha = 0.5f), RoundedCornerShape(22.dp)),
                                contentAlignment = Alignment.Center,
                            ) {
                                Text(
                                    text = pair,
                                    color = Color(0xFFFAF7F5),
                                    fontSize = 62.sp,
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                } else {
                    Box(
                        modifier = Modifier.size(240.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (breathingMode) {
                            Box(
                                modifier = Modifier
                                    .size(190.dp)
                                    .scale(breathScale)
                                    .clip(CircleShape)
                                    .background(accent.copy(alpha = 0.18f))
                                    .border(2.dp, accent.copy(alpha = 0.7f), CircleShape),
                            )
                        }
                        Canvas(modifier = Modifier.fillMaxSize()) {
                            // Ambient breathing halo behind the progress ring
                            drawCircle(
                                brush = Brush.radialGradient(
                                    colors = listOf(
                                        accent.copy(alpha = 0.22f * breathScale.coerceIn(0.75f, 1.0f)),
                                        accent.copy(alpha = 0.06f),
                                        Color.Transparent,
                                    ),
                                    radius = size.minDimension * 0.62f,
                                ),
                            )
                            val stroke = Stroke(width = 12.dp.toPx(), cap = StrokeCap.Round)
                            val glowStroke = Stroke(width = 20.dp.toPx(), cap = StrokeCap.Round)
                            val radius = size.minDimension / 2f
                            val centerPt = Offset(size.width / 2f, size.height / 2f)

                            // 12 radial precision tick marks
                            for (i in 0 until 12) {
                                val angleRad = (i * 30.0 - 90.0) * (PI / 180.0)
                                val innerR = radius - 18.dp.toPx()
                                val outerR = radius - 13.dp.toPx()
                                drawLine(
                                    color = Color.White.copy(alpha = if (i % 3 == 0) 0.28f else 0.12f),
                                    start = Offset(
                                        centerPt.x + (innerR * cos(angleRad)).toFloat(),
                                        centerPt.y + (innerR * sin(angleRad)).toFloat(),
                                    ),
                                    end = Offset(
                                        centerPt.x + (outerR * cos(angleRad)).toFloat(),
                                        centerPt.y + (outerR * sin(angleRad)).toFloat(),
                                    ),
                                    strokeWidth = if (i % 3 == 0) 2.dp.toPx() else 1.2.dp.toPx(),
                                    cap = StrokeCap.Round,
                                )
                            }

                            drawArc(
                                color = Color.White.copy(alpha = 0.10f),
                                startAngle = -90f,
                                sweepAngle = 360f,
                                useCenter = false,
                                style = stroke,
                            )
                            drawArc(
                                color = accent.copy(alpha = 0.22f),
                                startAngle = -90f,
                                sweepAngle = 360f * progress,
                                useCenter = false,
                                style = glowStroke,
                            )
                            drawArc(
                                color = accent,
                                startAngle = -90f,
                                sweepAngle = 360f * progress,
                                useCenter = false,
                                style = stroke,
                            )

                            // Glowing orbital tip at arc head
                            if (progress > 0.01f) {
                                val tipRad = (-90.0 + 360.0 * progress) * (PI / 180.0)
                                val tipOffset = Offset(
                                    centerPt.x + (radius * cos(tipRad)).toFloat(),
                                    centerPt.y + (radius * sin(tipRad)).toFloat(),
                                )
                                drawCircle(
                                    color = accent.copy(alpha = 0.42f),
                                    radius = 10.dp.toPx(),
                                    center = tipOffset,
                                )
                                drawCircle(
                                    color = Color.White,
                                    radius = 4.5.dp.toPx(),
                                    center = tipOffset,
                                )
                            }
                        }
                        Column(horizontalAlignment = Alignment.CenterHorizontally) {
                            Text(
                                text = "%02d:%02d".format(mm, ss),
                                color = Color(0xFFFAF7F5),
                                fontSize = 52.sp,
                                fontWeight = FontWeight.Bold,
                                letterSpacing = (-1).sp,
                            )
                            Text(
                                text = if (breathingMode) {
                                    if (breathScale >= 1.0f) {
                                        if (isVi) "Hít vào chậm 4s…" else "Inhale slowly 4s…"
                                    } else {
                                        if (isVi) "Thở ra nhẹ 4s…" else "Exhale gently 4s…"
                                    }
                                } else {
                                    if (isVi) "Màn hình luôn sáng" else "Screen stays awake"
                                },
                                color = if (breathingMode) accent else Color(0xFFB4A3A6),
                                fontSize = 12.sp,
                                fontWeight = if (breathingMode) FontWeight.Medium else FontWeight.Normal,
                            )
                        }
                    }
                }

                Spacer(Modifier.height(24.dp))

                Text(
                    text = taskTitle.takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
                        ?: if (isVi) "Phiên tập trung sâu" else "Deep Focus Sprint",
                    color = Color(0xFFFAF7F5),
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.SemiBold,
                    textAlign = TextAlign.Center,
                    modifier = Modifier.padding(horizontal = 12.dp),
                )

                Spacer(Modifier.height(14.dp))

                InteractiveGateBuddy(
                    size = 60.dp,
                    baseMood = if (breakMode) RobotMood.IDLE else RobotMood.FOCUS,
                    isVi = isVi,
                )

                Spacer(Modifier.height(18.dp))

                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    Row(
                        modifier = Modifier
                            .clip(RoundedCornerShape(999.dp))
                            .background(Color.White.copy(alpha = 0.07f))
                            .border(1.dp, Color.White.copy(alpha = 0.14f), RoundedCornerShape(999.dp))
                            .padding(horizontal = 6.dp, vertical = 4.dp),
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        TextButton(
                            onClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                flipClockMode = !flipClockMode
                            },
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (flipClockMode) accent.copy(alpha = 0.24f) else Color.Transparent),
                        ) {
                            Text(
                                text = if (flipClockMode) {
                                    if (isVi) "Vòng sáng" else "Arc"
                                } else {
                                    if (isVi) "Flip Clock" else "Flip"
                                },
                                color = if (flipClockMode) accent else Color(0xFFFAF7F5),
                                fontWeight = if (flipClockMode) FontWeight.Bold else FontWeight.Medium,
                            )
                        }
                        TextButton(
                            onClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                breathingMode = !breathingMode
                            },
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (breathingMode) accent.copy(alpha = 0.24f) else Color.Transparent),
                        ) {
                            Text(
                                text = if (breathingMode) {
                                    if (isVi) "Hít thở 4s" else "Breathing"
                                } else {
                                    if (isVi) "Nhịp thở" else "Breath"
                                },
                                color = if (breathingMode) accent else Color(0xFFFAF7F5),
                                fontWeight = if (breathingMode) FontWeight.Bold else FontWeight.Medium,
                            )
                        }
                        TextButton(
                            onClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                if (breakMode) {
                                    breakMode = false
                                    breakEndsAtMs = 0L
                                    AgentPreferences.setBreakEndsAtMs(context, 0L)
                                    AgentPreferences.setActiveFocusRunning(context, true)
                                    com.focusgate.app.util.Notifications.showLiveFocusNotification(
                                        context = context,
                                        taskTitle = taskTitle,
                                        endsAtEpochMs = endsAtEpochMs,
                                        isPaused = false,
                                    )
                                    FocusGateWidgetProvider.updateAll(context)
                                    kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.IO).launch {
                                        runCatching {
                                            com.focusgate.app.util.PlanSyncManager.updateActiveRemoteFocusSession(context, "resume")
                                        }
                                    }
                                } else {
                                    val newBreakEnds = System.currentTimeMillis() + 5 * 60_000L
                                    breakMode = true
                                    breakEndsAtMs = newBreakEnds
                                    liftedWasTriggered = false
                                    liftedGraceLeft = 0
                                    AgentPreferences.setBreakEndsAtMs(context, newBreakEnds)
                                    AgentPreferences.setActiveFocusRunning(context, false)
                                    AgentPreferences.setFlipFocusSessionActive(context, false)
                                    com.focusgate.app.util.Notifications.showLiveFocusNotification(
                                        context = context,
                                        taskTitle = if (isVi) "☕ Đang nghỉ 5 phút (Ngửa máy)" else "☕ 5-Min Break (Face-Up)",
                                        endsAtEpochMs = newBreakEnds,
                                        isPaused = false,
                                    )
                                    FocusGateWidgetProvider.updateAll(context)
                                    kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.IO).launch {
                                        runCatching {
                                            com.focusgate.app.util.PlanSyncManager.updateActiveRemoteFocusSession(context, "pause")
                                        }
                                    }
                                }
                            },
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (breakMode) accent.copy(alpha = 0.24f) else Color.Transparent),
                        ) {
                            Text(
                                text = if (breakMode) {
                                    if (isVi) "Tập trung" else "Focus"
                                } else {
                                    if (isVi) "☕ Nghỉ 5p" else "☕ 5m Break"
                                },
                                color = if (breakMode) accent else Color(0xFFFAF7F5),
                                fontWeight = if (breakMode) FontWeight.Bold else FontWeight.Medium,
                            )
                        }
                        TextButton(
                            onClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                val nm = context.getSystemService(NotificationManager::class.java)
                                if (nm != null && nm.isNotificationPolicyAccessGranted) {
                                    val next = !dndActive
                                    runCatching {
                                        nm.setInterruptionFilter(
                                            if (next) {
                                                NotificationManager.INTERRUPTION_FILTER_PRIORITY
                                            } else {
                                                NotificationManager.INTERRUPTION_FILTER_ALL
                                            },
                                        )
                                        dndActive = next
                                    }
                                } else {
                                    runCatching {
                                        val intent = Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS).apply {
                                            flags = Intent.FLAG_ACTIVITY_NEW_TASK
                                        }
                                        context.startActivity(intent)
                                    }
                                }
                            },
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (dndActive) accent.copy(alpha = 0.24f) else Color.Transparent),
                        ) {
                            Text(
                                text = if (dndActive) "🔕 DND ✓" else "🔕 DND",
                                color = if (dndActive) accent else Color(0xFFFAF7F5),
                                fontWeight = if (dndActive) FontWeight.Bold else FontWeight.Medium,
                            )
                        }
                        TextButton(
                            onClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                minimalOledMode = !minimalOledMode
                            },
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (minimalOledMode) accent.copy(alpha = 0.24f) else Color.Transparent),
                        ) {
                            Text(
                                text = if (minimalOledMode) "⬛ OLED ✓" else "⬛ OLED",
                                color = if (minimalOledMode) accent else Color(0xFFFAF7F5),
                                fontWeight = if (minimalOledMode) FontWeight.Bold else FontWeight.Medium,
                            )
                        }
                    }
                    if (flipEnabled) {
                        Text(
                            text = when {
                                isFaceDown -> if (isVi) "📱 Đang úp máy · Deep Focus + Auto-DND đang chạy!" else "📱 Face-down · Deep Focus + Auto-DND active!"
                                liftedGraceLeft > 0 -> if (isVi) "⏳ Bạn vừa ngửa máy (${liftedGraceLeft}s): úp xuống để tiếp tục, hoặc chọn Tạm dừng / Bỏ cuộc" else "⏳ Phone lifted (${liftedGraceLeft}s): flip back to continue, or Pause / Give up"
                                else -> if (isVi) "📱 Mẹo: Úp mặt điện thoại xuống bàn để tự bật Deep Focus" else "📱 Tip: Flip phone face-down for auto Deep Focus"
                            },
                            color = if (liftedGraceLeft > 0) Color(0xFFFBBF24) else if (isFaceDown) Color(0xFF34D399) else Color(0xFF94A3B8),
                            style = MaterialTheme.typography.labelSmall,
                            textAlign = TextAlign.Center,
                            modifier = Modifier.padding(horizontal = 12.dp),
                        )
                        if (liftedGraceLeft > 0) {
                            if (sanctuaryPausePicking) {
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    listOf(1, 2, 3, 5).forEach { mins ->
                                        OutlinedButton(
                                            onClick = {
                                                liftedWasTriggered = false
                                                liftedGraceLeft = 0
                                                sanctuaryPausePicking = false
                                                AgentPreferences.setActiveFocusRunning(context, false)
                                                AgentPreferences.setFlipFocusSessionActive(context, false)
                                                com.focusgate.app.util.Notifications.showLiveFocusNotification(
                                                    context = context,
                                                    taskTitle = if (isVi) "⏸ Tạm dừng ${mins}p · $taskTitle" else "⏸ Paused ${mins}m · $taskTitle",
                                                    endsAtEpochMs = System.currentTimeMillis() + mins * 60_000L,
                                                    isPaused = true,
                                                )
                                                FocusGateWidgetProvider.updateAll(context)
                                                kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.IO).launch {
                                                    runCatching { com.focusgate.app.util.PlanSyncManager.updateActiveRemoteFocusSession(context, "pause") }
                                                }
                                                onDismiss()
                                            },
                                        ) {
                                            Text(if (isVi) "${mins}p" else "${mins}m", color = Color(0xFFFDE68A), fontSize = 11.sp)
                                        }
                                    }
                                }
                            } else {
                                Row(
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    OutlinedButton(
                                        onClick = {
                                            liftedWasTriggered = false
                                            liftedGraceLeft = 0
                                        },
                                    ) {
                                        Text(if (isVi) "▶ Tiếp tục" else "▶ Continue", color = Color(0xFF34D399), fontSize = 11.sp)
                                    }
                                    OutlinedButton(
                                        onClick = { sanctuaryPausePicking = true },
                                    ) {
                                        Text(if (isVi) "⏸ Tạm dừng..." else "⏸ Pause...", color = Color(0xFFFDE68A), fontSize = 11.sp)
                                    }
                                    OutlinedButton(
                                        onClick = {
                                            liftedWasTriggered = false
                                            liftedGraceLeft = 0
                                            AgentPreferences.setActiveFocusRunning(context, false)
                                            AgentPreferences.setFlipFocusSessionActive(context, false)
                                            AgentPreferences.setActiveFocusEndsAt(context, 0L)
                                            com.focusgate.app.util.Notifications.cancelLiveFocusNotification(context)
                                            FocusGateWidgetProvider.updateAll(context)
                                            kotlinx.coroutines.CoroutineScope(kotlinx.coroutines.Dispatchers.IO).launch {
                                                runCatching { com.focusgate.app.util.PlanSyncManager.updateActiveRemoteFocusSession(context, "cancel") }
                                            }
                                            onDismiss()
                                        },
                                    ) {
                                        Text(if (isVi) "🏳️ Huỷ" else "🏳️ Cancel", color = Color(0xFFF87171), fontSize = 11.sp)
                                    }
                                }
                            }
                        }
                    }
                    if (minimalOledMode) {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            OutlinedButton(
                                onClick = {
                                    runCatching {
                                        context.startActivity(
                                            Intent(Intent.ACTION_DIAL).apply {
                                                flags = Intent.FLAG_ACTIVITY_NEW_TASK
                                            },
                                        )
                                    }
                                },
                            ) {
                                Text(if (isVi) "📞 Gọi" else "📞 Phone", color = Color(0xFFE2E8F0), fontSize = 11.sp)
                            }
                            OutlinedButton(
                                onClick = {
                                    runCatching {
                                        context.startActivity(
                                            Intent(Intent.ACTION_MAIN).apply {
                                                addCategory(Intent.CATEGORY_APP_MESSAGING)
                                                flags = Intent.FLAG_ACTIVITY_NEW_TASK
                                            },
                                        )
                                    }
                                },
                            ) {
                                Text(if (isVi) "💬 Tin nhắn" else "💬 SMS", color = Color(0xFFE2E8F0), fontSize = 11.sp)
                            }
                            OutlinedButton(
                                onClick = {
                                    runCatching {
                                        context.startActivity(
                                            Intent(Intent.ACTION_VIEW, Uri.parse("geo:0,0")).apply {
                                                flags = Intent.FLAG_ACTIVITY_NEW_TASK
                                            },
                                        )
                                    }
                                },
                            ) {
                                Text(if (isVi) "🗺️ Bản đồ" else "🗺️ Maps", color = Color(0xFFE2E8F0), fontSize = 11.sp)
                            }
                        }
                    }
                    if (breakDone) {
                        Text(
                            text = if (isVi) {
                                "✨ Hết giờ nghỉ 5p — Sẵn sàng quay lại tập trung!"
                            } else {
                                "✨ 5m break complete — Ready to resume focus!"
                            },
                            color = Color(0xFF34D399),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.SemiBold,
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(Color(0xFF10B981).copy(alpha = 0.16f))
                                .border(1.dp, Color(0xFF34D399).copy(alpha = 0.35f), RoundedCornerShape(999.dp))
                                .padding(horizontal = 14.dp, vertical = 6.dp),
                        )
                    }
                    Button(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            if (com.focusgate.app.util.FocusAlarm.checkDue(context)) return@Button
                            val mins = ((totalDurationMs / 60_000L).toInt()).coerceIn(5, 120)
                            MobileRpgEngine.recordFocusWin(context, mins)
                            FocusGateWidgetProvider.updateAll(context)
                            onComplete()
                        },
                        shape = RoundedCornerShape(999.dp),
                        colors = ButtonDefaults.buttonColors(
                            containerColor = accent,
                            contentColor = onAccent,
                        ),
                    ) {
                        val pctSuffix = if (!breakMode && !isOpenEnded) {
                            " · ${(progress * 100).toInt().coerceIn(0, 100)}%"
                        } else {
                            ""
                        }
                        Text(
                            text = if (isVi) "Hoàn thành phiên$pctSuffix" else "Complete Sprint$pctSuffix",
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 2.dp),
                        )
                    }
                }
            }
        }
        }
    }
}
