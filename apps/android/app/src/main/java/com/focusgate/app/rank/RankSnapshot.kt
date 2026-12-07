package com.focusgate.app.rank

import com.focusgate.app.policy.RemotePolicySync
import java.time.Instant
import java.time.OffsetDateTime
import java.time.YearMonth

/**
 * LIFE RANK summary as Android reads it (Phase 8).
 *
 * This is a *read-only* mirror of `packages/shared-contracts/src/rank-client.ts`.
 * The phone never derives a tier, an XP amount, a quest reward or an unlocked
 * cosmetic: every value below is copied from `GET /api/agent/rank`, and a payload
 * that does not satisfy the contract is rejected instead of rendered.
 *
 * Parsing is pure Kotlin (the same `MiniJsonParser` the policy sync uses) so JVM
 * unit tests exercise it without Android stubs.
 */
data class RankTierInfo(
    val tier: String,
    val tierIndex: Int,
    val nextTier: String?,
    val xpToNextTier: Int?,
    val percentToNextTier: Int,
    val isMaxTier: Boolean,
)

data class RankSeasonInfo(
    val id: String,
    val label: String,
    val totalDays: Int,
    val remainingDays: Int,
    val timezone: String,
    val isActive: Boolean,
)

data class RankDomainInfo(
    val domain: String,
    val xp: Int,
    val tier: String,
    val nextTier: String?,
    val xpToNextTier: Int?,
    val percentToNextTier: Int,
)

data class RankQuestInfo(
    val id: String,
    val title: String,
    val titleVi: String?,
    val period: String,
    val status: String,
    val progress: Int,
    val target: Int,
    val xpGranted: Int,
)

data class RankChallengesInfo(
    val dailyTotal: Int,
    val dailyCompleted: Int,
    val weeklyTotal: Int,
    val weeklyCompleted: Int,
    val dailyXp: Int,
    val dailyCap: Int,
    val active: List<RankQuestInfo>,
)

data class RankBossInfo(
    val title: String,
    val titleVi: String?,
    val domain: String,
    val progress: Int,
    val target: Int,
    val percent: Int,
    val status: String,
    val xpGranted: Int,
)

data class RankIdentityItemInfo(
    val title: String,
    val titleVi: String?,
    val icon: String,
    val color: String,
)

data class RankActivityInfo(
    val achievementTitle: String,
    val achievementTitleVi: String?,
    val cosmeticTitle: String?,
    val cosmeticIcon: String?,
    val unlockedAt: String,
    val xpGranted: Int,
)

data class RankSnapshot(
    val contractVersion: Int,
    val seasonXp: Int,
    val lifetimeXp: Int,
    val tier: RankTierInfo,
    val season: RankSeasonInfo?,
    val domains: List<RankDomainInfo>,
    val challenges: RankChallengesInfo,
    val boss: RankBossInfo?,
    val badge: RankIdentityItemInfo?,
    val title: RankIdentityItemInfo?,
    val recentAchievements: List<RankActivityInfo>,
    val updatedAt: String,
)

class RankContractException(message: String) : Exception(message)

object RankSnapshotParser {

    const val CONTRACT_VERSION = 1
    const val MAX_ACTIVE_QUESTS = 6
    const val MAX_RECENT_ACHIEVEMENTS = 5

    val TIERS = listOf(
        "iron", "bronze", "silver", "gold", "platinum",
        "emerald", "diamond", "master", "grandmaster", "challenger",
    )
    val DOMAINS = listOf("knowledge", "english", "career", "health", "personal")
    val PERIODS = setOf("daily", "weekly")
    val QUEST_STATUSES = setOf("active", "completed", "expired")
    val BOSS_STATUSES = setOf("active", "defeated", "expired")

    fun parse(rawJson: String): RankSnapshot {
        val root = try {
            RemotePolicySync.parseJsonObject(rawJson)
        } catch (error: Exception) {
            throw RankContractException("summary is not valid JSON")
        }

        val version = root.intOrNull("contractVersion")
            ?: throw RankContractException("summary.contractVersion is missing")
        if (version != CONTRACT_VERSION) {
            throw RankContractException("summary.contractVersion $version is not supported")
        }

        val seasonXp = root.nonNegativeInt("seasonXp", "summary")
        val lifetimeXp = root.nonNegativeInt("lifetimeXp", "summary")
        if (lifetimeXp < seasonXp) {
            throw RankContractException("summary.lifetimeXp cannot be lower than seasonXp")
        }

        val tierObject = root.obj("tier", "summary")
        val tierName = tierObject.string("tier", "summary.tier")
        val expectedTierIdx = TIERS.indexOf(tierName)
        if (expectedTierIdx < 0) throw RankContractException("summary.tier.tier is unknown")
        val tierIndex = tierObject.nonNegativeInt("tierIndex", "summary.tier")
        if (tierIndex != expectedTierIdx) {
            throw RankContractException("summary.tier.tierIndex $tierIndex does not match $tierName")
        }
        val isMaxTier = tierObject.bool("isMaxTier", "summary.tier")
        if (isMaxTier != (expectedTierIdx == TIERS.lastIndex)) {
            throw RankContractException("summary.tier.isMaxTier does not match $tierName")
        }
        val nextTier = tierObject.stringOrNull("nextTier", "summary.tier")?.also {
            if (it !in TIERS) throw RankContractException("summary.tier.nextTier is unknown")
        }
        val xpToNextTier = tierObject.nonNegativeIntOrNull("xpToNextTier", "summary.tier")
        if (isMaxTier && (nextTier != null || xpToNextTier != null)) {
            throw RankContractException("summary.tier: the top tier cannot have a next tier")
        }
        if (!isMaxTier) {
            val expectedNext = TIERS[expectedTierIdx + 1]
            if (nextTier != expectedNext || xpToNextTier == null) {
                throw RankContractException("summary.tier: non-final tier needs sequential nextTier")
            }
        }

        val season = root["season"].let { value ->
            if (value == null) return@let null
            if (value !is Map<*, *>) throw RankContractException("summary.season is not an object")
            val map = value.entries.associate { it.key.toString() to it.value }
            val startsAt = map.timestamp("startsAt", "summary.season")
            val endsAt = map.timestamp("endsAt", "summary.season")
            if (!endsAt.isAfter(startsAt)) {
                throw RankContractException("summary.season.endsAt must be after startsAt")
            }
            RankSeasonInfo(
                id = map.string("id", "summary.season"),
                label = map.string("label", "summary.season"),
                totalDays = map.nonNegativeInt("totalDays", "summary.season"),
                remainingDays = map.nonNegativeInt("remainingDays", "summary.season"),
                timezone = map.string("timezone", "summary.season"),
                isActive = map.bool("isActive", "summary.season"),
            )
        }

        val domainsRaw = root.list("domains", "summary")
        val domains = domainsRaw.mapIndexed { index, entry ->
            val context = "summary.domains[$index]"
            val map = entry.asObjectOrThrow(context)
            val domain = map.string("domain", context)
            if (domain !in DOMAINS) throw RankContractException("$context.domain is unknown")
            val domainTier = map.string("tier", context)
            val domainTierIdx = TIERS.indexOf(domainTier)
            if (domainTierIdx < 0) throw RankContractException("$context.tier is unknown")
            val domainNextTier = map.stringOrNull("nextTier", context)?.also {
                if (it !in TIERS) throw RankContractException("$context.nextTier is unknown")
            }
            val domainXpToNext = map.nonNegativeIntOrNull("xpToNextTier", context)
            if (domainTierIdx == TIERS.lastIndex) {
                if (domainNextTier != null || domainXpToNext != null) {
                    throw RankContractException("$context: max tier cannot have a next tier")
                }
            } else if (domainNextTier != TIERS[domainTierIdx + 1] || domainXpToNext == null) {
                throw RankContractException("$context: non-max tier needs sequential nextTier")
            }
            RankDomainInfo(
                domain = domain,
                xp = map.nonNegativeInt("xp", context),
                tier = domainTier,
                nextTier = domainNextTier,
                xpToNextTier = domainXpToNext,
                percentToNextTier = map.percent("percentToNextTier", context),
            )
        }
        if (domains.size != DOMAINS.size) {
            throw RankContractException("summary.domains must contain all ${DOMAINS.size} domains")
        }
        if (domains.map { it.domain }.toSet().size != domains.size) {
            throw RankContractException("summary.domains contains a duplicate domain")
        }

        val challengesObject = root.obj("challenges", "summary")
        val dailyObject = challengesObject.obj("daily", "summary.challenges")
        val weeklyObject = challengesObject.obj("weekly", "summary.challenges")
        val dailyTotal = dailyObject.nonNegativeInt("total", "summary.challenges.daily")
        val dailyCompleted = dailyObject.nonNegativeInt("completed", "summary.challenges.daily")
        val weeklyTotal = weeklyObject.nonNegativeInt("total", "summary.challenges.weekly")
        val weeklyCompleted = weeklyObject.nonNegativeInt("completed", "summary.challenges.weekly")
        if (dailyCompleted > dailyTotal || weeklyCompleted > weeklyTotal) {
            throw RankContractException("summary.challenges: completed exceeds the total")
        }

        val activeRaw = challengesObject.list("active", "summary.challenges")
        if (activeRaw.size > MAX_ACTIVE_QUESTS) {
            throw RankContractException("summary.challenges.active exceeds $MAX_ACTIVE_QUESTS entries")
        }
        val active = activeRaw.mapIndexed { index, entry ->
            val context = "summary.challenges.active[$index]"
            val map = entry.asObjectOrThrow(context)
            val progress = map.nonNegativeInt("progress", context)
            val target = map.nonNegativeInt("target", context)
            if (target <= 0) throw RankContractException("$context.target must be positive")
            if (progress > target) throw RankContractException("$context.progress exceeds its target")
            val period = map.string("period", context)
            if (period !in PERIODS) throw RankContractException("$context.period is unknown")
            val status = map.string("status", context)
            if (status !in QUEST_STATUSES) throw RankContractException("$context.status is unknown")
            val domain = map.string("domain", context)
            if (domain !in DOMAINS) throw RankContractException("$context.domain is unknown")
            map.timestamp("expiresAt", context)
            map.nonNegativeInt("xpReward", context)
            RankQuestInfo(
                id = map.string("id", context),
                title = map.string("title", context),
                titleVi = map.stringOrNull("titleVi", context),
                period = period,
                status = status,
                progress = progress,
                target = target,
                xpGranted = map.nonNegativeInt("xpGranted", context),
            )
        }

        val boss = root["boss"].let { value ->
            if (value == null) return@let null
            val context = "summary.boss"
            val map = value.asObjectOrThrow(context)
            val progress = map.nonNegativeInt("progress", context)
            val target = map.nonNegativeInt("target", context)
            if (target <= 0) throw RankContractException("$context.target must be positive")
            if (progress > target) throw RankContractException("$context.progress exceeds its target")
            val status = map.string("status", context)
            if (status !in BOSS_STATUSES) throw RankContractException("$context.status is unknown")
            val domain = map.string("domain", context)
            if (domain !in DOMAINS) throw RankContractException("$context.domain is unknown")
            map.nonNegativeInt("xpReward", context)
            RankBossInfo(
                title = map.string("title", context),
                titleVi = map.stringOrNull("titleVi", context),
                domain = domain,
                progress = progress,
                target = target,
                percent = map.percent("percent", context),
                status = status,
                xpGranted = map.nonNegativeInt("xpGranted", context),
            )
        }

        val identity = root.obj("identity", "summary")
        val badge = identity.readIdentityItem("badge", "summary.identity")
        val title = identity.readIdentityItem("title", "summary.identity")

        val recentRaw = root.list("recentAchievements", "summary")
        if (recentRaw.size > MAX_RECENT_ACHIEVEMENTS) {
            throw RankContractException(
                "summary.recentAchievements exceeds $MAX_RECENT_ACHIEVEMENTS entries",
            )
        }
        val recent = recentRaw.mapIndexed { index, entry ->
            val context = "summary.recentAchievements[$index]"
            val map = entry.asObjectOrThrow(context)
            val unlockedAt = map.string("unlockedAt", context)
            parseIsoTimestamp(unlockedAt, "$context.unlockedAt")
            map.stringOrNull("cosmeticTitleVi", context)
            map.stringOrNull("cosmeticColor", context)
            RankActivityInfo(
                achievementTitle = map.string("achievementTitle", context),
                achievementTitleVi = map.stringOrNull("achievementTitleVi", context),
                cosmeticTitle = map.stringOrNull("cosmeticTitle", context),
                cosmeticIcon = map.stringOrNull("cosmeticIcon", context),
                unlockedAt = unlockedAt,
                xpGranted = map.nonNegativeInt("xpGranted", context),
            )
        }

        val updatedAt = root.string("updatedAt", "summary")
        parseIsoTimestamp(updatedAt, "summary.updatedAt")

        return RankSnapshot(
            contractVersion = version,
            seasonXp = seasonXp,
            lifetimeXp = lifetimeXp,
            tier = RankTierInfo(
                tier = tierName,
                tierIndex = tierIndex,
                nextTier = nextTier,
                xpToNextTier = xpToNextTier,
                percentToNextTier = tierObject.percent("percentToNextTier", "summary.tier"),
                isMaxTier = isMaxTier,
            ),
            season = season,
            domains = domains,
            challenges = RankChallengesInfo(
                dailyTotal = dailyTotal,
                dailyCompleted = dailyCompleted,
                weeklyTotal = weeklyTotal,
                weeklyCompleted = weeklyCompleted,
                dailyXp = challengesObject.nonNegativeInt("dailyXp", "summary.challenges"),
                dailyCap = challengesObject.nonNegativeInt("dailyCap", "summary.challenges"),
                active = active,
            ),
            boss = boss,
            badge = badge,
            title = title,
            recentAchievements = recent,
            updatedAt = updatedAt,
        )
    }

    private fun Map<String, Any?>.readIdentityItem(key: String, parent: String): RankIdentityItemInfo? {
        val value = this[key] ?: return null
        val context = "$parent.$key"
        val map = value.asObjectOrThrow(context)
        return RankIdentityItemInfo(
            title = map.string("title", context),
            titleVi = map.stringOrNull("titleVi", context),
            icon = map.string("icon", context),
            color = map.string("color", context),
        )
    }

    private val STRICT_ISO_TIMESTAMP_RE =
        Regex("""^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,7}))?(Z|([+-])(\d{2}):(\d{2}))$""")

    fun isValidIsoTimestamp(raw: String): Boolean {
        if (raw.isEmpty()) return false
        val match = STRICT_ISO_TIMESTAMP_RE.matchEntire(raw) ?: return false

        val year = match.groupValues[1].toIntOrNull() ?: return false
        val month = match.groupValues[2].toIntOrNull() ?: return false
        val day = match.groupValues[3].toIntOrNull() ?: return false
        val hour = match.groupValues[4].toIntOrNull() ?: return false
        val minute = match.groupValues[5].toIntOrNull() ?: return false
        val second = match.groupValues[6].toIntOrNull() ?: return false

        if (year < 1 || month !in 1..12) return false
        val maxDay = try {
            YearMonth.of(year, month).lengthOfMonth()
        } catch (_: Exception) {
            return false
        }
        if (day !in 1..maxDay) return false
        if (hour !in 0..23 || minute !in 0..59 || second !in 0..59) return false

        val tzSign = match.groupValues[9]
        if (tzSign.isNotEmpty()) {
            val tzHour = match.groupValues[10].toIntOrNull() ?: return false
            val tzMinute = match.groupValues[11].toIntOrNull() ?: return false
            if (tzMinute !in 0..59) return false
            if (tzHour * 60 + tzMinute > 14 * 60) return false
        }

        return try {
            OffsetDateTime.parse(raw)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun parseIsoTimestamp(raw: String, context: String): Instant {
        if (!isValidIsoTimestamp(raw)) {
            throw RankContractException("$context is not a valid ISO-8601 timestamp")
        }
        return try {
            OffsetDateTime.parse(raw).toInstant()
        } catch (_: Exception) {
            throw RankContractException("$context is not a valid ISO-8601 timestamp")
        }
    }

    private fun Map<String, Any?>.timestamp(key: String, context: String): Instant =
        parseIsoTimestamp(string(key, context), "$context.$key")

    private fun Any?.asObjectOrThrow(context: String): Map<String, Any?> {
        if (this !is Map<*, *>) throw RankContractException("$context is not an object")
        return entries.associate { it.key.toString() to it.value }
    }

    private fun Map<String, Any?>.string(key: String, context: String): String {
        val value = this[key]
        if (value !is String || value.isBlank()) {
            throw RankContractException("$context.$key is missing")
        }
        return value
    }

    private fun Map<String, Any?>.stringOrNull(key: String, context: String): String? {
        val value = this[key] ?: return null
        if (value !is String) throw RankContractException("$context.$key must be a string or null")
        return value.trim().takeIf { it.isNotEmpty() }
    }

    private fun Number.toExactInt(context: String): Int {
        return when (this) {
            is Int -> this
            is Long -> {
                if (this < Int.MIN_VALUE || this > Int.MAX_VALUE) {
                    throw RankContractException("$context is out of range")
                }
                this.toInt()
            }
            is Double -> {
                if (!this.isFinite() || this % 1.0 != 0.0 || this < Int.MIN_VALUE || this > Int.MAX_VALUE) {
                    throw RankContractException("$context must be an integer")
                }
                this.toInt()
            }
            else -> throw RankContractException("$context must be an integer")
        }
    }

    private fun Map<String, Any?>.intOrNull(key: String): Int? =
        (this[key] as? Number)?.toExactInt(key)

    private fun Map<String, Any?>.nonNegativeIntOrNull(key: String, context: String): Int? {
        val value = this[key] ?: return null
        if (value !is Number) throw RankContractException("$context.$key must be an integer or null")
        val parsed = value.toExactInt("$context.$key")
        if (parsed < 0) throw RankContractException("$context.$key cannot be negative")
        return parsed
    }

    private fun Map<String, Any?>.nonNegativeInt(key: String, context: String): Int {
        val value = this[key]
        if (value !is Number) throw RankContractException("$context.$key is missing")
        val parsed = value.toExactInt("$context.$key")
        if (parsed < 0) throw RankContractException("$context.$key cannot be negative")
        return parsed
    }

    private fun Map<String, Any?>.percent(key: String, context: String): Int {
        val value = nonNegativeInt(key, context)
        if (value > 100) throw RankContractException("$context.$key must be a percentage")
        return value
    }

    private fun Map<String, Any?>.bool(key: String, context: String): Boolean {
        val value = this[key]
        if (value !is Boolean) throw RankContractException("$context.$key is missing")
        return value
    }

    private fun Map<String, Any?>.obj(key: String, context: String): Map<String, Any?> =
        this[key].asObjectOrThrow("$context.$key")

    private fun Map<String, Any?>.list(key: String, context: String): List<Any?> {
        val value = this[key]
        if (value !is List<*>) throw RankContractException("$context.$key is not an array")
        @Suppress("UNCHECKED_CAST")
        return value as List<Any?>
    }
}
