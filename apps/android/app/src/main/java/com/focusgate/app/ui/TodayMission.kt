package com.focusgate.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.foundation.lazy.*
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.util.focusRelayMinutes

@OptIn(ExperimentalLayoutApi::class)
@Composable
internal fun TodayMission(
    today: TodayTasks, isVi: Boolean, loading: Boolean, failed: Boolean,
    running: Boolean, paused: Boolean, activeTitle: String?, version: Int, busy: Boolean,
    onTools: () -> Unit, onPin: (String?) -> Unit, pinEnabled: Boolean, onFinish: (String) -> Unit,
    onFocus: (RemotePlanTask, Int?) -> Unit, onOpen: () -> Unit,
    onTasks: () -> Unit, onAdd: () -> Unit, onRetry: () -> Unit,
    onRank: () -> Unit, onWallet: () -> Unit, needsReconcile: Boolean = false,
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
        Text(tr("Today", "Hôm nay"), style = type.titleLarge, color = colors.onBackground)
        if (tasks.isNotEmpty()) PlanProgress(today, isVi)
        Surface(shape = RoundedCornerShape(22.dp), color = colors.primaryContainer,
            contentColor = colors.onPrimaryContainer) {
            Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Text(when {
                    needsReconcile -> tr("Check session status", "Cần kiểm tra lại phiên")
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
                if (running || paused) DockTime(version)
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
                    FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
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
                        needsReconcile -> tr("Check session", "Kiểm tra lại phiên")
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
        FlowRow(Modifier.fillMaxWidth(),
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
    expanded: Boolean, onToggle: () -> Unit,
    onFocus: (String) -> Unit, onFinish: (String) -> Unit, onTasks: () -> Unit,
) {
    fun tr(en: String, vi: String) = if (isVi) vi else en
    val rows = today.rows(filter)
    val showDone = filter == PlanFilter.ALL || filter == PlanFilter.DONE
    item("today-filters") {
        Row(Modifier.padding(horizontal = 16.dp), verticalAlignment = Alignment.CenterVertically) {
            Text(tr("Task list", "Danh sách việc"), Modifier.weight(1f),
                style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.onBackground)
            TextButton(onClick = onTasks) { Text(tr("Manage", "Quản lý")) }
        }
        TaskFilters(today, isVi, filter, onFilter, PaddingValues(horizontal = 16.dp))
        if (today.filtered(filter).isEmpty()) {
            Text(if (filter == PlanFilter.ALL) tr("No other tasks today", "Hôm nay không còn việc nào khác")
                else tr("No matching tasks", "Không có việc trong mục này"),
                Modifier.padding(16.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    items(rows, key = { "pending-${it.taskId}" }) { task ->
        PlanTaskRow(task, isVi, task.taskId == today.pinnedId, pinEnabled, onPin,
            busy || today.closed, session, onFocus, onFinish, Modifier.padding(horizontal = 16.dp, vertical = 4.dp))
    }
    if (showDone && today.completed.isNotEmpty()) {
        item("today-done") {
            val label = "${tr("Done", "Đã xong")} · ${today.completed.size}"
            if (filter == PlanFilter.DONE) Text(label, Modifier.padding(16.dp))
            else TextButton(onClick = onToggle, modifier = Modifier.fillMaxWidth()) {
                Text(label + " · " + if (expanded) tr("Collapse", "Thu gọn") else tr("Show", "Hiện"))
            }
        }
        if (expanded || filter == PlanFilter.DONE) items(today.completed, key = { "completed-${it.taskId}" }) { task ->
            PlanTaskRow(task, isVi, false, false, onPin, busy, session, onFocus, onFinish,
                Modifier.padding(horizontal = 16.dp, vertical = 4.dp))
        }
    }
}
