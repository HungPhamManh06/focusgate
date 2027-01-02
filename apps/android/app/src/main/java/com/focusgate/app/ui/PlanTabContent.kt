package com.focusgate.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.foundation.lazy.LazyListScope
import androidx.compose.foundation.lazy.items
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.focusgate.app.policy.RemotePlanSnapshot

internal enum class PlanFilter { ALL, OPEN, MUST_DO, SHOULD_DO, BONUS, DONE }

internal fun LazyListScope.planWorkspaceContent(
    filter: PlanFilter,
    onFilter: (PlanFilter) -> Unit,
    onPin: (String?) -> Unit,
    pinEnabled: Boolean,
    session: Boolean,
    isVi: Boolean,
    planSnapshot: RemotePlanSnapshot?,
    planUnlocked: Boolean,
    signedIn: Boolean,
    planSyncBusy: Boolean,
    completingTaskId: String?,
    onAddTask: () -> Unit,
    onBuildTodayPlan: () -> Unit,
    onCompleteTask: (String) -> Unit,
    onStartFocusForTask: (String) -> Unit,
    onDuration: (String) -> Unit,
    onOpenMoodRestart: () -> Unit = {},
    onOpenWebTasks: () -> Unit,
    onOpenWebPlanner: () -> Unit,
) {
    fun tr(en: String, vi: String): String = if (isVi) vi else en

    val today = todayTasks(planSnapshot, session = false, activeId = null)
    val allTasks = today.planned
    val openBacklog = today.backlog.sortedByDescending { it.taskId == today.pinnedId }

    @Composable
    fun PinAction(taskId: String) {
        val priority = planSnapshot?.priority ?: return
        if (taskId.isBlank()) return
        val pinned = priority.taskId == taskId
        TextButton(enabled = pinEnabled, onClick = { onPin(if (pinned) null else taskId) }) {
            Text(if (pinned) tr("Unpin", "Bỏ ghim") else tr("Pin", "Ghim"))
        }
    }
    val mustDos = allTasks.filter { it.kind == "must_do" }
    val mustDoDone = mustDos.count { it.status == "completed" }
    val mustDoTotal = mustDos.size
    val totalDone = today.completed.size
    val filteredTasks = today.filtered(filter).sortedBy {
        when {
            it.status == "completed" -> 2
            it.kind == "must_do" -> 0
            else -> 1
        }
    }

    item("task-header") {
      Column(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 8.dp),
          verticalArrangement = Arrangement.spacedBy(10.dp)) {
        DayHeading(tr("Tasks", "Nhiệm vụ"), today, isVi)
        MissionCard {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(tr("Today’s plan", "Kế hoạch hôm nay"), style = MaterialTheme.typography.titleMedium)
                    Text(if (planUnlocked) tr("Gate unlocked", "Cổng đã mở")
                        else tr("$mustDoDone/$mustDoTotal must-do", "$mustDoDone/$mustDoTotal bắt buộc"),
                        style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Button(onClick = onAddTask, contentPadding = PaddingValues(horizontal = 16.dp)) {
                    Text(tr("+ Add", "+ Thêm"))
                }
            }
            Row(Modifier.fillMaxWidth()) {
                TextButton(onClick = onOpenWebTasks, modifier = Modifier.weight(1f)) {
                    Text(tr("Web tasks ↗", "Việc trên web ↗"))
                }
                TextButton(onClick = onOpenWebPlanner, modifier = Modifier.weight(1f)) {
                    Text(tr("Web planner ↗", "Lịch trên web ↗"))
                }
            }
        }

        if (totalDone == 0 && allTasks.isNotEmpty()) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.52f),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                onClick = onOpenMoodRestart,
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text("🎲", style = MaterialTheme.typography.titleMedium)
                    Column(modifier = Modifier.weight(1f)) {
                        Text(
                            text = tr("Stuck starting? Spin 2m Restart Mood", "Ngại bắt đầu? Quay Restart Mood 2p"),
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = tr("Break inertia before tackling your list", "Phá sức ỳ trước khi xử lý danh sách"),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Text("›", style = MaterialTheme.typography.titleLarge)
                }
            }
        }

        TaskFilters(today, isVi, filter, onFilter)

        // Tasks list
        if (allTasks.isEmpty()) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
            ) {
                Column(
                    modifier = Modifier.padding(18.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text("📋", style = MaterialTheme.typography.headlineSmall)
                    Text(
                        text = tr("No tasks in today's plan yet", "Chưa có nhiệm vụ trong kế hoạch hôm nay"),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Text(
                        text = tr(
                            "Build automatically from habits & Must-Dos, or tap + Add.",
                            "Tạo tự động từ thói quen & việc Bắt buộc, hoặc chạm + Thêm.",
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Button(
                        enabled = !planSyncBusy && signedIn,
                        onClick = onBuildTodayPlan,
                        shape = RoundedCornerShape(14.dp),
                    ) {
                        Text(tr("Build Today's Plan", "Lập kế hoạch hôm nay"))
                    }
                }
            }
        } else if (filteredTasks.isEmpty()) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surfaceContainerLow,
            ) {
                Text(
                    text = tr("No tasks in this filter.", "Không có việc nào trong mục lọc này."),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(16.dp),
                )
            }
        }
      }
    }
    items(filteredTasks, key = { "task-" + it.taskId }) { task ->
        PlanTaskRow(
            task, isVi, task.taskId == today.pinnedId, pinEnabled, onPin,
            busy = planSyncBusy || completingTaskId != null || today.closed || !signedIn,
            session = session, onFocus = onStartFocusForTask, onFinish = onCompleteTask,
            modifier = Modifier.padding(horizontal = 16.dp, vertical = 4.dp), onDuration = onDuration,
        )
    }

    if (openBacklog.isNotEmpty()) {
        item("waiting") {
            var showAllWaiting by rememberSaveable { mutableStateOf(false) }
            Surface(
                modifier = Modifier.fillMaxWidth().padding(16.dp),
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.55f)),
            ) {
                Column(
                    modifier = Modifier.padding(14.dp),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = tr("Backlog (${openBacklog.size})", "Việc đang chờ (${openBacklog.size})"),
                            style = MaterialTheme.typography.titleSmall,
                            fontWeight = FontWeight.Bold,
                        )
                        TextButton(onClick = onOpenWebPlanner) {
                            Text(tr("Schedule on Web →", "Xếp lịch →"))
                        }
                    }
                    openBacklog.take(if (showAllWaiting) openBacklog.size else 8).forEach { task ->
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 3.dp),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = "• ${task.title}",
                                style = MaterialTheme.typography.bodySmall,
                                modifier = Modifier.weight(1f),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            TextButton(onClick = { onDuration(task.taskId) }, enabled = !session && !planSyncBusy) {
                                Text(tr("Focus", "Tập trung"))
                            }
                            PinAction(task.taskId)
                            if (task.requiredFocusMinutes > 0) {
                                Text(
                                    text = "${task.requiredFocusMinutes}p",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                    if (openBacklog.size > 8) {
                        TextButton(onClick = { showAllWaiting = !showAllWaiting }) {
                            Text(if (showAllWaiting) tr("Collapse", "Thu gọn") else tr("Show all", "Xem tất cả"))
                        }
                    }
                }
            }
        }
    }
}
