package com.focusgate.app.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/**
 * FocusGate 18.0 / v44.0: Collapsible Permission Health Card on Android GUARD tab.
 * Auto-collapses into a compact emerald shield surface once all 3/3 permissions are granted.
 */
@Composable
fun PermissionHealthCard(
    usageGranted: Boolean,
    overlayGranted: Boolean,
    notificationsGranted: Boolean,
    isVi: Boolean,
    onOpenSetup: () -> Unit,
) {
    val items = listOf(
        (if (isVi) "Quyền theo dõi ứng dụng (Usage Access)" else "Usage Access") to usageGranted,
        (if (isVi) "Quyền hiển thị màn hình khóa (Overlay)" else "Display over other apps") to overlayGranted,
        (if (isVi) "Quyền thông báo trực tiếp (Notifications)" else "Live Notifications") to notificationsGranted,
    )
    val haptic = LocalHapticFeedback.current
    val readyCount = items.count { it.second }
    val allReady = readyCount == items.size
    val progress = readyCount.toFloat() / items.size.toFloat()
    val animatedProgress by animateFloatAsState(
        targetValue = progress,
        animationSpec = tween(durationMillis = 520, easing = FastOutSlowInEasing),
        label = "permissionHealthProgress",
    )
    var expanded by remember(allReady) { mutableStateOf(!allReady) }
    val emeraldAccent = Color(0xFF10B981)
    val statusAccent = if (allReady) emeraldAccent else MaterialTheme.colorScheme.primary

    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .clickable(role = Role.Button) {
                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                expanded = !expanded
            },
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        border = BorderStroke(
            width = 1.dp,
            color = if (allReady) emeraldAccent.copy(alpha = 0.38f) else MaterialTheme.colorScheme.outline.copy(alpha = 0.35f),
        ),
    ) {
        Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Text(
                            text = if (allReady) {
                                if (isVi) "Bảo vệ toàn diện" else "Full Protection Active"
                            } else {
                                if (isVi) "Sức khỏe Quyền Bảo vệ" else "Protection Health"
                            },
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = if (allReady) emeraldAccent else MaterialTheme.colorScheme.onSurface,
                        )
                        Spacer(Modifier.width(8.dp))
                        Text(
                            text = "$readyCount/${items.size}",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = statusAccent,
                            modifier = Modifier
                                .clip(RoundedCornerShape(999.dp))
                                .background(statusAccent.copy(alpha = 0.14f))
                                .padding(horizontal = 8.dp, vertical = 2.dp),
                        )
                    }
                    if (allReady && !expanded) {
                        Text(
                            text = if (isVi) "Tất cả quyền đã sẵn sàng · Chạm để xem chi tiết" else "All permissions ready · Tap to view details",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 2.dp),
                        )
                    }
                }
                if (!allReady) {
                    TextButton(onClick = onOpenSetup) {
                        Text(if (isVi) "Cấp quyền" else "Fix now")
                    }
                } else {
                    Text(
                        text = if (expanded) "▲" else "▼",
                        style = MaterialTheme.typography.labelMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            AnimatedVisibility(visible = expanded || !allReady) {
                Column {
                    Spacer(Modifier.height(10.dp))
                    LinearProgressIndicator(
                        progress = { animatedProgress },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(6.dp)
                            .clip(RoundedCornerShape(999.dp)),
                        color = statusAccent,
                        trackColor = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.85f),
                        strokeCap = StrokeCap.Round,
                    )
                    Spacer(Modifier.height(10.dp))
                    items.forEach { (label, ok) ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 4.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.weight(1f),
                            )
                            Spacer(Modifier.width(8.dp))
                            Text(
                                text = if (ok) {
                                    if (isVi) "✓ Đã cấp" else "✓ Ready"
                                } else {
                                    if (isVi) "⚠ Cần cấp" else "⚠ Missing"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = if (ok) emeraldAccent else MaterialTheme.colorScheme.error,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(
                                        if (ok) emeraldAccent.copy(alpha = 0.14f)
                                        else MaterialTheme.colorScheme.error.copy(alpha = 0.14f),
                                    )
                                    .clickable(enabled = !ok) {
                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                        onOpenSetup()
                                    }
                                    .padding(horizontal = 9.dp, vertical = 3.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}
