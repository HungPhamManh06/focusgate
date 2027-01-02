package com.focusgate.app.ui

import com.focusgate.app.policy.*
import org.junit.Assert.*
import org.junit.Test

class TodayTasksTest {
    private val must = RemotePlanTask("p1", "a", "A", "must_do", "pending", 10, 4)
    private val optional = RemotePlanTask("p2", "b", "B", "should_do", "pending", 0, 0)
    private val done = must.copy(taskId = "c", status = "completed")
    private val cancelled = must.copy(taskId = "d", status = "cancelled")
    private val plan = RemoteDailyPlan("1", "2026-12-23", "active", 4, 1, false,
        listOf(optional, must, done, cancelled))
    private val snapshot = RemotePlanSnapshot(plan, activeGrantMinutes = 0, unlocked = false,
        priority = TaskPriority("b", 1L))

    @Test fun filtersCountPriorityOnceAndIgnoreDuplicatesCancelledAndBacklog() {
        val tasks = List(16) { i ->
            val template = when {
                i < 3 -> done
                i == 3 -> optional
                else -> must
            }
            template.copy(taskId = "task$i", planTaskId = "plan$i")
        }
        val data = snapshot.copy(
            plan = plan.copy(tasks = tasks + tasks[3] + cancelled + cancelled.copy(taskId = "e", status = "canceled")),
            priority = TaskPriority("task3", 2L),
            openTasks = listOf(RemoteOpenTask("waiting", "W", "bonus", "pending", 15)),
        )
        val today = todayTasks(data, false, null)
        assertEquals(16, today.filtered(PlanFilter.ALL).size)
        assertEquals(3, today.filtered(PlanFilter.DONE).size)
        assertEquals(13, today.remaining.size)
        assertEquals(3f / 16f, today.progress, 0f)
        assertEquals(tasks[3], today.priority)
        assertEquals(listOf(tasks[3]), today.filtered(PlanFilter.SHOULD_DO))
        assertTrue(today.rows(PlanFilter.SHOULD_DO).isEmpty())
        assertEquals(12, today.rows(PlanFilter.ALL).size)
        assertEquals(12, today.filtered(PlanFilter.MUST_DO).size)
        assertTrue(today.filtered(PlanFilter.BONUS).isEmpty())

        val active = todayTasks(data, true, "waiting")
        assertEquals(13, active.rows(PlanFilter.ALL).size)
        assertEquals(today.planned, active.filtered(PlanFilter.ALL))
    }

    @Test fun activeOrPausedSessionPrecedesPin() {
        assertEquals(must, todayTasks(snapshot, true, "a").priority)
        assertNull(todayTasks(snapshot, true, null).priority)
        val today = todayTasks(snapshot, false, null)
        assertEquals(optional, today.priority)
        assertEquals(listOf(must), today.rows(PlanFilter.ALL))
        assertTrue(today.rows(PlanFilter.SHOULD_DO).isEmpty())
    }

    @Test fun stalePinFallsBackToMandatoryAndCountsExcludeCancelled() {
        for (id in listOf("c", "d", null)) {
            val today = todayTasks(snapshot.copy(priority = TaskPriority(id, 2L)), false, null)
            assertEquals(must, today.priority)
            assertEquals(3, today.planned.size)
            assertEquals(1, today.mustDoCount)
            assertEquals(listOf(done), today.completed)
            assertEquals(listOf(optional), today.rows(PlanFilter.SHOULD_DO))
        }
    }

    @Test fun backlogPinSurvivesDateChangeWithoutInventingCredit() {
        val open = RemoteOpenTask("b", "B", "should_do", "pending", 10)
        val today = todayTasks(snapshot.copy(plan = null, openTasks = listOf(open)), false, null)
        val pinned = requireNotNull(today.priority)
        assertEquals("b", pinned.taskId)
        assertFalse(pinned.focusConfirmed)
        assertFalse(pinned.canFinish)
        assertTrue(today.planned.isEmpty())
        assertTrue(today.rows(PlanFilter.ALL).isEmpty())
    }

    @Test fun completionNeedsConfirmedMinutesAndAPlanRow() {
        assertFalse(must.canFinish)
        assertTrue(must.copy(focusDone = 10).canFinish)
        assertFalse(must.copy(focusDone = 10, focusConfirmed = false).canFinish)
        assertTrue(optional.canFinish)
        assertFalse(optional.copy(planTaskId = "").canFinish)
        assertFalse(optional.copy(status = "canceled").canFinish)
    }

    @Test fun emptyAndHundredTaskDaysHaveStableProgress() {
        val empty = todayTasks(null, false, null)
        assertTrue(empty.planned.isEmpty())
        assertEquals(0f, empty.progress, 0f)
        val rows = List(100) { index ->
            RemotePlanTask("row$index", "id$index", "Task $index", "must_do",
                if (index < 40) "completed" else "pending", 45, 20)
        }
        val snapshot = RemotePlanSnapshot(
            plan = RemoteDailyPlan("p", "2027-01-02", "active", 100, 40, false, rows),
            activeGrantMinutes = 0, unlocked = false
        )
        val day = todayTasks(snapshot, false, null)
        assertEquals(0.4f, day.progress, 0f)
        assertEquals(59, day.rows(PlanFilter.ALL).size)
        assertEquals("id40", day.priority?.taskId)
    }
}
