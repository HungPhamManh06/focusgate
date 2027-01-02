package com.focusgate.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.util.focusRelayMinutes

internal fun RemotePlanTask.kindLabel(vi: Boolean): String = when (kind) {
    "must_do" -> if (vi) "Bắt buộc" else "Must-do"
    "should_do" -> if (vi) "Nên làm" else "Should-do"
    else -> if (vi) "Thưởng" else "Bonus"
}

@Composable
internal fun PlanProgress(today: TodayTasks, isVi: Boolean, showBar: Boolean = true) {
    val count = "${today.completed.size}/${today.planned.size}"
    val left = today.remaining.size
    val remaining = when {
        today.closed && today.completed.size < today.planned.size -> if (isVi) "Đã đóng" else "Closed"
        isVi -> "Còn $left việc"
        else -> "$left remaining"
    }
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(if (isVi) "$count đã xong · $remaining" else "$count done · $remaining",
            style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (showBar) LinearProgressIndicator(progress = { today.progress },
            modifier = Modifier.fillMaxWidth().height(6.dp).clip(RoundedCornerShape(50)))
    }
}

@Composable
internal fun TaskFilters(
    today: TodayTasks, isVi: Boolean, filter: PlanFilter, onFilter: (PlanFilter) -> Unit,
    padding: PaddingValues = PaddingValues(0.dp),
) {
    LazyRow(contentPadding = padding, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        items(PlanFilter.values().toList()) { option ->
            val label = when (option) {
                PlanFilter.ALL -> if (isVi) "Tất cả" else "All"
                PlanFilter.OPEN -> if (isVi) "Chưa xong" else "Open"
                PlanFilter.MUST_DO -> if (isVi) "Bắt buộc" else "Must-do"
                PlanFilter.SHOULD_DO -> if (isVi) "Nên làm" else "Should-do"
                PlanFilter.BONUS -> if (isVi) "Thưởng" else "Bonus"
                PlanFilter.DONE -> if (isVi) "Đã xong" else "Done"
            }
            FilterChip(selected = option == filter, onClick = { onFilter(option) }, shape = RoundedCornerShape(50),
                colors = FilterChipDefaults.filterChipColors(
                    containerColor = MaterialTheme.colorScheme.surface.copy(.74f),
                    selectedContainerColor = MaterialTheme.colorScheme.primary,
                    selectedLabelColor = MaterialTheme.colorScheme.onPrimary
                ),
                label = { Text("$label · ${today.filtered(option).size}", maxLines = 1) })
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun PlanTaskRow(
    task: RemotePlanTask, isVi: Boolean, pinned: Boolean, pinEnabled: Boolean, onPin: (String?) -> Unit,
    busy: Boolean, session: Boolean, onFocus: (String) -> Unit, onFinish: (String) -> Unit,
    modifier: Modifier = Modifier,
    onDuration: (String) -> Unit = onFocus,
) {
    fun tr(en: String, vi: String) = if (isVi) vi else en
    val done = task.status == "completed"
    val reached = task.requiredFocusMinutes > 0 && task.canFinish
    val suggested = focusRelayMinutes(task)
    val largeText = LocalDensity.current.fontScale > 1.3f
    val canFocus = !done && !reached && !busy && !session && !task.cancelled
    val canFinish = !busy && task.canFinish
    val focus = tr("Focus", "Tập trung")
    val finish = tr("Mark done", "Hoàn thành")
    val swipe by rememberUpdatedState<(SwipeToDismissBoxValue) -> Unit> { direction ->
        when (direction) {
            SwipeToDismissBoxValue.StartToEnd -> if (canFinish) onFinish(task.planTaskId)
            SwipeToDismissBoxValue.EndToStart -> if (canFocus) onFocus(task.taskId)
            else -> Unit
        }
    }
    val state = rememberSwipeToDismissBoxState(confirmValueChange = { swipe(it); false })
    val colors = MaterialTheme.colorScheme
    val shape = RoundedCornerShape(20.dp)
    val accent = when (task.kind) {
        "must_do" -> colors.primary
        "should_do" -> colors.secondary
        else -> colors.tertiary
    }
    SwipeToDismissBox(state, modifier = modifier.fillMaxWidth().clip(shape),
        enableDismissFromStartToEnd = canFinish, enableDismissFromEndToStart = canFocus,
        backgroundContent = {
            val completing = canFinish && state.dismissDirection == SwipeToDismissBoxValue.StartToEnd
            val focusing = canFocus && state.dismissDirection == SwipeToDismissBoxValue.EndToStart
            if (completing || focusing) {
                Box(Modifier.fillMaxSize().background(colors.primaryContainer).padding(horizontal = 16.dp),
                    contentAlignment = if (completing) Alignment.CenterStart else Alignment.CenterEnd) {
                    Text(if (completing) finish else focus, style = MaterialTheme.typography.labelLarge,
                        color = colors.onPrimaryContainer)
                }
            }
        }) {
        Surface(shape = shape, color = colors.surfaceContainerLow.copy(alpha = 1f),
            contentColor = colors.onSurface,
            border = BorderStroke(1.dp, if (pinned) colors.primary else colors.outlineVariant.copy(alpha = .6f))) {
            Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Checkbox(checked = done, enabled = canFinish, onCheckedChange = { checked ->
                    if (checked && canFinish) onFinish(task.planTaskId)
                }, modifier = Modifier.size(48.dp).semantics {
                    contentDescription = if (done) task.title else "$finish · ${task.title}"
                })
                Column(Modifier.weight(1f).padding(end = 6.dp), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    Text(task.title, style = MaterialTheme.typography.bodyLarge, fontWeight = FontWeight.SemiBold,
                        maxLines = 2, overflow = TextOverflow.Ellipsis,
                        textDecoration = if (done) TextDecoration.LineThrough else null,
                        color = if (done) colors.onSurfaceVariant else colors.onSurface)
                    val goal = task.requiredFocusMinutes
                    val meta = buildList {
                        if (pinned) add(tr("Pinned", "Đã ghim"))
                        add(task.kindLabel(isVi))
                        if (largeText && suggested != null) add(tr("Focus $suggested min", "Tập trung $suggested phút"))
                        else if (suggested != null && suggested > 25)
                            add(tr("Minimum $suggested min", "Tối thiểu $suggested phút"))
                        if (goal > 0) {
                            val minutes = if (task.focusConfirmed) "${task.focusDone}/$goal" else "$goal"
                            add(tr("$minutes min", "$minutes phút"))
                        }
                    }
                    Text(meta.joinToString(" · "), style = MaterialTheme.typography.labelMedium,
                        color = colors.onSurfaceVariant)
                    if (!done && goal > 0 && task.focusConfirmed) {
                        LinearProgressIndicator(progress = { (task.focusDone.toFloat() / goal).coerceIn(0f, 1f) },
                            modifier = Modifier.fillMaxWidth().height(4.dp).clip(RoundedCornerShape(50)), color = accent)
                    }
                }
                if (!done) {
                    if (!reached) {
                        FilledTonalButton(
                            enabled = canFocus, onClick = { onFocus(task.taskId) },
                            modifier = Modifier.heightIn(min = 48.dp).semantics {
                                contentDescription = "$focus · ${task.title}"
                            },
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                            colors = ButtonDefaults.filledTonalButtonColors(
                                containerColor = colors.primaryContainer, contentColor = colors.onPrimaryContainer
                            )
                        ) {
                            Icon(Icons.Filled.PlayArrow, null, Modifier.size(19.dp))
                            if (suggested != null && !largeText) Text(tr("${suggested}m", "${suggested}p"),
                                style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                        }
                    }
                    Box {
                        var expanded by remember(task.taskId) { mutableStateOf(false) }
                        IconButton(enabled = !busy && (pinEnabled || canFocus), onClick = { expanded = true }) {
                            Icon(Icons.Filled.MoreVert, tr("Options", "Tùy chọn") + " · " + task.title)
                        }
                        DropdownMenu(expanded = expanded, onDismissRequest = { expanded = false },
                            shape = RoundedCornerShape(20.dp),
                            containerColor = colors.surface.copy(alpha = .97f)) {
                            if (!reached) DropdownMenuItem(
                                enabled = canFocus,
                                text = { Text(tr("Change duration", "Đổi thời lượng")) },
                                onClick = { expanded = false; onDuration(task.taskId) }
                            )
                            DropdownMenuItem(enabled = pinEnabled && !busy, text = {
                                Text(if (pinned) tr("Unpin", "Bỏ ghim") else tr("Pin task", "Ghim việc"))
                            }, onClick = {
                                expanded = false
                                onPin(if (pinned) null else task.taskId)
                            })
                        }
                    }
                }
            }
        }
    }
}
