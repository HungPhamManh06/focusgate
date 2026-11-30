package com.focusgate.app.ui

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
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
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

enum class RobotMood {
    IDLE,
    LISTENING,
    THINKING,
    SUCCESS,
    PETTED,
    FOCUS,
    SLEEPY,
}

/**
 * FocusGate 28.0: GateBuddy — Cute Interactive Kawaii Chibi AI Companion in Compose.
 * Soft matcha-sage rounded chibi with cream headband, stubby paws & feet,
 * expressive ^ ^ / blinking eyes, cat ω smile, animated mini barbell & floating hearts.
 */
@Composable
fun AiRobotAvatar(
    size: Dp = 32.dp,
    mood: RobotMood = RobotMood.IDLE,
    modifier: Modifier = Modifier,
) {
    val transition = rememberInfiniteTransition(label = "gatebuddy")
    val blinkPhase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 4200),
            repeatMode = RepeatMode.Restart,
        ),
        label = "blink",
    )
    val liftPhase by transition.animateFloat(
        initialValue = 0f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 900),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "barbell",
    )
    val pulsePhase by transition.animateFloat(
        initialValue = 0.55f,
        targetValue = 1f,
        animationSpec = infiniteRepeatable(
            animation = tween(durationMillis = 850),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "pulse",
    )

    val isLifting = mood == RobotMood.FOCUS || mood == RobotMood.THINKING
    val isHappy = mood == RobotMood.SUCCESS || mood == RobotMood.PETTED
    val isSleepy = mood == RobotMood.SLEEPY
    val eyeScaleY = if (mood == RobotMood.IDLE && blinkPhase > 0.93f && blinkPhase < 0.98f) 0.16f else 1f
    val barbellDy = if (isLifting) -3.5f * liftPhase else 0f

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

        // Listening side soundwaves
        if (mood == RobotMood.LISTENING) {
            val waveColor = Color(0xFFF43F5E).copy(alpha = pulsePhase)
            drawLine(waveColor, Offset(5f * s, 23f * s), Offset(5f * s, 31f * s), 2.2f * s, StrokeCap.Round)
            drawLine(waveColor, Offset(9f * s, 19f * s), Offset(9f * s, 35f * s), 2.2f * s, StrokeCap.Round)
            drawLine(waveColor, Offset(55f * s, 19f * s), Offset(55f * s, 35f * s), 2.2f * s, StrokeCap.Round)
            drawLine(waveColor, Offset(59f * s, 23f * s), Offset(59f * s, 31f * s), 2.2f * s, StrokeCap.Round)
        }

        // Success sparkles
        if (mood == RobotMood.SUCCESS) {
            drawCircle(Color(0xFFFBBF24).copy(alpha = pulsePhase), 2.6f * s, Offset(10f * s, 11f * s))
            drawCircle(Color(0xFF34D399).copy(alpha = 1.4f - pulsePhase), 2.2f * s, Offset(54f * s, 11f * s))
        }

        // Petted floating pink hearts
        if (mood == RobotMood.PETTED) {
            drawCircle(Color(0xFFFB7185).copy(alpha = pulsePhase), 2.8f * s, Offset(15f * s, 9f * s))
            drawCircle(Color(0xFFFB7185).copy(alpha = 1.3f - pulsePhase), 2.4f * s, Offset(49f * s, 7f * s))
        }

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

        // Ground shadow
        drawOval(
            color = Color.Black.copy(alpha = 0.22f),
            topLeft = Offset(18f * s, 57f * s),
            size = Size(28f * s, 5f * s),
        )

        // Stubby cream feet
        drawOval(color = cream, topLeft = Offset(20.2f * s, 53.8f * s), size = Size(10.5f * s, 6.8f * s))
        drawOval(color = cream, topLeft = Offset(33.3f * s, 53.8f * s), size = Size(10.5f * s, 6.8f * s))

        // Chunky rounded torso
        drawRoundRect(
            brush = bodyBrush,
            topLeft = Offset(19.5f * s, 39f * s),
            size = Size(25f * s, 18f * s),
            cornerRadius = CornerRadius(9f * s, 9f * s),
        )

        // Chunky rounded-square chibi head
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

        // Rosy cheeks
        val cheekAlpha = if (isHappy) 0.78f else 0.42f
        drawOval(color = blush.copy(alpha = cheekAlpha), topLeft = Offset(19f * s, 32f * s), size = Size(5.2f * s, 3.2f * s))
        drawOval(color = blush.copy(alpha = cheekAlpha), topLeft = Offset(39.8f * s, 32f * s), size = Size(5.2f * s, 3.2f * s))

        // Expressive eyes
        if (isHappy) {
            val leftEye = Path().apply {
                moveTo(22.2f * s, 30.2f * s)
                quadraticBezierTo(25.5f * s, 26.2f * s, 28.8f * s, 30.2f * s)
            }
            val rightEye = Path().apply {
                moveTo(35.2f * s, 30.2f * s)
                quadraticBezierTo(38.5f * s, 26.2f * s, 41.8f * s, 30.2f * s)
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

        // Mini barbell + paws when focusing/thinking, or resting/cheering paws
        if (isLifting) {
            val by = (45.8f + barbellDy) * s
            drawRoundRect(Color(0xFF9CA3AF), Offset(7.5f * s, by), Size(49f * s, 2.6f * s), CornerRadius(1.3f * s, 1.3f * s))
            drawRoundRect(Color(0xFF6B7280), Offset(9.5f * s, (42.5f + barbellDy) * s), Size(3.8f * s, 9.2f * s), CornerRadius(1.6f * s, 1.6f * s))
            drawRoundRect(Color(0xFF9CA3AF), Offset(13.8f * s, (44f + barbellDy) * s), Size(2.8f * s, 6.2f * s), CornerRadius(1.2f * s, 1.2f * s))
            drawRoundRect(Color(0xFF6B7280), Offset(50.7f * s, (42.5f + barbellDy) * s), Size(3.8f * s, 9.2f * s), CornerRadius(1.6f * s, 1.6f * s))
            drawRoundRect(Color(0xFF9CA3AF), Offset(47.4f * s, (44f + barbellDy) * s), Size(2.8f * s, 6.2f * s), CornerRadius(1.2f * s, 1.2f * s))
            drawCircle(cream, 4.0f * s, Offset(23.5f * s, (47.1f + barbellDy) * s))
            drawCircle(cream, 4.0f * s, Offset(40.5f * s, (47.1f + barbellDy) * s))
        } else {
            val pawY = if (mood == RobotMood.SUCCESS) 41.5f * s else 46.5f * s
            drawCircle(cream, 3.8f * s, Offset(21.5f * s, pawY))
            drawCircle(cream, 3.8f * s, Offset(42.5f * s, pawY))
        }
    }
}

/**
 * Interactive tappable GateBuddy for Android — squishes & bounces with haptic feedback,
 * floating pink hearts, and a cute cheer bubble when petted!
 */
@Composable
fun InteractiveGateBuddy(
    size: Dp = 48.dp,
    baseMood: RobotMood = RobotMood.IDLE,
    isVi: Boolean = true,
    modifier: Modifier = Modifier,
) {
    val haptic = LocalHapticFeedback.current
    var petted by remember { mutableStateOf(false) }
    var petCount by remember { mutableIntStateOf(0) }
    var whisper by remember { mutableStateOf<String?>(null) }

    val scaleX by animateFloatAsState(
        targetValue = if (petted) 1.15f else 1f,
        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy),
        label = "buddy_sx",
    )
    val scaleY by animateFloatAsState(
        targetValue = if (petted) 0.86f else 1f,
        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy),
        label = "buddy_sy",
    )

    LaunchedEffect(petCount) {
        if (petCount > 0) {
            petted = true
            delay(480L)
            petted = false
            delay(2200L)
            whisper = null
        }
    }

    val currentHour = remember { java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY) }
    val effectiveMood = when {
        petted -> RobotMood.PETTED
        baseMood == RobotMood.IDLE && (currentHour >= 22 || currentHour < 6) -> RobotMood.SLEEPY
        else -> baseMood
    }

    Column(
        modifier = modifier,
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        if (whisper != null) {
            Text(
                text = whisper!!,
                color = Color(0xFFFAF7F5),
                fontSize = 10.sp,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .padding(bottom = 2.dp)
                    .clip(RoundedCornerShape(999.dp))
                    .background(Color(0xFF1F2B1A).copy(alpha = 0.92f))
                    .padding(horizontal = 8.dp, vertical = 2.dp),
            )
        }
        Box(
            modifier = Modifier
                .graphicsLayer(scaleX = scaleX, scaleY = scaleY)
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
                },
        ) {
            AiRobotAvatar(size = size, mood = effectiveMood)
        }
    }
}
