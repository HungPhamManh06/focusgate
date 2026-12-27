package com.focusgate.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.util.AgentApi
import com.focusgate.app.util.DiscoverClient
import com.focusgate.app.util.PlanSyncManager
import com.focusgate.app.util.VictoryNote
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// ---- Victory Jar / Hũ Chiến Thắng ----

@Composable
fun VictoryJarSheetContent(isVi: Boolean) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var notes by remember { mutableStateOf<List<VictoryNote>?>(null) }
    var completedToday by remember { mutableStateOf<List<String>>(emptyList()) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var newBody by remember { mutableStateOf("") }
    var drawn by remember { mutableStateOf<VictoryNote?>(null) }
    var feedback by remember { mutableStateOf<String?>(null) }

    fun load() {
        scope.launch {
            val res = withContext(Dispatchers.IO) { DiscoverClient.listVictoryNotes(context) }
            if (res != null) {
                notes = res
                error = null
            } else {
                error = AgentApi.lastErrorOrNetwork()
            }
            completedToday = withContext(Dispatchers.IO) {
                runCatching { PlanSyncManager.fetchTodayCompletedTaskTitles(context) }.getOrDefault(emptyList())
            }
        }
    }

    fun add() {
        val body = newBody.trim()
        if (busy || body.isEmpty()) return
        busy = true
        error = null
        feedback = null
        scope.launch {
            val note = withContext(Dispatchers.IO) { DiscoverClient.addVictoryNote(context, body) }
            busy = false
            if (note != null) {
                newBody = ""
                notes = listOf(note) + notes.orEmpty().filterNot { it.id == note.id }
                feedback = if (isVi) "Đã thêm vào hũ." else "Added to the jar."
            } else {
                error = AgentApi.lastErrorOrNetwork()
            }
        }
    }

    fun draw() {
        if (busy) return
        busy = true
        error = null
        feedback = null
        scope.launch {
            val note = withContext(Dispatchers.IO) { DiscoverClient.drawVictoryNote(context) }
            busy = false
            if (note != null) {
                drawn = note
                load()
            } else if (AgentApi.lastError == null) {
                drawn = null
                feedback = if (isVi) "Hũ đang trống — hãy thêm một chiến thắng nhỏ trước." else "Your jar is empty — add a small win first."
            } else {
                error = AgentApi.lastErrorOrNetwork()
            }
        }
    }

    fun togglePin(note: VictoryNote) {
        if (busy) return
        busy = true
        error = null
        feedback = null
        scope.launch {
            val updated = withContext(Dispatchers.IO) {
                DiscoverClient.setVictoryPinned(context, note.id, !note.isPinned)
            }
            busy = false
            if (updated != null) {
                load()
            } else {
                error = AgentApi.lastErrorOrNetwork()
            }
        }
    }

    fun delete(note: VictoryNote) {
        if (busy) return
        busy = true
        error = null
        feedback = null
        scope.launch {
            val ok = withContext(Dispatchers.IO) { DiscoverClient.deleteVictoryNote(context, note.id) }
            busy = false
            if (ok) {
                notes = notes.orEmpty().filterNot { it.id == note.id }
                if (drawn?.id == note.id) drawn = null
                feedback = if (isVi) "Đã xoá ghi chú." else "Note deleted."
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
            text = if (isVi) "🏺 Hũ Chiến Thắng" else "🏺 Victory Jar",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
        )
        Spacer(Modifier.height(4.dp))
        Text(
            text = if (isVi) "Ghi lại một điều nhỏ bạn vừa làm được." else "Write down one small win you just had.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(10.dp))
        OutlinedTextField(
            value = newBody,
            onValueChange = { newBody = it.take(DiscoverClient.VICTORY_NOTE_BODY_MAX) },
            label = { Text(if (isVi) "Chiến thắng nhỏ hôm nay" else "A small win today") },
            enabled = !busy,
            modifier = Modifier.fillMaxWidth(),
        )
        Spacer(Modifier.height(6.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Button(
                onClick = { add() },
                enabled = !busy && newBody.trim().isNotEmpty(),
                modifier = Modifier.weight(1f),
            ) {
                Text(if (isVi) "Lưu ghi chú" else "Save note")
            }
            OutlinedButton(
                onClick = { draw() },
                enabled = !busy && !notes.isNullOrEmpty(),
                modifier = Modifier.weight(1f),
            ) {
                Text(if (isVi) "Rút 1 ghi chú" else "Draw one")
            }
        }

        SheetNotice(feedback)
        SheetNotice(
            text = error?.let { discoverErrorText(it, isVi) },
            isError = true,
            retryLabel = if (isVi) "Thử lại" else "Retry",
            onRetry = { load() },
        )

        drawn?.let { note ->
            Spacer(Modifier.height(10.dp))
            Surface(
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(12.dp)) {
                    Text(
                        text = if (isVi) "✨ Lá thăm hôm nay" else "✨ Today's draw",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.onPrimaryContainer,
                    )
                    Spacer(Modifier.height(4.dp))
                    Text(text = note.body, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }

        Spacer(Modifier.height(12.dp))
        if (completedToday.isNotEmpty()) {
            Text(
                text = if (isVi) "✅ Việc đã xong hôm nay" else "✅ Done today",
                style = MaterialTheme.typography.labelMedium,
                fontWeight = FontWeight.Bold,
            )
            Spacer(Modifier.height(6.dp))
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                completedToday.forEach { title ->
                    DiscoverRow {
                        Text(text = "✓ $title", style = MaterialTheme.typography.bodySmall)
                    }
                }
            }
            Spacer(Modifier.height(12.dp))
        }

        val list = notes
        when {
            list == null -> SheetHint(if (isVi) "Đang tải…" else "Loading…")
            list.isEmpty() && completedToday.isEmpty() ->
                SheetHint(if (isVi) "Hũ đang trống." else "The jar is empty.")
            list.isEmpty() -> Unit
            else -> Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                list.forEach { note ->
                    DiscoverRow {
                        Text(
                            text = (if (note.isPinned) "📌 " else "") + note.body,
                            style = MaterialTheme.typography.bodySmall,
                        )
                        Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            TextButton(onClick = { togglePin(note) }, enabled = !busy) {
                                Text(
                                    text = if (note.isPinned) {
                                        if (isVi) "Bỏ ghim" else "Unpin"
                                    } else {
                                        if (isVi) "Ghim" else "Pin"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                )
                            }
                            TextButton(onClick = { delete(note) }, enabled = !busy) {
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
