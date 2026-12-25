package com.focusgate.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.StreakShield
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/**
 * Streak Shield ("Khiên Giữ Chuỗi") card for the Today tab of the classic UI.
 *
 * Uses the pure logic ported from apps/web/lib/domain/streak-shield.ts:
 * - reconcile missed days on open (uses up to 2 shields to save the streak),
 * - daily chest reward (shield, or 20 overflow coins when full).
 */
@Composable
fun StreakShieldCard(
    todayKey: String,
    hasActivityToday: Boolean,
    refreshTick: Int,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    var shieldCount by remember { mutableIntStateOf(AgentPreferences.getStreakShieldCount(context)) }
    var plan by remember {
        mutableStateOf(
            StreakShield.planReconciliation(
                todayKey = todayKey,
                lastActiveOrFrozenKey = AgentPreferences.getStreakShieldLastActiveKey(context),
                shieldCount = shieldCount,
            ),
        )
    }
    var lastFrozenKey by remember {
        mutableStateOf(AgentPreferences.getStreakShieldFrozenDates(context).lastOrNull())
    }

    LaunchedEffect(todayKey, hasActivityToday, refreshTick) {
        val nextPlan = withContext(Dispatchers.IO) {
            AgentPreferences.reconcileStreakShield(context, todayKey, hasActivityToday)
        }
        plan = nextPlan
        shieldCount = AgentPreferences.getStreakShieldCount(context)
        lastFrozenKey = AgentPreferences.getStreakShieldFrozenDates(context).lastOrNull()
    }

    val justProtected = plan.shieldsUsed > 0 && plan.streakContinues
    val statusText = when {
        justProtected -> if (isVi) {
            "Đã dùng ${plan.shieldsUsed} khiên để cứu chuỗi ngày ${formatShieldDates(plan.usedDates)}."
        } else {
            "Used ${plan.shieldsUsed} shield(s) to save ${formatShieldDates(plan.usedDates)}."
        }
        !plan.streakContinues -> if (isVi) {
            "Chuỗi đã đứt (lỡ ${plan.gapDays} ngày). Xong 1 việc hoặc 1 phiên focus hôm nay để bắt đầu lại."
        } else {
            "Streak broken (${plan.gapDays} days missed). Finish 1 task or focus session today to restart."
        }
        shieldCount == 0 -> if (isVi) {
            "Chưa có khiên. Mở Rương Ngày vào ngày có hoạt động để nhận 1 khiên."
        } else {
            "No shields yet. Open the Daily Chest on an active day to earn one."
        }
        else -> if (isVi) {
            "Khiên tự cứu chuỗi khi bạn lỡ 1–2 ngày. Tối đa ${StreakShield.CAP} khiên."
        } else {
            "Shields auto-save your streak if you miss 1–2 days. Max ${StreakShield.CAP}."
        }
    }

    Card(
        modifier = modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp),
        shape = RoundedCornerShape(18.dp),
    ) {
        Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.SpaceBetween,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(
                    text = if (isVi) "🛡️ Khiên Giữ Chuỗi" else "🛡️ Streak Shield",
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary,
                    modifier = Modifier.weight(1f),
                )
                Row(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    repeat(StreakShield.CAP) { index ->
                        Box(
                            modifier = Modifier
                                .size(18.dp)
                                .background(
                                    color = if (index < shieldCount) {
                                        MaterialTheme.colorScheme.primary
                                    } else {
                                        MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f)
                                    },
                                    shape = CircleShape,
                                ),
                        )
                    }
                    Spacer(Modifier.width(2.dp))
                    Text(
                        text = "$shieldCount/${StreakShield.CAP}",
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = FontWeight.SemiBold,
                    )
                }
            }
            Spacer(Modifier.height(6.dp))
            Text(
                text = statusText,
                style = MaterialTheme.typography.labelSmall,
                color = if (!plan.streakContinues) {
                    MaterialTheme.colorScheme.error
                } else {
                    MaterialTheme.colorScheme.onSurfaceVariant
                },
            )
            val savedKey = lastFrozenKey
            if (savedKey != null && !justProtected) {
                Spacer(Modifier.height(4.dp))
                Text(
                    text = if (isVi) {
                        "Khiên đã cứu chuỗi ngày ${formatShieldDates(listOf(savedKey))}."
                    } else {
                        "Shield saved your streak on ${formatShieldDates(listOf(savedKey))}."
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (!hasActivityToday && shieldCount < StreakShield.CAP) {
                Spacer(Modifier.height(4.dp))
                Text(
                    text = if (isVi) {
                        "Hôm nay chưa có hoạt động: xong 1 việc hoặc 1 phiên focus để nhận khiên từ Rương Ngày."
                    } else {
                        "No activity today yet: finish 1 task or a focus session to earn a shield from the Daily Chest."
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

private fun formatShieldDates(dateKeys: List<String>): String =
    dateKeys.joinToString(", ") { key ->
        val parts = key.split("-")
        if (parts.size == 3) "${parts[2]}/${parts[1]}" else key
    }
