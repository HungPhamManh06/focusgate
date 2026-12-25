package com.focusgate.app.util

import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.time.format.DateTimeParseException
import java.time.temporal.ChronoUnit

/**
 * Streak Shield ("Khiên Giữ Chuỗi") — pure domain logic.
 *
 * Ported from apps/web/lib/domain/streak-shield.ts. Cap is 2 shields.
 * This object never touches storage; AgentPreferences owns persistence.
 */
object StreakShield {
    const val CAP = 2
    const val BUY_COST_MINUTES = 30
    const val DAILY_CHEST_OVERFLOW_COINS = 20

    data class ReconciliationPlan(
        /** Number of consecutive empty days immediately before today. */
        val gapDays: Int,
        /** Date keys the plan would protect (empty when not protecting). */
        val usedDates: List<String>,
        /** How many shields the plan consumes. */
        val shieldsUsed: Int,
        /** Shield count after applying the plan. */
        val shieldCountAfter: Int,
        /** Whether the streak continues (true when protected or no gap). */
        val streakContinues: Boolean,
    )

    data class DailyChestShieldResult(
        val grantShield: Boolean,
        val overflowCoins: Int,
    )

    data class BuyShieldResult(
        val ok: Boolean,
        val newShieldCount: Int,
        val reason: String,
    )

    private val DATE_KEY = Regex("""^\d{4}-\d{2}-\d{2}$""")

    fun clampShieldCount(count: Int): Int = count.coerceIn(0, CAP)

    fun migrateLegacyLocalShields(localCount: Int): Int = clampShieldCount(localCount)

    fun planReconciliation(
        todayKey: String,
        lastActiveOrFrozenKey: String?,
        shieldCount: Int,
    ): ReconciliationPlan {
        val safeCount = clampShieldCount(shieldCount)
        val today = parseDateKey(todayKey)
        val anchor = parseDateKey(lastActiveOrFrozenKey)
        if (today == null || anchor == null) {
            // No anchor: treat as a fresh streak, no shields used.
            return ReconciliationPlan(
                gapDays = 0,
                usedDates = emptyList(),
                shieldsUsed = 0,
                shieldCountAfter = safeCount,
                streakContinues = true,
            )
        }

        val gapDays = maxOf(0L, ChronoUnit.DAYS.between(anchor, today) - 1).toInt()

        // No gap: nothing to do.
        if (gapDays == 0) {
            return ReconciliationPlan(
                gapDays = 0,
                usedDates = emptyList(),
                shieldsUsed = 0,
                shieldCountAfter = safeCount,
                streakContinues = true,
            )
        }

        // Protect only 1 or 2 consecutive empty days, and only if enough shields.
        val canProtect = gapDays <= CAP && gapDays <= safeCount && gapDays <= 2
        if (!canProtect) {
            // Do not spend shields on an unrecoverable gap.
            return ReconciliationPlan(
                gapDays = gapDays,
                usedDates = emptyList(),
                shieldsUsed = 0,
                shieldCountAfter = safeCount,
                streakContinues = false,
            )
        }

        val usedDates = (gapDays downTo 1)
            .map { today.minusDays(it.toLong()).format(DateTimeFormatter.ISO_LOCAL_DATE) }
            .sorted()

        return ReconciliationPlan(
            gapDays = gapDays,
            usedDates = usedDates,
            shieldsUsed = gapDays,
            shieldCountAfter = safeCount - gapDays,
            streakContinues = true,
        )
    }

    /** 7 consecutive local date keys (Mon..Sun) all with activity. */
    fun isPerfectWeek(weekDayKeys: List<String>, activeDayKeys: Set<String>): Boolean {
        if (weekDayKeys.size != 7) return false
        return weekDayKeys.all { activeDayKeys.contains(it) }
    }

    fun dailyChestShieldReward(hasActivityToday: Boolean, currentShieldCount: Int): DailyChestShieldResult {
        if (!hasActivityToday) {
            return DailyChestShieldResult(grantShield = false, overflowCoins = 0)
        }
        if (currentShieldCount >= CAP) {
            return DailyChestShieldResult(grantShield = false, overflowCoins = DAILY_CHEST_OVERFLOW_COINS)
        }
        return DailyChestShieldResult(grantShield = true, overflowCoins = 0)
    }

    fun buyShield(currentShieldCount: Int): BuyShieldResult {
        if (currentShieldCount >= CAP) {
            return BuyShieldResult(ok = false, newShieldCount = currentShieldCount, reason = "cap_reached")
        }
        return BuyShieldResult(
            ok = true,
            newShieldCount = minOf(CAP, currentShieldCount + 1),
            reason = "ok",
        )
    }

    private fun parseDateKey(value: String?): LocalDate? {
        if (value == null || !DATE_KEY.matches(value)) return null
        return try {
            LocalDate.parse(value, DateTimeFormatter.ISO_LOCAL_DATE)
        } catch (_: DateTimeParseException) {
            null
        }
    }
}
