package com.focusgate.app.util

import org.junit.Assert.*
import org.junit.Test

class FocusAlarmTest {
    private val target = AlarmTarget("account", "session", 25, 1_000_000L)

    @Test fun fallbackRequiresUnacknowledgedThirtySeconds() {
        assertTrue(target.offlinePlayback(target.due, true, false))
        assertFalse(target.offlinePlayback(target.due + 29_999, false, false))
        assertTrue(target.offlinePlayback(target.due + 30_000, false, false))
        assertFalse(target.offlinePlayback(target.due + 999_999, false, true))
    }

    @Test fun silenceSurvivesClockCorrectionsButNotExtensionOrAccountChanges() {
        assertEquals(target.key, target.copy(due = target.due + 999).key)
        assertNotEquals(target.key, target.copy(user = "other").key)
        assertNotEquals(target.key, target.copy(minutes = 35).key)
        assertTrue(target.canExtend(10))
        assertTrue(target.canExtend(575))
        assertFalse(target.canExtend(0))
        assertFalse(target.canExtend(576))
    }

    @Test fun manualPauseAndUntimedSessionNeverRing() {
        assertFalse(reachedGoal("custom", false, target.due + 1, target.due))
        assertFalse(reachedGoal("open_ended", true, target.due + 1, target.due))
        assertFalse(reachedGoal("custom", true, target.due - 1, target.due))
        assertTrue(reachedGoal("custom", true, target.due, target.due))
    }

    @Test fun coachFitsRemainingBreak() {
        assertEquals(listOf(45, 30, 20, 10), breakActivities(45, false))
        assertEquals(listOf(20, 10), breakActivities(45, true))
        assertEquals(listOf(20, 10), breakActivities(20, false))
        assertTrue(breakActivities(5, false).isEmpty())
    }
}
