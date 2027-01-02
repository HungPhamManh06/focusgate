package com.focusgate.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.background
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.unit.sp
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
    val suggested = next?.let(::focusRelayMinutes)
    val colors = MaterialTheme.colorScheme
    val type = MaterialTheme.typography
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        DayHeading(tr("Today", "Hôm nay"), today, isVi)
        MissionCard {
            val inSession = running || paused
            val review = next != null && next.canFinish && next.requiredFocusMinutes > 0
            Row(verticalAlignment = Alignment.CenterVertically) {
                Box(Modifier.size(7.dp).background(colors.secondary, CircleShape))
                Spacer(Modifier.width(7.dp))
                Text(when {
                    needsReconcile -> tr("Check session", "Kiểm tra phiên")
                    paused -> tr("Paused", "Đã tạm dừng")
                    running -> tr("In progress", "Đang tập trung")
                    failed -> tr("Sync needed", "Cần đồng bộ lại")
                    review -> tr("Goal reached", "Đã đủ thời gian")
                    next != null -> tr("Next task", "Việc tiếp theo")
                    else -> tr("Today’s plan", "Kế hoạch hôm nay")
                }.uppercase(), modifier = Modifier.weight(1f), style = type.labelMedium,
                    fontWeight = FontWeight.Bold, color = colors.onSurfaceVariant, letterSpacing = .8.sp)
                if (next != null && !inSession) {
                    TextButton(enabled = pinEnabled && !busy, onClick = { onPin(if (pinned) null else next.taskId) },
                        contentPadding = PaddingValues(horizontal = 6.dp)) {
                        Text(if (pinned) tr("Unpin", "Bỏ ghim") else tr("Pin task", "Ghim việc"), color = colors.secondary)
                    }
                }
            }
            Text(when {
                inSession -> activeTitle?.takeIf { it.isNotBlank() } ?: next?.title ?: tr("Focus", "Tập trung")
                next != null -> next.title
                loading -> tr("Loading…", "Đang tải…")
                failed -> tr("Plan unavailable", "Chưa tải được kế hoạch")
                tasks.isEmpty() -> tr("Choose your first task", "Chọn việc đầu tiên")
                today.closed && today.completed.size < tasks.size -> tr("Plan skipped", "Đã bỏ qua kế hoạch")
                else -> tr("All done today!", "Đã xong việc hôm nay!")
            }, style = type.headlineSmall, fontWeight = FontWeight.Bold, maxLines = 3,
                overflow = TextOverflow.Ellipsis, modifier = Modifier.padding(top = 3.dp))
            if (inSession) DockTime(version)
            else if (next != null && !failed) {
                val left = (next.requiredFocusMinutes - next.focusDone).coerceAtLeast(0)
                val detail = buildList {
                    add(next.kindLabel(isVi))
                    if (next.focusConfirmed && next.requiredFocusMinutes > 0) {
                        add(tr("$left min left", "Còn $left phút"))
                    }
                    if (suggested != null && (suggested > 25 || (next.requiredFocusMinutes > 0 && suggested > left))) {
                        add(tr("Minimum $suggested min", "Phiên tối thiểu $suggested phút"))
                    }
                }
                Text(detail.joinToString(" · "), style = type.bodyMedium, color = colors.onSurfaceVariant,
                    modifier = Modifier.padding(top = 4.dp))
            }
            Spacer(Modifier.height(16.dp))
            val start = !inSession && !failed && !review && next != null
            SessionButton(
                label = when {
                    busy -> tr("Please wait…", "Đang xử lý…")
                    needsReconcile -> tr("Check session", "Kiểm tra lại phiên")
                    inSession -> tr("Open session", "Mở phiên tập trung")
                    failed -> tr("Retry", "Thử lại")
                    review -> tr("Mark done", "Đánh dấu hoàn thành")
                    next == null && today.focusChoices.isNotEmpty() -> tr("Plan today", "Lập kế hoạch")
                    next == null -> tr("Add task", "Thêm việc")
                    suggested != null -> tr("Focus $suggested min", "Tập trung $suggested phút")
                    else -> tr("Choose duration", "Chọn thời lượng")
                },
                enabled = !busy && (!loading || inSession),
                onClick = {
                    when {
                        needsReconcile -> onRetry()
                        inSession -> onOpen()
                        failed -> onRetry()
                        review -> next?.let { onFinish(it.planTaskId) }
                        next == null && today.focusChoices.isNotEmpty() -> onTasks()
                        next != null -> onFocus(next, suggested)
                        else -> onAdd()
                    }
                },
                play = inSession || (start && suggested != null),
            )
            if (start) {
                FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.Center) {
                    if (suggested != null) TextButton(onClick = { onFocus(next, null) }, enabled = !loading && !busy) {
                        Text(tr("Change duration", "Đổi thời lượng"))
                    }
                    if (next.canFinish) TextButton(onClick = { onFinish(next.planTaskId) }, enabled = !loading && !busy) {
                        Text(tr("Mark done", "Hoàn thành"))
                    }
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
    onDuration: (String) -> Unit = onFocus,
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
            busy || today.closed, session, onFocus, onFinish, Modifier.padding(horizontal = 16.dp, vertical = 4.dp), onDuration)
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
