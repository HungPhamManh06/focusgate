package com.focusgate.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.focusgate.app.policy.EarnedPass
import com.focusgate.app.util.AgentPreferences
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

internal fun passEndLabel(until: Long): String =
    Instant.ofEpochMilli(until).atZone(ZoneId.systemDefault()).format(DateTimeFormatter.ofPattern("HH:mm"))

@Composable
internal fun LeisurePicker(
    vi: Boolean, balance: Int, processing: Boolean, error: Boolean,
    refresh: () -> Unit, onSpend: (Int) -> Unit,
) {
    val context = LocalContext.current
    fun t(en: String, vn: String) = if (vi) vn else en
    val limit = minOf(60, balance)
    val end = AgentPreferences.earnedPassUntil(context)
    val active = end > System.currentTimeMillis()
    val bedtime = AgentPreferences.isCurrentlyBedtime(context)
    var text by rememberSaveable(balance) { mutableStateOf(if (limit >= 5) minOf(10, limit).toString() else "") }
    val minutes = text.toIntOrNull() ?: 0
    val valid = EarnedPass.allowed(minutes, balance)
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).imePadding().padding(20.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Text(t("Leisure time", "Thời gian giải trí"), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Text(t("$balance min earned", "Quỹ tích lũy · $balance phút"), style = MaterialTheme.typography.titleMedium)
        if (active) Text(t("Active until ", "Đang mở đến ") + passEndLabel(end))
        if (limit >= 5) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                (listOf(5, 10, 25).filter { it < limit } + limit).forEach { choice ->
                    FilterChip(selected = minutes == choice, enabled = !processing,
                        onClick = { text = choice.toString() }, label = { Text("$choice" + t("m", "p")) })
                }
            }
            OutlinedTextField(value = text, onValueChange = { if (it.length <= 2 && it.all(Char::isDigit)) text = it },
                singleLine = true, enabled = !processing, modifier = Modifier.fillMaxWidth(),
                label = { Text(t("Minutes (5–$limit)", "Số phút (5–$limit)")) },
                isError = !valid, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
            if (valid) Text(t("Balance after use · ${balance - minutes} min", "Sau khi dùng còn ${balance - minutes} phút"))
            Text(t("Time runs continuously, even outside entertainment apps.",
                "Thời gian tính liên tục, kể cả khi rời ứng dụng giải trí."),
                color = MaterialTheme.colorScheme.onSurfaceVariant)
        } else Text(t("Earn at least 5 minutes to unlock.", "Bạn cần tích lũy ít nhất 5 phút để mở khóa."))
        if (bedtime) Text(t("Unavailable during bedtime.", "Không thể dùng trong giờ ngủ."))
        if (error) Text(t("Could not confirm the pass. Check your balance before trying again.",
            "Chưa xác nhận được lượt mở. Hãy đồng bộ số dư trước khi thử lại."), color = MaterialTheme.colorScheme.error)
        Button(
            onClick = { onSpend(minutes) },
            enabled = valid && !processing && !bedtime && !error,
            modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp),
        ) {
            Text(when {
                processing -> t("Checking…", "Đang kiểm tra…")
                !valid -> t("Choose duration", "Chọn thời lượng")
                active -> t("Extend by $minutes min", "Gia hạn $minutes phút")
                else -> t("Unlock for $minutes min", "Mở khóa $minutes phút")
            })
        }
        TextButton(onClick = refresh, enabled = !processing, modifier = Modifier.fillMaxWidth()) {
            Text(t("Refresh balance", "Đồng bộ số dư"))
        }
    }
}
