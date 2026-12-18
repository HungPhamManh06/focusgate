package com.focusgate.app.util

import android.content.Context

/**
 * Xúc Xắc May Rủi (Tài Xỉu) — pure rules shared with the web version.
 *
 * Three six-sided dice are rolled. A sum of 3–10 is Xỉu, 11–18 is Tài. The
 * player bets room coins on one side: a right guess pays the stake twice, a
 * wrong guess loses the stake.
 */
enum class TaiXiuSide(val label: String) {
    TAI("tài"),
    XIU("xỉu"),
}

data class TaiXiuDice(val a: Int, val b: Int, val c: Int) {
    val values: List<Int> get() = listOf(a, b, c)
    val sum: Int get() = a + b + c
}

data class TaiXiuRound(
    val stake: Int,
    val dice: TaiXiuDice,
    val sum: Int,
    val result: TaiXiuSide,
    val side: TaiXiuSide,
    val won: Boolean,
    val payout: Int,
    val net: Int,
)

sealed interface TaiXiuOutcome {
    data class Settled(val coinsAfter: Int, val round: TaiXiuRound) : TaiXiuOutcome
    data class Rejected(val reason: String) : TaiXiuOutcome
}

data class TaiXiuHistoryEntry(
    val id: String,
    val sum: Int,
    val result: TaiXiuSide,
    val atMs: Long,
)

object TaiXiuEngine {
    const val MIN_BET = 1
    const val TAI_MIN_SUM = 11
    const val SUSPENSE_SECONDS = 15
    const val HISTORY_LIMIT = 24
    private const val PREF_NAME = "focusgate_tai_xiu_v1"
    private const val KEY_HISTORY = "history_v1"

    private fun rollOne(rng: () -> Double): Int {
        val clamped = rng().coerceIn(0.0, 0.999999)
        return (Math.floor(clamped * 6).toInt() + 1).coerceIn(1, 6)
    }

    fun rollDice(rng: () -> Double = { Math.random() }): TaiXiuDice =
        TaiXiuDice(rollOne(rng), rollOne(rng), rollOne(rng))

    fun classify(sum: Int): TaiXiuSide =
        if (sum >= TAI_MIN_SUM) TaiXiuSide.TAI else TaiXiuSide.XIU

    fun settle(coins: Int, side: TaiXiuSide, bet: Int, dice: TaiXiuDice): TaiXiuOutcome {
        if (bet < MIN_BET) return TaiXiuOutcome.Rejected("invalid")
        if (bet > coins) return TaiXiuOutcome.Rejected("insufficient")
        val sum = dice.sum
        val result = classify(sum)
        val won = result == side
        val payout = if (won) bet * 2 else 0
        return TaiXiuOutcome.Settled(
            coinsAfter = coins - bet + payout,
            round = TaiXiuRound(
                stake = bet,
                dice = dice,
                sum = sum,
                result = result,
                side = side,
                won = won,
                payout = payout,
                net = payout - bet,
            ),
        )
    }

    fun serializeHistory(entries: List<TaiXiuHistoryEntry>): String =
        entries.joinToString("\n") { entry ->
            val side = if (entry.result == TaiXiuSide.TAI) "t" else "x"
            "${entry.id}|${entry.sum}|$side|${entry.atMs}"
        }

    fun parseHistory(raw: String?): List<TaiXiuHistoryEntry> {
        if (raw.isNullOrBlank()) return emptyList()
        return raw.split("\n").mapNotNull { line ->
            val parts = line.split("|")
            if (parts.size != 4) return@mapNotNull null
            val id = parts[0]
            val sum = parts[1].toIntOrNull() ?: return@mapNotNull null
            val side = when (parts[2]) {
                "t" -> TaiXiuSide.TAI
                "x" -> TaiXiuSide.XIU
                else -> return@mapNotNull null
            }
            val atMs = parts[3].toLongOrNull() ?: return@mapNotNull null
            if (id.isBlank() || sum !in 3..18) return@mapNotNull null
            TaiXiuHistoryEntry(id, sum, side, atMs)
        }.take(HISTORY_LIMIT)
    }

    fun prependHistory(existing: List<TaiXiuHistoryEntry>, entry: TaiXiuHistoryEntry): List<TaiXiuHistoryEntry> =
        (listOf(entry) + existing).take(HISTORY_LIMIT)

    private fun historyPrefs(context: Context) =
        context.getSharedPreferences(PREF_NAME, Context.MODE_PRIVATE)

    fun loadHistory(context: Context): List<TaiXiuHistoryEntry> =
        parseHistory(historyPrefs(context).getString(KEY_HISTORY, null))

    fun appendHistory(context: Context, entry: TaiXiuHistoryEntry): List<TaiXiuHistoryEntry> {
        val next = prependHistory(loadHistory(context), entry)
        historyPrefs(context).edit()
            .putString(KEY_HISTORY, serializeHistory(next))
            .apply()
        return next
    }
}
