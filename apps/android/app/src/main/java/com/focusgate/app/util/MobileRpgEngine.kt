package com.focusgate.app.util

import android.content.Context
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max
import kotlin.math.roundToInt

data class MobileBossSpec(
    val id: String,
    val emoji: String,
    val nameVi: String,
    val nameEn: String,
)

data class MobileRpgSnapshot(
    val dateIso: String,
    val coins: Int,
    val pickupsToday: Int,
    val pickupGoal: Int,
    val resistStreakToday: Int,
    val bossSpec: MobileBossSpec,
    val bossHp: Int,
    val bossMaxHp: Int,
    val bossDefeated: Boolean,
    val bossesDefeatedTotal: Int,
    val statInt: Int,
    val statStr: Int,
    val statWis: Int,
    val statCre: Int,
    val morningChestReady: Boolean,
    val morningChestClaimedToday: Boolean,
)

data class CounterAttackOutcome(
    val snapshot: MobileRpgSnapshot,
    val damageDealt: Int,
    val coinsEarned: Int,
    val isCrit: Boolean,
    val bossDefeatedNow: Boolean,
)

/**
 * Pure deterministic RPG & Anti-Distraction domain math (100% JVM unit-testable)
 * paired with lightweight SharedPreferences persistence for Android.
 */
object MobileRpgEngine {
    private const val PREF_NAME = "focusgate_mobile_rpg_v1"
    private const val KEY_DATE = "date_iso"
    private const val KEY_COINS = "coins"
    private const val KEY_PICKUPS = "pickups_today"
    private const val KEY_RESIST = "resist_streak_today"
    private const val KEY_BOSS_HP = "boss_hp"
    private const val KEY_BOSS_MAX_HP = "boss_max_hp"
    private const val KEY_BOSS_DEFEATED = "boss_defeated"
    private const val KEY_BOSSES_TOTAL = "bosses_defeated_total"
    private const val KEY_INT = "stat_int"
    private const val KEY_STR = "stat_str"
    private const val KEY_WIS = "stat_wis"
    private const val KEY_CRE = "stat_cre"
    private const val KEY_MORNING_CHEST_DATE = "morning_chest_ready_date"
    private const val KEY_MORNING_CLAIMED_DATE = "morning_chest_claimed_date"
    private const val KEY_INTENT_PREFIX = "intent_until_"

    val BOSS_ROSTER: List<MobileBossSpec> = listOf(
        MobileBossSpec("procrastinator", "🦥", "Quái Vật Trì Hoãn", "Procrastination Beast"),
        MobileBossSpec("doomscroller", "📱", "Bóng Ma Lướt Mạng", "Doomscroll Phantom"),
        MobileBossSpec("distraction_lord", "👾", "Tướng Quân Xao Nhãng", "General Distraction"),
        MobileBossSpec("deadline_dragon", "🐉", "Rồng Deadline", "Deadline Dragon"),
        MobileBossSpec("multitask_hydra", "🐙", "Ác Mộng Đa Nhiệm", "Multitask Hydra"),
        MobileBossSpec("snooze_tyrant", "⏰", "Bạo Chúa Ngủ Nướng", "Snooze Tyrant"),
    )

    fun todayIso(nowMs: Long = System.currentTimeMillis()): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(nowMs))

    fun bossSpecForDate(dateIso: String): MobileBossSpec {
        var hash = 0
        for (ch in dateIso) {
            hash = (hash * 31 + ch.code)
        }
        return BOSS_ROSTER[abs(hash) % BOSS_ROSTER.size]
    }

    fun defaultBossMaxHp(bossesDefeatedTotal: Int): Int =
        520 + (bossesDefeatedTotal.coerceIn(0, 10) * 40)

    /** Pure counter-attack math for JVM tests and Android runtime. */
    fun computeCounterAttack(
        current: MobileRpgSnapshot,
        baseCoins: Int = 15,
        baseDamage: Int = 80,
        wisGain: Int = 4,
        randomRoll: Double = Math.random(),
    ): CounterAttackOutcome {
        val isCrit = randomRoll < 0.25
        val dmg = if (isCrit) (baseDamage * 1.75).roundToInt() else baseDamage
        val earned = if (isCrit) baseCoins * 2 else baseCoins
        val nextHp = max(0, current.bossHp - dmg)
        val defeatedNow = !current.bossDefeated && nextHp == 0
        val bonusKillCoins = if (defeatedNow) 45 else 0
        val nextSnap = current.copy(
            coins = current.coins + earned + bonusKillCoins,
            resistStreakToday = current.resistStreakToday + 1,
            bossHp = nextHp,
            bossDefeated = current.bossDefeated || nextHp == 0,
            bossesDefeatedTotal = current.bossesDefeatedTotal + if (defeatedNow) 1 else 0,
            statWis = current.statWis + wisGain,
        )
        return CounterAttackOutcome(
            snapshot = nextSnap,
            damageDealt = dmg,
            coinsEarned = earned + bonusKillCoins,
            isCrit = isCrit,
            bossDefeatedNow = defeatedNow,
        )
    }

    /** Pure intent window check. */
    fun isIntentWindowValid(expiresAtMs: Long, nowMs: Long): Boolean =
        expiresAtMs > nowMs

    private fun prefs(context: Context) =
        context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)

    fun loadSnapshot(context: Context, nowMs: Long = System.currentTimeMillis()): MobileRpgSnapshot {
        val p = prefs(context)
        val today = todayIso(nowMs)
        val savedDate = p.getString(KEY_DATE, null)
        val totalDefeated = p.getInt(KEY_BOSSES_TOTAL, 0)
        val bossSpec = bossSpecForDate(today)
        val pickupGoal = AgentPreferences.getPickupDailyGoal(context)

        if (savedDate != today) {
            val freshMaxHp = defaultBossMaxHp(totalDefeated)
            p.edit()
                .putString(KEY_DATE, today)
                .putInt(KEY_PICKUPS, 0)
                .putInt(KEY_RESIST, 0)
                .putInt(KEY_BOSS_HP, freshMaxHp)
                .putInt(KEY_BOSS_MAX_HP, freshMaxHp)
                .putBoolean(KEY_BOSS_DEFEATED, false)
                .apply()
        }

        val maxHp = p.getInt(KEY_BOSS_MAX_HP, defaultBossMaxHp(totalDefeated)).coerceAtLeast(100)
        val hp = p.getInt(KEY_BOSS_HP, maxHp).coerceIn(0, maxHp)
        val readyDate = p.getString(KEY_MORNING_CHEST_DATE, null)
        val claimedDate = p.getString(KEY_MORNING_CLAIMED_DATE, null)

        return MobileRpgSnapshot(
            dateIso = today,
            // Shared wallet with the Game Loop card and Lucky Dice game.
            coins = AgentPreferences.getSanctuaryCoins(context),
            pickupsToday = p.getInt(KEY_PICKUPS, 0),
            pickupGoal = pickupGoal,
            resistStreakToday = p.getInt(KEY_RESIST, 0),
            bossSpec = bossSpec,
            bossHp = hp,
            bossMaxHp = maxHp,
            bossDefeated = p.getBoolean(KEY_BOSS_DEFEATED, false),
            bossesDefeatedTotal = totalDefeated,
            statInt = p.getInt(KEY_INT, 0),
            statStr = p.getInt(KEY_STR, 0),
            statWis = p.getInt(KEY_WIS, 0),
            statCre = p.getInt(KEY_CRE, 0),
            morningChestReady = readyDate == today && claimedDate != today,
            morningChestClaimedToday = claimedDate == today,
        )
    }

    private fun saveSnapshot(context: Context, snap: MobileRpgSnapshot) {
        AgentPreferences.setSanctuaryCoinsFromNative(context, snap.coins)
        prefs(context).edit()
            .putString(KEY_DATE, snap.dateIso)
            .putInt(KEY_COINS, snap.coins)
            .putInt(KEY_PICKUPS, snap.pickupsToday)
            .putInt(KEY_RESIST, snap.resistStreakToday)
            .putInt(KEY_BOSS_HP, snap.bossHp)
            .putInt(KEY_BOSS_MAX_HP, snap.bossMaxHp)
            .putBoolean(KEY_BOSS_DEFEATED, snap.bossDefeated)
            .putInt(KEY_BOSSES_TOTAL, snap.bossesDefeatedTotal)
            .putInt(KEY_INT, snap.statInt)
            .putInt(KEY_STR, snap.statStr)
            .putInt(KEY_WIS, snap.statWis)
            .putInt(KEY_CRE, snap.statCre)
            .apply()
    }

    fun recordPhonePickup(context: Context, nowMs: Long = System.currentTimeMillis()): MobileRpgSnapshot {
        val cur = loadSnapshot(context, nowMs)
        val next = cur.copy(pickupsToday = cur.pickupsToday + 1)
        saveSnapshot(context, next)
        return next
    }

    fun recordResistCounterAttack(
        context: Context,
        baseCoins: Int = 15,
        baseDamage: Int = 80,
        nowMs: Long = System.currentTimeMillis(),
    ): CounterAttackOutcome {
        val cur = loadSnapshot(context, nowMs)
        val outcome = computeCounterAttack(cur, baseCoins = baseCoins, baseDamage = baseDamage)
        saveSnapshot(context, outcome.snapshot)
        return outcome
    }

    fun recordFocusWin(
        context: Context,
        minutes: Int,
        nowMs: Long = System.currentTimeMillis(),
    ): CounterAttackOutcome {
        val cur = loadSnapshot(context, nowMs)
        val coins = max(10, minutes * 2)
        val dmg = max(60, minutes * 12)
        val outcome = computeCounterAttack(cur, baseCoins = coins, baseDamage = dmg, wisGain = 5)
        val withInt = outcome.snapshot.copy(statInt = outcome.snapshot.statInt + max(2, minutes / 5))
        saveSnapshot(context, withInt)
        return outcome.copy(snapshot = withInt)
    }

    fun grantIntentWindow(
        context: Context,
        packageName: String,
        minutes: Int,
        nowMs: Long = System.currentTimeMillis(),
    ) {
        val untilMs = nowMs + minutes.coerceIn(1, 30) * 60_000L
        prefs(context).edit().putLong("$KEY_INTENT_PREFIX$packageName", untilMs).apply()
    }

    fun isIntentWindowActive(
        context: Context,
        packageName: String,
        nowMs: Long = System.currentTimeMillis(),
    ): Boolean {
        val until = prefs(context).getLong("$KEY_INTENT_PREFIX$packageName", 0L)
        return isIntentWindowValid(until, nowMs)
    }

    fun markBedtimeSurvived(context: Context, nowMs: Long = System.currentTimeMillis()) {
        val today = todayIso(nowMs)
        val p = prefs(context)
        if (p.getString(KEY_MORNING_CLAIMED_DATE, null) != today) {
            p.edit().putString(KEY_MORNING_CHEST_DATE, today).apply()
        }
    }

    fun claimMorningVictoryChest(context: Context, nowMs: Long = System.currentTimeMillis()): MobileRpgSnapshot? {
        val cur = loadSnapshot(context, nowMs)
        if (!cur.morningChestReady || cur.morningChestClaimedToday) return null
        val today = todayIso(nowMs)
        val next = cur.copy(
            coins = cur.coins + 40,
            statWis = cur.statWis + 6,
            morningChestReady = false,
            morningChestClaimedToday = true,
        )
        saveSnapshot(context, next)
        prefs(context).edit().putString(KEY_MORNING_CLAIMED_DATE, today).apply()
        return next
    }
}
