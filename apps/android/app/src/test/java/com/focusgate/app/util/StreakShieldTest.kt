package com.focusgate.app.util

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class StreakShieldTest {

    @Test
    fun noGap_noShieldsUsed_streakContinues() {
        val r = StreakShield.planReconciliation(
            todayKey = "2026-12-24",
            lastActiveOrFrozenKey = "2026-12-23",
            shieldCount = 2,
        )
        assertEquals(0, r.gapDays)
        assertEquals(0, r.shieldsUsed)
        assertTrue(r.streakContinues)
    }

    @Test
    fun oneDayGap_withOneShield_protectsThatDay() {
        val r = StreakShield.planReconciliation(
            todayKey = "2026-12-24",
            lastActiveOrFrozenKey = "2026-12-22",
            shieldCount = 1,
        )
        assertEquals(1, r.gapDays)
        assertEquals(listOf("2026-12-23"), r.usedDates)
        assertEquals(1, r.shieldsUsed)
        assertEquals(0, r.shieldCountAfter)
        assertTrue(r.streakContinues)
    }

    @Test
    fun twoDayGap_withTwoShields_protectsBothDays() {
        val r = StreakShield.planReconciliation(
            todayKey = "2026-12-24",
            lastActiveOrFrozenKey = "2026-12-21",
            shieldCount = 2,
        )
        assertEquals(2, r.gapDays)
        assertEquals(listOf("2026-12-22", "2026-12-23"), r.usedDates)
        assertEquals(2, r.shieldsUsed)
        assertEquals(0, r.shieldCountAfter)
        assertTrue(r.streakContinues)
    }

    @Test
    fun twoDayGap_withOnlyOneShield_noProtection_streakResets_shieldsKept() {
        val r = StreakShield.planReconciliation(
            todayKey = "2026-12-24",
            lastActiveOrFrozenKey = "2026-12-21",
            shieldCount = 1,
        )
        assertEquals(2, r.gapDays)
        assertEquals(emptyList<String>(), r.usedDates)
        assertEquals(0, r.shieldsUsed)
        assertEquals(1, r.shieldCountAfter)
        assertFalse(r.streakContinues)
    }

    @Test
    fun threeDayGap_neverProtect_shieldsKept() {
        val r = StreakShield.planReconciliation(
            todayKey = "2026-12-24",
            lastActiveOrFrozenKey = "2026-12-20",
            shieldCount = 2,
        )
        assertEquals(3, r.gapDays)
        assertEquals(emptyList<String>(), r.usedDates)
        assertEquals(0, r.shieldsUsed)
        assertEquals(2, r.shieldCountAfter)
        assertFalse(r.streakContinues)
    }

    @Test
    fun noAnchor_freshStreak_noShieldsUsed() {
        val r = StreakShield.planReconciliation(
            todayKey = "2026-12-24",
            lastActiveOrFrozenKey = null,
            shieldCount = 2,
        )
        assertEquals(0, r.shieldsUsed)
        assertTrue(r.streakContinues)
    }

    @Test
    fun invalidDateKeys_freshStreak() {
        val r = StreakShield.planReconciliation(
            todayKey = "not-a-date",
            lastActiveOrFrozenKey = "2026-12-21",
            shieldCount = 2,
        )
        assertEquals(0, r.shieldsUsed)
        assertTrue(r.streakContinues)
    }

    @Test
    fun isPerfectWeek() {
        val days = listOf(
            "2026-12-21", "2026-12-22", "2026-12-23", "2026-12-24",
            "2026-12-25", "2026-12-26", "2026-12-27",
        )
        val active = days.toSet()
        assertTrue(StreakShield.isPerfectWeek(days, active))
        assertFalse(StreakShield.isPerfectWeek(days, days.dropLast(1).toSet()))
        assertFalse(StreakShield.isPerfectWeek(days.dropLast(1), active))
    }

    @Test
    fun dailyChestShieldReward() {
        assertEquals(
            StreakShield.DailyChestShieldResult(grantShield = false, overflowCoins = 0),
            StreakShield.dailyChestShieldReward(hasActivityToday = false, currentShieldCount = 0),
        )
        assertEquals(
            StreakShield.DailyChestShieldResult(grantShield = true, overflowCoins = 0),
            StreakShield.dailyChestShieldReward(hasActivityToday = true, currentShieldCount = 0),
        )
        assertEquals(
            StreakShield.DailyChestShieldResult(grantShield = false, overflowCoins = 20),
            StreakShield.dailyChestShieldReward(hasActivityToday = true, currentShieldCount = 2),
        )
    }

    @Test
    fun buyShield_capsAtTwo() {
        assertEquals(
            StreakShield.BuyShieldResult(ok = true, newShieldCount = 1, reason = "ok"),
            StreakShield.buyShield(0),
        )
        assertEquals(
            StreakShield.BuyShieldResult(ok = false, newShieldCount = 2, reason = "cap_reached"),
            StreakShield.buyShield(2),
        )
    }

    @Test
    fun migrateLegacyLocalShields_clamps() {
        assertEquals(StreakShield.CAP, StreakShield.migrateLegacyLocalShields(5))
        assertEquals(1, StreakShield.migrateLegacyLocalShields(1))
        assertEquals(0, StreakShield.migrateLegacyLocalShields(-3))
    }
}
