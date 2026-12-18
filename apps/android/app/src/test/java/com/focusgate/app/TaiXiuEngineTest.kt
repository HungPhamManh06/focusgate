package com.focusgate.app

import com.focusgate.app.util.TaiXiuDice
import com.focusgate.app.util.TaiXiuEngine
import com.focusgate.app.util.TaiXiuHistoryEntry
import com.focusgate.app.util.TaiXiuOutcome
import com.focusgate.app.util.TaiXiuSide
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class TaiXiuEngineTest {

    private fun seq(vararg values: Double): () -> Double {
        var index = 0
        return { values[index++] }
    }

    @Test
    fun classifiesSumsBetweenXiuAndTai() {
        for (sum in 3..10) assertEquals(TaiXiuSide.XIU, TaiXiuEngine.classify(sum))
        for (sum in 11..18) assertEquals(TaiXiuSide.TAI, TaiXiuEngine.classify(sum))
        assertEquals(TaiXiuSide.XIU, TaiXiuEngine.classify(10))
        assertEquals(TaiXiuSide.TAI, TaiXiuEngine.classify(11))
    }

    @Test
    fun rollsDiceInsideOneToSixWithRngEdges() {
        assertEquals(TaiXiuDice(1, 1, 1), TaiXiuEngine.rollDice { 0.0 })
        assertEquals(TaiXiuDice(6, 6, 6), TaiXiuEngine.rollDice { 0.999999 })
        val dice = TaiXiuEngine.rollDice(seq((2 - 1) / 6.0 + 0.01, (4 - 1) / 6.0 + 0.01, (6 - 1) / 6.0 + 0.01))
        assertEquals(TaiXiuDice(2, 4, 6), dice)
        assertEquals(12, dice.sum)
    }

    @Test
    fun settlesAServerRoundFromTheFacesItReturns() {
        // 6 + 1 + 4 = 11 -> Tai. A round settled with these faces can never be shown as
        // "Xiu 10", which is what the bowl used to reveal while paying out a loss.
        val win = TaiXiuEngine.settleServerRound(140, TaiXiuSide.TAI, 10, TaiXiuDice(6, 1, 4))
        assertTrue(win is TaiXiuOutcome.Settled)
        win as TaiXiuOutcome.Settled
        assertEquals(11, win.round.sum)
        assertEquals(TaiXiuSide.TAI, win.round.result)
        assertTrue(win.round.won)
        assertEquals(20, win.round.payout)
        assertEquals(10, win.round.net)
        assertEquals(140, win.coinsAfter)

        val loss = TaiXiuEngine.settleServerRound(140, TaiXiuSide.TAI, 10, TaiXiuDice(3, 4, 3))
        assertTrue(loss is TaiXiuOutcome.Settled)
        loss as TaiXiuOutcome.Settled
        assertEquals(10, loss.round.sum)
        assertEquals(TaiXiuSide.XIU, loss.round.result)
        assertFalse(loss.round.won)
        assertEquals(0, loss.round.payout)
        assertEquals(-10, loss.round.net)
        // The wallet always keeps the balance the server reported.
        assertEquals(140, loss.coinsAfter)
    }

    @Test
    fun escrowTakesTheStakeThenCreditsTwiceOnAWin() {
        // 140 -> dat cuoc 10 -> vi 130 -> 6+1+4 = 11 = Tai, doan Tai -> cong lai 20 -> 150.
        val afterBet = TaiXiuEngine.placeBet(140, 10)
        assertEquals(130, afterBet)
        assertEquals(null, TaiXiuEngine.placeBet(10, 25))
        assertEquals(null, TaiXiuEngine.placeBet(10, 0))

        val win = TaiXiuEngine.settleFromEscrow(130, TaiXiuSide.TAI, 10, TaiXiuDice(6, 1, 4))
        assertTrue(win is TaiXiuOutcome.Settled)
        win as TaiXiuOutcome.Settled
        assertEquals(11, win.round.sum)
        assertTrue(win.round.won)
        assertEquals(20, win.round.payout)
        assertEquals(150, win.coinsAfter)
        assertEquals(10, win.round.net)

        val loss = TaiXiuEngine.settleFromEscrow(130, TaiXiuSide.TAI, 10, TaiXiuDice(3, 4, 3))
        assertTrue(loss is TaiXiuOutcome.Settled)
        loss as TaiXiuOutcome.Settled
        assertEquals(10, loss.round.sum)
        assertFalse(loss.round.won)
        assertEquals(0, loss.round.payout)
        assertEquals(130, loss.coinsAfter)
    }

    @Test
    fun refusesImpossibleDice() {
        assertEquals(
            TaiXiuOutcome.Rejected("invalid_dice"),
            TaiXiuEngine.settle(100, TaiXiuSide.TAI, 10, TaiXiuDice(0, 5, 5)),
        )
        assertEquals(
            TaiXiuOutcome.Rejected("invalid_dice"),
            TaiXiuEngine.settle(100, TaiXiuSide.TAI, 10, TaiXiuDice(7, 1, 1)),
        )
        assertEquals(
            TaiXiuOutcome.Rejected("invalid_dice"),
            TaiXiuEngine.settleServerRound(100, TaiXiuSide.TAI, 10, TaiXiuDice(6, 1, 7)),
        )

        assertEquals(TaiXiuDice(6, 1, 4), TaiXiuEngine.sanitizeDice(listOf(6, 1, 4)))
        assertNull(TaiXiuEngine.sanitizeDice(listOf(1, 2)))
        assertNull(TaiXiuEngine.sanitizeDice(listOf(6, 0, 4)))
        assertNull(TaiXiuEngine.sanitizeDice(listOf(6, 1, 7)))
        assertNull(TaiXiuEngine.sanitizeDice(null))

        assertTrue(TaiXiuDice(6, 1, 4).isValid)
        assertFalse(TaiXiuDice(6, 1, 0).isValid)
    }

    @Test
    fun paysDoubleOnWinAndTakesStakeOnLoss() {
        val win = TaiXiuEngine.settle(100, TaiXiuSide.XIU, 25, TaiXiuDice(3, 3, 3))
        assertTrue(win is TaiXiuOutcome.Settled)
        win as TaiXiuOutcome.Settled
        assertEquals(125, win.coinsAfter)
        assertEquals(9, win.round.sum)
        assertEquals(TaiXiuSide.XIU, win.round.result)
        assertTrue(win.round.won)
        assertEquals(50, win.round.payout)
        assertEquals(25, win.round.net)

        val lose = TaiXiuEngine.settle(100, TaiXiuSide.XIU, 25, TaiXiuDice(6, 6, 6))
        lose as TaiXiuOutcome.Settled
        assertEquals(75, lose.coinsAfter)
        assertEquals(18, lose.round.sum)
        assertFalse(lose.round.won)
        assertEquals(0, lose.round.payout)
        assertEquals(-25, lose.round.net)
    }

    @Test
    fun rejectsInvalidAndUnaffordableBets() {
        assertEquals(
            TaiXiuOutcome.Rejected("invalid"),
            TaiXiuEngine.settle(10, TaiXiuSide.TAI, 0, TaiXiuDice(6, 6, 6)),
        )
        assertEquals(
            TaiXiuOutcome.Rejected("invalid"),
            TaiXiuEngine.settle(10, TaiXiuSide.TAI, -5, TaiXiuDice(6, 6, 6)),
        )
        assertEquals(
            TaiXiuOutcome.Rejected("insufficient"),
            TaiXiuEngine.settle(10, TaiXiuSide.TAI, 11, TaiXiuDice(6, 6, 6)),
        )
    }

    @Test
    fun acceptsAllInAndSmallestStake() {
        val allIn = TaiXiuEngine.settle(25, TaiXiuSide.TAI, 25, TaiXiuDice(6, 6, 6)) as TaiXiuOutcome.Settled
        assertEquals(50, allIn.coinsAfter)
        val penny = TaiXiuEngine.settle(25, TaiXiuSide.XIU, 1, TaiXiuDice(1, 1, 1)) as TaiXiuOutcome.Settled
        assertEquals(26, penny.coinsAfter)
    }

    @Test
    fun historyRoundTripsAndCapsAtLimit() {
        var list = emptyList<TaiXiuHistoryEntry>()
        for (i in 0 until TaiXiuEngine.HISTORY_LIMIT + 4) {
            list = TaiXiuEngine.prependHistory(
                list,
                TaiXiuHistoryEntry(
                    id = "h-$i",
                    sum = if (i % 2 == 1) 12 else 8,
                    result = if (i % 2 == 1) TaiXiuSide.TAI else TaiXiuSide.XIU,
                    atMs = i.toLong(),
                ),
            )
        }
        assertEquals(TaiXiuEngine.HISTORY_LIMIT, list.size)
        assertEquals("h-${TaiXiuEngine.HISTORY_LIMIT + 3}", list.first().id)
        val raw = TaiXiuEngine.serializeHistory(list)
        val parsed = TaiXiuEngine.parseHistory(raw)
        assertEquals(TaiXiuEngine.HISTORY_LIMIT, parsed.size)
        assertEquals(list.first(), parsed.first())
        assertEquals(list.last(), parsed.last())
        assertTrue(TaiXiuEngine.parseHistory("bad|line").isEmpty())
        // 11 is Tài and 10 is Xỉu: a row whose side disagrees with its sum is dropped.
        assertTrue(TaiXiuEngine.parseHistory("ok-11|11|t|1").isNotEmpty())
        assertTrue(TaiXiuEngine.parseHistory("bad-11|11|x|1").isEmpty())
        assertTrue(TaiXiuEngine.parseHistory("bad-10|10|t|1").isEmpty())
    }
}
