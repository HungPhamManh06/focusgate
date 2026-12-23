package com.focusgate.app.policy

import com.focusgate.app.util.EntertainmentBudgetEvaluator
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class EntertainmentBudgetEvaluatorTest {

    @Test
    fun `zero or negative budget means no cap`() {
        assertFalse(EntertainmentBudgetEvaluator.isWarning80(0, 999))
        assertFalse(EntertainmentBudgetEvaluator.isExhausted(0, 999))
        assertFalse(EntertainmentBudgetEvaluator.isExhausted(-5, 100))
        assertEquals(0, EntertainmentBudgetEvaluator.remainingMinutes(0, 0))
    }

    @Test
    fun `remaining time rounds up minutes and clamps at zero`() {
        assertEquals(10, EntertainmentBudgetEvaluator.remainingMinutes(10, 0))
        assertEquals(1, EntertainmentBudgetEvaluator.remainingMinutes(10, 9 * 60 + 1))
        assertEquals(0, EntertainmentBudgetEvaluator.remainingMinutes(10, 10 * 60))
        assertEquals(0, EntertainmentBudgetEvaluator.remainingMinutes(10, 99 * 60))
        assertEquals(540, EntertainmentBudgetEvaluator.remainingSeconds(10, 60))
    }

    @Test
    fun `warning triggers at 80 percent and exhausted at full budget`() {
        assertFalse(EntertainmentBudgetEvaluator.isWarning80(10, 7 * 60 + 59))
        assertTrue(EntertainmentBudgetEvaluator.isWarning80(10, 8 * 60))
        assertFalse(EntertainmentBudgetEvaluator.isExhausted(10, 9 * 60 + 59))
        assertTrue(EntertainmentBudgetEvaluator.isExhausted(10, 10 * 60))
    }

    @Test
    fun `spent time resets when the stored date is different`() {
        assertEquals(120, EntertainmentBudgetEvaluator.normalizeSpent("2026-12-23", "2026-12-23", 120))
        assertEquals(0, EntertainmentBudgetEvaluator.normalizeSpent("2026-12-22", "2026-12-23", 120))
        assertEquals(0, EntertainmentBudgetEvaluator.normalizeSpent(null, "2026-12-23", 120))
        assertEquals(0, EntertainmentBudgetEvaluator.normalizeSpent("2026-12-23", "2026-12-23", -10))
    }
}
