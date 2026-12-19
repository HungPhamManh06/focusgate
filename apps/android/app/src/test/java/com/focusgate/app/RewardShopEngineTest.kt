package com.focusgate.app

import com.focusgate.app.util.RewardClaim
import com.focusgate.app.util.RewardClaimStatus
import com.focusgate.app.util.RewardShopEngine
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RewardShopEngineTest {

    @Test
    fun pricesRealLifeItemsInCoins() {
        // Gói snack 5.000đ = 5.000 xu ở tỷ lệ mặc định 1 xu = 1đ.
        assertEquals(5000, RewardShopEngine.coinsForPrice(5000))
        assertEquals(2500, RewardShopEngine.coinsForPrice(5000, 2))
        // 5.001đ ở tỷ lệ 2 vẫn phải làm tròn lên, không bao giờ rẻ hơn thực tế.
        assertEquals(2501, RewardShopEngine.coinsForPrice(5001, 2))
        assertEquals(1, RewardShopEngine.coinsForPrice(1, 20))
        assertEquals(0, RewardShopEngine.coinsForPrice(0))
        // Tỷ lệ rác bị kẹp về 1…20 thay vì chia cho 0.
        assertEquals(5000, RewardShopEngine.coinsForPrice(5000, 0))
        assertEquals(250, RewardShopEngine.coinsForPrice(5000, 999))
        assertEquals(1, RewardShopEngine.clampCoinsPerVnd(-3))
        assertEquals(20, RewardShopEngine.clampCoinsPerVnd(999))
    }

    @Test
    fun tellsThePlayerHowShortTheyAre() {
        val ok = RewardShopEngine.affordability(5000, 5000)
        assertTrue(ok.affordable)
        assertEquals(0, ok.shortfall)

        val short = RewardShopEngine.affordability(1200, 5000)
        assertFalse(short.affordable)
        assertEquals(3800, short.shortfall)
        // 3.800 xu ≈ 1.900 phút focus (2 xu / phút).
        assertEquals(1900, RewardShopEngine.focusMinutesFor(short.shortfall))
        assertEquals(0, RewardShopEngine.focusMinutesFor(0))
        assertEquals(1, RewardShopEngine.focusMinutesFor(1))
    }

    @Test
    fun onlyOpenReceiptsCanBeClosedAndTheirCoinsAreLocked() {
        val open = claim("a", 5000, RewardClaimStatus.OPEN)
        val second = claim("b", 1000, RewardClaimStatus.OPEN)
        val bought = claim("c", 9000, RewardClaimStatus.BOUGHT)
        val cancelled = claim("d", 700, RewardClaimStatus.CANCELLED)

        assertTrue(RewardShopEngine.canMarkBought(open.status))
        assertTrue(RewardShopEngine.canCancel(open.status))
        assertFalse(RewardShopEngine.canCancel(bought.status))
        assertFalse(RewardShopEngine.canMarkBought(cancelled.status))

        assertEquals(6000, RewardShopEngine.coinsLockedInClaims(listOf(open, second, bought, cancelled)))
        assertEquals(0, RewardShopEngine.coinsLockedInClaims(emptyList()))
    }

    @Test
    fun formatsCoinsAndValidatesInputLikeTheServer() {
        assertEquals("5.000", RewardShopEngine.formatCoins(5000))
        assertEquals("1.234.567", RewardShopEngine.formatCoins(1234567))
        assertEquals("0", RewardShopEngine.formatCoins(0))
        assertEquals("5.000đ", RewardShopEngine.formatVnd(5000))

        assertTrue(RewardShopEngine.isValidPrice(5000))
        assertTrue(RewardShopEngine.isValidPrice(RewardShopEngine.MAX_ITEM_PRICE_VND))
        assertFalse(RewardShopEngine.isValidPrice(0))
        assertFalse(RewardShopEngine.isValidPrice(-1))
        assertFalse(RewardShopEngine.isValidPrice(RewardShopEngine.MAX_ITEM_PRICE_VND + 1))
        assertTrue(RewardShopEngine.isValidTitle("  Snack  "))
        assertFalse(RewardShopEngine.isValidTitle("   "))
    }

    @Test
    fun mapsServerStatusesAndShipsSnackPresets() {
        assertEquals(RewardClaimStatus.OPEN, RewardClaimStatus.fromApi("open"))
        assertEquals(RewardClaimStatus.BOUGHT, RewardClaimStatus.fromApi("bought"))
        assertEquals(RewardClaimStatus.CANCELLED, RewardClaimStatus.fromApi("cancelled"))
        assertEquals(RewardClaimStatus.OPEN, RewardClaimStatus.fromApi(null))

        val snack = RewardShopEngine.PRESETS.first { it.category == "snack" }
        assertEquals(5000, snack.priceVnd)
        assertTrue(RewardShopEngine.PRESETS.all { RewardShopEngine.isValidPrice(it.priceVnd) })
        assertTrue(RewardShopEngine.PRESETS.all { RewardShopEngine.isValidTitle(it.title) })
    }

    private fun claim(id: String, coins: Int, status: RewardClaimStatus) = RewardClaim(
        id = id,
        title = "Snack",
        emoji = "🍿",
        category = "snack",
        priceVnd = coins,
        coinsCharged = coins,
        status = status,
        createdAtMs = 0L,
    )
}
