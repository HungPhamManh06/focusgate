package com.focusgate.app.ui

import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.util.SoundscapeMode
import kotlinx.coroutines.delay

/**
 * FocusGate 37.0: Ambient Soundscape Mixer 2.0 with 2-col cards & animated 5-bar equalizer.
 */
@Composable
fun SoundscapeMixerSheetContent(
    isPlaying: Boolean,
    activeMode: SoundscapeMode,
    isVi: Boolean,
    onSelectMode: (SoundscapeMode) -> Unit,
    onTogglePlay: () -> Unit,
) {
    val haptic = LocalHapticFeedback.current
    var sleepTimerMin by remember { mutableIntStateOf(0) }
    var remainingSec by remember { mutableIntStateOf(0) }

    LaunchedEffect(isPlaying, sleepTimerMin) {
        if (isPlaying && sleepTimerMin > 0) {
            remainingSec = sleepTimerMin * 60
            while (remainingSec > 0) {
                delay(1_000L)
                remainingSec -= 1
            }
            sleepTimerMin = 0
            onTogglePlay()
        } else {
            remainingSec = 0
        }
    }

    val eqTransition = rememberInfiniteTransition(label = "eq_bars")
    val barFactors = listOf(420, 560, 390, 620, 480).mapIndexed { idx, dur ->
        val f by eqTransition.animateFloat(
            initialValue = 0.25f,
            targetValue = 1f,
            animationSpec = infiniteRepeatable(
                animation = tween(durationMillis = dur),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "eq_bar_$idx",
        )
        f
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = if (isVi) "Bộ trộn Âm thanh Tập trung" else "Ambient Soundscape Mixer",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
                if (isPlaying) {
                    Text(
                        text = if (isVi) {
                            "● Đang phát: ${activeMode.labelVi}"
                        } else {
                            "● Now playing: ${activeMode.labelEn}"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(top = 2.dp),
                    )
                }
                Text(
                    text = if (isVi) {
                        "Chọn âm thanh nền giữ nhịp tập trung sâu không gián đoạn."
                    } else {
                        "Choose a calm acoustic backdrop to sustain deep focus."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 2.dp),
                )
                if (activeMode.isAdaptiveRadio) {
                    Text(
                        text = if (isVi) {
                            "Radio thích ứng mở thêm lớp âm thanh khi phiên tập trung kéo dài."
                        } else {
                            "Adaptive Radio layers new textures as your focus session deepens."
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(top = 3.dp),
                    )
                }
            }
            // Live 5-bar equalizer indicator
            Row(
                modifier = Modifier
                    .clip(RoundedCornerShape(12.dp))
                    .background(
                        if (isPlaying) MaterialTheme.colorScheme.primaryContainer
                        else MaterialTheme.colorScheme.surfaceContainerHighest,
                    )
                    .padding(horizontal = 10.dp, vertical = 8.dp),
                horizontalArrangement = Arrangement.spacedBy(3.dp),
                verticalAlignment = Alignment.Bottom,
            ) {
                barFactors.forEach { factor ->
                    val hDp = if (isPlaying) (6f + 16f * factor).dp else 5.dp
                    Box(
                        modifier = Modifier
                            .width(3.5.dp)
                            .height(hDp)
                            .clip(RoundedCornerShape(99.dp))
                            .background(
                                if (isPlaying) MaterialTheme.colorScheme.primary
                                else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.4f),
                            ),
                    )
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        // 2-column soundscape cards
        val modes = SoundscapeMode.entries
        val emojis = listOf("🌧️", "🌊", "🔥", "🌲", "☕", "🎧", "📻", "🌙")
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            modes.chunked(2).forEachIndexed { rowIdx, pair ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    pair.forEachIndexed { colIdx, mode ->
                        val selected = activeMode == mode
                        val icon = emojis[(rowIdx * 2 + colIdx) % emojis.size]
                        Row(
                            modifier = Modifier
                                .weight(1f)
                                .clip(RoundedCornerShape(16.dp))
                                .background(
                                    if (selected) MaterialTheme.colorScheme.primaryContainer
                                    else MaterialTheme.colorScheme.surfaceContainerHighest,
                                )
                                .border(
                                    width = if (selected) 1.6.dp else 1.dp,
                                    color = if (selected) MaterialTheme.colorScheme.primary
                                    else MaterialTheme.colorScheme.outlineVariant,
                                    shape = RoundedCornerShape(16.dp),
                                )
                                .clickable(role = Role.Button) {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    onSelectMode(mode)
                                }
                                .padding(horizontal = 12.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Text(text = icon, style = MaterialTheme.typography.titleMedium)
                            Text(
                                text = if (isVi) mode.labelVi else mode.labelEn,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                color = if (selected) MaterialTheme.colorScheme.onPrimaryContainer
                                else MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                            )
                        }
                    }
                    if (pair.size == 1) {
                        Spacer(Modifier.weight(1f))
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = if (isVi) "Hẹn giờ tự tắt" else "Auto-stop timer",
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            if (isPlaying && remainingSec > 0) {
                val mm = remainingSec / 60
                val ss = remainingSec % 60
                Text(
                    text = String.format("⏱ %02d:%02d", mm, ss),
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
        Spacer(Modifier.height(6.dp))
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            listOf(0, 15, 30, 45, 60).forEach { mins ->
                FilterChip(
                    selected = sleepTimerMin == mins,
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        sleepTimerMin = mins
                    },
                    label = {
                        Text(
                            if (mins == 0) {
                                if (isVi) "Không giới hạn" else "Off"
                            } else {
                                if (isVi) "${mins}p" else "${mins}m"
                            },
                        )
                    },
                )
            }
        }

        Spacer(Modifier.height(16.dp))

        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            if (isPlaying) {
                OutlinedButton(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        onTogglePlay()
                    },
                    shape = RoundedCornerShape(999.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Text(if (isVi) "⏹ Dừng âm thanh" else "⏹ Stop audio", fontWeight = FontWeight.SemiBold)
                }
            } else {
                Button(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        onTogglePlay()
                    },
                    shape = RoundedCornerShape(999.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Text(if (isVi) "▶ Phát âm thanh nền" else "▶ Play soundscape", fontWeight = FontWeight.Bold)
                }
            }
        }

        Spacer(Modifier.height(18.dp))
    }
}
