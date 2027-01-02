package com.focusgate.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.PlanSyncManager
import com.focusgate.app.util.focusDisplaySeconds
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.Locale

internal data class PausedSwitchTarget(val sessionId: String, val id: String, val title: String, val minutes: Int)

@Composable
private fun SessionAction(
    sessionId: String,
    paused: Boolean,
    onResult: (Boolean) -> Unit,
    content: @Composable (Boolean, (PausedSwitchTarget?) -> Unit) -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val callback by rememberUpdatedState(onResult)
    var busy by remember { mutableStateOf(false) }
    content(busy) { target ->
        if (!busy) {
            busy = true
            scope.launch {
                val confirmed = try {
                    withContext(Dispatchers.IO) {
                        PlanSyncManager.controlSession(context, sessionId, paused, target?.id, target?.minutes ?: 25)
                    }
                } catch (cancel: CancellationException) {
                    throw cancel
                } catch (_: Exception) {
                    false
                }
                FocusGateWidgetProvider.updateAll(context)
                callback(confirmed)
                busy = false
            }
        }
    }
}

@Composable
internal fun PausedSwitchDialog(
    target: PausedSwitchTarget,
    isVi: Boolean,
    onDismiss: () -> Unit,
    onResult: (Boolean) -> Unit,
) {
    val context = LocalContext.current
    val current = remember(target) { AgentPreferences.getActiveFocusTitle(context) }
        ?: if (isVi) "Tập trung tự do" else "Free focus"
    SessionAction(target.sessionId, true, onResult) { busy, submit ->
        AlertDialog(
            onDismissRequest = { if (!busy) onDismiss() },
            title = { Text(if (isVi) "Chuyển việc?" else "Switch tasks?") },
            text = {
                Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(if (isVi) "Đang tạm dừng" else "Paused", style = MaterialTheme.typography.labelMedium)
                    Text(current, fontWeight = FontWeight.SemiBold)
                    Text(if (isVi) "Tiếp theo · ${target.minutes} phút" else "Next · ${target.minutes} min",
                        style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                    Text(target.title, fontWeight = FontWeight.SemiBold)
                    Text(if (isVi) "Chuyển việc sẽ kết thúc phiên cũ. Máy chủ chỉ ghi nhận thời gian hợp lệ. Việc cũ vẫn mở."
                        else "Switching ends the paused session. The server credits eligible time only. The task stays open.",
                        style = MaterialTheme.typography.bodyMedium)
                }
            },
            confirmButton = {
                Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Button(modifier = Modifier.fillMaxWidth(), enabled = !busy, onClick = { submit(target) }) {
                        Text(if (isVi) "Lưu và chuyển việc" else "Save and switch")
                    }
                    OutlinedButton(modifier = Modifier.fillMaxWidth(), enabled = !busy, onClick = { submit(null) }) {
                        Text(if (isVi) "Tiếp tục phiên cũ" else "Resume paused session")
                    }
                    if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                    else TextButton(modifier = Modifier.fillMaxWidth(), onClick = onDismiss) {
                        Text(if (isVi) "Hủy" else "Cancel")
                    }
                }
            },
        )
    }
}

@Composable
internal fun SessionQuickControl(isVi: Boolean, paused: Boolean, version: Int, onChanged: (Boolean) -> Unit) {
    val context = LocalContext.current
    if (com.focusgate.app.util.FocusAlarm.waiting()) return
    val id = remember(version, paused) { AgentPreferences.getActiveFocusSessionId(context) } ?: return
    SessionAction(id, paused, onChanged) { busy, submit ->
        val label = if (paused) (if (isVi) "Tiếp tục" else "Resume")
            else (if (isVi) "Tạm dừng" else "Pause")
        if (LocalDensity.current.fontScale > 1.2f ||
            androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 360) {
            FilledTonalIconButton(onClick = { submit(null) }, enabled = !busy) {
                if (paused) Icon(Icons.Default.PlayArrow, label)
                else Text("Ⅱ", Modifier.semantics { contentDescription = label }, maxLines = 1)
            }
        } else FilledTonalButton(enabled = !busy, onClick = { submit(null) }) {
            Text(if (busy) "…" else label)
        }
    }
}

@Composable
internal fun DockTime(version: Int) {
    val context = LocalContext.current
    fun seconds(): Long = focusDisplaySeconds(
        System.currentTimeMillis(), AgentPreferences.getActiveFocusStartedAt(context),
        AgentPreferences.getActiveFocusEndsAt(context),
        AgentPreferences.getActiveFocusPlannedMinutes(context) * 60_000L,
        if (AgentPreferences.isActiveFocusRunning(context)) null else PlanSyncManager.pausedElapsedMs(context),
        AgentPreferences.getActiveFocusMode(context) == "open_ended",
    )
    val elapsed by produceState(seconds(), version) {
        do {
            value = seconds()
            if (!AgentPreferences.isActiveFocusRunning(context)) break
            delay(1000L)
        } while (true)
    }
    Text("%02d:%02d".format(Locale.US, elapsed / 60, elapsed % 60),
        fontFamily = FontFamily.Monospace, fontWeight = FontWeight.Bold, maxLines = 1)
}
