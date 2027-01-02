package com.focusgate.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.util.focusRelayMinutes

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
internal fun TaskDurationSheet(
    task: RemotePlanTask, vi: Boolean, busy: Boolean, dismiss: () -> Unit, start: (Int) -> Unit,
) {
    val minimum = task.minValidMinutes.coerceAtLeast(1)
    var input by rememberSaveable(task.taskId) {
        mutableStateOf((focusRelayMinutes(task) ?: maxOf(25, minimum)).toString())
    }
    val minutes = input.toIntOrNull()
    val valid = minutes != null && minutes in minimum..180
    val reached = task.canFinish && task.requiredFocusMinutes > 0
    ModalBottomSheet(onDismissRequest = dismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().imePadding().verticalScroll(rememberScrollState())
            .padding(start = 20.dp, end = 20.dp, bottom = 20.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Text(task.title, style = MaterialTheme.typography.titleLarge)
            Text(if (vi) "Thời lượng phiên" else "Session length", style = MaterialTheme.typography.labelLarge)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf(minimum, 10, 15, 20, 25, 50).distinct().filter { it in minimum..180 }.forEach { n ->
                    FilterChip(selected = n == minutes, onClick = { input = n.toString() },
                        label = { Text(n.toString()) })
                }
            }
            OutlinedTextField(input, { input = it.filter(Char::isDigit).take(3) },
                modifier = Modifier.fillMaxWidth(), singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                label = { Text(if (vi) "Số phút" else "Minutes") }, isError = !valid,
                supportingText = { Text(when {
                    minimum > 180 -> if (vi) "Ngưỡng vượt quá 180 phút." else "Minimum exceeds 180 minutes."
                    else -> if (vi) "Phiên từ $minimum đến 180 phút" else "Sessions from $minimum to 180 minutes"
                }) })
            if (reached) Text(if (vi) "Việc đã đủ thời gian." else "Time goal reached.")
            SessionButton(if (vi) "Bắt đầu tập trung" else "Start focus", valid && !busy && !reached,
                onClick = { if (valid) start(minutes) })
        }
    }
}
