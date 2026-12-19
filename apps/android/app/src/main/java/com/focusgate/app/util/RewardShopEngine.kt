package com.focusgate.app.util

/**
 * Real-Life Reward Shop rules (đổi xu lấy món ngoài đời), pure Kotlin.
 *
 * A snack that costs 5.000đ needs 5.000 coins at the default 1 xu = 1đ, and the
 * coins must have been earned by focus sessions. The server (migration 0037)
 * owns the wallet and the receipts; everything here is the arithmetic the UI
 * needs before and after a round trip, so it can be unit tested on the JVM.
 */
enum class RewardClaimStatus {
    OPEN,
    BOUGHT,
    CANCELLED;

    companion object {
        fun fromApi(value: String?): RewardClaimStatus = when (value) {
            "bought" -> BOUGHT
            "cancelled" -> CANCELLED
            else -> OPEN
        }
    }
}

data class RewardShopItem(
    val id: String,
    val title: String,
    val emoji: String,
    val category: String,
    val priceVnd: Int,
    val coins: Int,
)

data class RewardClaim(
    val id: String,
    val title: String,
    val emoji: String,
    val category: String,
    val priceVnd: Int,
    val coinsCharged: Int,
    val status: RewardClaimStatus,
    val createdAtMs: Long,
)

data class RewardShopSnapshot(
    val coinsPerVnd: Int,
    val balance: Int,
    val items: List<RewardShopItem>,
    val openClaims: List<RewardClaim>,
    val recentClaims: List<RewardClaim>,
    val coinsThisMonth: Int,
    val boughtCount: Int,
    val cancelledCount: Int,
)

data class RewardAffordability(
    val affordable: Boolean,
    val shortfall: Int,
)

data class RewardPreset(
    val title: String,
    val emoji: String,
    val category: String,
    val priceVnd: Int,
)

object RewardShopEngine {
    const val MIN_COINS_PER_VND = 1
    const val MAX_COINS_PER_VND = 20
    const val MAX_ITEM_PRICE_VND = 20_000_000
    const val COINS_PER_FOCUS_MINUTE = 2

    /** Same presets as the web shop, offered when the catalog is empty. */
    val PRESETS: List<RewardPreset> = listOf(
        RewardPreset("Gói snack", "🍿", "snack", 5_000),
        RewardPreset("Trà sữa", "🧋", "drink", 35_000),
        RewardPreset("Cà phê ngoài quán", "☕", "drink", 30_000),
        RewardPreset("Vé xem phim", "🎬", "fun", 90_000),
        RewardPreset("Một món đồ nhỏ", "🛍️", "item", 150_000),
    )

    fun clampCoinsPerVnd(value: Int): Int = value.coerceIn(MIN_COINS_PER_VND, MAX_COINS_PER_VND)

    /** Price in coins, rounded up so nothing costs 0 and every item costs ≥ 1. */
    fun coinsForPrice(priceVnd: Int, coinsPerVnd: Int = MIN_COINS_PER_VND): Int {
        val price = priceVnd.coerceAtLeast(0)
        if (price == 0) return 0
        val ratio = clampCoinsPerVnd(coinsPerVnd)
        return ((price + ratio - 1) / ratio).coerceAtLeast(1)
    }

    fun affordability(balance: Int, coins: Int): RewardAffordability {
        val safeBalance = balance.coerceAtLeast(0)
        val cost = coins.coerceAtLeast(0)
        return RewardAffordability(
            affordable = safeBalance >= cost,
            shortfall = (cost - safeBalance).coerceAtLeast(0),
        )
    }

    /** Focus minutes still needed to afford [coins] (2 coins per verified minute). */
    fun focusMinutesFor(coins: Int): Int {
        val cost = coins.coerceAtLeast(0)
        return (cost + COINS_PER_FOCUS_MINUTE - 1) / COINS_PER_FOCUS_MINUTE
    }

    fun coinsLockedInClaims(claims: List<RewardClaim>): Int =
        claims.filter { it.status == RewardClaimStatus.OPEN }.sumOf { it.coinsCharged }

    fun canMarkBought(status: RewardClaimStatus): Boolean = status == RewardClaimStatus.OPEN

    fun canCancel(status: RewardClaimStatus): Boolean = status == RewardClaimStatus.OPEN

    fun isValidPrice(priceVnd: Int): Boolean = priceVnd in 1..MAX_ITEM_PRICE_VND

    fun isValidTitle(title: String): Boolean = title.trim().length in 1..80

    /** 5000 -> "5.000" (same grouping the web shop shows). */
    fun formatCoins(value: Int): String {
        val digits = value.coerceAtLeast(0).toString()
        val builder = StringBuilder()
        for ((index, char) in digits.withIndex()) {
            if (index > 0 && (digits.length - index) % 3 == 0) builder.append('.')
            builder.append(char)
        }
        return builder.toString()
    }

    fun formatVnd(value: Int): String = "${formatCoins(value)}đ"

    fun statusLabel(status: RewardClaimStatus, isVi: Boolean): String = when (status) {
        RewardClaimStatus.OPEN -> if (isVi) "Chờ mua" else "To buy"
        RewardClaimStatus.BOUGHT -> if (isVi) "Đã mua" else "Bought"
        RewardClaimStatus.CANCELLED -> if (isVi) "Đã huỷ" else "Cancelled"
    }
}
