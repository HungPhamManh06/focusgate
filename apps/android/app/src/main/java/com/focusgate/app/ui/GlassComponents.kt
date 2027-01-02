package com.focusgate.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithCache
import androidx.compose.ui.draw.shadow
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.platform.LocalDensity
import com.focusgate.app.policy.ProtectionLevel

// Static highlights keep the glass lightweight even on devices without backdrop blur.
@Composable
internal fun Modifier.pearlBackdrop(): Modifier {
    val colors = MaterialTheme.colorScheme
    if (colors.background.alpha < 1f) return this
    val dark = colors.background.luminance() < .5f
    return background(colors.background).drawWithCache {
        val shade = if (dark) Color(0xFF888894) else Color(0xFF65657D)
        val gleam = Brush.linearGradient(
            listOf(Color.Transparent, shade.copy(.15f), Color.White.copy(if (dark) .15f else .66f)),
            Offset(0f, size.height * .08f), Offset(size.width * .8f, size.height * .64f)
        )
        val mist = Brush.radialGradient(
            listOf(shade.copy(.22f), Color.Transparent),
            Offset(size.width, size.height * .85f), size.width * .92f
        )
        onDrawBehind {
            drawRect(mist)
            rotate(-32f) {
                drawOval(gleam, Offset(size.width * .15f, size.height * .12f),
                    Size(size.width * 1.6f, size.height * .52f))
            }
        }
    }
}

@Composable
internal fun Modifier.glassControl(shape: androidx.compose.ui.graphics.Shape = CircleShape): Modifier {
    val colors = MaterialTheme.colorScheme
    val dark = colors.background.luminance() < .5f
    val edge = Brush.verticalGradient(listOf(
        Color.White.copy(if (dark) .32f else .95f), colors.onSurface.copy(.07f), colors.onSurface.copy(.16f)
    ))
    return shadow(6.dp, shape, clip = false).clip(shape)
        .background(Brush.verticalGradient(listOf(
            colors.surfaceContainerHigh.copy(.86f), colors.surfaceContainerLow.copy(.76f)
        ))).border(1.dp, edge, shape)
}

@Composable
internal fun MissionCard(modifier: Modifier = Modifier, content: @Composable ColumnScope.() -> Unit) {
    val colors = MaterialTheme.colorScheme
    val shape = MaterialTheme.shapes.large
    Surface(
        modifier = modifier.fillMaxWidth(), shape = shape, shadowElevation = 3.dp,
        color = colors.surfaceContainerLow.copy(.97f), contentColor = colors.onSurface,
        border = androidx.compose.foundation.BorderStroke(1.dp, colors.onSurface.copy(.07f))
    ) {
        Column(Modifier.padding(horizontal = 18.dp, vertical = 14.dp), content = content)
    }
}

@Composable
internal fun SessionButton(label: String, enabled: Boolean, onClick: () -> Unit, play: Boolean = true) {
    Button(onClick, Modifier.fillMaxWidth().heightIn(min = 52.dp), enabled = enabled,
        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp)) {
        if (play) {
            Icon(Icons.Default.PlayArrow, null)
            Spacer(Modifier.width(6.dp))
        }
        Text(label, style = MaterialTheme.typography.titleMedium, textAlign = TextAlign.Center)
    }
}

@Composable
internal fun DayHeading(label: String, today: TodayTasks, isVi: Boolean) {
    val colors = MaterialTheme.colorScheme
    Row(Modifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(label, style = MaterialTheme.typography.headlineLarge,
                fontWeight = FontWeight.Bold, modifier = Modifier.semantics { heading() })
            if (today.planned.isNotEmpty()) PlanProgress(today, isVi, showBar = false)
        }
        if (today.planned.isNotEmpty() && LocalDensity.current.fontScale <= 1.4f) {
            Spacer(Modifier.width(10.dp))
            Box(Modifier.size(60.dp).background(colors.surface.copy(.82f), CircleShape),
                contentAlignment = Alignment.Center) {
                CircularProgressIndicator(
                    progress = { today.progress }, modifier = Modifier.fillMaxSize(),
                    strokeWidth = 4.dp, color = colors.secondary, trackColor = colors.secondary.copy(.14f)
                )
                Text("${(today.progress * 100).toInt()}%", color = colors.onSurface,
                    fontSize = 13.sp, fontWeight = FontWeight.Bold, maxLines = 1)
            }
        }
    }
}

@Composable
internal fun ProtectionPill(level: ProtectionLevel, vi: Boolean, onClick: () -> Unit) {
    val colors = MaterialTheme.colorScheme
    val label = when (level) {
        ProtectionLevel.PROTECTED -> if (vi) "Đang bảo vệ" else "Protected"
        ProtectionLevel.DEGRADED -> if (vi) "Cần kiểm tra" else "Check guard"
        ProtectionLevel.OFF -> if (vi) "Đang tắt" else "Guard off"
    }
    val healthy = level == ProtectionLevel.PROTECTED
    TextButton(onClick, contentPadding = PaddingValues(horizontal = 4.dp, vertical = 0.dp)) {
        Row(Modifier.background(if (healthy) colors.tertiaryContainer else colors.errorContainer,
            RoundedCornerShape(50)).padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically) {
            val ink = if (healthy) colors.onTertiaryContainer else colors.onErrorContainer
            Box(Modifier.size(7.dp).background(ink, CircleShape))
            Spacer(Modifier.width(6.dp))
            Text(label, color = ink, style = MaterialTheme.typography.labelMedium,
                maxLines = 2, textAlign = TextAlign.Center, fontWeight = FontWeight.SemiBold)
        }
    }
}

/** Keep text legible over busy screens and custom wallpapers. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun UtilitySheet(
    onDismissRequest: () -> Unit,
    sheetState: SheetState = rememberModalBottomSheetState(),
    content: @Composable ColumnScope.() -> Unit,
) {
    val colors = MaterialTheme.colorScheme
    ModalBottomSheet(
        onDismissRequest = onDismissRequest,
        sheetState = sheetState,
        shape = androidx.compose.foundation.shape.RoundedCornerShape(topStart = 30.dp, topEnd = 30.dp),
        containerColor = colors.surfaceContainerLow.copy(alpha = 1f),
        contentColor = colors.onSurface,
        tonalElevation = 0.dp,
        dragHandle = { BottomSheetDefaults.DragHandle(color = colors.onSurfaceVariant.copy(.55f)) },
        content = content,
    )
}
