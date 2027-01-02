package com.focusgate.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

@Composable
fun GuardFinishLineCard(
    isVi: Boolean,
    pendingCount: Int,
    nextTaskTitle: String?,
    remainingFocusMinutes: Int,
    onStart2: () -> Unit,
    onStart15: () -> Unit,
    onOpenGuard: () -> Unit,
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp),
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.primaryContainer,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
    ) {
        Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 12.dp)) {
            Text(
                text = if (pendingCount == 1) {
                    if (isVi) "🏁 Còn 1 việc nữa là mở cổng hôm nay" else "🏁 1 task left to open today's gate"
                } else {
                    if (isVi) "🏁 Còn $pendingCount việc để mở cổng hôm nay" else "🏁 $pendingCount tasks left to open today's gate"
                },
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onPrimaryContainer,
            )
            if (!nextTaskTitle.isNullOrBlank()) {
                Text(
                    text = (if (isVi) "Việc kế tiếp: " else "Next up: ") + nextTaskTitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.85f),
                    modifier = Modifier.padding(top = 2.dp),
                )
            }
            if (remainingFocusMinutes > 0) {
                Text(
                    text = if (isVi) {
                        "Cần thêm $remainingFocusMinutes phút focus hợp lệ"
                    } else {
                        "$remainingFocusMinutes verified focus minutes still needed"
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.75f),
                    modifier = Modifier.padding(top = 2.dp),
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Button(
                    onClick = onStart2,
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Text(if (isVi) "2 phút" else "2 min", maxLines = 1)
                }
                OutlinedButton(
                    onClick = onStart15,
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Text(if (isVi) "15 phút" else "15 min", maxLines = 1)
                }
                OutlinedButton(
                    onClick = onOpenGuard,
                    shape = RoundedCornerShape(14.dp),
                ) {
                    Text(if (isVi) "Bảo vệ" else "Guard", maxLines = 1)
                }
            }
        }
    }
}

@Composable
fun GuardOffStateCard(
    isVi: Boolean,
    pendingCount: Int,
    onRearm: () -> Unit,
) {
    Surface(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp),
        shape = MaterialTheme.shapes.large,
        color = MaterialTheme.colorScheme.surfaceContainerLow,
        contentColor = MaterialTheme.colorScheme.onSurface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.4f)),
    ) {
        Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)) {
            Text(
                text = if (pendingCount > 0) {
                    if (isVi) "⚠️ Giám sát đang tắt · còn $pendingCount việc" else "⚠️ Monitoring is off · $pendingCount task(s) left"
                } else {
                    if (isVi) "Giám sát đang tắt" else "Monitoring is off"
                },
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.error,
            )
            Text(
                text = if (isVi) {
                    "Bật lại để giữ Lá chắn và tiếp tục khóa ứng dụng giải trí."
                } else {
                    "Turn it back on to keep your Shield and restrict entertainment apps."
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 2.dp),
            )
            Button(
                onClick = onRearm,
                modifier = Modifier.fillMaxWidth().padding(top = 8.dp),
            ) {
                Text(if (isVi) "Bật lại giám sát" else "Turn protection back on")
            }
        }
    }
}

@Composable
fun GuardShieldCard(
    isVi: Boolean,
    summary: String?,
) {
    val parts = summary?.split("|").orEmpty()
    val streak = parts.getOrNull(0)?.toIntOrNull() ?: 0
    val todayStatus = parts.getOrNull(1) ?: "none"
    val perfect = parts.getOrNull(2)?.toIntOrNull() ?: 0
    val rescued = parts.getOrNull(3)?.toIntOrNull() ?: 0
    val broken = parts.getOrNull(4)?.toIntOrNull() ?: 0
    val bonus = parts.getOrNull(5)?.toIntOrNull() ?: 25
    val todayLabel = when (todayStatus) {
        "shield" -> if (isVi) "Lá chắn hôm nay: hoàn hảo" else "Today: perfect Shield"
        "rescued" -> if (isVi) "Hôm nay: đã cứu ngày" else "Today: rescued"
        "broken" -> if (isVi) "Hôm nay: tắt sớm chưa bật lại" else "Today: early off not re-armed"
        else -> if (isVi) "Hôm nay: chưa có kết quả" else "Today: no result yet"
    }
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp),
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(
                text = if (isVi) "🛡️ Lá chắn giữ cổng" else "🛡️ Guard Shield",
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = "$todayLabel · 🔥 $streak " + (if (isVi) "ngày" else "day(s)"),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier.padding(top = 4.dp),
            )
            Text(
                text = if (isVi) {
                    "7 ngày qua: $perfect Lá chắn · $rescued cứu ngày · $broken tắt sớm. Hoàn thành kế hoạch không tắt sớm để nhận +$bonus xu."
                } else {
                    "Last 7 days: $perfect Shield · $rescued rescued · $broken early off. Finish the plan with no early off to earn +$bonus coins."
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 4.dp),
            )
            if (summary == null) {
                Text(
                    text = if (isVi) {
                        "Đồng bộ tài khoản để máy chủ tính Lá chắn. Sự kiện tắt giám sát vẫn được xếp hàng."
                    } else {
                        "Sign in to sync so the server can compute your Shield. Early-off events are still queued."
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(top = 4.dp),
                )
            }
        }
    }
}

@Composable
fun GuardBudgetCard(
    isVi: Boolean,
    budgetMinutes: Int,
    remainingMinutes: Int,
    spentMinutes: Int,
) {
    if (budgetMinutes <= 0) return
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp),
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Text(
                text = if (isVi) "⏳ Quỹ giải trí hôm nay" else "⏳ Today's leisure budget",
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = if (isVi) {
                    "Còn $remainingMinutes/$budgetMinutes phút thưởng · đã dùng $spentMinutes phút"
                } else {
                    "$remainingMinutes/$budgetMinutes earned minutes left · $spentMinutes used"
                },
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
                color = if (remainingMinutes <= 0) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                modifier = Modifier.padding(top = 4.dp),
            )
            Text(
                text = if (remainingMinutes <= 0) {
                    if (isVi) {
                        "Hết quỹ: ứng dụng bị chặn đã tự khóa lại cho đến khi bạn hoàn thành việc."
                    } else {
                        "Budget used up: restricted apps lock again until you finish your tasks."
                    }
                } else if (isVi) {
                    "Ứng dụng bị chặn chỉ được dùng trong số phút thưởng còn lại hôm nay. Hết quỹ sẽ tự khóa lại."
                } else {
                    "Restricted apps are usable only within today's earned minutes. They lock again when the budget ends."
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(top = 4.dp),
            )
        }
    }
}

@Composable
fun GuardSettingsCard(
    isVi: Boolean,
    strongGateEnabled: Boolean,
    notifyPartner: Boolean,
    flipToFocusEnabled: Boolean,
    flipToFocusBlockedReason: String?,
    flipToFocusHint: String?,
    onStrongGateChange: (Boolean) -> Unit,
    onNotifyPartnerChange: (Boolean) -> Unit,
    onFlipToFocusChange: (Boolean) -> Unit,
) {
    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp),
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(if (isVi) "Úp máy để tập trung" else "Flip to focus")
                    Text(
                        text = when {
                            flipToFocusBlockedReason != null -> flipToFocusBlockedReason
                            flipToFocusEnabled -> if (isVi) {
                                "Đang bật: úp điện thoại xuống 25 phút sẽ tự bắt đầu phiên tập trung"
                            } else {
                                "On: placing the phone face down starts a 25-minute focus session"
                            }
                            else -> if (isVi) {
                                "Đang tắt: chỉ bật khi bạn muốn"
                            } else {
                                "Off: turn it on only when you want it"
                            }
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (flipToFocusBlockedReason == null && flipToFocusHint != null) {
                        Text(
                            text = flipToFocusHint,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.error,
                        )
                    }
                }
                Switch(
                    checked = flipToFocusEnabled,
                    enabled = flipToFocusBlockedReason == null,
                    onCheckedChange = onFlipToFocusChange,
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(if (isVi) "Cổng sắt" else "Strong gate")
                    Text(
                        text = if (strongGateEnabled) {
                            if (isVi) "Cần chờ 60 giây và câu xác nhận riêng khi tắt" else "60-second wait and a separate phrase to turn off"
                        } else if (isVi) {
                            "Tắt: chờ 15 giây + câu xác nhận"
                        } else {
                            "Off: 15-second wait + confirmation phrase"
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Switch(
                    checked = strongGateEnabled,
                    onCheckedChange = onStrongGateChange,
                )
            }
            Spacer(modifier = Modifier.height(8.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(if (isVi) "Báo bạn đồng hành khi tắt cổng" else "Notify accountability partner")
                    Text(
                        text = if (notifyPartner) {
                            if (isVi) "Gửi số việc còn lại khi tắt sớm (không gửi tên việc)" else "Sends the remaining count on early off (no task names)"
                        } else if (isVi) {
                            "Tắt"
                        } else {
                            "Off"
                        },
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Switch(
                    checked = notifyPartner,
                    onCheckedChange = onNotifyPartnerChange,
                )
            }
        }
    }
}
