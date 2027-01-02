package com.focusgate.app.ui

import com.focusgate.app.policy.RemoteDailyPlan
import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.policy.TaskPriority
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotEquals
import org.junit.Test

class DailyDashboardTest {
    private val saturday = LocalDate.of(2027, 1, 2)
    private fun task(id: String, status: String = "open") =
        RemotePlanTask(id, id, id, "must_do", status, 0, 0)

    @Test fun newYearStartsInPreviousCalendarWeek() {
        val dashboard = LockScreenDashboardData.from(null, true, saturday)
        assertEquals(LocalDate.of(2026, 12, 28), dashboard.monday)
        assertEquals(363, dashboard.daysLeft)
        assertEquals(0, dashboard.yearPercent)
        val leapDay = LockScreenDashboardData.from(null, false, LocalDate.of(2028, 2, 29))
        assertEquals(306, leapDay.daysLeft)
    }

    @Test fun priorityComesFirstAndCancelledDuplicatesDoNotCount() {
        val tasks = listOf(task("a"), task("b"), task("b"), task("c", "cancelled"),
            task("d", "canceled"), task("e", "completed"))
        val plan = RemoteDailyPlan("plan", saturday.toString(), "active", 6, 1, false, tasks)
        val snapshot = RemotePlanSnapshot(plan, emptyList(), 0, false, priority = TaskPriority("b", 1))
        val data = LockScreenDashboardData.from(snapshot, true, saturday)
        assertEquals(listOf("b", "a"), data.pending)
        assertEquals(1, data.completedToday)
        assertEquals(3, data.totalToday)
        val tomorrow = saturday.plusDays(1)
        assertEquals(0, LockScreenDashboardData.from(snapshot, true, tomorrow).totalToday)
        assertNotEquals(LockScreenDashboardData.from(null, true, saturday),
            LockScreenDashboardData.from(null, true, tomorrow))
    }
}
