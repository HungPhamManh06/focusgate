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
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.util.AgentApi
import com.focusgate.app.util.DiscoverClient
import com.focusgate.app.util.TimeCapsuleInfo
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate

// ---- Time Capsules / Lá thư tương lai ----

@Composable
fun TimeCapsulesSheetContent(isVi: Boolean) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var capsules by remember { mutableStateOf<List<TimeCapsuleInfo>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var letterBody by rememberSaveable { mutableStateOf("") }
    var kind by rememberSaveable { mutableStateOf("date") }
    var datePreset by rememberSaveable { mutableStateOf(30) }
    var focusPreset by rememberSaveable { mutableStateOf(120) }
    var openedBodies by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    var feedback by remember { mutableStateOf<String?>(null) }

    fun load() {
        scope.launch {
            val res = withContext(Dispatchers.IO) { DiscoverClient.listTimeCapsules(context) }
            if (res != null) {
                capsules = res
                error = null
            } else {
                error = AgentApi.lastErrorOrNetwork()
            }
        }
    }

    fun create() {
        val body = letterBody.trim()
        if (busy || body.length < DiscoverClient.TIME_CAPSULE_BODY_MIN) return
        busy = true
        error = null
        feedback = null
        scope.launch {
            val unlockDate = if (kind == "date") {
                LocalDate.now().plusDays(datePreset.toLong()).toString()
            } else {
                null
            }
            val target = if (kind == "focus_minutes") focusPreset else null
            val created = withContext(Dispatchers.IO) {
                DiscoverClient.createTimeCapsule(context, body, kind, unlockDate, target)
            }
            busy = false
            if (created != null) {
                letterBody = ""
                feedback = if (isVi) "Đã niêm phong lá thư." else "Letter sealed."
                load()
            } else {
                error = AgentApi.lastErrorOrNetwork()
            }
        }
    }

    fun open(capsule: TimeCapsuleInfo) {
        if (busy) return
        busy = true
        error = null
        feedback = null
        scope.launch {
            val opened = withContext(Dispatchers.IO) { DiscoverClient.openTimeCapsule(context, capsule.id) }
            busy = false
            if (opened != null) {
                openedBodies = openedBodies + (capsule.id to opened)
                load()
            } else {
                error = AgentApi.lastErrorOrNetwork()
            }
        }
    }

    fun delete(capsule: TimeCapsuleInfo) {
        if (busy) return
        busy = true
        error = null
        feedback = null
        scope.launch {
            val ok = withContext(Dispatchers.IO) { DiscoverClient.deleteTimeCapsule(context, capsule.id) }
            busy = false
            if (ok) {
                capsules = capsules.orEmpty().filterNot { it.id == capsule.id }
                openedBodies = openedBodies - capsule.id
                feedback = if (isVi) "Đã xoá lá thư." else "Letter deleted."
            } else {
                error = AgentApi.lastErrorOrNetwork()
            }
        }
    }

    LaunchedEffect(Unit) { load() }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp)
            .padding(bottom = 24.dp),
    ) {
        Text(
            text = if (isVi) "✉️ Lá Thư Tương Lai" else "✉️ Time Capsules",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text = if (isVi) {
                "Viết một lá thư cho chính bạn, mở khi đến ngày hoặc khi đủ phút tập trung."
            } else {
                "Write a letter to yourself and open it on a date or after enough focus minutes."
            },
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(10.dp))
        OutlinedTextField(
            value = letterBody,
            onValueChange = { letterBody = it.take(DiscoverClient.TIME_CAPSULE_BODY_MAX) },
            label = { Text(if (isVi) "Lá thư (20–1200 ký tự)" else "Letter (20–1200 characters)") },
            enabled = !busy,
            minLines = 3,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DiscoverChip(
                label = if (isVi) "Mở theo ngày" else "By date",
                selected = kind == "date",
                modifier = Modifier.weight(1f),
                onClick = { kind = "date" },
            )
            DiscoverChip(
                label = if (isVi) "Mở theo phút focus" else "By focus minutes",
                selected = kind == "focus_minutes",
                modifier = Modifier.weight(1f),
                onClick = { kind = "focus_minutes" },
            )
        }
        Spacer(Modifier.height(6.dp))
        if (kind == "date") {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                DiscoverClient.CAPSULE_DATE_PRESETS.forEach { days ->
                    DiscoverChip(
                        label = if (isVi) "$days ngày" else "$days d",
                        selected = datePreset == days,
                        modifier = Modifier.weight(1f),
                        onClick = { datePreset = days },
                    )
                }
            }
            Spacer(Modifier.height(4.dp))
            Text(
                text = if (isVi) {
                    "Mở ngày ${LocalDate.now().plusDays(datePreset.toLong())}"
                } else {
                    "Opens on ${LocalDate.now().plusDays(datePreset.toLong())}"
                },
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                DiscoverClient.CAPSULE_FOCUS_PRESETS.forEach { minutes ->
                    DiscoverChip(
                        label = "${minutes}m",
                        selected = focusPreset == minutes,
                        modifier = Modifier.weight(1f),
                        onClick = { focusPreset = minutes },
                    )
                }
            }
        }
        Spacer(Modifier.height(8.dp))
        Button(
            onClick = { create() },
            enabled = !busy && letterBody.trim().length >= DiscoverClient.TIME_CAPSULE_BODY_MIN,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (isVi) "Niêm phong lá thư" else "Seal letter")
        }

        SheetNotice(feedback)
        SheetNotice(
            text = error?.let { discoverErrorText(it, isVi) },
            isError = true,
            retryLabel = if (isVi) "Thử lại" else "Retry",
            onRetry = { load() },
        )

        Spacer(Modifier.height(14.dp))
        val list = capsules
        when {
            error != null && list.isNullOrEmpty() -> Unit
            list == null -> SheetHint(if (isVi) "Đang tải…" else "Loading…")
            list.isEmpty() -> SheetHint(if (isVi) "Chưa có lá thư nào." else "No letters yet.")
            else -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                list.forEach { capsule ->
                    val openedBody = openedBodies[capsule.id]
                    DiscoverRow {
                        Text(
                            text = capsuleStateLabel(capsule, isVi),
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = when (capsule.state) {
                                "ready" -> MaterialTheme.colorScheme.primary
                                "opened" -> MaterialTheme.colorScheme.onSurfaceVariant
                                else -> MaterialTheme.colorScheme.error
                            },
                        )
                        Text(
                            text = capsuleUnlockDescription(capsule, isVi),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        if (capsule.unlockKind == "focus_minutes") {
                            val target = capsule.targetFocusMinutes ?: 0
                            val current = (capsule.currentFocusMinutes ?: 0).coerceIn(0, target.coerceAtLeast(1))
                            val progress = if (target > 0) current.toFloat() / target.toFloat() else 0f
                            Spacer(Modifier.height(4.dp))
                            LinearProgressIndicator(
                                progress = { progress.coerceIn(0f, 1f) },
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Text(
                                text = if (isVi) "$current/$target phút" else "$current/$target min",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        if (openedBody != null) {
                            Spacer(Modifier.height(6.dp))
                            Text(text = openedBody, style = MaterialTheme.typography.bodyMedium)
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            if (capsule.state != "sealed") {
                                TextButton(onClick = { open(capsule) }, enabled = !busy) {
                                    Text(
                                        text = if (capsule.state == "ready") {
                                            if (isVi) "Mở thư" else "Open letter"
                                        } else {
                                            if (isVi) "Đọc lại" else "Read again"
                                        },
                                        style = MaterialTheme.typography.labelSmall,
                                    )
                                }
                            }
                            TextButton(onClick = { delete(capsule) }, enabled = !busy) {
                                Text(
                                    text = if (isVi) "Xoá" else "Delete",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.error,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

private fun capsuleStateLabel(capsule: TimeCapsuleInfo, isVi: Boolean): String = when (capsule.state) {
    "ready" -> if (isVi) "Sẵn sàng mở" else "Ready to open"
    "opened" -> if (isVi) "Đã mở" else "Opened"
    else -> if (isVi) "Đang niêm phong" else "Sealed"
}

private fun capsuleUnlockDescription(capsule: TimeCapsuleInfo, isVi: Boolean): String {
    if (capsule.unlockKind == "date") {
        val date = capsule.unlockDate ?: "—"
        return if (isVi) "Mở ngày $date" else "Opens on $date"
    }
    val current = capsule.currentFocusMinutes ?: 0
    val target = capsule.targetFocusMinutes ?: 0
    return if (isVi) {
        "Mở khi đủ $target phút tập trung (hiện $current phút)"
    } else {
        "Opens at $target focus minutes (now $current)"
    }
}
