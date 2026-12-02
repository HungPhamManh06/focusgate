package com.focusgate.app.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/**
 * FocusGate 18.0: Collapsible Permission Health Card on Android GUARD tab.
 * Auto-collapses into a compact emerald shield pill once all 3/3 permissions are granted.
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
    val readyCount = items.count { it.second }
    val allReady = readyCount == items.size
    val progress = readyCount.toFloat() / items.size.toFloat()
    var expanded by remember(allReady) { mutableStateOf(!allReady) }

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .clickable { if (allReady) expanded = !expanded },
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (allReady) {
                            if (isVi) "✓ Bảo vệ toàn diện (3/3)" else "✓ Full Protection Active (3/3)"
                        } else {
                            if (isVi) "Sức khỏe Quyền Bảo vệ ($readyCount/3)" else "Protection Health ($readyCount/3)"
                        },
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = if (allReady) Color(0xFF047857) else MaterialTheme.colorScheme.onSurface,
                    )
                    if (allReady && !expanded) {
                        Text(
                            text = if (isVi) "Tất cả quyền đã sẵn sàng · Chạm để xem chi tiết" else "All permissions ready · Tap to view details",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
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
                    Spacer(Modifier.height(8.dp))
                    LinearProgressIndicator(
                        progress = { progress },
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(6.dp)
                            .clip(RoundedCornerShape(999.dp)),
                        color = if (allReady) Color(0xFF10B981) else MaterialTheme.colorScheme.primary,
                    )
                    Spacer(Modifier.height(10.dp))
                    items.forEach { (label, ok) ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 3.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = label,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.weight(1f),
                            )
                            Text(
                                text = if (ok) {
                                    if (isVi) "✓ Đã cấp" else "✓ Ready"
                                } else {
                                    if (isVi) "⚠ Cần cấp" else "⚠ Missing"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = if (ok) Color(0xFF10B981) else MaterialTheme.colorScheme.error,
                                modifier = Modifier
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(
                                        if (ok) Color(0xFF10B981).copy(alpha = 0.14f)
                                        else MaterialTheme.colorScheme.error.copy(alpha = 0.14f),
                                    )
                                    .padding(horizontal = 9.dp, vertical = 3.dp),
                            )
                        }
                    }
                }
            }
        }
    }
}
