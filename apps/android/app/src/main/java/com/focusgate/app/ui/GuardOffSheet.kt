package com.focusgate.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Switch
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
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.policy.GuardExitState
import kotlinx.coroutines.delay

private data class DisableReason(val key: String, val en: String, val vi: String)

private val DISABLE_REASONS = listOf(
    DisableReason("overloaded", "Too tired / overloaded", "Mệt / quá tải"),
    DisableReason("urgent", "Urgent real-life thing", "Việc gấp ngoài đời"),
    DisableReason("wrong_plan", "Today's plan is wrong", "Kế hoạch hôm nay sai"),
    DisableReason("other", "Other reason", "Lý do khác"),
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun GuardOffSheet(
    isVi: Boolean,
    state: GuardExitState,
    strongGateEnabled: Boolean,
    notifyPartner: Boolean,
    emergencyAvailable: Boolean,
    onKeep: () -> Unit,
    onStartQuickFocus: (minutes: Int) -> Unit,
    onEmergency: () -> Unit,
    onBoundedBreak: () -> Unit,
    onDisable: (reason: String) -> Unit,
    onToggleNotifyPartner: (Boolean) -> Unit,
) {
    var showDisableFlow by remember { mutableStateOf(false) }
    var selectedReason by remember { mutableStateOf<String?>(null) }
    var pledge by remember { mutableStateOf("") }
    val waitSeconds = if (strongGateEnabled) 60 else 15
    var secondsLeft by remember { mutableIntStateOf(waitSeconds) }
    val requiredPledge = when {
        strongGateEnabled && isVi -> "Tôi tắt cổng sắt"
        strongGateEnabled -> "I disable the strong gate"
        isVi -> "Tôi chọn xao nhãng"
        else -> "I choose distraction"
    }
    val pledgeMatched = pledge.trim().equals(requiredPledge, ignoreCase = true)

    LaunchedEffect(showDisableFlow) {
        if (showDisableFlow) {
            secondsLeft = waitSeconds
            while (secondsLeft > 0) {
                delay(1_000L)
                secondsLeft -= 1
            }
        }
    }

    ModalBottomSheet(onDismissRequest = onKeep) {
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Text(
                text = if (isVi) "🛡️ Cổng đang giữ ${state.pendingMustDoCount} việc" else "🛡️ The gate is holding ${state.pendingMustDoCount} task(s)",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = if (state.remainingFocusMinutes > 0) {
                    if (isVi) {
                        "Còn ${state.remainingFocusMinutes} phút focus hợp lệ trước khi mở cổng."
                    } else {
                        "${state.remainingFocusMinutes} verified focus minutes left before the gate opens."
                    }
                } else if (isVi) {
                    "Hoàn thành các việc Bắt buộc còn lại để mở cổng hôm nay."
                } else {
                    "Finish the remaining Must-do tasks to open today's gate."
                },
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            if (state.pendingTitles.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    state.pendingTitles.take(5).forEachIndexed { index, title ->
                        Text(
                            text = "${index + 1}. $title",
                            style = MaterialTheme.typography.bodyMedium,
                        )
                    }
                    if (state.pendingTitles.size > 5) {
                        Text(
                            text = if (isVi) "… và ${state.pendingTitles.size - 5} việc nữa" else "… and ${state.pendingTitles.size - 5} more",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }

            if (state.pendingMustDoCount == 1) {
                Text(
                    text = if (isVi) "Chỉ còn 1 việc nữa là mở cổng hôm nay." else "Only 1 task left to open today's gate.",
                    style = MaterialTheme.typography.bodySmall,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.primary,
                )
            }

            Button(
                onClick = onKeep,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (isVi) "Giữ cổng và làm tiếp" else "Keep the gate and continue")
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedButton(
                    onClick = { onStartQuickFocus(2) },
                    modifier = Modifier.weight(1f),
                ) {
                    Text(if (isVi) "Bắt đầu 2 phút" else "Start 2 min")
                }
                OutlinedButton(
                    onClick = { onStartQuickFocus(15) },
                    modifier = Modifier.weight(1f),
                ) {
                    Text(if (isVi) "Tập trung 15 phút" else "Focus 15 min")
                }
            }
            state.nextTaskTitle?.let { nextTitle ->
                Text(
                    text = (if (isVi) "Việc kế tiếp: " else "Next up: ") + nextTitle,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            OutlinedButton(
                onClick = onEmergency,
                enabled = emergencyAvailable,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    if (emergencyAvailable) {
                        if (isVi) "Dùng 10 phút khẩn cấp" else "Use 10-minute emergency access"
                    } else {
                        if (isVi) "Đã dùng quyền khẩn cấp hôm nay" else "Emergency access used today"
                    },
                )
            }

            TextButton(
                onClick = onBoundedBreak,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (isVi) "Tạm nghỉ 15 phút rồi tự bật lại giám sát" else "Take a 15-minute break, then auto re-arm protection")
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Column(modifier = Modifier.weight(1f)) {
                    Text(
                        text = if (isVi) "Báo bạn đồng hành khi tắt cổng" else "Notify accountability partner when the gate is off",
                        style = MaterialTheme.typography.bodySmall,
                    )
                    Text(
                        text = if (isVi) {
                            "Chỉ gửi số việc còn lại, không gửi tên việc hay tên ứng dụng."
                        } else {
                            "Sends only the remaining task count, never task or app names."
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                Switch(
                    checked = notifyPartner,
                    onCheckedChange = onToggleNotifyPartner,
                )
            }

            Spacer(modifier = Modifier.height(2.dp))

            TextButton(
                onClick = { showDisableFlow = !showDisableFlow },
                modifier = Modifier.fillMaxWidth(),
                colors = ButtonDefaults.textButtonColors(
                    contentColor = MaterialTheme.colorScheme.error,
                ),
            ) {
                Text(
                    if (showDisableFlow) {
                        if (isVi) "Thu lại tuỳ chọn tắt" else "Hide turn-off option"
                    } else {
                        if (isVi) "Tắt giám sát…" else "Turn monitoring off…"
                    },
                )
            }

            if (showDisableFlow) {
                Text(
                    text = if (isVi) {
                        "Chọn lý do thật để tắt giám sát. FocusGate không khóa cứng được điện thoại — bạn luôn tắt được, mình chỉ giúp bạn tắt có ý thức."
                    } else {
                        "Pick the real reason to turn monitoring off. FocusGate cannot hard-lock your phone — you can always turn it off; this only makes the choice conscious."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    DISABLE_REASONS.take(2).forEach { reason ->
                        FilterChip(
                            selected = selectedReason == reason.key,
                            onClick = { selectedReason = reason.key },
                            label = { Text(if (isVi) reason.vi else reason.en, maxLines = 1) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    DISABLE_REASONS.drop(2).forEach { reason ->
                        FilterChip(
                            selected = selectedReason == reason.key,
                            onClick = { selectedReason = reason.key },
                            label = { Text(if (isVi) reason.vi else reason.en, maxLines = 1) },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                val bypassTime = 15
                val bypassReason = when (selectedReason) {
                    "overloaded" -> "mệt quá, không đủ sức làm tiếp"
                    "urgent" -> "có việc gấp cần xử lý ngay"
                    "wrong_plan" -> "kế hoạch hôm nay không còn đúng"
                    else -> "lý do khác"
                }
                Text(
                    text = if (isVi) {
                        "Tôi tắt giám sát vì $bypassTime phút nữa, dù hôm nay còn ${state.pendingMustDoCount} việc Bắt buộc chưa xong ($bypassReason)."
                    } else {
                        "I am turning monitoring off for $bypassTime minutes even though ${state.pendingMustDoCount} Must-do task(s) remain today ($bypassReason)."
                    },
                    style = MaterialTheme.typography.bodySmall,
                )
                if (strongGateEnabled) {
                    Text(
                        text = if (isVi) {
                            "Cổng sắt: cần chờ 60 giây và nhập đúng câu xác nhận."
                        } else {
                            "Strong gate: wait 60 seconds and type the exact confirmation phrase."
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.error,
                    )
                }
                OutlinedTextField(
                    value = pledge,
                    onValueChange = { pledge = it },
                    label = {
                        Text(
                            if (isVi) "Nhập: $requiredPledge" else "Type: $requiredPledge",
                        )
                    },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Button(
                    onClick = {
                        val reason = selectedReason ?: "other"
                        onDisable(reason)
                    },
                    enabled = selectedReason != null && secondsLeft <= 0 && pledgeMatched,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                    ),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        when {
                            secondsLeft > 0 -> if (isVi) "Chờ ${secondsLeft}s…" else "Wait ${secondsLeft}s…"
                            !pledgeMatched -> if (isVi) "Nhập đúng câu xác nhận" else "Type the confirmation phrase"
                            selectedReason == null -> if (isVi) "Chọn lý do" else "Choose a reason"
                            else -> if (isVi) "Tắt giám sát" else "Turn monitoring off"
                        },
                    )
                }
            }
        }
    }
}
