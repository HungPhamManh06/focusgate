package com.focusgate.app

import com.focusgate.app.util.MobileRpgEngine
import com.focusgate.app.util.MobileRpgSnapshot
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class MobileRpgEngineTest {

    private fun baseSnapshot(hp: Int = 520): MobileRpgSnapshot = MobileRpgSnapshot(
        dateIso = "2026-12-16",
        coins = 25,
        pickupsToday = 4,
        pickupGoal = 25,
        resistStreakToday = 1,
        bossSpec = MobileRpgEngine.bossSpecForDate("2026-12-16"),
        bossHp = hp,
        bossMaxHp = 520,
        bossDefeated = false,
        bossesDefeatedTotal = 0,
        statInt = 0,
        statStr = 0,
        statWis = 4,
        statCre = 0,
        morningChestReady = false,
        morningChestClaimedToday = false,
    )

    @Test
    fun counterAttackDealsNormalAndCritDamageAndGrantsWis() {
        val snap = baseSnapshot(hp = 520)
        val normal = MobileRpgEngine.computeCounterAttack(snap, baseCoins = 15, baseDamage = 80, wisGain = 4, randomRoll = 0.6)
        assertFalse(normal.isCrit)
        assertEquals(80, normal.damageDealt)
        assertEquals(15, normal.coinsEarned)
        assertEquals(440, normal.snapshot.bossHp)
        assertEquals(2, normal.snapshot.resistStreakToday)
        assertEquals(8, normal.snapshot.statWis)

        val crit = MobileRpgEngine.computeCounterAttack(normal.snapshot, baseCoins = 15, baseDamage = 80, wisGain = 4, randomRoll = 0.1)
        assertTrue(crit.isCrit)
        assertEquals(140, crit.damageDealt)
        assertEquals(30, crit.coinsEarned)
        assertEquals(300, crit.snapshot.bossHp)
    }

    @Test
    fun defeatingDailyBossAwardsKillBonusCoinsAndIncrementsCounter() {
        val lowHp = baseSnapshot(hp = 60)
        val kill = MobileRpgEngine.computeCounterAttack(lowHp, baseCoins = 15, baseDamage = 80, wisGain = 4, randomRoll = 0.8)
        assertTrue(kill.bossDefeatedNow)
        assertTrue(kill.snapshot.bossDefeated)
        assertEquals(0, kill.snapshot.bossHp)
        assertEquals(1, kill.snapshot.bossesDefeatedTotal)
        assertEquals(60, kill.coinsEarned) // 15 base + 45 kill bonus
    }

    @Test
    fun intentWindowValidatesExpiryPrecisely() {
        val now = 1_765_900_000_000L
        assertTrue(MobileRpgEngine.isIntentWindowValid(now + 120_000L, now))
        assertFalse(MobileRpgEngine.isIntentWindowValid(now, now))
        assertFalse(MobileRpgEngine.isIntentWindowValid(now - 1_000L, now))
    }

    @Test
    fun bossSpecSelectionIsDeterministicPerDate() {
        val a = MobileRpgEngine.bossSpecForDate("2026-12-16")
        val b = MobileRpgEngine.bossSpecForDate("2026-12-16")
        assertEquals(a.id, b.id)
        assertEquals(520, MobileRpgEngine.defaultBossMaxHp(0))
        assertEquals(600, MobileRpgEngine.defaultBossMaxHp(2))
    }
}
