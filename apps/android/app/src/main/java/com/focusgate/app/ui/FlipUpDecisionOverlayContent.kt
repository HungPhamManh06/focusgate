package com.focusgate.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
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
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

/**
 * 15-Second Flip-Up Decision Overlay.
 * - Flip face-down again before 0s -> auto-resumes with zero penalty.
 * - Tap Pause -> MUST specify pause duration (1-15 min) so focus rhythm isn't lost; auto-resumes when pause ends.
 * - Tap Give Up OR let 15s expire without pausing -> CANCELS the session.
 */
@Composable
fun FlipUpDecisionOverlayContent(
    taskTitle: String,
    focusEndsAtMs: Long = 0L,
    focusStartedAtMs: Long = 0L,
    isVi: Boolean,
    countdownTotalSeconds: Int = 15,
    onContinueFocus: () -> Unit,
    onPauseFocus: (pauseMinutes: Int) -> Unit,
    onGiveUpFocus: () -> Unit,
) {
    val haptic = LocalHapticFeedback.current
    var secondsLeft by remember { mutableIntStateOf(countdownTotalSeconds) }
    var nowMs by remember { mutableStateOf(System.currentTimeMillis()) }
    var pickingPauseMinutes by remember { mutableStateOf(false) }
    var pauseMinutesInput by remember { mutableStateOf("2") }

    val safeTitle = taskTitle.takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
        ?: if (isVi) "Phiên Tập Trung" else "Focus Session"
    val parsedPauseMinutes = pauseMinutesInput.trim().toIntOrNull()?.takeIf { it in 1..15 }
    val hasCountdownTarget = focusEndsAtMs > nowMs
    val timerPillText = when {
        hasCountdownTarget -> {
            val sec = ((focusEndsAtMs - nowMs) / 1_000L).coerceAtLeast(0L)
            val mmss = String.format("%02d:%02d", sec / 60L, sec % 60L)
            if (isVi) "⏱ Còn $mmss" else "⏱ $mmss left"
        }
        focusStartedAtMs > 0L -> {
            val sec = ((nowMs - focusStartedAtMs) / 1_000L).coerceAtLeast(0L)
            val mmss = String.format("%02d:%02d", sec / 60L, sec % 60L)
            if (isVi) "⏱ Đã chạy $mmss" else "⏱ $mmss elapsed"
        }
        else -> null
    }

    LaunchedEffect(Unit) {
        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
        while (secondsLeft > 0) {
            delay(1_000L)
            nowMs = System.currentTimeMillis()
            // Keep ticking even while picking pause minutes so user decides briskly,
            // preventing indefinite stalling on the overlay!
            secondsLeft -= 1
            if (secondsLeft in 1..3) {
                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            }
        }
        // Over 15s with no pause confirmed or flip-down -> CANCEL the session!
        onGiveUpFocus()
    }

    Box(
        modifier = Modifier
            .fillMaxSize()
            .background(
                Brush.verticalGradient(
                    colors = listOf(Color(0xFF141126), Color(0xFF0A0914), Color(0xFF05050B)),
                ),
            )
            .windowInsetsPadding(WindowInsets.safeDrawing)
            .padding(horizontal = 24.dp, vertical = 28.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().verticalScroll(rememberScrollState()),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            // 15-second glowing countdown badge + live Focus session remaining time
            Box(
                modifier = Modifier
                    .size(148.dp)
                    .clip(CircleShape)
                    .background(
                        (if (secondsLeft <= 5) Color(0xFFF43F5E) else Color(0xFFF59E0B)).copy(alpha = 0.16f),
                    )
                    .border(
                        2.5.dp,
                        if (secondsLeft <= 5) Color(0xFFF43F5E) else Color(0xFFFBBF24),
                        CircleShape,
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Column(
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(2.dp),
                ) {
                    Text(
                        text = "${secondsLeft}s",
                        color = if (secondsLeft <= 5) Color(0xFFFDA4AF) else Color(0xFFFDE68A),
                        fontSize = 36.sp,
                        fontWeight = FontWeight.ExtraBold,
                    )
                    Text(
                        text = if (isVi) "trước khi huỷ" else "until cancel",
                        color = Color(0xFFCBD5E1),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    if (timerPillText != null) {
                        Text(
                            text = timerPillText,
                            color = Color(0xFF34D399),
                            fontSize = 12.sp,
                            fontWeight = FontWeight.Bold,
                            modifier = Modifier
                                .padding(top = 4.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(Color(0xFF10B981).copy(alpha = 0.18f))
                                .padding(horizontal = 10.dp, vertical = 2.dp),
                        )
                    }
                }
            }

            Text(
                text = if (isVi) "📱 Bạn vừa ngửa điện thoại lên!" else "📱 You lifted your phone!",
                color = Color(0xFFFAF7F5),
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.Bold,
                textAlign = TextAlign.Center,
            )

            Text(
                text = if (isVi) {
                    "Đang chạy: $safeTitle\nÚp mặt điện thoại xuống trong ${secondsLeft}s để tiếp tục, hoặc đặt số phút tạm dừng — quá 15s phiên sẽ bị HUỶ."
                } else {
                    "Active: $safeTitle\nFlip face-down within ${secondsLeft}s to resume, or set exact pause minutes — session CANCELS at 0s."
                },
                color = Color(0xFFCBD5E1),
                style = MaterialTheme.typography.bodyMedium,
                textAlign = TextAlign.Center,
            )

            LinearProgressIndicator(
                progress = { (secondsLeft.toFloat() / countdownTotalSeconds.toFloat()).coerceIn(0f, 1f) },
                modifier = Modifier
                    .fillMaxWidth()
                    .height(6.dp)
                    .clip(RoundedCornerShape(999.dp)),
                color = if (secondsLeft <= 5) Color(0xFFF43F5E) else Color(0xFFFBBF24),
                trackColor = Color.White.copy(alpha = 0.14f),
            )

            if (pickingPauseMinutes) {
                // Mandatory Timed Pause Picker (1..15 minutes)
                Surface(
                    color = Color.White.copy(alpha = 0.06f),
                    shape = RoundedCornerShape(18.dp),
                    modifier = Modifier
                        .fillMaxWidth()
                        .border(1.dp, Color(0xFFFBBF24).copy(alpha = 0.45f), RoundedCornerShape(18.dp)),
                ) {
                    Column(
                        modifier = Modifier.padding(14.dp),
                        verticalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Text(
                            text = if (isVi) {
                                "⏸ Bạn muốn tạm dừng bao nhiêu phút? (1–15p)"
                            } else {
                                "⏸ Exact pause duration required (1–15 min)"
                            },
                            color = Color(0xFFFDE68A),
                            fontWeight = FontWeight.Bold,
                            fontSize = 13.sp,
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            listOf(1, 2, 3, 5).forEach { mins ->
                                val selected = pauseMinutesInput == mins.toString()
                                OutlinedButton(
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        pauseMinutesInput = mins.toString()
                                    },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Text(
                                        text = if (isVi) "${mins}p" else "${mins}m",
                                        color = if (selected) Color(0xFFFBBF24) else Color(0xFFFAF7F5),
                                        fontWeight = if (selected) FontWeight.ExtraBold else FontWeight.Medium,
                                    )
                                }
                            }
                        }
                        OutlinedTextField(
                            value = pauseMinutesInput,
                            onValueChange = { raw ->
                                pauseMinutesInput = raw.filter { it.isDigit() }.take(2)
                            },
                            singleLine = true,
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            label = {
                                Text(
                                    if (isVi) "Nhập số phút (1–15)" else "Enter minutes (1–15)",
                                    color = Color(0xFF94A3B8),
                                )
                            },
                            colors = OutlinedTextFieldDefaults.colors(
                                focusedTextColor = Color(0xFFFAF7F5),
                                unfocusedTextColor = Color(0xFFFAF7F5),
                                focusedBorderColor = Color(0xFFFBBF24),
                                unfocusedBorderColor = Color(0xFF475569),
                            ),
                            modifier = Modifier.fillMaxWidth(),
                        )
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            TextButton(
                                onClick = { pickingPauseMinutes = false },
                                modifier = Modifier.weight(1f),
                            ) {
                                Text(if (isVi) "Quay lại" else "Back", color = Color(0xFF94A3B8))
                            }
                            Button(
                                onClick = {
                                    val mins = parsedPauseMinutes ?: return@Button
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    onPauseFocus(mins)
                                },
                                enabled = parsedPauseMinutes != null,
                                shape = RoundedCornerShape(12.dp),
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = Color(0xFFFBBF24),
                                    contentColor = Color(0xFF1C1402),
                                ),
                                modifier = Modifier.weight(1.6f),
                            ) {
                                Text(
                                    text = if (parsedPauseMinutes != null) {
                                        if (isVi) "✓ Tạm dừng ${parsedPauseMinutes}p" else "✓ Pause ${parsedPauseMinutes}m"
                                    } else {
                                        if (isVi) "Nhập 1–15p" else "Enter 1–15m"
                                    },
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }
                }
            } else {
                Spacer(Modifier.height(2.dp))

                // Option 1: Keep Focusing (or simply flip back face-down)
                Button(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        onContinueFocus()
                    },
                    shape = RoundedCornerShape(16.dp),
                    colors = ButtonDefaults.buttonColors(
                        containerColor = Color(0xFF10B981),
                        contentColor = Color(0xFF042217),
                    ),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = if (isVi) "📱 Tiếp tục Focus (hoặc úp máy xuống)" else "📱 Continue Focus (or flip face-down)",
                        fontWeight = FontWeight.Bold,
                        modifier = Modifier.padding(vertical = 4.dp),
                    )
                }

                // Option 2 & 3: Timed Pause vs Give Up
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    OutlinedButton(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            pickingPauseMinutes = true
                        },
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Text(
                            text = if (isVi) "⏸ Tạm dừng..." else "⏸ Pause...",
                            color = Color(0xFFFDE68A),
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                    OutlinedButton(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            onGiveUpFocus()
                        },
                        shape = RoundedCornerShape(14.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Text(
                            text = if (isVi) "🏳️ Bỏ cuộc" else "🏳️ Give up",
                            color = Color(0xFFF87171),
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                }

                Text(
                    text = if (isVi) {
                        "⚠️ Quá 15s không ấn tạm dừng hoặc úp máy xuống → phiên sẽ tự HUỶ."
                    } else {
                        "⚠️ Session cancels automatically after 15s if not paused or flipped back."
                    },
                    color = Color(0xFFF87171).copy(alpha = 0.85f),
                    fontSize = 11.5.sp,
                    textAlign = TextAlign.Center,
                )
            }
        }
    }
}
