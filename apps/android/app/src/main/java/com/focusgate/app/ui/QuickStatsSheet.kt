package com.focusgate.app.ui

import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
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
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

@Composable
fun QuickStatsSheetContent(
    completedToday: Int,
    totalToday: Int,
    blockedCount: Int,
    onOpenStatistics: () -> Unit,
    recentFocusTitle: String? = null,
    initialReflection: String = "",
    onSaveReflection: ((String) -> Unit)? = null,
    isVi: Boolean,
) {
    val haptic = LocalHapticFeedback.current
    var reflectionDraft by remember(initialReflection) { mutableStateOf(initialReflection) }
    var reflectionSaved by remember { mutableStateOf(false) }

    LaunchedEffect(reflectionSaved) {
        if (reflectionSaved) {
            delay(2_200L)
            reflectionSaved = false
        }
    }
    val primaryColor = MaterialTheme.colorScheme.primary
    val trackColor = MaterialTheme.colorScheme.surfaceVariant

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .imePadding()
            .padding(horizontal = 20.dp, vertical = 12.dp),
    ) {
        Text(
            text = if (isVi) "Thống kê Nhanh & Chuỗi tập trung" else "Quick Stats & Focus Rhythm",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            text = if (isVi) {
                "Tiến độ hôm nay và phiên tập trung gần nhất."
            } else {
                "Today's progress and your latest focus session."
            },
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 2.dp),
        )

        Spacer(Modifier.height(14.dp))

        val dayRate = if (totalToday > 0) (completedToday * 100) / totalToday else null
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            StatPillBox(
                label = if (isVi) "Hoàn thành" else "Completed",
                value = "$completedToday/$totalToday",
                modifier = Modifier.weight(1f),
            )
            StatPillBox(
                label = if (isVi) "Lần Cổng chặn" else "Gate Blocks",
                value = blockedCount.toString(),
                modifier = Modifier.weight(1f),
            )
            StatPillBox(
                label = if (isVi) "Tỷ lệ ngày" else "Day Rate",
                value = if (dayRate != null) "$dayRate%" else "—",
                accentColor = if (dayRate != null && dayRate >= 80) Color(0xFF10B981) else primaryColor,
                modifier = Modifier.weight(1f),
            )
        }

        val dayFraction = if (totalToday > 0) (completedToday.toFloat() / totalToday.toFloat()).coerceIn(0f, 1f) else 0f
        val animatedDayProgress by animateFloatAsState(
            targetValue = dayFraction,
            animationSpec = tween(durationMillis = 550, easing = FastOutSlowInEasing),
            label = "quickStatsDayProgress",
        )
        Spacer(Modifier.height(10.dp))
        Box(
            modifier = Modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(RoundedCornerShape(999.dp))
                .background(trackColor),
        ) {
            Box(
                modifier = Modifier
                    .fillMaxWidth(animatedDayProgress.coerceAtLeast(if (completedToday > 0) 0.04f else 0f))
                    .fillMaxHeight()
                    .clip(RoundedCornerShape(999.dp))
                    .background(if (dayFraction >= 1f) Color(0xFF10B981) else primaryColor),
            )
        }

        Spacer(Modifier.height(16.dp))

        androidx.compose.material3.OutlinedButton(
            modifier = Modifier.fillMaxWidth().padding(bottom = 12.dp),
            onClick = onOpenStatistics,
        ) {
            Text(if (isVi) "Xem thống kê theo tuần" else "View weekly statistics")
        }

        if (!recentFocusTitle.isNullOrBlank()) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 18.dp)
                    .clip(RoundedCornerShape(14.dp))
                    .background(MaterialTheme.colorScheme.surfaceContainerHighest)
                    .padding(horizontal = 14.dp, vertical = 10.dp),
            ) {
                Text(
                    text = if (isVi) "PHIÊN TẬP TRUNG GẦN NHẤT" else "LATEST FOCUS SPRINT",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.primary,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = recentFocusTitle,
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.Medium,
                    modifier = Modifier.padding(top = 2.dp),
                )
            }
        }

        if (onSaveReflection != null) {
            val ctx = androidx.compose.ui.platform.LocalContext.current
            val boredCnt = com.focusgate.app.util.AgentPreferences.getImpulseCount(ctx, "bored")
            val habitCnt = com.focusgate.app.util.AgentPreferences.getImpulseCount(ctx, "habit")
            val infoCnt = com.focusgate.app.util.AgentPreferences.getImpulseCount(ctx, "info")
            val impulseTotal = boredCnt + habitCnt + infoCnt
            if (impulseTotal > 0) {
                Column(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(bottom = 14.dp)
                        .clip(RoundedCornerShape(14.dp))
                        .background(MaterialTheme.colorScheme.surfaceContainerHighest)
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                ) {
                    Text(
                        text = if (isVi) "NGUYÊN NHÂN MỞ APP BỊ CHẶN ($impulseTotal)" else "IMPULSE TRIGGERS LOGGED ($impulseTotal)",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                        fontWeight = FontWeight.Bold,
                    )
                    Spacer(Modifier.height(6.dp))
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = if (isVi) "Chán: $boredCnt" else "Bored: $boredCnt",
                            style = MaterialTheme.typography.labelMedium,
                        )
                        Text(
                            text = if (isVi) "Thói quen: $habitCnt" else "Habit: $habitCnt",
                            style = MaterialTheme.typography.labelMedium,
                        )
                        Text(
                            text = if (isVi) "Tìm tin: $infoCnt" else "Quick check: $infoCnt",
                            style = MaterialTheme.typography.labelMedium,
                        )
                    }
                }
            }
            Text(
                text = if (isVi) "1 dòng nhìn lại hôm nay" else "1-Line Daily Reflection",
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.SemiBold,
            )
            Spacer(Modifier.height(6.dp))
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(bottom = 18.dp),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                OutlinedTextField(
                    value = reflectionDraft,
                    onValueChange = { reflectionDraft = it },
                    singleLine = true,
                    placeholder = {
                        Text(
                            if (isVi) "Điều gì giúp bạn tập trung nhất?" else "What helped you focus best today?",
                        )
                    },
                    modifier = Modifier.weight(1f),
                )
                Button(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        onSaveReflection(reflectionDraft.trim())
                        reflectionSaved = true
                    },
                ) {
                    Text(
                        if (reflectionSaved) {
                            if (isVi) "✓ Đã lưu" else "✓ Saved"
                        } else {
                            if (isVi) "Lưu" else "Save"
                        },
                    )
                }
            }
        }
    }
}

@Composable
private fun StatPillBox(
    label: String,
    value: String,
    modifier: Modifier = Modifier,
    accentColor: Color? = null,
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(16.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHighest,
        border = BorderStroke(
            width = 0.75.dp,
            color = accentColor?.copy(alpha = 0.30f)
                ?: MaterialTheme.colorScheme.outline.copy(alpha = 0.22f),
        ),
    ) {
        Column(
            modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
            horizontalAlignment = Alignment.Start,
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                text = value,
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
                color = accentColor ?: MaterialTheme.colorScheme.onSurface,
                modifier = Modifier.padding(top = 2.dp),
            )
        }
    }
}
