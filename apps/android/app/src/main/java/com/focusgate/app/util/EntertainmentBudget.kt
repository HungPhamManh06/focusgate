package com.focusgate.app.util

import android.content.Context
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class BudgetUsageTick(
    val warning80: Boolean,
    val exhausted: Boolean,
    val spentSeconds: Int,
    val remainingMinutes: Int,
)

/**
 * Local day-scoped leisure budget derived from the server's active unlock
 * grant minutes. Android tracks foreground time in restricted apps after the
 * gate opens and re-locks when the budget is used up.
 */
object EntertainmentBudgetEvaluator {
    fun dateKey(nowMs: Long = System.currentTimeMillis()): String =
        SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date(nowMs))

    fun remainingSeconds(budgetMinutes: Int, spentSeconds: Int): Int {
        if (budgetMinutes <= 0) return 0
        return (budgetMinutes * 60 - spentSeconds.coerceAtLeast(0)).coerceAtLeast(0)
    }

    fun remainingMinutes(budgetMinutes: Int, spentSeconds: Int): Int {
        val seconds = remainingSeconds(budgetMinutes, spentSeconds)
        return if (seconds <= 0) 0 else (seconds + 59) / 60
    }

    fun isExhausted(budgetMinutes: Int, spentSeconds: Int): Boolean =
        budgetMinutes > 0 && spentSeconds >= budgetMinutes * 60

    fun isWarning80(budgetMinutes: Int, spentSeconds: Int): Boolean =
        budgetMinutes > 0 && spentSeconds * 5 >= budgetMinutes * 60 * 4

    fun normalizeSpent(savedDate: String?, today: String, savedSeconds: Int): Int =
        if (savedDate == today) savedSeconds.coerceAtLeast(0) else 0
}

object EntertainmentBudgetTracker {
    private const val MAX_DAILY_SPENT_SECONDS = 24 * 3600

    fun addSpentSeconds(context: Context, seconds: Int = 1): BudgetUsageTick {
        val today = EntertainmentBudgetEvaluator.dateKey()
        val spentBefore = EntertainmentBudgetEvaluator.normalizeSpent(
            AgentPreferences.getEntertainmentBudgetDate(context),
            today,
            AgentPreferences.getEntertainmentSpentSeconds(context),
        )
        val spent = (spentBefore + seconds.coerceAtLeast(0)).coerceAtMost(MAX_DAILY_SPENT_SECONDS)
        AgentPreferences.setEntertainmentBudgetDate(context, today)
        AgentPreferences.setEntertainmentSpentSeconds(context, spent)
        val budget = AgentPreferences.getEntertainmentBudgetMinutes(context)
        val warning80 = EntertainmentBudgetEvaluator.isWarning80(budget, spent) &&
            !AgentPreferences.isEntertainmentWarning80Shown(context, today)
        if (warning80) AgentPreferences.markEntertainmentWarning80Shown(context, today)
        val exhausted = EntertainmentBudgetEvaluator.isExhausted(budget, spent) &&
            !AgentPreferences.isEntertainmentExhaustedNotified(context, today)
        if (exhausted) AgentPreferences.markEntertainmentExhaustedNotified(context, today)
        return BudgetUsageTick(
            warning80 = warning80,
            exhausted = exhausted,
            spentSeconds = spent,
            remainingMinutes = EntertainmentBudgetEvaluator.remainingMinutes(budget, spent),
        )
    }

    fun remainingMinutes(context: Context): Int {
        val today = EntertainmentBudgetEvaluator.dateKey()
        val savedDate = AgentPreferences.getEntertainmentBudgetDate(context)
        val spent = EntertainmentBudgetEvaluator.normalizeSpent(
            savedDate,
            today,
            AgentPreferences.getEntertainmentSpentSeconds(context),
        )
        val budget = AgentPreferences.getEntertainmentBudgetMinutes(context)
        return EntertainmentBudgetEvaluator.remainingMinutes(budget, spent)
    }

    fun spentMinutesToday(context: Context): Int {
        val today = EntertainmentBudgetEvaluator.dateKey()
        val spent = EntertainmentBudgetEvaluator.normalizeSpent(
            AgentPreferences.getEntertainmentBudgetDate(context),
            today,
            AgentPreferences.getEntertainmentSpentSeconds(context),
        )
        return spent / 60
    }

    fun isExhaustedToday(context: Context): Boolean {
        val today = EntertainmentBudgetEvaluator.dateKey()
        val savedDate = AgentPreferences.getEntertainmentBudgetDate(context)
        val spent = EntertainmentBudgetEvaluator.normalizeSpent(
            savedDate,
            today,
            AgentPreferences.getEntertainmentSpentSeconds(context),
        )
        val budget = AgentPreferences.getEntertainmentBudgetMinutes(context)
        return EntertainmentBudgetEvaluator.isExhausted(budget, spent)
    }
}
