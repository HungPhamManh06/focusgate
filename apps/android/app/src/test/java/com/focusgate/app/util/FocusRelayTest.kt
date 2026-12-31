package com.focusgate.app.util

import com.focusgate.app.policy.RemotePlanTask
import org.junit.Assert.*
import org.junit.Test

class FocusRelayTest {
    private val task = RemotePlanTask("pt", "task", "Read", "must_do", "todo", 45, 30)

    @Test fun relayUsesOnlyConfirmedProgress() {
        assertEquals(15, focusRelayMinutes(task))
        assertEquals(5, focusRelayMinutes(task.copy(focusDone = 42)))
        assertEquals(10, focusRelayMinutes(task.copy(focusDone = 42, minValidMinutes = 10)))
        assertEquals(180, focusRelayMinutes(task.copy(requiredFocusMinutes = 600)))
        assertNull(focusRelayMinutes(task.copy(focusDone = 45)))
        assertNull(focusRelayMinutes(task.copy(focusConfirmed = false)))
        assertNull(focusRelayMinutes(task.copy(requiredFocusMinutes = 0)))
        assertNull(focusRelayMinutes(task.copy(status = "completed")))
    }

    @Test fun mismatchedSessionsAreNeverAcknowledged() {
        assertFalse(focusActionConfirmed("start", null, null, null))
        assertFalse(focusActionConfirmed("complete", "id", "id", "running"))
        assertFalse(focusActionConfirmed("cancel", null, null, null))
        assertFalse(focusActionConfirmed("pause", "a", "b", "paused"))
        assertTrue(focusActionConfirmed("complete", "id", null, null))
        assertTrue(focusActionConfirmed("start", null, "id", "running"))
    }
}
