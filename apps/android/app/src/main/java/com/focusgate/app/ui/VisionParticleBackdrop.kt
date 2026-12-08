package com.focusgate.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.input.pointer.pointerInput
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.sin
import kotlin.math.sqrt
import kotlin.random.Random

private data class PortalParticle(
    val x: Float,
    val y: Float,
    val z: Float,
    val size: Float,
    val phase: Float,
    val tintKind: Int, // 0 = silver, 1 = aqua, 2 = lavender
)

/**
 * Interactive 3D-projected FocusGate Portal particle cloud for the Android
 * VisionOS Smoked Glass (`smarthome`) theme.
 *
 * Particles form a hollow twisted portal ring on a deep space backdrop,
 * gently drifting and swirling in response to touch/drag gestures while
 * shining softly behind translucent VisionOS surfaces.
 */
@Composable
fun VisionParticleBackdrop(
    modifier: Modifier = Modifier,
) {
    val particles = remember {
        val rng = Random(4207)
        List(380) {
            val u = rng.nextFloat() * (2f * PI.toFloat())
            val v = rng.nextFloat() * (2f * PI.toFloat())
            val majorR = 1.04f + 0.14f * sin(u * 2f + 0.5f)
            val minorR = (0.32f + 0.10f * sin(u * 3f + v)) * (0.72f + 0.28f * sqrt(rng.nextFloat()))
            val twist = v + u * 1.5f
            val x = (majorR + minorR * cos(twist)) * cos(u)
            val y = (majorR + minorR * cos(twist)) * sin(u) * 1.08f
            val z = minorR * sin(twist) * 1.3f + 0.16f * sin(u * 2f)
            val roll = rng.nextFloat()
            val tintKind = when {
                roll > 0.87f -> 2
                roll > 0.72f -> 1
                else -> 0
            }
            PortalParticle(
                x = x,
                y = y,
                z = z,
                size = 1.6f + rng.nextFloat() * 2.4f,
                phase = rng.nextFloat() * 6.28f,
                tintKind = tintKind,
            )
        }
    }

    var frameTimeNanos by remember { mutableLongStateOf(0L) }
    var touchNormX by remember { mutableFloatStateOf(0f) }
    var touchNormY by remember { mutableFloatStateOf(0f) }
    var swirlEnergy by remember { mutableFloatStateOf(0f) }

    LaunchedEffect(Unit) {
        val start = withFrameNanos { it }
        while (true) {
            val now = withFrameNanos { it }
            frameTimeNanos = now - start
            swirlEnergy *= 0.95f
        }
    }

    val seconds = frameTimeNanos / 1_000_000_000f

    Box(
        modifier = modifier
            .fillMaxSize()
            .background(Color(0xFF040507))
            .pointerInput(Unit) {
                detectDragGestures { change, dragAmount ->
                    val w = size.width.coerceAtLeast(1).toFloat()
                    val h = size.height.coerceAtLeast(1).toFloat()
                    touchNormX = ((change.position.x / w) * 2f - 1f).coerceIn(-1f, 1f)
                    touchNormY = ((change.position.y / h) * 2f - 1f).coerceIn(-1f, 1f)
                    val speed = sqrt(dragAmount.x * dragAmount.x + dragAmount.y * dragAmount.y)
                    swirlEnergy = (swirlEnergy + (speed / 60f)).coerceAtMost(1.8f)
                }
            },
    ) {
        Canvas(modifier = Modifier.fillMaxSize()) {
            val cx = size.width * 0.54f
            val cy = size.height * 0.42f
            val scale = size.minDimension * 0.34f

            // Subtle ambient portal glow
            drawCircle(
                brush = Brush.radialGradient(
                    colors = listOf(
                        Color(0xFF2DD4BF).copy(alpha = 0.09f),
                        Color(0xFFAA88FF).copy(alpha = 0.06f),
                        Color.Transparent,
                    ),
                    center = Offset(cx, cy),
                    radius = size.minDimension * 0.65f,
                ),
                radius = size.minDimension * 0.65f,
                center = Offset(cx, cy),
            )

            val rotY = 0.4f + seconds * 0.16f - touchNormX * 0.35f
            val rotX = -0.32f + touchNormY * 0.25f + sin(seconds * 0.3f) * 0.06f
            val cosY = cos(rotY)
            val sinY = sin(rotY)
            val cosX = cos(rotX)
            val sinX = sin(rotX)

            particles.forEach { p ->
                val wave = sin(seconds * 1.1f + p.phase) * 0.045f
                val px = p.x + wave
                val py = p.y + cos(seconds * 0.9f + p.phase) * 0.045f
                val pz = p.z

                // Rotate Y then X
                val x1 = px * cosY - pz * sinY
                val z1 = px * sinY + pz * cosY
                val y2 = py * cosX - z1 * sinX
                val z2 = py * sinX + z1 * cosX

                val dist = (3.8f - z2).coerceAtLeast(1.2f)
                val perspective = 3.2f / dist
                var sx = cx + x1 * scale * perspective
                var sy = cy + y2 * scale * perspective

                // Touch swirl displacement
                if (swirlEnergy > 0.02f) {
                    val tx = (touchNormX * 0.5f + 0.5f) * size.width
                    val ty = (touchNormY * 0.5f + 0.5f) * size.height
                    val dx = sx - tx
                    val dy = sy - ty
                    val d2 = (dx * dx + dy * dy) / (size.minDimension * size.minDimension * 0.12f)
                    val inf = exp(-d2) * swirlEnergy
                    sx += (-dy * 0.12f) * inf
                    sy += (dx * 0.12f) * inf
                }

                val twinkle = 0.58f + 0.42f * sin(seconds * 2.8f + p.phase)
                val depthAlpha = ((perspective - 0.55f) / 0.85f).coerceIn(0.22f, 0.92f)
                val alpha = (twinkle * depthAlpha).coerceIn(0.15f, 0.95f)
                val baseColor = when (p.tintKind) {
                    2 -> Color(0xFFAA88FF)
                    1 -> Color(0xFF2DD4BF)
                    else -> Color(0xFFDDE3EE)
                }

                drawCircle(
                    color = baseColor.copy(alpha = alpha),
                    radius = (p.size * perspective).coerceIn(1.2f, 5.2f),
                    center = Offset(sx, sy),
                )
            }
        }
    }
}
