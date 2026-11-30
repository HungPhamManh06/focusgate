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
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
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
import androidx.compose.runtime.mutableFloatStateOf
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
import androidx.compose.ui.input.pointer.pointerInput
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
 * FocusGate 28.3: GateBuddy — Silky-smooth 60fps Articulated Living Chibi Character.
 * - IDLE: Relaxed breathing, playful head sway, blinking, periodic cute paw wave (NO barbell).
 * - FOCUS: Dramatic barbell overhead press with knee/torso dip, glowing focus aura, headband glow & sweat drop.
 * - PETTED / RUBBED: Eyes follow touch, continuous spring squish + hop + 360° double-tap spin + floating ♥ hearts.
 */
@Composable
fun AiRobotAvatar(
    size: Dp = 32.dp,
    mood: RobotMood = RobotMood.IDLE,
    petEnergy: Float = 0f,
    heartProgress: Float = 0f,
    eyeLookX: Float = 0f,
    eyeLookY: Float = 0f,
    modifier: Modifier = Modifier,
) {
    val transition = rememberInfiniteTransition(label = "gatebuddy_living_v3")
    val breathPhase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 2200, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "breath",
    )
    val blinkPhase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 4000, easing = LinearEasing),
            repeatMode = RepeatMode.Restart,
        ),
        label = "blink",
    )
    val liftPhase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 950, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "barbell_press",
    )

    val isLifting = mood == RobotMood.FOCUS || mood == RobotMood.THINKING
    val isPetHappy = petEnergy > 0.12f || mood == RobotMood.PETTED
    val isHappy = mood == RobotMood.SUCCESS || isPetHappy
    val isSleepy = mood == RobotMood.SLEEPY && !isPetHappy

    val breathSin = sin(breathPhase * 2.0 * PI).toFloat()
    val headTiltDeg = if (isLifting) {
        (liftPhase - 0.5f) * 7f + eyeLookX * 4f
    } else {
        breathSin * (if (isPetHappy) 7.5f else 3.8f) + eyeLookX * 4.5f
    }
    // Torso dips slightly as barbell lowers and rises as barbell presses up!
    val torsoBobY = if (isLifting) (1f - liftPhase) * 2.4f - 1.0f else breathSin * 1.2f
    val headBobY = if (isLifting) torsoBobY * 1.15f else sin((breathPhase - 0.14f) * 2.0 * PI).toFloat() * 1.6f
    val leftFootLift = (sin(breathPhase * 4.0 * PI).toFloat().coerceAtLeast(0f)) *
        (if (mood == RobotMood.SUCCESS || isPetHappy) 2.5f else if (isLifting) 0.4f else 0.9f)
    val rightFootLift = (sin((breathPhase + 0.25f) * 4.0 * PI).toFloat().coerceAtLeast(0f)) *
        (if (mood == RobotMood.SUCCESS || isPetHappy) 2.5f else if (isLifting) 0.4f else 0.9f)
    val eyeScaleY = if (!isHappy && !isSleepy && blinkPhase > 0.93f && blinkPhase < 0.98f) 0.14f else 1f

    // Dramatic overhead barbell lift (-10.5 SVG units!) so Focus mode is unmistakably alive
    val barbellDy = if (isLifting) -10.5f * liftPhase else 0f
    // Periodic friendly right-paw wave when idle
    val waveCycle = if (!isLifting && mood == RobotMood.IDLE && breathPhase in 0.62f..0.92f) {
        sin(((breathPhase - 0.62f) / 0.30f) * 3.0 * PI).toFloat()
    } else {
        0f
    }

    Canvas(modifier = modifier.size(size)) {
        val w = this.size.width
        val h = this.size.height
        val s = minOf(w, h) / 64f
        val cream = Color(0xFFE5F2D6)
        val ink = Color(0xFF1B2416)
        val blush = Color(0xFFFDA4AF)
        val bodyBrush = Brush.linearGradient(
            colors = listOf(Color(0xFF93BA77), Color(0xFF779C5F), Color(0xFF5D8048)),
            start = Offset(16f * s, 8f * s),
            end = Offset(48f * s, 58f * s),
        )

        // Glowing aura behind character during active Focus!
        if (isLifting) {
            val auraAlpha = 0.16f + 0.14f * liftPhase
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(Color(0xFF34D399).copy(alpha = auraAlpha), Color.Transparent),
                    center = Offset(32f * s, 34f * s),
                    radius = 30f * s,
                ),
                radius = 30f * s,
                center = Offset(32f * s, 34f * s),
            )
        }

        // Ground shadow
        drawOval(
            color = Color.Black.copy(alpha = 0.24f),
            topLeft = Offset((18f + torsoBobY * 0.4f) * s, 57.5f * s),
            size = Size((28f - torsoBobY * 0.8f) * s, 4.8f * s),
        )

        // Lively alternating cream feet
        drawOval(color = cream, topLeft = Offset(20.2f * s, (53.8f - leftFootLift) * s), size = Size(10.5f * s, 6.8f * s))
        drawOval(color = cream, topLeft = Offset(33.3f * s, (53.8f - rightFootLift) * s), size = Size(10.5f * s, 6.8f * s))

        // Breathing soft organic mochi torso (volume-preserving jelly squash!)
        val jellyW = (if (isLifting) (1f - liftPhase) * 1.4f else breathSin * 0.9f) * s
        val jellyH = -jellyW * 0.7f
        translate(top = torsoBobY * s) {
            val torsoPath = Path().apply {
                moveTo(20f * s - jellyW, 41f * s)
                cubicTo(17.5f * s - jellyW, 50f * s, 21f * s, 57.5f * s + jellyH, 32f * s, 57.5f * s + jellyH)
                cubicTo(43f * s, 57.5f * s + jellyH, 46.5f * s + jellyW, 50f * s, 44f * s + jellyW, 41f * s)
                cubicTo(41f * s, 38.5f * s, 23f * s, 38.5f * s, 20f * s - jellyW, 41f * s)
                close()
            }
            drawPath(path = torsoPath, brush = bodyBrush)
        }

        // Articulated swaying soft mochi head group
        translate(top = headBobY * s) {
            rotate(degrees = headTiltDeg, pivot = Offset(32f * s, 39f * s)) {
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

                // Soft organic mochi/plushie head silhouette (no rigid box!)
                val headPath = Path().apply {
                    moveTo(32f * s, 10f * s)
                    cubicTo(45.5f * s, 10f * s, 49.5f * s, 16.5f * s, 48.8f * s, 28f * s)
                    cubicTo(48.2f * s, 39.5f * s, 43.5f * s, 43.2f * s, 32f * s, 43.2f * s)
                    cubicTo(20.5f * s, 43.2f * s, 15.8f * s, 39.5f * s, 15.2f * s, 28f * s)
                    cubicTo(14.5f * s, 16.5f * s, 18.5f * s, 10f * s, 32f * s, 10f * s)
                    close()
                }
                drawPath(path = headPath, brush = bodyBrush)
                // Soft plush top highlight gloss
                drawOval(
                    color = Color.White.copy(alpha = 0.16f),
                    topLeft = Offset(22f * s, 12.2f * s),
                    size = Size(20f * s, 4.8f * s),
                )

                // Sporty headband (glows bright mint/gold during Focus!)
                val band = Path().apply {
                    moveTo(16.2f * s, 19.2f * s)
                    quadraticBezierTo(32f * s, 16.2f * s, 47.8f * s, 19.2f * s)
                    lineTo(47.4f * s, 23f * s)
                    quadraticBezierTo(32f * s, 20f * s, 16.6f * s, 23f * s)
                    close()
                }
                drawPath(
                    band,
                    color = if (isLifting) Color(0xFFA7F3D0) else cream.copy(alpha = 0.94f),
                )

                // Tiny glistening sweat drop during Focus workout!
                if (isLifting && liftPhase > 0.35f) {
                    val dropAlpha = ((liftPhase - 0.35f) / 0.65f).coerceIn(0f, 1f)
                    val dropY = (23f + (1f - liftPhase) * 4f) * s
                    drawOval(
                        color = Color(0xFF7DD3FC).copy(alpha = dropAlpha * 0.9f),
                        topLeft = Offset(44.2f * s, dropY),
                        size = Size(3.0f * s, 4.4f * s),
                    )
                }

                // Smoothly blushing rosy cheeks
                val cheekAlpha = (0.40f + 0.48f * petEnergy + if (mood == RobotMood.SUCCESS) 0.35f else 0f).coerceIn(0.35f, 0.92f)
                drawOval(color = blush.copy(alpha = cheekAlpha), topLeft = Offset(19f * s, 32f * s), size = Size(5.4f * s, 3.3f * s))
                drawOval(color = blush.copy(alpha = cheekAlpha), topLeft = Offset(39.6f * s, 32f * s), size = Size(5.4f * s, 3.3f * s))

                // Expressive eyes (track finger touch smoothly!)
                val ex = eyeLookX.coerceIn(-1.6f, 1.6f) * s
                val ey = eyeLookY.coerceIn(-1.2f, 1.2f) * s
                if (isHappy) {
                    val leftEye = Path().apply {
                        moveTo(22.2f * s + ex, 30.2f * s + ey)
                        quadraticBezierTo(25.5f * s + ex, 25.8f * s + ey, 28.8f * s + ex, 30.2f * s + ey)
                    }
                    val rightEye = Path().apply {
                        moveTo(35.2f * s + ex, 30.2f * s + ey)
                        quadraticBezierTo(38.5f * s + ex, 25.8f * s + ey, 41.8f * s + ex, 30.2f * s + ey)
                    }
                    drawPath(leftEye, color = ink, style = Stroke(width = 2.5f * s, cap = StrokeCap.Round))
                    drawPath(rightEye, color = ink, style = Stroke(width = 2.5f * s, cap = StrokeCap.Round))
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
                    val r = (if (mood == RobotMood.LISTENING) 2.8f else 2.5f) * s
                    val eyeH = r * 2f * eyeScaleY
                    drawOval(color = ink, topLeft = Offset(25.5f * s - r + ex, 29.5f * s - eyeH / 2f + ey), size = Size(r * 2f, eyeH))
                    drawOval(color = ink, topLeft = Offset(38.5f * s - r + ex, 29.5f * s - eyeH / 2f + ey), size = Size(r * 2f, eyeH))
                    if (eyeScaleY > 0.5f) {
                        drawCircle(Color.White, 0.9f * s, Offset(24.8f * s + ex, 28.6f * s + ey))
                        drawCircle(Color.White, 0.9f * s, Offset(37.8f * s + ex, 28.6f * s + ey))
                    }
                }

                // Cute cat ω smile
                if (mood == RobotMood.LISTENING) {
                    drawCircle(ink, 2.0f * s, Offset(32f * s, 35.6f * s))
                } else {
                    val smile = Path().apply {
                        moveTo(28.6f * s, 34.8f * s)
                        quadraticBezierTo(30.3f * s, 37.3f * s, 32f * s, 35.3f * s)
                        quadraticBezierTo(33.7f * s, 37.3f * s, 35.4f * s, 34.8f * s)
                    }
                    drawPath(
                        path = smile,
                        color = ink,
                        style = Stroke(width = 2.0f * s, cap = StrokeCap.Round, join = StrokeJoin.Round),
                    )
                }
            }
        }

        // Articulated arms & dramatic barbell press during Focus!
        translate(top = torsoBobY * s) {
            if (isLifting) {
                val liftBoost = -2.5f * petEnergy
                val totalDy = barbellDy + liftBoost
                val by = (46.8f + totalDy) * s
                drawRoundRect(Color(0xFFD1D5DB), Offset(6.5f * s, by), Size(51f * s, 2.8f * s), CornerRadius(1.4f * s, 1.4f * s))
                drawRoundRect(Color(0xFF4B5563), Offset(8.5f * s, (43.0f + totalDy) * s), Size(4.2f * s, 10.2f * s), CornerRadius(1.8f * s, 1.8f * s))
                drawRoundRect(Color(0xFF9CA3AF), Offset(13.2f * s, (44.6f + totalDy) * s), Size(3.0f * s, 7.0f * s), CornerRadius(1.3f * s, 1.3f * s))
                drawRoundRect(Color(0xFF4B5563), Offset(51.3f * s, (43.0f + totalDy) * s), Size(4.2f * s, 10.2f * s), CornerRadius(1.8f * s, 1.8f * s))
                drawRoundRect(Color(0xFF9CA3AF), Offset(47.8f * s, (44.6f + totalDy) * s), Size(3.0f * s, 7.0f * s), CornerRadius(1.3f * s, 1.3f * s))
                drawCircle(cream, 4.2f * s, Offset(23.5f * s, (48.2f + totalDy) * s))
                drawCircle(cream, 4.2f * s, Offset(40.5f * s, (48.2f + totalDy) * s))
            } else {
                val leftPawY = if (mood == RobotMood.SUCCESS) 40.5f - (breathSin * 2f) else (46.5f - 4.5f * petEnergy)
                val rightPawY = if (mood == RobotMood.SUCCESS) {
                    40.5f + (breathSin * 2f)
                } else {
                    46.5f - 4.5f * petEnergy - (if (waveCycle != 0f) 6.5f + waveCycle * 2.5f else 0f)
                }
                val rightPawX = 42.5f + (if (waveCycle != 0f) 2.5f + waveCycle * 1.8f else 0f)
                drawCircle(cream, 3.9f * s, Offset(21.5f * s, leftPawY * s))
                drawCircle(cream, 3.9f * s, Offset(rightPawX * s, rightPawY * s))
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

        // Smoothly rising floating pink hearts when petted/rubbed
        if (heartProgress > 0.01f && heartProgress < 0.99f) {
            val alpha = (1f - heartProgress).coerceIn(0f, 1f)
            val rise = heartProgress * 20f * s
            val sway = sin(heartProgress * 2.5 * PI).toFloat() * 3.5f * s
            drawMiniHeart(
                center = Offset(15f * s + sway, 12f * s - rise),
                radius = 3.4f * s,
                color = Color(0xFFFB7185).copy(alpha = alpha),
            )
            drawMiniHeart(
                center = Offset(49f * s - sway, 10f * s - rise * 1.15f),
                radius = 3.0f * s,
                color = Color(0xFFF43F5E).copy(alpha = alpha * 0.9f),
            )
            drawMiniHeart(
                center = Offset(32f * s + sway * 0.5f, 6f * s - rise * 1.3f),
                radius = 2.5f * s,
                color = Color(0xFFFDA4AF).copy(alpha = alpha * 0.85f),
            )
        }
    }
}

/**
 * Interactive Living GateBuddy for Android:
 * - Single tap: silky parallel squash-and-stretch spring hop + hearts + contextual cheer
 * - Double tap: celebratory 360° spin-jump!
 * - Rub / Drag finger: eyes follow your finger, head leans into touch, continuous petting hearts!
 */
@Composable
fun InteractiveGateBuddy(
    size: Dp = 54.dp,
    baseMood: RobotMood = RobotMood.IDLE,
    isVi: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    var petCount by remember { mutableIntStateOf(0) }
    var whisper by remember { mutableStateOf<String?>(null) }
    var eyeLookX by remember { mutableFloatStateOf(0f) }
    var eyeLookY by remember { mutableFloatStateOf(0f) }

    val petEnergy = remember { Animatable(0f) }
    val heartProgress = remember { Animatable(0f) }
    val hopY = remember { Animatable(0f) }
    val squashX = remember { Animatable(1f) }
    val squashY = remember { Animatable(1f) }
    val spinDeg = remember { Animatable(0f) }

    fun triggerPetReaction(isDoubleTap: Boolean) {
        haptic.performHapticFeedback(
            if (isDoubleTap) HapticFeedbackType.LongPress else HapticFeedbackType.TextHandleMove,
        )
        petCount += 1
        whisper = if (isDoubleTap) {
            if (isVi) "Wooo! Nhào lộn nạp năng lượng! 🔥" else "Woohoo! Spin-boost! 🔥"
        } else if (baseMood == RobotMood.FOCUS) {
            val focusCheers = if (isVi) {
                listOf("Đang nâng tạ cùng bạn! 🏋️", "Giữ nhịp cực đỉnh! 💪", "Tập trung hết mình nhé! ✨")
            } else {
                listOf("Lifting with you! 🏋️", "Awesome focus pace! 💪", "Stay locked in! ✨")
            }
            focusCheers[petCount % focusCheers.size]
        } else {
            val cheers = if (isVi) {
                listOf("Hihi nhột quá! 💚", "Xoa đầu nạp pin ✨", "Chạm 2 lần xem mình nhào lộn!", "Cố lên sắp mở cổng rồi!")
            } else {
                listOf("Hehe that tickles! 💚", "Head-pat boost ✨", "Double-tap for a spin!", "Almost unlocked!")
            }
            cheers[petCount % cheers.size]
        }

        scope.launch {
            petEnergy.snapTo(1f)
            petEnergy.animateTo(0f, tween(durationMillis = 1200))
        }
        scope.launch {
            heartProgress.snapTo(0.02f)
            heartProgress.animateTo(1f, tween(durationMillis = 1150, easing = FastOutSlowInEasing))
        }
        // True parallel Pixar squash-and-stretch + hop!
        scope.launch {
            val compressX = launch { squashX.animateTo(1.18f, tween(80)) }
            val compressY = launch { squashY.animateTo(0.82f, tween(80)) }
            compressX.join()
            compressY.join()

            val jumpHeight = if (isDoubleTap) -26f else -15f
            val j1 = launch { hopY.animateTo(jumpHeight, tween(130, easing = FastOutSlowInEasing)) }
            val s1 = launch { squashX.animateTo(0.90f, tween(130)) }
            val s2 = launch { squashY.animateTo(1.12f, tween(130)) }
            val sp = if (isDoubleTap) {
                launch {
                    spinDeg.snapTo(0f)
                    spinDeg.animateTo(360f, tween(420, easing = FastOutSlowInEasing))
                    spinDeg.snapTo(0f)
                }
            } else null
            j1.join(); s1.join(); s2.join(); sp?.join()

            launch { hopY.animateTo(0f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium)) }
            launch { squashX.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy)) }
            launch { squashY.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy)) }
        }
    }

    LaunchedEffect(petCount) {
        if (petCount > 0) {
            delay(2800L)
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
                    rotationZ = spinDeg.value,
                )
                .pointerInput(baseMood) {
                    detectTapGestures(
                        onTap = { triggerPetReaction(isDoubleTap = false) },
                        onDoubleTap = { triggerPetReaction(isDoubleTap = true) },
                    )
                }
                .pointerInput(Unit) {
                    detectDragGestures(
                        onDragStart = {
                            scope.launch {
                                petEnergy.animateTo(1f, tween(120))
                                launch { squashX.animateTo(1.10f, tween(120)) }
                                launch { squashY.animateTo(0.90f, tween(120)) }
                            }
                        },
                        onDrag = { change, _ ->
                            val cx = size.toPx() / 2f
                            eyeLookX = ((change.position.x - cx) / cx).coerceIn(-1.5f, 1.5f)
                            eyeLookY = ((change.position.y - cx) / cx).coerceIn(-1.0f, 1.0f)
                            if (heartProgress.value >= 0.85f || heartProgress.value <= 0.02f) {
                                scope.launch {
                                    heartProgress.snapTo(0.05f)
                                    heartProgress.animateTo(1f, tween(900))
                                }
                            }
                        },
                        onDragEnd = {
                            eyeLookX = 0f
                            eyeLookY = 0f
                            scope.launch {
                                launch { squashX.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy)) }
                                launch { squashY.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy)) }
                                launch { petEnergy.animateTo(0f, tween(800)) }
                            }
                        },
                        onDragCancel = {
                            eyeLookX = 0f
                            eyeLookY = 0f
                            scope.launch {
                                launch { squashX.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy)) }
                                launch { squashY.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy)) }
                                launch { petEnergy.animateTo(0f, tween(500)) }
                            }
                        },
                    )
                },
        ) {
            AiRobotAvatar(
                size = size,
                mood = effectiveMood,
                petEnergy = petEnergy.value,
                heartProgress = heartProgress.value,
                eyeLookX = eyeLookX,
                eyeLookY = eyeLookY,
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
