package com.focusgate.app.util

import org.junit.Assert.*
import org.junit.Test

class SessionControlTest {
    private val paused = SessionSnapshot("old", "read", false)
    private var current = paused
    private val calls = mutableListOf<String>()

    private fun runSwitch(
        target: String? = "write",
        onUpdate: (String) -> Unit = {},
        onStart: () -> Unit = {},
    ) = controlFocus("old", true, target,
        read = { current },
        update = { calls.add(it); onUpdate(it) },
        start = { calls.add("start $it"); onStart() },
    )

    @Test fun changedOrDuplicateSelectionCannotEndSession() {
        assertFalse(runSwitch("read"))
        current = paused.copy(running = true)
        assertFalse(runSwitch())
        current = paused.copy(id = "other")
        assertFalse(runSwitch())
        assertTrue(calls.isEmpty())
    }

    @Test fun resumeDoesNotStartAnotherSession() {
        assertTrue(runSwitch(null))
        assertEquals(listOf("resume"), calls)
    }

    @Test fun switchOnlyStartsAfterConfirmedSave() {
        assertTrue(runSwitch { current = SessionSnapshot("new", "write", true) })
        assertFalse(runSwitch())
        assertEquals(listOf("complete", "start write"), calls)
    }

    @Test fun ambiguousSaveDoesNotStartEvenWhenIdle() {
        assertFalse(runSwitch(onUpdate = {
            current = SessionSnapshot(null, null, false)
            error("timeout")
        }))
        assertEquals(listOf("complete"), calls)
    }

    @Test fun lostStartResponseIsReconciledWithoutRetry() {
        assertTrue(runSwitch {
            current = SessionSnapshot("new", "write", true)
            error("timeout")
        })
        assertEquals(listOf("complete", "start write"), calls)
    }

    @Test fun mismatchedStartIsNeverConfirmed() {
        assertFalse(runSwitch {
            current = SessionSnapshot("new", "other", true)
            error("timeout")
        })
        assertEquals(listOf("complete", "start write"), calls)
    }

    @Test fun timedClockCapsAtGoalButUntimedClockContinues() {
        assertEquals(80_000L, focusElapsedMs(100_000L, 20_000L, 0L, 60_000L, null))
        assertEquals(60_000L, focusElapsedMs(100_000L, 20_000L, 80_000L, 60_000L, null))
        assertEquals(60_000L, focusElapsedMs(500_000L, 20_000L, 80_000L, 60_000L, 80_000L))
        assertEquals(30_000L, focusElapsedMs(50_000L, 0L, 80_000L, 60_000L, null))
    }

    @Test fun timedSessionUsesDeadlineAndHonorsPause() {
        fun display(now: Long, frozen: Long? = null, open: Boolean = false) =
            focusDisplaySeconds(now, 1000L, if (open) 0L else 61000L, 60000L, frozen, open)
        assertEquals(60L, display(1001L))
        assertEquals(1L, display(60999L))
        assertEquals(0L, display(99000L))
        assertEquals(45L, display(99000L, 15000L))
        assertEquals(98L, display(99000L, open = true))
    }
}
