package com.focusgate.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.focusgate.app.policy.RemoteOpenTask
import com.focusgate.app.policy.RemotePlanSnapshot

internal enum class PlanFilter { ALL, MUST_DO, SHOULD_DO, BONUS, DONE }

@Composable
internal fun PlanWorkspaceContent(
    filter: PlanFilter,
    onFilter: (PlanFilter) -> Unit,
    onPin: (String?) -> Unit,
    pinEnabled: Boolean,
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
    onOpenMoodRestart: () -> Unit = {},
    onOpenWebTasks: () -> Unit,
    onOpenWebPlanner: () -> Unit,
) {
    fun tr(en: String, vi: String): String = if (isVi) vi else en


    val currentPlan = planSnapshot?.plan
    val allTasks = currentPlan?.tasks.orEmpty().filterNot { it.cancelled }.distinctBy { it.taskId }
        .sortedBy { if (it.kind == "must_do") 0 else 1 }
    val plannedIds = currentPlan?.tasks.orEmpty().mapTo(hashSetOf()) { it.taskId }
    val openBacklog = planSnapshot?.openTasks.orEmpty()
        .filterNot { it.taskId in plannedIds || it.status in setOf("completed", "cancelled", "canceled") }
        .distinctBy { it.taskId }
        .sortedByDescending { it.taskId == planSnapshot?.priority?.taskId }
    var showAllWaiting by remember { mutableStateOf(false) }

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
    val totalDone = allTasks.count { it.status == "completed" }
    val progress = if (allTasks.isEmpty()) 0f else totalDone.toFloat() / allTasks.size.toFloat()

    val filteredTasks = remember(allTasks, filter) {
        when (filter) {
            PlanFilter.ALL -> allTasks.filter { it.status != "completed" }
            PlanFilter.MUST_DO -> allTasks.filter { it.kind == "must_do" && it.status != "completed" }
            PlanFilter.SHOULD_DO -> allTasks.filter { it.kind == "should_do" && it.status != "completed" }
            PlanFilter.BONUS -> allTasks.filter { it.kind == "bonus" && it.status != "completed" }
            PlanFilter.DONE -> allTasks.filter { it.status == "completed" }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        // Gate & Plan Progress Hero Card
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(22.dp),
            color = MaterialTheme.colorScheme.surfaceContainerLow,
            border = BorderStroke(
                1.dp,
                if (planUnlocked) Color(0xFF10B981).copy(alpha = 0.45f)
                else MaterialTheme.colorScheme.primary.copy(alpha = 0.35f),
            ),
        ) {
            Column(
                modifier = Modifier.padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(modifier = Modifier.weight(1f)) {
                        Surface(
                            shape = RoundedCornerShape(999.dp),
                            color = if (planUnlocked) {
                                Color(0xFF10B981).copy(alpha = 0.16f)
                            } else {
                                MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.7f)
                            },
                        ) {
                            Text(
                                text = if (planUnlocked) {
                                    tr("🔓 GATE UNLOCKED", "🔓 CỔNG ĐÃ MỞ")
                                } else {
                                    tr("🛡️ $mustDoDone/$mustDoTotal MUST-DO", "🛡️ $mustDoDone/$mustDoTotal BẮT BUỘC")
                                },
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = if (planUnlocked) Color(0xFF10B981) else MaterialTheme.colorScheme.primary,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                        Spacer(Modifier.height(6.dp))
                        Text(
                            text = tr("Today's Workspace", "Kế hoạch hôm nay"),
                            style = MaterialTheme.typography.titleLarge,
                            fontWeight = FontWeight.Bold,
                        )
                        Text(
                            text = tr(
                                "$totalDone/${allTasks.size} planned done · ${openBacklog.size} waiting",
                                "Xong $totalDone/${allTasks.size} việc hôm nay · ${openBacklog.size} việc chờ",
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Button(
                        onClick = onAddTask,
                        shape = RoundedCornerShape(14.dp),
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 10.dp),
                    ) {
                        Text(tr("+ Add", "+ Thêm"), fontWeight = FontWeight.Bold)
                    }
                }

                LinearProgressIndicator(
                    progress = { progress },
                    modifier = Modifier
                        .fillMaxWidth()
                        .height(7.dp)
                        .clip(RoundedCornerShape(999.dp)),
                    color = if (planUnlocked) Color(0xFF10B981) else MaterialTheme.colorScheme.primary,
                    trackColor = MaterialTheme.colorScheme.surfaceVariant,
                )

                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    OutlinedButton(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                        onClick = onOpenWebTasks,
                    ) {
                        Text(
                            text = tr("Web Tasks", "Mở Web Tasks"),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    OutlinedButton(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(12.dp),
                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                        onClick = onOpenWebPlanner,
                    ) {
                        Text(
                            text = tr("Web Planner", "Mở Web Planner"),
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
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

        // Filter Chips
        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val chips = listOf(
                PlanFilter.ALL to tr("Open", "Đang mở"),
                PlanFilter.MUST_DO to tr("Must-do", "Bắt buộc"),
                PlanFilter.SHOULD_DO to tr("Should-do", "Nên làm"),
                PlanFilter.BONUS to tr("Bonus", "Thưởng"),
                PlanFilter.DONE to tr("Done ($totalDone)", "Đã xong ($totalDone)"),
            )
            items(chips) { (f, label) ->
                FilterChip(
                    selected = filter == f,
                    onClick = { onFilter(f) },
                    label = { Text(label, maxLines = 1) },
                )
            }
        }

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
        } else {
            filteredTasks.forEach { task ->
                val isDone = task.status == "completed"
                val accentColor = when (task.kind) {
                    "must_do" -> MaterialTheme.colorScheme.primary
                    "should_do" -> Color(0xFFF59E0B)
                    else -> Color(0xFF10B981)
                }
                val kindLabel = when (task.kind) {
                    "must_do" -> tr("Must-do", "Bắt buộc")
                    "should_do" -> tr("Should-do", "Nên làm")
                    else -> tr("Bonus", "Thưởng")
                }
                Surface(
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    border = BorderStroke(
                        1.dp,
                        if (isDone) Color(0xFF10B981).copy(alpha = 0.35f)
                        else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.65f),
                    ),
                ) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 12.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                    ) {
                        Box(
                            modifier = Modifier
                                .width(4.dp)
                                .height(36.dp)
                                .clip(RoundedCornerShape(999.dp))
                                .background(if (isDone) Color(0xFF10B981) else accentColor),
                        )
                        Column(
                            modifier = Modifier.weight(1f),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Text(
                                text = task.title,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                                textDecoration = if (isDone) TextDecoration.LineThrough else null,
                                color = if (isDone) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Surface(
                                    shape = RoundedCornerShape(999.dp),
                                    color = accentColor.copy(alpha = 0.14f),
                                ) {
                                    Text(
                                        text = kindLabel,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = accentColor,
                                        fontWeight = FontWeight.SemiBold,
                                        modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                    )
                                }
                                if (task.focusConfirmed && task.requiredFocusMinutes > 0) {
                                    Text(
                                        text = "${task.focusDone}/${task.requiredFocusMinutes}p",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                            if (task.focusConfirmed && task.requiredFocusMinutes > 0 && !isDone) {
                                val pct = (task.focusDone.toFloat() / task.requiredFocusMinutes.toFloat()).coerceIn(0f, 1f)
                                LinearProgressIndicator(
                                    progress = { pct },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(4.dp)
                                        .clip(RoundedCornerShape(999.dp)),
                                    color = accentColor,
                                    trackColor = MaterialTheme.colorScheme.surfaceVariant,
                                )
                            }
                            if (!isDone) PinAction(task.taskId)
                        }
                        if (!isDone) {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                OutlinedButton(
                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 6.dp),
                                    shape = RoundedCornerShape(10.dp),
                                    onClick = { onStartFocusForTask(task.taskId) },
                                ) {
                                    Text(tr("Focus", "Tập trung"), style = MaterialTheme.typography.labelMedium)
                                }
                                Button(
                                    enabled = completingTaskId == null && task.canFinish,
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                                    shape = RoundedCornerShape(10.dp),
                                    onClick = { onCompleteTask(task.planTaskId) },
                                ) {
                                    Text(
                                        if (completingTaskId == task.planTaskId) "..." else tr("Done", "Xong"),
                                        style = MaterialTheme.typography.labelMedium,
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                            }
                        } else {
                            Text(
                                "✓",
                                style = MaterialTheme.typography.titleMedium,
                                color = Color(0xFF10B981),
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }
        }

        // Backlog Section
        if (openBacklog.isNotEmpty()) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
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
                    openBacklog.take(if (showAllWaiting) openBacklog.size else 8).forEach { task: RemoteOpenTask ->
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
