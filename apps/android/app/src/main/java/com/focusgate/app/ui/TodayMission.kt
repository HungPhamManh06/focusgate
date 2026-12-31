package com.focusgate.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.lazy.*
import androidx.compose.ui.text.style.TextDecoration
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.focusRelayMinutes
import kotlinx.coroutines.delay

/** Both hosts render the same clock. Only this small subtree ticks. */
@Composable
internal fun SessionElapsed(isVi: Boolean, version: Int) {
    val context = LocalContext.current
    val elapsed by produceState(0L, version) {
        while (true) {
            val start = AgentPreferences.getActiveFocusStartedAt(context)
            val end = AgentPreferences.getActiveFocusEndsAt(context)
            val duration = AgentPreferences.getActiveFocusPlannedMinutes(context) * 60000L
            val origin = if (start > 0) start else end - duration
            value = if (origin > 0) (System.currentTimeMillis() - origin).coerceAtLeast(0) / 1000 else 0
            delay(1000)
        }
    }
    val time = "%02d:%02d".format(elapsed / 60, elapsed % 60)
    Text(if (isVi) "Đã tập trung · $time" else "Focused · $time",
        style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
}

@Composable
internal fun TodayMission(
    today: TodayTasks, isVi: Boolean, loading: Boolean, failed: Boolean,
    running: Boolean, paused: Boolean, activeTitle: String?, version: Int, busy: Boolean,
    onTools: () -> Unit, onPin: (String?) -> Unit, pinEnabled: Boolean, onFinish: (String) -> Unit,
    onFocus: (RemotePlanTask, Int?) -> Unit, onOpen: () -> Unit,
    onTasks: () -> Unit, onAdd: () -> Unit, onRetry: () -> Unit,
    onRank: () -> Unit, onWallet: () -> Unit,
) {
    fun tr(en: String, vi: String) = if (isVi) vi else en
    val tasks = today.planned
    val next = today.priority
    val pinned = next != null && next.taskId == today.pinnedId
    val suggested = next?.let { focusRelayMinutes(it) }
    val colors = MaterialTheme.colorScheme
    val type = MaterialTheme.typography
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(tr("Today", "Hôm nay"), Modifier.weight(1f), style = type.titleLarge)
            if (tasks.isNotEmpty()) {
                Text("${today.completed.size}/${tasks.size} " + tr("done", "đã xong"),
                    style = type.labelLarge, color = colors.onSurfaceVariant)
            }
        }
        Surface(shape = RoundedCornerShape(22.dp), color = colors.primaryContainer,
            contentColor = colors.onPrimaryContainer) {
            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(when {
                    paused -> tr("Paused", "Đã tạm dừng")
                    running -> tr("In progress", "Đang tập trung")
                    failed -> tr("Sync needed", "Cần đồng bộ lại")
                    pinned -> tr("Pinned priority", "Ưu tiên · Đã ghim")
                    next?.kind == "must_do" -> tr("Suggested · Must-do", "Đề xuất · Bắt buộc")
                    next != null -> tr("Suggested", "Đề xuất cho bạn")
                    else -> tr("Today’s plan", "Kế hoạch hôm nay")
                }, style = type.labelLarge)
                Text(when {
                    running || paused -> activeTitle?.takeIf { it.isNotBlank() } ?: next?.title ?: tr("Focus", "Tập trung")
                    next != null -> next.title
                    loading -> tr("Loading…", "Đang tải…")
                    failed -> tr("Plan unavailable", "Chưa tải được kế hoạch")
                    tasks.isEmpty() -> tr("Choose your first task", "Chọn việc đầu tiên")
                    today.closed && today.completed.size < tasks.size -> tr("Plan skipped", "Đã bỏ qua kế hoạch")
                    else -> tr("All done today!", "Đã xong việc hôm nay!")
                }, style = type.titleLarge, maxLines = 3, overflow = TextOverflow.Ellipsis)
                if (running) SessionElapsed(isVi, version)
                else if (!paused && next != null && next.requiredFocusMinutes > 0 && next.focusConfirmed && !failed) {
                    val goal = next.requiredFocusMinutes
                    val done = next.focusDone
                    val left = (goal - done).coerceAtLeast(0)
                    LinearProgressIndicator(progress = { (done.toFloat() / goal).coerceIn(0f, 1f) },
                        modifier = Modifier.fillMaxWidth(), trackColor = colors.onPrimaryContainer.copy(alpha = .14f))
                    Text(tr("$done/$goal min credited · $left left", "Đã ghi nhận $done/$goal phút · Còn $left phút"),
                        style = type.bodyMedium)
                    if (left in 1 until next.minValidMinutes) Text(
                        tr("Minimum session: ${next.minValidMinutes} min", "Phiên tối thiểu ${next.minValidMinutes} phút"),
                        style = type.bodySmall)
                }
                val review = next != null && next.canFinish && next.requiredFocusMinutes > 0
                if (next != null && !running && !paused) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                        TextButton(enabled = pinEnabled, onClick = { onPin(if (pinned) null else next.taskId) }) {
                            Text(if (pinned) tr("Unpin", "Bỏ ghim") else tr("Pin task", "Ghim việc"))
                        }
                        if (next.canFinish && !review) {
                            TextButton(enabled = !busy && !loading && !failed, onClick = { onFinish(next.planTaskId) }) {
                                Text(tr("Mark done", "Hoàn thành"))
                            }
                        }
                    }
                }
                Button(modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    enabled = !busy && (!loading || running || paused),
                    onClick = {
                        when {
                            running || paused -> onOpen()
                            failed -> onRetry()
                            review -> onFinish(next.planTaskId)
                            next == null && today.focusChoices.isNotEmpty() -> onTasks()
                            next != null -> onFocus(next, suggested)
                            else -> onAdd()
                        }
                    }) {
                    Text(when {
                        busy -> tr("Syncing…", "Đang đồng bộ…")
                        running || paused -> tr("Open session", "Mở phiên tập trung")
                        failed -> tr("Retry", "Thử lại")
                        review -> tr("Mark done", "Đánh dấu hoàn thành")
                        next == null && today.focusChoices.isNotEmpty() -> tr("Plan today", "Lập kế hoạch")
                        next == null -> tr("Add task", "Thêm việc")
                        suggested != null && next.focusDone > 0 -> tr("Focus · $suggested min", "Tập trung thêm $suggested phút")
                        suggested != null -> tr("Focus · $suggested min", "Tập trung $suggested phút")
                        else -> tr("Start focus", "Bắt đầu tập trung")
                    })
                }
            }
        }
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween) {
            TextButton(onClick = onTools) { Text(tr("Rewards & tools", "Thưởng và tiện ích")) }
            TextButton(onClick = onRank) { Text(tr("Rank", "Hạng")) }
            TextButton(onClick = onWallet) { Text(tr("Wallet", "Ví xu")) }
        }
    }
}

internal fun LazyListScope.todayList(
    today: TodayTasks, isVi: Boolean, filter: PlanFilter, onFilter: (PlanFilter) -> Unit,
    pinEnabled: Boolean, onPin: (String?) -> Unit, busy: Boolean, session: Boolean,
    onFocus: (String) -> Unit, onFinish: (String) -> Unit, onTasks: () -> Unit,
) {
    fun tr(en: String, vi: String) = if (isVi) vi else en
    fun label(f: PlanFilter) = when (f) {
        PlanFilter.ALL -> tr("All", "Tất cả")
        PlanFilter.MUST_DO -> tr("Must-do", "Bắt buộc")
        PlanFilter.SHOULD_DO -> tr("Should-do", "Nên làm")
        PlanFilter.BONUS -> tr("Bonus", "Thưởng")
        PlanFilter.DONE -> tr("Completed", "Đã xong")
    }
    val rows = today.rows(filter)
    val showDone = filter == PlanFilter.ALL || filter == PlanFilter.DONE
    item("today-filters") {
        Row(Modifier.padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(tr("Task list", "Danh sách việc"), Modifier.weight(1f),
                style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            TextButton(onClick = onTasks) { Text(tr("Manage", "Quản lý")) }
        }
        LazyRow(contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            items(PlanFilter.values().toList()) { option ->
                val count = if (option == PlanFilter.DONE) today.completed.size else today.rows(option).size +
                    if (option == PlanFilter.ALL) today.completed.size else 0
                FilterChip(selected = option == filter, onClick = { onFilter(option) },
                    label = { Text("${label(option)} · $count") })
            }
        }
        if (rows.isEmpty() && (!showDone || today.completed.isEmpty())) {
            Text(if (filter == PlanFilter.ALL) tr("No other tasks today", "Hôm nay không còn việc nào khác")
                else tr("No matching tasks", "Không có việc trong mục này"),
                Modifier.padding(16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    items(rows, key = { "pending-${it.taskId}" }) { task ->
        TodayRow(task, isVi, task.taskId == today.pinnedId, pinEnabled, onPin, busy, session, onFocus, onFinish)
    }
    if (showDone && today.completed.isNotEmpty()) {
        item("today-done") {
            Text("${label(PlanFilter.DONE)} · ${today.completed.size}", Modifier.padding(16.dp),
                style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        items(today.completed, key = { "completed-${it.taskId}" }) { task ->
            Text("✓   ${task.title}", Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
                textDecoration = TextDecoration.LineThrough, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun TodayRow(
    task: RemotePlanTask, isVi: Boolean, pinned: Boolean, pinEnabled: Boolean, onPin: (String?) -> Unit,
    busy: Boolean, session: Boolean, onFocus: (String) -> Unit, onFinish: (String) -> Unit,
) {
    fun tr(en: String, vi: String) = if (isVi) vi else en
    val canFocus = !busy && !session
    val canFinish = !busy && task.canFinish
    val focusLabel = tr("Focus", "Tập trung")
    val doneLabel = tr("Done", "Xong")
    val handleSwipe by rememberUpdatedState<(SwipeToDismissBoxValue) -> Unit> { value ->
        when (value) {
            SwipeToDismissBoxValue.StartToEnd -> if (canFinish) onFinish(task.planTaskId)
            SwipeToDismissBoxValue.EndToStart -> if (canFocus) onFocus(task.taskId)
            else -> Unit
        }
    }
    val state = rememberSwipeToDismissBoxState(confirmValueChange = { handleSwipe(it); false })
    val colors = MaterialTheme.colorScheme
    SwipeToDismissBox(state, modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp),
        enableDismissFromStartToEnd = canFinish, enableDismissFromEndToStart = canFocus,
        backgroundContent = {
            val finish = state.dismissDirection == SwipeToDismissBoxValue.StartToEnd
            Box(Modifier.fillMaxSize().padding(12.dp), contentAlignment = if (finish) Alignment.CenterStart else Alignment.CenterEnd) {
                Text(if (finish) doneLabel else focusLabel, color = colors.primary)
            }
        }) {
        Surface(shape = RoundedCornerShape(18.dp), color = colors.surfaceContainerLow) {
            Column(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 8.dp)) {
                val kind = when (task.kind) {
                    "must_do" -> tr("Must-do", "Bắt buộc")
                    "should_do" -> tr("Should-do", "Nên làm")
                    else -> tr("Bonus", "Thưởng")
                }
                val progress = if (task.requiredFocusMinutes > 0 && task.focusConfirmed)
                    " · ${task.focusDone}/${task.requiredFocusMinutes} " + tr("min", "phút") else ""
                Text(kind + progress, style = MaterialTheme.typography.labelMedium, color = colors.primary)
                Text(task.title, style = MaterialTheme.typography.titleMedium)
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                    TextButton(enabled = pinEnabled, onClick = { onPin(if (pinned) null else task.taskId) }) {
                        Text(if (pinned) tr("Unpin", "Bỏ ghim") else tr("Pin", "Ghim"))
                    }
                    TextButton(enabled = canFocus, onClick = { onFocus(task.taskId) }) { Text(focusLabel) }
                    FilledTonalButton(enabled = canFinish, onClick = { onFinish(task.planTaskId) }) { Text(doneLabel) }
                }
            }
        }
    }
}
