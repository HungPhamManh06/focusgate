package com.focusgate.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import java.time.LocalTime
import java.time.format.DateTimeFormatter
import androidx.compose.material3.Button
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.FilterChip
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
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.delay

/**
 * FocusGate 38.0: Quick Scratchpad Sheet 2.0 with live line/char counter & 1-tap snippet chips.
 */
@Composable
fun ScratchpadSheetContent(
    initialText: String,
    isVi: Boolean,
    onSave: (String) -> Unit,
    onDismiss: () -> Unit,
    onPromoteToTask: ((String) -> Unit)? = null,
) {
    val haptic = LocalHapticFeedback.current
    val clipboard = LocalClipboardManager.current
    var draft by rememberSaveable(initialText) { mutableStateOf(initialText) }
    var copied by remember { mutableStateOf(false) }
    var confirmClear by remember { mutableStateOf(false) }
    val nonEmptyLines = draft.lineSequence().map { it.trim() }.filter { it.isNotEmpty() }.toList()
    val firstLine = nonEmptyLines.firstOrNull()

    LaunchedEffect(copied) {
        if (copied) {
            delay(1800)
            copied = false
        }
    }

    LaunchedEffect(confirmClear) {
        if (confirmClear) {
            delay(3000)
            confirmClear = false
        }
    }

    fun appendSnippet(prefix: String) {
        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        draft = if (draft.isBlank()) {
            "$prefix "
        } else if (draft.endsWith("\n")) {
            "$draft$prefix "
        } else {
            "$draft\n$prefix "
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .imePadding()
            .padding(horizontal = 20.dp, vertical = 14.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = if (isVi) "Sổ nháp nhanh (Scratchpad)" else "Quick Focus Scratchpad",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = if (isVi) {
                    "${nonEmptyLines.size} dòng · ${draft.length} ký tự"
                } else {
                    "${nonEmptyLines.size} lines · ${draft.length} chars"
                },
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.SemiBold,
                modifier = Modifier
                    .clip(RoundedCornerShape(999.dp))
                    .background(MaterialTheme.colorScheme.primaryContainer)
                    .padding(horizontal = 9.dp, vertical = 3.dp),
            )
        }
        Text(
            text = if (isVi) {
                "Ghi nhanh ý tưởng lóe lên trong đầu để không bị phân tâm rời phiên tập trung."
            } else {
                "Park stray thoughts here so you stay anchored to your current sprint."
            },
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 2.dp),
        )

        Spacer(Modifier.height(10.dp))

        Row(
            modifier = Modifier.horizontalScroll(rememberScrollState()),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val nowTag = remember(draft.length) {
                "[${LocalTime.now().format(DateTimeFormatter.ofPattern("HH:mm"))}]"
            }
            listOf(
                "☐" to if (isVi) "☐ Việc mới" else "☐ Task",
                "💡" to if (isVi) "💡 Ý tưởng" else "💡 Idea",
                "📌" to if (isVi) "📌 Ghi chú" else "📌 Note",
                nowTag to if (isVi) "⏱ Mốc giờ" else "⏱ Time",
            ).forEach { (prefix, label) ->
                FilterChip(
                    selected = false,
                    onClick = { appendSnippet(prefix) },
                    label = { Text(label, style = MaterialTheme.typography.labelSmall) },
                )
            }
        }

        Spacer(Modifier.height(8.dp))

        OutlinedTextField(
            value = draft,
            onValueChange = {
                draft = it
                if (confirmClear) confirmClear = false
            },
            minLines = 4,
            maxLines = 8,
            shape = RoundedCornerShape(16.dp),
            placeholder = {
                Text(
                    if (isVi) "Ghi chú nhanh…" else "Jot down a quick note…",
                )
            },
            modifier = Modifier.fillMaxWidth(),
        )

        Spacer(Modifier.height(10.dp))

        if (onPromoteToTask != null && !firstLine.isNullOrBlank()) {
            val cleanLine = firstLine.removePrefix("☐").removePrefix("💡").removePrefix("📌").trim()
            FilledTonalButton(
                onClick = {
                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                    onSave(draft)
                    onPromoteToTask(cleanLine.ifBlank { firstLine })
                    onDismiss()
                },
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = if (isVi) {
                        "⚡ Tạo nhiệm vụ từ dòng 1: \"${cleanLine.take(24)}\""
                    } else {
                        "⚡ Turn line 1 into task: \"${cleanLine.take(24)}\""
                    },
                    fontWeight = FontWeight.SemiBold,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
            Spacer(Modifier.height(8.dp))
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(bottom = 16.dp),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                TextButton(
                    enabled = draft.isNotBlank(),
                    onClick = {
                        if (confirmClear) {
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            draft = ""
                            confirmClear = false
                            onSave("")
                        } else {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            confirmClear = true
                        }
                    },
                ) {
                    Text(
                        text = if (confirmClear) {
                            if (isVi) "Xác nhận xóa?" else "Confirm clear?"
                        } else {
                            if (isVi) "Xóa nháp" else "Clear"
                        },
                        color = if (confirmClear) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
                    )
                }
                if (draft.isNotBlank()) {
                    TextButton(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            clipboard.setText(AnnotatedString(draft))
                            copied = true
                        },
                    ) {
                        Text(
                            if (copied) {
                                if (isVi) "✓ Đã chép" else "✓ Copied"
                            } else {
                                if (isVi) "Sao chép" else "Copy"
                            },
                        )
                    }
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                TextButton(onClick = onDismiss) {
                    Text(if (isVi) "Đóng" else "Close")
                }
                Button(onClick = {
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onSave(draft)
                    onDismiss()
                }) {
                    Text(if (isVi) "Lưu nháp" else "Save")
                }
            }
        }
    }
}
