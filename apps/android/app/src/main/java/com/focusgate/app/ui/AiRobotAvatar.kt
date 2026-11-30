package com.focusgate.app.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.drawscope.translate
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.PI
import kotlin.math.sin

enum class RobotMood {
    IDLE,
    LISTENING,
    THINKING,
    SUCCESS,
    PETTED,
    FOCUS,
    SLEEPY,
}

private fun DrawScope.drawMiniHeart(center: Offset, radius: Float, color: Color) {
    val path = Path().apply {
        val x = center.x
        val y = center.y
        val r = radius
        moveTo(x, y + r * 0.9f)
        cubicTo(x - r * 1.4f, y + r * 0.1f, x - r * 1.2f, y - r * 1.0f, x, y - r * 0.35f)
        cubicTo(x + r * 1.2f, y - r * 1.0f, x + r * 1.4f, y + r * 0.1f, x, y + r * 0.9f)
        close()
    }
    drawPath(path, color = color)
}

/**
 * FocusGate 28.1: GateBuddy — Articulated Living Chibi Character in Compose Canvas.
 * Smooth continuous breathing, head sway, alternating foot bounce, sinusoidal barbell curl,
 * and continuous pet-reaction physics (never hard-swapping static pictures!).
 */
@Composable
fun AiRobotAvatar(
    size: Dp = 32.dp,
    mood: RobotMood = RobotMood.IDLE,
    petEnergy: Float = 0f,
    heartProgress: Float = 0f,
    modifier: Modifier = Modifier,
) {
    val transition = rememberInfiniteTransition(label = "gatebuddy_living")
    val breathPhase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 2400, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "breath",
    )
    val blinkPhase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 4200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "blink",
    )
    val liftPhase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 1600, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "barbell",
    )

    val isLifting = mood == RobotMood.FOCUS || mood == RobotMood.THINKING
    val isPetHappy = petEnergy > 0.15f || mood == RobotMood.PETTED
    val isHappy = mood == RobotMood.SUCCESS || isPetHappy
    val isSleepy = mood == RobotMood.SLEEPY && !isPetHappy

    val breathSin = sin(breathPhase * 2.0 * PI).toFloat()
    val headTiltDeg = breathSin * (if (isPetHappy) 6.5f else 3.2f)
    val torsoBobY = breathSin * 1.1f
    val headBobY = sin((breathPhase - 0.12f) * 2.0 * PI).toFloat() * 1.5f
    val leftFootLift = (sin(breathPhase * 4.0 * PI).toFloat().coerceAtLeast(0f)) * (if (mood == RobotMood.SUCCESS || isPetHappy) 2.2f else 0.7f)
    val rightFootLift = (sin((breathPhase + 0.25f) * 4.0 * PI).toFloat().coerceAtLeast(0f)) * (if (mood == RobotMood.SUCCESS || isPetHappy) 2.2f else 0.7f)
    val eyeScaleY = if (!isHappy && !isSleepy && blinkPhase > 0.93f && blinkPhase < 0.98f) 0.14f else 1f
    val barbellDy = if (isLifting) -4.2f * liftPhase else 0f

    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val s = minOf(w, h) / 64f
        val cream = Color(0xFFE5F2D6)
        val ink = Color(0xFF1B2416)
        val blush = Color(0xFFFDA4AF)
        val bodyBrush = Brush.linearGradient(
            colors = listOf(Color(0xFF8EB374), Color(0xFF779C5F), Color(0xFF62854D)),
            start = Offset(16f * s, 8f * s),
            end = Offset(48f * s, 58f * s),
        )

        // Ground shadow subtly shrinks as character breathes/hops
        drawOval(
            color = Color.Black.copy(alpha = 0.22f),
            topLeft = Offset((18f + torsoBobY * 0.4f) * s, 57.5f * s),
            size = Size((28f - torsoBobY * 0.8f) * s, 4.8f * s),
        )

        // Lively alternating cream feet
        drawOval(
            color = cream,
            topLeft = Offset(20.2f * s, (53.8f - leftFootLift) * s),
            size = Size(10.5f * s, 6.8f * s),
        )
        drawOval(
            color = cream,
            topLeft = Offset(33.3f * s, (53.8f - rightFootLift) * s),
            size = Size(10.5f * s, 6.8f * s),
        )

        // Breathing chunky torso
        translate(top = torsoBobY * s) {
            drawRoundRect(
                brush = bodyBrush,
                topLeft = Offset(19.5f * s, 39f * s),
                size = Size(25f * s, 18f * s),
                cornerRadius = CornerRadius(9f * s, 9f * s),
            )
        }

        // Articulated swaying head group (head, headband, face, cap)
        translate(top = headBobY * s) {
            rotate(degrees = headTiltDeg, pivot = Offset(32f * s, 38f * s)) {
                // Sleepy nightcap
                if (isSleepy) {
                    val cap = Path().apply {
                        moveTo(18f * s, 14f * s)
                        cubicTo(22f * s, 3f * s, 40f * s, 3f * s, 48f * s, 11f * s)
                        lineTo(43f * s, 16f * s)
                        close()
                    }
                    drawPath(cap, color = Color(0xFF4C6B94))
                    drawCircle(Color(0xFFFEF3C7), 2.6f * s, Offset(49f * s, 11f * s))
                }

                // Chunky rounded-square head
                drawRoundRect(
                    brush = bodyBrush,
                    topLeft = Offset(15.5f * s, 10.5f * s),
                    size = Size(33f * s, 32.5f * s),
                    cornerRadius = CornerRadius(12.5f * s, 12.5f * s),
                )

                // Sporty cream headband
                val band = Path().apply {
                    moveTo(16.2f * s, 19.2f * s)
                    quadraticBezierTo(32f * s, 16.2f * s, 47.8f * s, 19.2f * s)
                    lineTo(47.4f * s, 23f * s)
                    quadraticBezierTo(32f * s, 20f * s, 16.6f * s, 23f * s)
                    close()
                }
                drawPath(band, color = cream.copy(alpha = 0.94f))

                // Smoothly blushing rosy cheeks
                val cheekAlpha = (0.40f + 0.45f * petEnergy + if (mood == RobotMood.SUCCESS) 0.35f else 0f).coerceIn(0.35f, 0.88f)
                drawOval(color = blush.copy(alpha = cheekAlpha), topLeft = Offset(19f * s, 32f * s), size = Size(5.2f * s, 3.2f * s))
                drawOval(color = blush.copy(alpha = cheekAlpha), topLeft = Offset(39.8f * s, 32f * s), size = Size(5.2f * s, 3.2f * s))

                // Expressive eyes
                if (isHappy) {
                    val leftEye = Path().apply {
                        moveTo(22.2f * s, 30.2f * s)
                        quadraticBezierTo(25.5f * s, 26.0f * s, 28.8f * s, 30.2f * s)
                    }
                    val rightEye = Path().apply {
                        moveTo(35.2f * s, 30.2f * s)
                        quadraticBezierTo(38.5f * s, 26.0f * s, 41.8f * s, 30.2f * s)
                    }
                    drawPath(leftEye, color = ink, style = Stroke(width = 2.4f * s, cap = StrokeCap.Round))
                    drawPath(rightEye, color = ink, style = Stroke(width = 2.4f * s, cap = StrokeCap.Round))
                } else if (isSleepy) {
                    val leftEye = Path().apply {
                        moveTo(22.5f * s, 29.8f * s)
                        quadraticBezierTo(25.5f * s, 31.8f * s, 28.5f * s, 29.8f * s)
                    }
                    val rightEye = Path().apply {
                        moveTo(35.5f * s, 29.8f * s)
                        quadraticBezierTo(38.5f * s, 31.8f * s, 41.5f * s, 29.8f * s)
                    }
                    drawPath(leftEye, color = ink, style = Stroke(width = 2.2f * s, cap = StrokeCap.Round))
                    drawPath(rightEye, color = ink, style = Stroke(width = 2.2f * s, cap = StrokeCap.Round))
                } else {
                    val r = (if (mood == RobotMood.LISTENING) 2.8f else 2.4f) * s
                    val eyeH = r * 2f * eyeScaleY
                    drawOval(color = ink, topLeft = Offset(25.5f * s - r, 29.5f * s - eyeH / 2f), size = Size(r * 2f, eyeH))
                    drawOval(color = ink, topLeft = Offset(38.5f * s - r, 29.5f * s - eyeH / 2f), size = Size(r * 2f, eyeH))
                    if (eyeScaleY > 0.5f) {
                        drawCircle(Color.White, 0.85f * s, Offset(24.8f * s, 28.7f * s))
                        drawCircle(Color.White, 0.85f * s, Offset(37.8f * s, 28.7f * s))
                    }
                }

                // Cute cat ω smile
                if (mood == RobotMood.LISTENING) {
                    drawCircle(ink, 2.0f * s, Offset(32f * s, 35.6f * s))
                } else {
                    val smile = Path().apply {
                        moveTo(28.6f * s, 34.8f * s)
                        quadraticBezierTo(30.3f * s, 37.2f * s, 32f * s, 35.3f * s)
                        quadraticBezierTo(33.7f * s, 37.2f * s, 35.4f * s, 34.8f * s)
                    }
                    drawPath(
                        path = smile,
                        color = ink,
                        style = Stroke(width = 2.0f * s, cap = StrokeCap.Round, join = StrokeJoin.Round),
                    )
                }
            }
        }

        // Continuous articulated arms & barbell (never teleports away during petting!)
        translate(top = torsoBobY * s) {
            if (isLifting) {
                val liftBoost = -3.2f * petEnergy
                val by = (45.8f + barbellDy + liftBoost) * s
                drawRoundRect(Color(0xFF9CA3AF), Offset(7.5f * s, by), Size(49f * s, 2.6f * s), CornerRadius(1.3f * s, 1.3f * s))
                drawRoundRect(Color(0xFF6B7280), Offset(9.5f * s, (42.5f + barbellDy + liftBoost) * s), Size(3.8f * s, 9.2f * s), CornerRadius(1.6f * s, 1.6f * s))
                drawRoundRect(Color(0xFF9CA3AF), Offset(13.8f * s, (44f + barbellDy + liftBoost) * s), Size(2.8f * s, 6.2f * s), CornerRadius(1.2f * s, 1.2f * s))
                drawRoundRect(Color(0xFF6B7280), Offset(50.7f * s, (42.5f + barbellDy + liftBoost) * s), Size(3.8f * s, 9.2f * s), CornerRadius(1.6f * s, 1.6f * s))
                drawRoundRect(Color(0xFF9CA3AF), Offset(47.4f * s, (44f + barbellDy + liftBoost) * s), Size(2.8f * s, 6.2f * s), CornerRadius(1.2f * s, 1.2f * s))
                drawCircle(cream, 4.0f * s, Offset(23.5f * s, (47.1f + barbellDy + liftBoost) * s))
                drawCircle(cream, 4.0f * s, Offset(40.5f * s, (47.1f + barbellDy + liftBoost) * s))
            } else {
                val waveLift = if (mood == RobotMood.SUCCESS) -4.5f - (breathSin * 1.5f) else (-4.0f * petEnergy)
                drawCircle(cream, 3.8f * s, Offset(21.5f * s, (46.5f + waveLift) * s))
                drawCircle(cream, 3.8f * s, Offset(42.5f * s, (46.5f + waveLift) * s))
            }
        }

        // Listening soundwaves
        if (mood == RobotMood.LISTENING) {
            val waveAlpha = 0.55f + 0.45f * sin(breathPhase * 6.0 * PI).toFloat().coerceAtLeast(0f)
            val waveColor = Color(0xFFF43F5E).copy(alpha = waveAlpha)
            drawLine(waveColor, Offset(5f * s, 23f * s), Offset(5f * s, 31f * s), 2.2f * s, StrokeCap.Round)
            drawLine(waveColor, Offset(9f * s, 19f * s), Offset(9f * s, 35f * s), 2.2f * s, StrokeCap.Round)
            drawLine(waveColor, Offset(55f * s, 19f * s), Offset(55f * s, 35f * s), 2.2f * s, StrokeCap.Round)
            drawLine(waveColor, Offset(59f * s, 23f * s), Offset(59f * s, 31f * s), 2.2f * s, StrokeCap.Round)
        }

        // Smoothly rising floating pink hearts when petted
        if (heartProgress > 0.01f && heartProgress < 0.99f) {
            val alpha = (1f - heartProgress).coerceIn(0f, 1f)
            val rise = heartProgress * 18f * s
            val sway = sin(heartProgress * 2.0 * PI).toFloat() * 3f * s
            drawMiniHeart(
                center = Offset(16f * s + sway, 12f * s - rise),
                radius = 3.2f * s,
                color = Color(0xFFFB7185).copy(alpha = alpha),
            )
            drawMiniHeart(
                center = Offset(48f * s - sway, 10f * s - rise * 1.15f),
                radius = 2.8f * s,
                color = Color(0xFFF43F5E).copy(alpha = alpha * 0.9f),
            )
        }
    }
}

/**
 * Interactive Living GateBuddy for Android — continuous spring hop/squish + rising hearts
 * + side speech bubble with ZERO vertical layout shift!
 */
@Composable
fun InteractiveGateBuddy(
    size: Dp = 48.dp,
    baseMood: RobotMood = RobotMood.IDLE,
    isVi: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    var petCount by remember { mutableIntStateOf(0) }
    var whisper by remember { mutableStateOf<String?>(null) }

    val petEnergy = remember { Animatable(0f) }
    val heartProgress = remember { Animatable(0f) }
    val hopY = remember { Animatable(0f) }
    val squashX = remember { Animatable(1f) }
    val squashY = remember { Animatable(1f) }

    LaunchedEffect(petCount) {
        if (petCount > 0) {
            delay(2600L)
            whisper = null
        }
    }

    val currentHour = remember { java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY) }
    val effectiveMood = if (baseMood == RobotMood.IDLE && (currentHour >= 22 || currentHour < 6)) {
        RobotMood.SLEEPY
    } else {
        baseMood
    }

    Row(
        modifier = modifier,
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Box(
            modifier = Modifier
                .graphicsLayer(
                    translationY = hopY.value,
                    scaleX = squashX.value,
                    scaleY = squashY.value,
                )
                .clickable(
                    indication = null,
                    interactionSource = remember { MutableInteractionSource() },
                ) {
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    petCount += 1
                    val cheers = if (isVi) {
                        listOf("Hihi cố lên! 💚", "Xoa đầu nạp pin ✨", "Tuyệt vời! 🏋️", "Sắp mở cổng rồi!")
                    } else {
                        listOf("Hehe keep going! 💚", "Head-pat boost ✨", "You got this! 🏋️", "Almost unlocked!")
                    }
                    whisper = cheers[petCount % cheers.size]

                    scope.launch {
                        petEnergy.snapTo(1f)
                        petEnergy.animateTo(0f, tween(durationMillis = 1000))
                    }
                    scope.launch {
                        heartProgress.snapTo(0.02f)
                        heartProgress.animateTo(1f, tween(durationMillis = 1050, easing = FastOutSlowInEasing))
                    }
                    scope.launch {
                        squashX.animateTo(1.16f, tween(90))
                        squashY.animateTo(0.84f, tween(90))
                        launch { hopY.animateTo(-14f, tween(130)) }
                        squashX.animateTo(0.94f, spring(dampingRatio = Spring.DampingRatioMediumBouncy))
                        squashY.animateTo(1.08f, spring(dampingRatio = Spring.DampingRatioMediumBouncy))
                        hopY.animateTo(0f, spring(dampingRatio = Spring.DampingRatioMediumBouncy))
                        squashX.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy))
                        squashY.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy))
                    }
                },
        ) {
            AiRobotAvatar(
                size = size,
                mood = effectiveMood,
                petEnergy = petEnergy.value,
                heartProgress = heartProgress.value,
            )
        }

        AnimatedVisibility(
            visible = whisper != null,
            enter = fadeIn(tween(180)),
            exit = fadeOut(tween(260)),
        ) {
            Text(
                text = whisper ?: "",
                color = Color(0xFFFAF7F5),
                fontSize = 11.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xFF1F2B1A).copy(alpha = 0.92f))
                    .padding(horizontal = 10.dp, vertical = 4.dp),
            )
        }
    }
}
