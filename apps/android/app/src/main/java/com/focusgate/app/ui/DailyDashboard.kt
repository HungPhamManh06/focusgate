package com.focusgate.app.ui

import com.focusgate.app.policy.RemotePlanSnapshot
import java.time.LocalDate

data class LockScreenDashboardData(
    val date: LocalDate,
    val pending: List<String>,
    val completedToday: Int,
    val isVi: Boolean,
) {
    fun forDisplay(reveal: Boolean): LockScreenDashboardData = if (reveal) this
        else copy(pending = pending.indices.map { if (isVi) "Việc ${it + 1}" else "Task ${it + 1}" })

    val totalToday = completedToday + pending.size
    val monday = date.minusDays(date.dayOfWeek.value - 1L)
    val daysLeft = date.lengthOfYear() - date.dayOfYear
    val yearPercent = date.dayOfYear * 100 / date.lengthOfYear()

    companion object {
        fun from(snapshot: RemotePlanSnapshot?, isVi: Boolean, date: LocalDate = LocalDate.now()): LockScreenDashboardData {
            val planDate = snapshot?.plan?.planDate.orEmpty().take(10)
            val current = snapshot.takeIf { planDate.isBlank() || planDate == date.toString() }
            val tasks = todayTasks(current, session = false, activeId = null)
            val pending = tasks.planned.filterNot { it.status == "completed" }
                .sortedBy { it.taskId != tasks.priority?.taskId }
                .map { it.title.replace('\n', ' ').trim() }
            return LockScreenDashboardData(date, pending, tasks.completed.size, isVi)
        }
    }
}
