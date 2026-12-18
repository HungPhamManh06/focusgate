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

    /** Every face must be a real die face (1..6); anything else is a broken payload. */
    val isValid: Boolean
        get() = values.all { it in TaiXiuEngine.DIE_MIN..TaiXiuEngine.DIE_MAX }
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
    const val DIE_MIN = 1
    const val DIE_MAX = 6
    const val SUSPENSE_SECONDS = 15
    const val HISTORY_LIMIT = 24
    private const val PREF_NAME = "focusgate_tai_xiu_v1"
    private const val KEY_HISTORY = "history_v1"
    private const val KEY_ROUND_SEQ = "round_seq_v1"

    private fun rollOne(rng: () -> Double): Int {
        val clamped = rng().coerceIn(0.0, 0.999999)
        return (Math.floor(clamped * 6).toInt() + 1).coerceIn(1, 6)
    }

    fun rollDice(rng: () -> Double = { Math.random() }): TaiXiuDice =
        TaiXiuDice(rollOne(rng), rollOne(rng), rollOne(rng))

    fun classify(sum: Int): TaiXiuSide =
        if (sum >= TAI_MIN_SUM) TaiXiuSide.TAI else TaiXiuSide.XIU

    /**
     * Accepts a dice payload (from the shared server or from storage) only when it holds
     * exactly three real faces. Returns null for anything else so callers can fall back
     * instead of drawing impossible dice (0 or 7) or adding up the wrong total.
     */
    fun sanitizeDice(raw: List<Int>?): TaiXiuDice? {
        if (raw == null || raw.size != 3) return null
        if (raw.any { it !in DIE_MIN..DIE_MAX }) return null
        return TaiXiuDice(raw[0], raw[1], raw[2])
    }

    private fun roundOf(side: TaiXiuSide, bet: Int, dice: TaiXiuDice): TaiXiuRound {
        val sum = dice.sum
        val result = classify(sum)
        val won = result == side
        val payout = if (won) bet * 2 else 0
        return TaiXiuRound(
            stake = bet,
            dice = dice,
            sum = sum,
            result = result,
            side = side,
            won = won,
            payout = payout,
            net = payout - bet,
        )
    }

    /**
     * Escrow step: takes [bet] out of the wallet the moment the bet is placed, exactly like
     * laying chips on the table. Returns null when the stake is invalid or unaffordable.
     */
    fun placeBet(coins: Int, bet: Int): Int? {
        if (bet < MIN_BET) return null
        if (bet > coins) return null
        return coins - bet
    }

    /**
     * Settlement step for a stake that is already in escrow ([escrow] is the wallet right
     * after the bet was taken). A winning round credits the payout (2x the stake) back on
     * top of the escrow balance; a losing round credits nothing, the stake is gone.
     */
    fun settleFromEscrow(escrow: Int, side: TaiXiuSide, bet: Int, dice: TaiXiuDice): TaiXiuOutcome {
        if (bet < MIN_BET) return TaiXiuOutcome.Rejected("invalid")
        if (!dice.isValid) return TaiXiuOutcome.Rejected("invalid_dice")
        val round = roundOf(side, bet, dice)
        return TaiXiuOutcome.Settled(
            coinsAfter = escrow.coerceAtLeast(0) + round.payout,
            round = round,
        )
    }

    /** Bet and settle in one step, for callers whose wallet still holds the stake. */
    fun settle(coins: Int, side: TaiXiuSide, bet: Int, dice: TaiXiuDice): TaiXiuOutcome {
        if (bet < MIN_BET) return TaiXiuOutcome.Rejected("invalid")
        if (!dice.isValid) return TaiXiuOutcome.Rejected("invalid_dice")
        if (bet > coins) return TaiXiuOutcome.Rejected("insufficient")
        return settleFromEscrow(coins - bet, side, bet, dice)
    }

    /**
     * Settles a round whose faces were rolled by the shared server ([coinsAfter] is the
     * balance the server reports). The three faces are the only source of truth: the sum,
     * the side (Tài/Xỉu) and the win are recomputed from them, so the dice revealed under
     * the bowl can never disagree with the headline result or with the coin change.
     */
    fun settleServerRound(
        coinsAfter: Int,
        side: TaiXiuSide,
        bet: Int,
        dice: TaiXiuDice,
    ): TaiXiuOutcome {
        if (bet < MIN_BET) return TaiXiuOutcome.Rejected("invalid")
        if (!dice.isValid) return TaiXiuOutcome.Rejected("invalid_dice")
        return TaiXiuOutcome.Settled(
            coinsAfter = coinsAfter.coerceAtLeast(0),
            round = roundOf(side, bet, dice),
        )
    }

    // ---------------------------------------------------------------- round numbering

    /** Sequence of the round currently on screen (1 for the very first round). */
    fun peekRoundSequence(context: Context): Int =
        historyPrefs(context).getInt(KEY_ROUND_SEQ, 0).coerceAtLeast(0)

    /** Claims the next round number; one call per round, so ids never skip or repeat. */
    fun nextRoundSequence(context: Context): Int {
        val prefs = historyPrefs(context)
        val next = prefs.getInt(KEY_ROUND_SEQ, 0) + 1
        prefs.edit().putInt(KEY_ROUND_SEQ, next).apply()
        return next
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
            // The bead road paints its colour from the stored side, so a row whose side
            // disagrees with its own sum (legacy or hand-edited storage) is dropped
            // instead of drawing a "Xỉu 11" bead.
            if (side != classify(sum)) return@mapNotNull null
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
