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
import com.focusgate.app.policy.RemoteDailyPlan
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
    plan: RemoteDailyPlan?, isVi: Boolean, loading: Boolean, failed: Boolean,
    running: Boolean, paused: Boolean, activeTitle: String?, version: Int, busy: Boolean,
    rank: String?, streak: Int?, coins: Int,
    onFocus: (RemotePlanTask, Int?) -> Unit, onOpen: () -> Unit,
    onTasks: () -> Unit, onAdd: () -> Unit, onRetry: () -> Unit,
    onRank: () -> Unit, onWallet: () -> Unit,
) {
    fun tr(en: String, vi: String) = if (isVi) vi else en
    val tasks = plan?.tasks.orEmpty().filterNot { it.status == "cancelled" }
    val pending = tasks.filterNot { it.status == "completed" }
        .sortedBy { if (it.kind == "must_do") 0 else 1 }
    val next = pending.firstOrNull()?.takeUnless { plan?.status in listOf("completed", "skipped") }
    val suggested = next?.let { focusRelayMinutes(it) }
    val colors = MaterialTheme.colorScheme
    val type = MaterialTheme.typography
    Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text(tr("Today", "Hôm nay"), Modifier.weight(1f), style = type.titleLarge)
            if (tasks.isNotEmpty()) {
                Text("${tasks.size - pending.size}/${tasks.size} " + tr("done", "đã xong"),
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
                    next?.kind == "must_do" -> tr("Next · Must-do", "Tiếp theo · Bắt buộc")
                    else -> tr("Today’s plan", "Kế hoạch hôm nay")
                }, style = type.labelLarge)
                Text(when {
                    running || paused -> activeTitle?.takeIf { it.isNotBlank() } ?: tr("Focus", "Tập trung")
                    next != null -> next.title
                    loading -> tr("Loading…", "Đang tải…")
                    failed -> tr("Plan unavailable", "Chưa tải được kế hoạch")
                    tasks.isEmpty() -> tr("Choose your first task", "Chọn việc đầu tiên")
                    plan?.status == "skipped" -> tr("Plan skipped", "Đã bỏ qua kế hoạch")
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
                val review = next != null && next.focusConfirmed && next.requiredFocusMinutes > 0 &&
                    next.focusDone >= next.requiredFocusMinutes
                Button(modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp),
                    enabled = !busy && (!loading || running || paused),
                    onClick = {
                        when {
                            running || paused -> onOpen()
                            failed -> onRetry()
                            review -> onTasks()
                            next != null -> onFocus(next, suggested)
                            else -> onAdd()
                        }
                    }) {
                    Text(when {
                        busy -> tr("Syncing…", "Đang đồng bộ…")
                        running || paused -> tr("Open session", "Mở phiên tập trung")
                        failed -> tr("Retry", "Thử lại")
                        review -> tr("Review task", "Xem lại việc")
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
            InteractiveGateBuddy(size = 40.dp, baseMood = if (running) RobotMood.FOCUS else RobotMood.IDLE, isVi = isVi)
            TextButton(onClick = onRank, modifier = Modifier.weight(1f)) {
                Text(rank ?: tr("Rank", "Hạng"), maxLines = 2, overflow = TextOverflow.Ellipsis)
            }
            if (streak != null) Text(tr("$streak days", "$streak ngày"), style = type.labelMedium)
            TextButton(onClick = onWallet) { Text(tr("$coins coins", "$coins xu")) }
        }
        if (next != null) {
            HorizontalDivider(color = colors.outlineVariant)
            pending.drop(1).take(2).forEach { task ->
                TextButton(onClick = { onFocus(task, null) }, enabled = !running && !paused && !busy,
                    modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                    Text(task.title, Modifier.weight(1f), maxLines = 2, overflow = TextOverflow.Ellipsis,
                        style = type.bodyMedium, color = colors.onSurface)
                    if (task.requiredFocusMinutes > 0 && task.focusConfirmed)
                        Text("  ${task.focusDone}/${task.requiredFocusMinutes} " + tr("min", "phút"))
                }
            }
            TextButton(onClick = onTasks) { Text(tr("See all tasks", "Xem tất cả việc")) }
        }
    }
}
