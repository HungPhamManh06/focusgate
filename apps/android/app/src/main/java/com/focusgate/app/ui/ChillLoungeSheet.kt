package com.focusgate.app.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.CubicBezierEasing
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.ceil
import kotlin.math.cos
import kotlin.math.sin

private enum class ChillTab { BREATHE, BUBBLES, WOODBLOCK, WORRY }

private enum class BreathPhaseKind { INHALE, HOLD, EXHALE, REST }

private data class BreathStep(
    val labelEn: String,
    val labelVi: String,
    val seconds: Int,
    val kind: BreathPhaseKind,
    val targetScale: Float,
)

private enum class BreathMode(
    val icon: String,
    val labelEn: String,
    val labelVi: String,
    val benefitEn: String,
    val benefitVi: String,
    val steps: List<BreathStep>,
) {
    BOX(
        icon = "🟦",
        labelEn = "Box 4-4-4-4",
        labelVi = "Box 4-4-4-4",
        benefitEn = "Balance & razor focus",
        benefitVi = "Cân bằng & tập trung sâu",
        steps = listOf(
            BreathStep("Inhale", "Hít vào", 4, BreathPhaseKind.INHALE, 1.0f),
            BreathStep("Hold", "Giữ hơi", 4, BreathPhaseKind.HOLD, 1.0f),
            BreathStep("Exhale", "Thở ra", 4, BreathPhaseKind.EXHALE, 0.48f),
            BreathStep("Rest", "Thả lỏng", 4, BreathPhaseKind.REST, 0.48f),
        ),
    ),
    RELAX(
        icon = "🌙",
        labelEn = "4-7-8 Calm",
        labelVi = "4-7-8 Dịu tâm",
        benefitEn = "Deep anxiety relief & sleep",
        benefitVi = "Giảm lo âu & dịu thần kinh",
        steps = listOf(
            BreathStep("Inhale", "Hít vào", 4, BreathPhaseKind.INHALE, 1.0f),
            BreathStep("Hold", "Giữ hơi", 7, BreathPhaseKind.HOLD, 1.0f),
            BreathStep("Exhale", "Thở ra", 8, BreathPhaseKind.EXHALE, 0.46f),
        ),
    ),
    SIGH(
        icon = "🌬️",
        labelEn = "2-1-6 Sigh",
        labelVi = "Thở dài 2-1-6",
        benefitEn = "Instant stress reset",
        benefitVi = "Xả stress tức thì",
        steps = listOf(
            BreathStep("Inhale", "Hít sâu", 2, BreathPhaseKind.INHALE, 0.80f),
            BreathStep("Top-up", "Hít thêm", 1, BreathPhaseKind.INHALE, 1.0f),
            BreathStep("Exhale", "Thở chậm", 6, BreathPhaseKind.EXHALE, 0.46f),
        ),
    ),
    COHERENT(
        icon = "💚",
        labelEn = "Coherent 5-5",
        labelVi = "Nhịp tim 5-5",
        benefitEn = "Heart-brain resonance",
        benefitVi = "Điều hòa nhịp tim êm ái",
        steps = listOf(
            BreathStep("Inhale", "Hít vào", 5, BreathPhaseKind.INHALE, 1.0f),
            BreathStep("Exhale", "Thở ra", 5, BreathPhaseKind.EXHALE, 0.48f),
        ),
    ),
    ENERGY(
        icon = "⚡",
        labelEn = "Boost 4-2-4",
        labelVi = "Nạp lực 4-2-4",
        benefitEn = "Quick midday alertness",
        benefitVi = "Tỉnh táo nhanh giữa buổi",
        steps = listOf(
            BreathStep("Inhale", "Hít mạnh", 4, BreathPhaseKind.INHALE, 1.0f),
            BreathStep("Hold", "Giữ", 2, BreathPhaseKind.HOLD, 1.0f),
            BreathStep("Exhale", "Thở dứt", 4, BreathPhaseKind.EXHALE, 0.50f),
        ),
    ),
    DEEP(
        icon = "🪷",
        labelEn = "Deep 6-2-8-2",
        labelVi = "Sâu 6-2-8-2",
        benefitEn = "Full-body release",
        benefitVi = "Thư giãn sâu toàn thân",
        steps = listOf(
            BreathStep("Inhale", "Hít sâu", 6, BreathPhaseKind.INHALE, 1.0f),
            BreathStep("Hold", "Giữ êm", 2, BreathPhaseKind.HOLD, 1.0f),
            BreathStep("Exhale", "Thở hết", 8, BreathPhaseKind.EXHALE, 0.46f),
            BreathStep("Rest", "Tĩnh lặng", 2, BreathPhaseKind.REST, 0.46f),
        ),
    ),
}

/**
 * FocusGate v58.0: Native Android Chill Lounge BottomSheet
 * - Aurora Breathing Lotus (4-4-4-4 & 4-7-8) with gentle phase-change haptics
 * - 3D Haptic Bubble Wrap (4x5) with auto-refill and pop counter
 */
@Composable
fun ChillLoungeSheetContent(
    isVi: Boolean,
    onDismiss: () -> Unit,
) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val haptic = LocalHapticFeedback.current
    var activeTab by remember { mutableStateOf(ChillTab.BREATHE) }
    var breakPresetMin by remember { mutableIntStateOf(5) }
    var breakSecLeft by remember { mutableIntStateOf(5 * 60) }
    var breakRunning by remember { mutableStateOf(false) }
    var breakFinished by remember { mutableStateOf(false) }

    LaunchedEffect(breakRunning, breakPresetMin) {
        if (!breakRunning) return@LaunchedEffect
        breakFinished = false
        while (breakRunning && breakSecLeft > 0) {
            delay(1_000L)
            breakSecLeft -= 1
        }
        if (breakRunning && breakSecLeft == 0) {
            breakRunning = false
            breakFinished = true
            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
            delay(220L)
            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = tr("Chill Lounge", "Trạm Xả Hơi"),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = if (breakFinished) {
                        tr("Break done — ready for your next sprint!", "Hết giờ nghỉ — sẵn sàng tập trung tiếp!")
                    } else {
                        tr(
                            "Take a mindful tactile reset before your next sprint.",
                            "Nghỉ ngắn để hạ căng thẳng trước phiên tập trung tiếp theo.",
                        )
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = if (breakFinished) {
                        MaterialTheme.colorScheme.primary
                    } else {
                        MaterialTheme.colorScheme.onSurfaceVariant
                    },
                )
            }
        }

        Spacer(Modifier.height(10.dp))

        // Break Guard Mini Bar (3m / 5m / 10m)
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            border = BorderStroke(
                1.dp,
                if (breakRunning) {
                    MaterialTheme.colorScheme.primary.copy(alpha = 0.45f)
                } else {
                    MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f)
                },
            ),
        ) {
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    val mm = breakSecLeft / 60
                    val ss = breakSecLeft % 60
                    Text(
                        text = String.format("⏱ %02d:%02d", mm, ss),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = if (breakRunning) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface,
                    )
                    listOf(3, 5, 10).forEach { mins ->
                        val picked = breakPresetMin == mins
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = if (picked) {
                                MaterialTheme.colorScheme.primaryContainer
                            } else {
                                MaterialTheme.colorScheme.surface
                            },
                            onClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                breakPresetMin = mins
                                breakSecLeft = mins * 60
                                breakRunning = false
                                breakFinished = false
                            },
                        ) {
                            Text(
                                text = if (isVi) "${mins}p" else "${mins}m",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = if (picked) FontWeight.Bold else FontWeight.Medium,
                                color = if (picked) {
                                    MaterialTheme.colorScheme.onPrimaryContainer
                                } else {
                                    MaterialTheme.colorScheme.onSurfaceVariant
                                },
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            )
                        }
                    }
                }
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (breakRunning) {
                        MaterialTheme.colorScheme.surface
                    } else {
                        MaterialTheme.colorScheme.primary
                    },
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        if (breakSecLeft == 0) breakSecLeft = breakPresetMin * 60
                        breakRunning = !breakRunning
                    },
                ) {
                    Text(
                        text = if (breakRunning) tr("Pause", "Dừng") else tr("Start", "Đếm giờ"),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = if (breakRunning) {
                            MaterialTheme.colorScheme.onSurface
                        } else {
                            MaterialTheme.colorScheme.onPrimary
                        },
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                    )
                }
            }
        }

        Spacer(Modifier.height(12.dp))

        // Tab Switcher
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surfaceContainerHighest)
                .padding(4.dp),
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            listOf(
                ChillTab.BREATHE to tr("Lotus", "Hoa Sen"),
                ChillTab.BUBBLES to tr("Bubbles", "Bóng"),
                ChillTab.WOODBLOCK to tr("Wood", "Mõ Gỗ"),
                ChillTab.WORRY to tr("Burn", "Đốt Lo"),
            ).forEach { (tab, label) ->
                val selected = activeTab == tab
                Surface(
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(12.dp),
                    color = if (selected) MaterialTheme.colorScheme.primary else Color.Transparent,
                    onClick = { activeTab = tab },
                ) {
                    Box(
                        modifier = Modifier.padding(vertical = 9.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Text(
                            text = label,
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                            color = if (selected) {
                                MaterialTheme.colorScheme.onPrimary
                            } else {
                                MaterialTheme.colorScheme.onSurfaceVariant
                            },
                        )
                    }
                }
            }
        }

        Spacer(Modifier.height(16.dp))

        when (activeTab) {
            ChillTab.BREATHE -> BreathingLotusSection(isVi = isVi)
            ChillTab.BUBBLES -> HapticBubbleWrapSection(isVi = isVi)
            ChillTab.WOODBLOCK -> HapticWoodblockSection(isVi = isVi)
            ChillTab.WORRY -> WorryDissolverSection(isVi = isVi)
        }

        Spacer(Modifier.height(16.dp))

        OutlinedButton(
            onClick = onDismiss,
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp),
        ) {
            Text(tr("Back to Focus", "Quay lại tập trung"))
        }

        Spacer(Modifier.height(12.dp))
    }
}

@Composable
private fun BreathingLotusSection(isVi: Boolean) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val haptic = LocalHapticFeedback.current
    var mode by remember { mutableStateOf(BreathMode.BOX) }
    var running by remember { mutableStateOf(false) }
    var phaseIndex by remember { mutableIntStateOf(0) }
    var secondsLeft by remember { mutableIntStateOf(mode.steps.first().seconds) }
    var completedCycles by remember { mutableIntStateOf(0) }

    val currentStep = mode.steps[phaseIndex % mode.steps.size]
    val outerBloom = remember { Animatable(0.20f) }
    val mainBloom = remember { Animatable(0.16f) }
    val innerBloom = remember { Animatable(0.12f) }
    var phaseProgress by remember { mutableFloatStateOf(0f) }

    // Constant-speed orbital rotation so toggling Start/Pause never resets or jerks
    val infiniteTransition = rememberInfiniteTransition(label = "lotus_orbit")
    val continuousOrbit by infiniteTransition.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 44_000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "orbit_deg",
    )

    fun sineEase(t: Float): Float =
        (0.5 - 0.5 * cos(PI * t.coerceIn(0f, 1f).toDouble())).toFloat()

    fun staggeredWindow(p: Float, start: Float, end: Float): Float =
        ((p - start) / (end - start)).coerceIn(0f, 1f)

    LaunchedEffect(running, mode) {
        if (!running) {
            phaseIndex = 0
            secondsLeft = mode.steps.first().seconds
            phaseProgress = 0f
            outerBloom.animateTo(0.20f, animationSpec = tween(600, easing = FastOutSlowInEasing))
            mainBloom.animateTo(0.16f, animationSpec = tween(600, easing = FastOutSlowInEasing))
            innerBloom.animateTo(0.12f, animationSpec = tween(600, easing = FastOutSlowInEasing))
            return@LaunchedEffect
        }
        var idx = 0
        while (running) {
            phaseIndex = idx
            val step = mode.steps[idx]
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            val fromOuter = outerBloom.value
            val fromMain = mainBloom.value
            val fromInner = innerBloom.value
            val toBloom = ((step.targetScale - 0.46f) / (1.0f - 0.46f)).coerceIn(0.08f, 1f)
            val isInhale = step.kind == BreathPhaseKind.INHALE
            val isHoldOrRest = step.kind == BreathPhaseKind.HOLD || step.kind == BreathPhaseKind.REST
            val totalNs = step.seconds * 1_000_000_000L
            val startNs = withFrameNanos { it }

            while (running) {
                val nowNs = withFrameNanos { it }
                val elapsedNs = (nowNs - startNs).coerceAtLeast(0L)
                val p = (elapsedNs.toDouble() / totalNs.toDouble()).toFloat().coerceIn(0f, 1f)
                phaseProgress = p
                val remainingSec = ceil(((totalNs - elapsedNs).coerceAtLeast(0L)) / 1_000_000_000.0).toInt()
                secondsLeft = remainingSec.coerceIn(1, step.seconds)

                if (isHoldOrRest) {
                    // Gentle living wave during Hold / Rest that returns smoothly to exact rest at p = 1
                    val wave = (sin(p * 2.0 * PI) * 0.032).toFloat()
                    outerBloom.snapTo((toBloom + wave * 0.7f).coerceIn(0.06f, 1.04f))
                    mainBloom.snapTo((toBloom + wave).coerceIn(0.06f, 1.04f))
                    innerBloom.snapTo((toBloom + wave * 1.2f).coerceIn(0.06f, 1.05f))
                } else {
                    val tOuter = sineEase(staggeredWindow(p, if (isInhale) 0.00f else 0.10f, if (isInhale) 0.90f else 1.00f))
                    val tMain = sineEase(staggeredWindow(p, 0.05f, 0.95f))
                    val tInner = sineEase(staggeredWindow(p, if (isInhale) 0.10f else 0.00f, if (isInhale) 1.00f else 0.90f))
                    outerBloom.snapTo(fromOuter + (toBloom - fromOuter) * tOuter)
                    mainBloom.snapTo(fromMain + (toBloom - fromMain) * tMain)
                    innerBloom.snapTo(fromInner + (toBloom - fromInner) * tInner)
                }

                if (elapsedNs >= totalNs) break
            }
            idx = (idx + 1) % mode.steps.size
            if (idx == 0) completedCycles += 1
        }
    }

    val phaseAccent by animateColorAsState(
        targetValue = when {
            !running -> MaterialTheme.colorScheme.primary
            currentStep.kind == BreathPhaseKind.INHALE -> Color(0xFF10B981)
            currentStep.kind == BreathPhaseKind.HOLD -> Color(0xFFF59E0B)
            currentStep.kind == BreathPhaseKind.EXHALE -> Color(0xFF818CF8)
            else -> Color(0xFF38BDF8)
        },
        animationSpec = tween(durationMillis = 700),
        label = "lotus_phase_color",
    )
    val secondaryAccent by animateColorAsState(
        targetValue = when {
            !running -> MaterialTheme.colorScheme.secondary
            currentStep.kind == BreathPhaseKind.INHALE -> Color(0xFF34D399)
            currentStep.kind == BreathPhaseKind.HOLD -> Color(0xFFFBBF24)
            currentStep.kind == BreathPhaseKind.EXHALE -> Color(0xFFA78BFA)
            else -> Color(0xFF7DD3FC)
        },
        animationSpec = tween(durationMillis = 700),
        label = "lotus_secondary_color",
    )

    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        LazyRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            contentPadding = PaddingValues(horizontal = 2.dp),
        ) {
            items(BreathMode.entries) { option ->
                val selected = mode == option
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (selected) {
                        MaterialTheme.colorScheme.primaryContainer
                    } else {
                        MaterialTheme.colorScheme.surfaceContainerHigh
                    },
                    border = BorderStroke(
                        1.dp,
                        if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                    ),
                    onClick = {
                        mode = option
                        phaseIndex = 0
                        secondsLeft = option.steps.first().seconds
                    },
                ) {
                    Text(
                        text = "${option.icon} ${if (isVi) option.labelVi else option.labelEn}",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.SemiBold,
                        color = if (selected) {
                            MaterialTheme.colorScheme.onPrimaryContainer
                        } else {
                            MaterialTheme.colorScheme.onSurfaceVariant
                        },
                        maxLines = 1,
                        modifier = Modifier.padding(horizontal = 13.dp, vertical = 7.dp),
                    )
                }
            }
        }

        Text(
            text = if (isVi) mode.benefitVi else mode.benefitEn,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        val coreSurfaceColor = MaterialTheme.colorScheme.surface.copy(alpha = 0.90f)
        val coreTextColor = MaterialTheme.colorScheme.onSurface

        Box(
            modifier = Modifier.size(234.dp),
            contentAlignment = Alignment.Center,
        ) {
            Canvas(modifier = Modifier.size(234.dp)) {
                val center = Offset(size.width / 2f, size.height / 2f)
                val maxBaseR = size.minDimension * 0.43f

                fun lotusPetalPath(baseOffset: Float, length: Float, halfWidth: Float): Path {
                    val tipY = center.y - baseOffset - length
                    val rootY = center.y - baseOffset
                    val midY = center.y - baseOffset - length * 0.46f
                    return Path().apply {
                        moveTo(center.x, rootY)
                        cubicTo(
                            center.x - halfWidth * 1.15f, midY,
                            center.x - halfWidth * 0.72f, tipY + length * 0.18f,
                            center.x, tipY,
                        )
                        cubicTo(
                            center.x + halfWidth * 0.72f, tipY + length * 0.18f,
                            center.x + halfWidth * 1.15f, midY,
                            center.x, rootY,
                        )
                        close()
                    }
                }

                // Soft atmospheric aura glow
                val auraR = maxBaseR * (0.72f + 0.65f * mainBloom.value)
                drawCircle(
                    brush = Brush.radialGradient(
                        colors = listOf(phaseAccent.copy(alpha = 0.26f), Color.Transparent),
                        center = center,
                        radius = auraR,
                    ),
                    radius = auraR,
                    center = center,
                )

                // Breath guide ring around the lotus
                val ringR = size.minDimension * 0.46f
                drawCircle(
                    color = phaseAccent.copy(alpha = 0.14f),
                    radius = ringR,
                    center = center,
                    style = Stroke(width = 3.dp.toPx()),
                )
                if (running) {
                    drawArc(
                        color = phaseAccent.copy(alpha = 0.88f),
                        startAngle = -90f,
                        sweepAngle = (phaseProgress * 360f).coerceIn(4f, 360f),
                        useCenter = false,
                        topLeft = Offset(center.x - ringR, center.y - ringR),
                        size = Size(ringR * 2f, ringR * 2f),
                        style = Stroke(width = 3.5.dp.toPx(), cap = StrokeCap.Round),
                    )
                    // Calming exhale mist ripple
                    if (currentStep.kind == BreathPhaseKind.EXHALE) {
                        val rippleR = maxBaseR * (0.55f + 0.50f * phaseProgress)
                        drawCircle(
                            color = phaseAccent.copy(alpha = (1f - phaseProgress) * 0.35f),
                            radius = rippleR,
                            center = center,
                            style = Stroke(width = 2.dp.toPx()),
                        )
                    }
                }

                // Layer 1 (Outer): 10 pointed sepals fanning out smoothly on Inhale
                val outerLen = maxBaseR * (0.42f + 0.52f * outerBloom.value)
                val outerW = maxBaseR * (0.16f + 0.14f * outerBloom.value)
                val outerRoot = maxBaseR * (0.10f + 0.08f * outerBloom.value)
                rotate(degrees = continuousOrbit * 0.35f, pivot = center) {
                    val path = lotusPetalPath(outerRoot, outerLen, outerW)
                    for (i in 0 until 10) {
                        rotate(degrees = i * 36f, pivot = center) {
                            drawPath(
                                path = path,
                                brush = Brush.verticalGradient(
                                    colors = listOf(
                                        secondaryAccent.copy(alpha = 0.34f),
                                        phaseAccent.copy(alpha = 0.08f),
                                    ),
                                    startY = center.y - outerRoot - outerLen,
                                    endY = center.y - outerRoot,
                                ),
                            )
                        }
                    }
                }

                // Layer 2 (Middle): 8 main curved lotus petals with luminous rim highlights
                val mainLen = maxBaseR * (0.38f + 0.48f * mainBloom.value)
                val mainW = maxBaseR * (0.20f + 0.15f * mainBloom.value)
                val mainRoot = maxBaseR * (0.08f + 0.07f * mainBloom.value)
                rotate(degrees = continuousOrbit * 0.75f + 18f, pivot = center) {
                    val path = lotusPetalPath(mainRoot, mainLen, mainW)
                    for (i in 0 until 8) {
                        rotate(degrees = i * 45f, pivot = center) {
                            drawPath(
                                path = path,
                                brush = Brush.verticalGradient(
                                    colors = listOf(
                                        phaseAccent.copy(alpha = if (i % 2 == 0) 0.54f else 0.38f),
                                        secondaryAccent.copy(alpha = 0.16f),
                                    ),
                                    startY = center.y - mainRoot - mainLen,
                                    endY = center.y - mainRoot,
                                ),
                            )
                            drawPath(
                                path = path,
                                color = Color.White.copy(alpha = 0.18f),
                                style = Stroke(width = 1.dp.toPx()),
                            )
                        }
                    }
                }

                // Layer 3 (Inner): 6 glowing crown petals counter-rotating gently
                val innerLen = maxBaseR * (0.30f + 0.36f * innerBloom.value)
                val innerW = maxBaseR * (0.14f + 0.11f * innerBloom.value)
                val innerRoot = maxBaseR * 0.06f
                rotate(degrees = -continuousOrbit * 0.55f, pivot = center) {
                    val path = lotusPetalPath(innerRoot, innerLen, innerW)
                    for (i in 0 until 6) {
                        rotate(degrees = i * 60f, pivot = center) {
                            drawPath(
                                path = path,
                                brush = Brush.verticalGradient(
                                    colors = listOf(
                                        Color.White.copy(alpha = 0.40f),
                                        phaseAccent.copy(alpha = 0.24f),
                                    ),
                                    startY = center.y - innerRoot - innerLen,
                                    endY = center.y - innerRoot,
                                ),
                            )
                        }
                    }
                }

                // High-contrast frosted medallion behind countdown text so seconds are always crystal clear
                val coreR = size.minDimension * 0.185f
                drawCircle(
                    color = coreSurfaceColor,
                    radius = coreR,
                    center = center,
                )
                drawCircle(
                    color = phaseAccent.copy(alpha = 0.72f),
                    radius = coreR,
                    center = center,
                    style = Stroke(width = 1.6.dp.toPx()),
                )
            }

            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                Text(
                    text = if (running) {
                        if (isVi) currentStep.labelVi else currentStep.labelEn
                    } else {
                        tr("Ready", "Sẵn sàng")
                    },
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = phaseAccent,
                )
                Text(
                    text = if (running) "${secondsLeft}s" else tr("Start", "Bắt đầu"),
                    fontFamily = if (running) FontFamily.Monospace else FontFamily.Default,
                    style = MaterialTheme.typography.headlineMedium,
                    fontWeight = FontWeight.ExtraBold,
                    color = coreTextColor,
                )
            }
        }

        // Visual phase stepper strip
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(6.dp, Alignment.CenterHorizontally),
        ) {
            mode.steps.forEachIndexed { idx, step ->
                val activeStep = running && idx == (phaseIndex % mode.steps.size)
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (activeStep) phaseAccent.copy(alpha = 0.18f) else MaterialTheme.colorScheme.surfaceContainerLow,
                    border = BorderStroke(
                        1.dp,
                        if (activeStep) phaseAccent else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f),
                    ),
                ) {
                    Text(
                        text = "${if (isVi) step.labelVi else step.labelEn} ${step.seconds}s",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = if (activeStep) FontWeight.Bold else FontWeight.Normal,
                        color = if (activeStep) phaseAccent else MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }
            }
        }

        if (completedCycles > 0) {
            Text(
                text = tr(
                    "Completed $completedCycles cycle(s)",
                    "Đã hoàn thành $completedCycles chu kỳ thở",
                ),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        Button(
            onClick = { running = !running },
            shape = RoundedCornerShape(14.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                text = if (running) tr("Pause", "Tạm dừng") else tr("Start Breathing", "Bắt đầu hít thở"),
                fontWeight = FontWeight.Bold,
            )
        }
    }
}

@Composable
private fun HapticBubbleWrapSection(isVi: Boolean) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val haptic = LocalHapticFeedback.current
    val popped = remember { mutableStateListOf<Boolean>().apply { repeat(20) { add(false) } } }
    var totalPopped by remember { mutableIntStateOf(0) }

    val remaining = popped.count { !it }
    LaunchedEffect(remaining) {
        if (remaining == 0) {
            delay(550L)
            for (i in 0 until popped.size) popped[i] = false
        }
    }

    val primary = MaterialTheme.colorScheme.primary

    Column(modifier = Modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = tr(
                    "Popped $totalPopped · auto-refills when clear",
                    "Đã bóp $totalPopped quả · tự bơm lại khi nổ hết",
                ),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                onClick = {
                    for (i in 0 until popped.size) popped[i] = false
                },
            ) {
                Text(
                    text = tr("Refill", "Bơm lại"),
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = primary,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                )
            }
        }

        Spacer(Modifier.height(12.dp))

        // 4 rows x 5 columns tactile bubble grid
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            for (row in 0 until 4) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    for (col in 0 until 5) {
                        val idx = row * 5 + col
                        val isPopped = popped[idx]
                        Box(
                            modifier = Modifier
                                .weight(1f)
                                .aspectRatio(1f)
                                .clip(CircleShape)
                                .background(
                                    if (isPopped) {
                                        Brush.radialGradient(
                                            listOf(
                                                MaterialTheme.colorScheme.surfaceContainerLow,
                                                MaterialTheme.colorScheme.surfaceContainer,
                                            ),
                                        )
                                    } else {
                                        Brush.radialGradient(
                                            colors = listOf(
                                                Color.White.copy(alpha = 0.42f),
                                                primary.copy(alpha = 0.28f),
                                                primary.copy(alpha = 0.12f),
                                            ),
                                            center = Offset(30f, 26f),
                                        )
                                    },
                                )
                                .border(
                                    width = if (isPopped) 1.dp else 1.5.dp,
                                    color = if (isPopped) {
                                        MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f)
                                    } else {
                                        primary.copy(alpha = 0.55f)
                                    },
                                    shape = CircleShape,
                                )
                                .clickable(enabled = !isPopped) {
                                    popped[idx] = true
                                    totalPopped += 1
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                },
                            contentAlignment = Alignment.Center,
                        ) {
                            if (isPopped) {
                                Text(
                                    text = "✦",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.45f),
                                )
                            } else {
                                Box(
                                    modifier = Modifier
                                        .size(8.dp)
                                        .clip(CircleShape)
                                        .background(Color.White.copy(alpha = 0.45f)),
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun HapticWoodblockSection(isVi: Boolean) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val haptic = LocalHapticFeedback.current
    var knocks by remember { mutableIntStateOf(0) }
    var struck by remember { mutableStateOf(false) }

    val knockScale by animateFloatAsState(
        targetValue = if (struck) 0.91f else 1f,
        animationSpec = tween(durationMillis = 120, easing = FastOutSlowInEasing),
        label = "woodblockScale",
    )
    val rippleProgress by animateFloatAsState(
        targetValue = if (struck) 1f else 0f,
        animationSpec = tween(durationMillis = 360, easing = FastOutSlowInEasing),
        label = "woodblockRipple",
    )

    LaunchedEffect(knocks) {
        if (knocks > 0) {
            struck = true
            delay(140L)
            struck = false
        }
    }

    val primary = MaterialTheme.colorScheme.primary
    val calmNote = when {
        knocks == 0 -> tr("Tap the woodblock to settle your mind.", "Chạm nhẹ vào mõ gỗ để lắng tâm.")
        knocks % 9 == 0 -> tr("9 calm beats — breathe out slowly.", "9 nhịp tĩnh tâm — thở ra thật êm nhé.")
        else -> tr("Steady rhythm · stay present.", "Nhịp đều đặn · giữ tâm an tĩnh.")
    }

    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = tr("Zen Woodblock · $knocks knocks", "Mõ Gỗ Tĩnh Tâm · $knocks nhịp"),
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.Bold,
            color = MaterialTheme.colorScheme.onSurface,
        )
        Text(
            text = calmNote,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 2.dp),
        )

        Spacer(Modifier.height(14.dp))

        Box(
            modifier = Modifier
                .size(190.dp)
                .clip(CircleShape)
                .clickable(role = Role.Button) {
                    knocks += 1
                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                },
            contentAlignment = Alignment.Center,
        ) {
            Canvas(modifier = Modifier.size(190.dp)) {
                val center = Offset(size.width / 2f, size.height / 2f)
                val baseR = size.minDimension * 0.34f * knockScale

                // Expanding sound wave ring
                if (rippleProgress > 0.01f) {
                    drawCircle(
                        color = primary.copy(alpha = (1f - rippleProgress) * 0.55f),
                        radius = baseR * (1.05f + rippleProgress * 0.45f),
                        center = center,
                        style = Stroke(width = 4f),
                    )
                }

                // Silk cushion shadow
                drawOval(
                    color = Color(0xFF7F1D1D).copy(alpha = 0.55f),
                    topLeft = Offset(center.x - baseR * 0.95f, center.y + baseR * 0.48f),
                    size = Size(baseR * 1.9f, baseR * 0.48f),
                )

                // Sculpted warm mahogany woodblock body
                drawOval(
                    brush = Brush.radialGradient(
                        colors = listOf(
                            Color(0xFFD99B66),
                            Color(0xFF9C5B2E),
                            Color(0xFF5A2E14),
                        ),
                        center = Offset(center.x - baseR * 0.28f, center.y - baseR * 0.28f),
                        radius = baseR * 1.35f,
                    ),
                    topLeft = Offset(center.x - baseR, center.y - baseR * 0.82f),
                    size = Size(baseR * 2f, baseR * 1.62f),
                )

                // Carved sound slit
                drawLine(
                    color = Color(0xFF2B1408),
                    start = Offset(center.x - baseR * 0.52f, center.y + baseR * 0.18f),
                    end = Offset(center.x + baseR * 0.58f, center.y + baseR * 0.18f),
                    strokeWidth = 7f,
                )
                drawCircle(
                    color = Color(0xFF2B1408),
                    radius = baseR * 0.12f,
                    center = Offset(center.x + baseR * 0.52f, center.y + baseR * 0.18f),
                )
            }
        }

        if (knocks > 0) {
            Spacer(Modifier.height(6.dp))
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                onClick = { knocks = 0 },
            ) {
                Text(
                    text = tr("Reset count", "Đặt lại số nhịp"),
                    style = MaterialTheme.typography.labelSmall,
                    color = primary,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                )
            }
        }
    }
}

@Composable
private fun WorryDissolverSection(isVi: Boolean) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val haptic = LocalHapticFeedback.current
    var worryText by remember { mutableStateOf("") }
    var burning by remember { mutableStateOf(false) }
    var released by remember { mutableStateOf(false) }

    val burnProgress by animateFloatAsState(
        targetValue = if (burning) 1f else 0f,
        animationSpec = tween(durationMillis = 2000, easing = FastOutSlowInEasing),
        label = "worryBurnProgress",
    )

    LaunchedEffect(burning) {
        if (!burning) return@LaunchedEffect
        released = false
        repeat(3) {
            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            delay(650L)
        }
        worryText = ""
        burning = false
        released = true
    }

    Column(
        modifier = Modifier.fillMaxWidth(),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            text = tr("Worry Dissolver (Private)", "Hũ Đốt Nỗi Lo (Riêng tư 100%)"),
            style = MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.Bold,
        )
        Text(
            text = tr(
                "Type what weighs on you and burn it away — never saved or synced.",
                "Viết ra điều khiến bạn căng thẳng rồi thả nó hóa tro — không lưu lại ở đâu cả.",
            ),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 2.dp),
        )

        Spacer(Modifier.height(12.dp))

        if (burning) {
            Box(
                modifier = Modifier
                    .fillMaxWidth()
                    .height(170.dp)
                    .clip(RoundedCornerShape(18.dp))
                    .background(Color(0xFF140B08)),
                contentAlignment = Alignment.Center,
            ) {
                Canvas(modifier = Modifier.matchParentSize()) {
                    val burnLineY = size.height * (1f - burnProgress)
                    // Paper glow behind burn front
                    drawRect(
                        brush = Brush.verticalGradient(
                            colors = listOf(
                                Color(0xFF2D241C).copy(alpha = (1f - burnProgress) * 0.9f),
                                Color(0xFFD97706).copy(alpha = 0.35f),
                                Color.Transparent,
                            ),
                            startY = 0f,
                            endY = burnLineY.coerceAtLeast(1f),
                        ),
                        size = Size(size.width, burnLineY.coerceAtLeast(0f)),
                    )
                    // Glowing ember rim
                    drawLine(
                        color = Color(0xFFFB923C).copy(alpha = (1f - burnProgress * 0.6f).coerceAtLeast(0.15f)),
                        start = Offset(0f, burnLineY),
                        end = Offset(size.width, burnLineY),
                        strokeWidth = 6f,
                    )
                    // 32 rising embers
                    for (i in 0 until 32) {
                        val seedX = ((i * 73 + 19) % 100) / 100f
                        val drift = ((i * 37) % 21 - 10) * burnProgress * 2.4f
                        val x = size.width * seedX + drift
                        val speed = 0.7f + ((i * 29) % 10) * 0.09f
                        val y = (burnLineY - burnProgress * size.height * 0.65f * speed)
                            .coerceIn(6f, size.height - 6f)
                        val r = (2.2f + (i % 4) * 1.1f) * (1f - burnProgress * 0.55f)
                        val emberColor = when (i % 3) {
                            0 -> Color(0xFFFDE047)
                            1 -> Color(0xFFFB923C)
                            else -> Color(0xFFEF4444)
                        }
                        drawCircle(
                            color = emberColor.copy(alpha = (1f - burnProgress * 0.75f).coerceIn(0.1f, 0.95f)),
                            radius = r.coerceAtLeast(1f),
                            center = Offset(x.coerceIn(6f, size.width - 6f), y),
                        )
                    }
                }
                Text(
                    text = tr("Dissolving into light…", "Đang hóa tro & thả trôi…"),
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = Color(0xFFFDE68A),
                )
            }
        } else {
            OutlinedTextField(
                value = worryText,
                onValueChange = {
                    worryText = it
                    if (released) released = false
                },
                minLines = 3,
                maxLines = 4,
                placeholder = {
                    Text(
                        tr(
                            "e.g. Feeling overwhelmed by tonight's deadline…",
                            "VD: Mình đang hơi áp lực với deadline tối nay…",
                        ),
                    )
                },
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth(),
            )
            if (released) {
                Spacer(Modifier.height(8.dp))
                Text(
                    text = tr(
                        "✨ Released. Your mind is lighter now.",
                        "✨ Đã hóa tro & thả trôi. Tâm trí nhẹ nhàng hơn rồi!",
                    ),
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
            Spacer(Modifier.height(10.dp))
            Button(
                onClick = {
                    if (worryText.isNotBlank()) {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        burning = true
                    }
                },
                enabled = worryText.isNotBlank(),
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = tr("🔥 Burn & Release", "🔥 Hóa tro & Thả trôi"),
                    fontWeight = FontWeight.Bold,
                )
            }
        }
    }
}
