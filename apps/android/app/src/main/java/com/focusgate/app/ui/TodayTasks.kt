package com.focusgate.app.ui

import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.policy.RemotePlanTask

internal val RemotePlanTask.cancelled: Boolean
    get() = status == "cancelled" || status == "canceled"

internal val RemotePlanTask.canFinish: Boolean
    get() = planTaskId.isNotBlank() && !cancelled && status != "completed" &&
        (requiredFocusMinutes <= 0 || (focusConfirmed && focusDone >= requiredFocusMinutes))

internal data class TodayTasks(
    val planned: List<RemotePlanTask>,
    val focusChoices: List<RemotePlanTask>,
    val priority: RemotePlanTask?,
    val pinnedId: String?,
    val closed: Boolean,
    val backlog: List<RemotePlanTask>,
) {
    val completed = planned.filter { it.status == "completed" }
    val remaining = if (closed) emptyList() else planned.filter { it.status != "completed" }
    val mustDoCount = remaining.count { it.kind == "must_do" }

    val progress = completed.size.toFloat() / planned.size.coerceAtLeast(1)

    fun filtered(filter: PlanFilter) = when (filter) {
        PlanFilter.ALL -> planned
        PlanFilter.OPEN -> remaining
        PlanFilter.DONE -> completed
        else -> remaining.filter { it.kind == filter.name.lowercase() }
    }

    // Today already renders the priority in its hero and completed tasks in a separate section.
    fun rows(filter: PlanFilter) = filtered(filter).filter {
        it.taskId != priority?.taskId && it.status != "completed"
    }
}

internal fun todayTasks(snapshot: RemotePlanSnapshot?, session: Boolean, activeId: String?): TodayTasks {
    val plan = snapshot?.plan
    val closed = plan?.status in listOf("completed", "skipped")
    val planned = plan?.tasks.orEmpty().filterNot { it.cancelled || it.taskId.isBlank() }.distinctBy { it.taskId }
    val pending = if (closed) emptyList() else planned.filter { it.status != "completed" }
    val pinnedId = snapshot?.priority?.taskId
    val plannedIds = plan?.tasks.orEmpty().mapTo(hashSetOf()) { it.taskId }
    // Backlog tasks have no plan row or confirmed focus credit. Never complete one locally.
    val backlog = snapshot?.openTasks.orEmpty().filter { it.taskId !in plannedIds && it.taskId.isNotBlank() }
        .map { RemotePlanTask("", it.taskId, it.title, it.kind, it.status, it.requiredFocusMinutes, 0, focusConfirmed = false) }
        .filterNot { it.cancelled || it.status == "completed" }.distinctBy { it.taskId }
    val choices = pending + backlog
    val priority = if (session) choices.firstOrNull { it.taskId == activeId }
        else choices.firstOrNull { it.taskId == pinnedId }
            ?: pending.firstOrNull { it.kind == "must_do" }
            ?: pending.firstOrNull()
    return TodayTasks(planned, choices, priority, pinnedId, closed, backlog)
}
