package com.focusgate.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import kotlin.math.cos
import kotlin.math.max
import kotlin.math.sin

/**
 * A real 3D die: six faces are rotated, perspective-projected, shaded and depth-sorted, and
 * every face carries its own pips. Opposite faces add up to 7 (1/6, 2/5, 3/4), like the CSS
 * cubes of the web dice game.
 *
 * With zero extra angles the die rests with [value] facing the camera. The `*Extra` angles
 * (degrees) are added on top so the caller can tumble the die while it is dropping and land
 * exactly on [value] when they reach 0.
 */
private class CubeFace(val value: Int, val n: FloatArray, val u: FloatArray, val v: FloatArray)

private fun vec(x: Float, y: Float, z: Float) = floatArrayOf(x, y, z)

private val CUBE_FACES = listOf(
    CubeFace(1, vec(0f, 0f, 1f), vec(1f, 0f, 0f), vec(0f, 1f, 0f)),
    CubeFace(6, vec(0f, 0f, -1f), vec(-1f, 0f, 0f), vec(0f, 1f, 0f)),
    CubeFace(2, vec(1f, 0f, 0f), vec(0f, 0f, -1f), vec(0f, 1f, 0f)),
    CubeFace(5, vec(-1f, 0f, 0f), vec(0f, 0f, 1f), vec(0f, 1f, 0f)),
    CubeFace(3, vec(0f, 1f, 0f), vec(1f, 0f, 0f), vec(0f, 0f, -1f)),
    CubeFace(4, vec(0f, -1f, 0f), vec(1f, 0f, 0f), vec(0f, 0f, 1f)),
)

/** Resting orientation (yaw about Y, pitch about X) that brings [value] to the front. */
private fun restOrientation(value: Int): Pair<Float, Float> = when (value) {
    1 -> 0f to 0f
    6 -> 180f to 0f
    2 -> -90f to 0f
    5 -> 90f to 0f
    3 -> 0f to 90f
    else -> 0f to -90f // 4
}

private val LIGHT = run {
    val x = -0.4f
    val y = -0.6f
    val z = 0.7f
    val len = kotlin.math.sqrt(x * x + y * y + z * z)
    vec(x / len, y / len, z / len)
}

private fun rotate(p: FloatArray, yawDeg: Float, pitchDeg: Float, rollDeg: Float): FloatArray {
    val yaw = Math.toRadians(yawDeg.toDouble())
    val pitch = Math.toRadians(pitchDeg.toDouble())
    val roll = Math.toRadians(rollDeg.toDouble())
    val cy = cos(yaw).toFloat()
    val sy = sin(yaw).toFloat()
    val cp = cos(pitch).toFloat()
    val sp = sin(pitch).toFloat()
    val cr = cos(roll).toFloat()
    val sr = sin(roll).toFloat()
    // Ry
    val x1 = p[0] * cy + p[2] * sy
    val y1 = p[1]
    val z1 = -p[0] * sy + p[2] * cy
    // Rx
    val y2 = y1 * cp - z1 * sp
    val z2 = y1 * sp + z1 * cp
    // Rz (in-plane tilt)
    val x3 = x1 * cr - y2 * sr
    val y3 = x1 * sr + y2 * cr
    return vec(x3, y3, z2)
}

@Composable
internal fun Dice3D(
    value: Int,
    modifier: Modifier = Modifier,
    yawExtra: Float = 0f,
    pitchExtra: Float = 0f,
    rollExtra: Float = 0f,
    tilt: Float = 0f,
) {
    val (restYaw, restPitch) = restOrientation(value)
    Canvas(modifier = modifier) {
        drawDie(restYaw + yawExtra, restPitch + pitchExtra, tilt + rollExtra)
    }
}

private fun DrawScope.drawDie(yaw: Float, pitch: Float, roll: Float) {
    val s = size.minDimension
    val half = s * 0.30f
    val center = Offset(size.width / 2f, size.height / 2f)
    val camera = half * 7f

    fun project(p: FloatArray): Offset {
        val k = camera / (camera - p[2] * half)
        return Offset(center.x + p[0] * half * k, center.y + p[1] * half * k)
    }

    fun add(a: FloatArray, b: FloatArray, bs: Float) =
        vec(a[0] + b[0] * bs, a[1] + b[1] * bs, a[2] + b[2] * bs)

    // Contact shadow so the die reads as sitting on the dish.
    drawOval(
        color = Color.Black.copy(alpha = 0.32f),
        topLeft = Offset(center.x - half * 1.0f, center.y + half * 1.1f),
        size = androidx.compose.ui.geometry.Size(half * 2f, half * 0.55f),
    )

    class Visible(val face: CubeFace, val normal: FloatArray, val light: Float)

    val visible = CUBE_FACES.mapNotNull { f ->
        val rn = rotate(f.n, yaw, pitch, roll)
        if (rn[2] <= 0.02f) null
        else Visible(f, rn, max(0f, rn[0] * LIGHT[0] + rn[1] * LIGHT[1] + rn[2] * LIGHT[2]))
    }.sortedBy { it.normal[2] }

    visible.forEach { vis ->
        val f = vis.face
        val corners = listOf(
            add(add(f.n, f.u, 1f), f.v, 1f),
            add(add(f.n, f.u, -1f), f.v, 1f),
            add(add(f.n, f.u, -1f), f.v, -1f),
            add(add(f.n, f.u, 1f), f.v, -1f),
        ).map { project(rotate(it, yaw, pitch, roll)) }

        val path = Path().apply {
            moveTo(corners[0].x, corners[0].y)
            for (i in 1 until corners.size) lineTo(corners[i].x, corners[i].y)
            close()
        }
        val shade = (0.42f + 0.58f * vis.light).coerceIn(0f, 1f)
        drawPath(
            path = path,
            color = Color(red = 0.88f * shade, green = 0.15f * shade, blue = 0.15f * shade),
        )
        // Soft specular glint on faces turned toward the light.
        if (vis.light > 0.55f) {
            drawPath(path = path, color = Color.White.copy(alpha = (vis.light - 0.55f) * 0.35f))
        }
        drawPath(
            path = path,
            color = Color(0xFF7F1D1D).copy(alpha = 0.9f),
            style = Stroke(width = s * 0.035f, join = StrokeJoin.Round),
        )

        // Pips laid out on this face's own 3x3 grid.
        val pips = LUCKY_PIPS[f.value] ?: emptySet()
        pips.forEach { idx ->
            val col = idx % 3 - 1
            val row = idx / 3 - 1
            val c = add(add(f.n, f.u, col * 0.52f), f.v, row * 0.52f)
            val disc = Path()
            val steps = 14
            for (i in 0 until steps) {
                val a = (2.0 * Math.PI * i / steps)
                val ca = cos(a).toFloat() * 0.17f
                val sa = sin(a).toFloat() * 0.17f
                val p = add(add(c, f.u, ca), f.v, sa)
                val pt = project(rotate(p, yaw, pitch, roll))
                if (i == 0) disc.moveTo(pt.x, pt.y) else disc.lineTo(pt.x, pt.y)
            }
            disc.close()
            drawPath(path = disc, color = Color(0xFFFFF1F1).copy(alpha = 0.55f + 0.45f * shade))
        }
    }
}
