package com.focusgate.app.ui.rank

import androidx.compose.ui.graphics.Color

/**
 * Display labels and colours for the LIFE RANK summary (Phase 8).
 *
 * Labels mirror `apps/web/lib/domain/rank-config.ts`; colours mirror the tier
 * chips on the web dashboard. No thresholds or XP rules live here: the server
 * sends the tier and the percentages, the client only names and tints them.
 */
object RankLabels {

    fun tier(tier: String, isVi: Boolean): String = when (tier) {
        "iron" -> if (isVi) "Sắt" else "Iron"
        "bronze" -> if (isVi) "Đồng" else "Bronze"
        "silver" -> if (isVi) "Bạc" else "Silver"
        "gold" -> if (isVi) "Vàng" else "Gold"
        "platinum" -> if (isVi) "Bạch kim" else "Platinum"
        "emerald" -> if (isVi) "Lục bảo" else "Emerald"
        "diamond" -> if (isVi) "Kim cương" else "Diamond"
        "master" -> if (isVi) "Cao thủ" else "Master"
        "grandmaster" -> if (isVi) "Đại cao thủ" else "Grandmaster"
        "challenger" -> if (isVi) "Thách đấu" else "Challenger"
        else -> tier
    }

    /**
     * LoL-style IV -> III -> II -> I division suffix for Iron through Diamond,
     * derived from the server-supplied [percentToNextTier] (0..100).
     */
    fun divisionRoman(tier: String, percentToNextTier: Int): String? = when (tier) {
        "iron", "bronze", "silver", "gold", "platinum", "emerald", "diamond" -> when {
            percentToNextTier >= 75 -> "I"
            percentToNextTier >= 50 -> "II"
            percentToNextTier >= 25 -> "III"
            else -> "IV"
        }
        else -> null
    }

    fun tierWithDivision(tier: String, percentToNextTier: Int, isVi: Boolean): String {
        val base = tier(tier, isVi)
        val roman = divisionRoman(tier, percentToNextTier)
        return if (roman != null) "$base $roman" else base
    }

    fun domain(domain: String, isVi: Boolean): String = when (domain) {
        "knowledge" -> if (isVi) "Kiến thức" else "Knowledge"
        "english" -> if (isVi) "Tiếng Anh" else "English"
        "career" -> if (isVi) "Sự nghiệp" else "Career"
        "health" -> if (isVi) "Sức khỏe" else "Health"
        "personal" -> if (isVi) "Cá nhân" else "Personal"
        else -> domain
    }

    fun tierColor(tier: String): Color = when (tier) {
        "iron" -> Color(0xFF6B7280)
        "bronze" -> Color(0xFFB45309)
        "silver" -> Color(0xFF94A3B8)
        "gold" -> Color(0xFFD4A017)
        "platinum" -> Color(0xFF14B8A6)
        "emerald" -> Color(0xFF10B981)
        "diamond" -> Color(0xFF38BDF8)
        "master" -> Color(0xFFA78BFA)
        "grandmaster" -> Color(0xFFE11D48)
        "challenger" -> Color(0xFFF59E0B)
        else -> Color(0xFF6B7280)
    }

    /** Colour for a cosmetic icon supplied by the server (`#rrggbb`). */
    fun parseColor(raw: String?): Color? {
        if (raw == null || !raw.startsWith("#") || raw.length != 7) return null
        val value = raw.drop(1).toLongOrNull(16) ?: return null
        return Color(0xFF000000 or value)
    }
}
