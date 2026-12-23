package com.focusgate.app.policy

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BedtimeTaskReminderTest {
    @Test
    fun `counts only unfinished must-do tasks in today's plan`() {
        val tasks = listOf(
            task("must_do", "todo"),
            task("must_do", "in_progress"),
            task("must_do", "completed"),
            task("should_do", "todo"),
        )

        assertEquals(2, BedtimeTaskReminder.pendingMustDoCount(tasks))
    }

    @Test
    fun `unknown task data stays unknown and does not trigger reminder`() {
        assertEquals(null, BedtimeTaskReminder.pendingMustDoCount(null))
        assertFalse(BedtimeTaskReminder.shouldShow(isBedtime = true, pendingMustDoCount = null))
    }

    @Test
    fun `reminder requires bedtime and at least one pending must-do`() {
        assertTrue(BedtimeTaskReminder.shouldShow(isBedtime = true, pendingMustDoCount = 1))
        assertFalse(BedtimeTaskReminder.shouldShow(isBedtime = false, pendingMustDoCount = 2))
        assertFalse(BedtimeTaskReminder.shouldShow(isBedtime = true, pendingMustDoCount = 0))
    }

    @Test
    fun `snapshot without a daily plan has no pending must-do tasks`() {
        val snapshot = RemotePlanSnapshot(
            plan = null,
            activeGrantMinutes = 0,
            unlocked = false,
        )

        assertEquals(0, snapshot.pendingMustDoCount())
    }

    private fun task(kind: String, status: String) = RemotePlanTask(
        planTaskId = "$kind-$status",
        taskId = "$kind-$status",
        title = "Task",
        kind = kind,
        status = status,
        requiredFocusMinutes = 0,
        focusDone = 0,
    )
}
