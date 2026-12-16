package com.focusgate.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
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
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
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
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import kotlinx.coroutines.delay

/**
 * 15-Second Flip-Up Decision Overlay.
 * Appears automatically when the user lifts a face-down phone during a Flip-to-Focus session:
 * - Flip face-down again before 0s -> auto-resumes with zero penalty.
 * - Pause -> pauses the session cleanly.
 * - Give Up -> cancels the session.
 * - Timeout (0s) -> automatically pauses the session cleanly.
 */
@Composable
fun FlipUpDecisionOverlayContent(
    taskTitle: String,
    isVi: Boolean,
    countdownTotalSeconds: Int = 15,
    onContinueFocus: () -> Unit,
    onPauseFocus: () -> Unit,
    onGiveUpFocus: () -> Unit,
) {
    val haptic = LocalHapticFeedback.current
    var secondsLeft by remember { mutableIntStateOf(countdownTotalSeconds) }

    LaunchedEffect(Unit) {
        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
        while (secondsLeft > 0) {
            delay(1_000L)
            secondsLeft -= 1
            if (secondsLeft in 1..3) {
                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
            }
        }
        // When 15s expires with no decision, pause cleanly so session doesn't run unattended
        onPauseFocus()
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
            .padding(horizontal = 28.dp, vertical = 32.dp),
        contentAlignment = Alignment.Center,
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            // 15-second glowing countdown badge
            Box(
                modifier = Modifier
                    .size(112.dp)
                    .clip(CircleShape)
                    .background(Color(0xFFF59E0B).copy(alpha = 0.16f))
                    .border(2.5.dp, Color(0xFFFBBF24), CircleShape),
                contentAlignment = Alignment.Center,
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = "${secondsLeft}s",
                        color = Color(0xFFFDE68A),
                        fontSize = 36.sp,
                        fontWeight = FontWeight.ExtraBold,
                    )
                    Text(
                        text = if (isVi) "quyết định" else "to decide",
                        color = Color(0xFFFCD34D).copy(alpha = 0.85f),
                        fontSize = 11.sp,
                        fontWeight = FontWeight.Medium,
                    )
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
                    "Đang chạy: $taskTitle\nÚp mặt điện thoại xuống bàn trong ${secondsLeft}s để tự động tiếp tục giữ chuỗi Focus & Combo."
                } else {
                    "Active: $taskTitle\nFlip your phone face-down within ${secondsLeft}s to auto-resume and protect your Combo."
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

            Spacer(Modifier.height(4.dp))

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

            // Option 2 & 3: Pause vs Give Up
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedButton(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onPauseFocus()
                    },
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.weight(1f),
                ) {
                    Text(
                        text = if (isVi) "⏸ Tạm dừng" else "⏸ Pause",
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

            TextButton(onClick = onContinueFocus) {
                Text(
                    text = if (isVi) "Hết 15s phiên sẽ tự tạm dừng" else "Session auto-pauses when timer hits 0s",
                    color = Color(0xFF94A3B8),
                    fontSize = 11.5.sp,
                )
            }
        }
    }
}
