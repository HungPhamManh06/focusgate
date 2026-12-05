package com.focusgate.app.rank

import com.focusgate.app.policy.RemotePolicySync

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

    val TIERS = setOf(
        "iron", "bronze", "silver", "gold", "platinum", "diamond", "master", "grandmaster",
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
        if (tierName !in TIERS) throw RankContractException("summary.tier.tier is unknown")
        val isMaxTier = tierObject.bool("isMaxTier", "summary.tier")
        val nextTier = tierObject.stringOrNull("nextTier")?.also {
            if (it !in TIERS) throw RankContractException("summary.tier.nextTier is unknown")
        }
        val xpToNextTier = tierObject.intOrNull("xpToNextTier")
        if (isMaxTier && (nextTier != null || xpToNextTier != null)) {
            throw RankContractException("summary.tier: the top tier cannot have a next tier")
        }
        if (!isMaxTier && (nextTier == null || xpToNextTier == null)) {
            throw RankContractException("summary.tier: a non-final tier needs its next tier")
        }

        val season = root["season"].let { value ->
            if (value == null) return@let null
            if (value !is Map<*, *>) throw RankContractException("summary.season is not an object")
            val map = value.entries.associate { it.key.toString() to it.value }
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
            if (domainTier !in TIERS) throw RankContractException("$context.tier is unknown")
            val domainNextTier = map.stringOrNull("nextTier")?.also {
                if (it !in TIERS) throw RankContractException("$context.nextTier is unknown")
            }
            RankDomainInfo(
                domain = domain,
                xp = map.nonNegativeInt("xp", context),
                tier = domainTier,
                nextTier = domainNextTier,
                xpToNextTier = map.intOrNull("xpToNextTier"),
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
            RankQuestInfo(
                id = map.string("id", context),
                title = map.string("title", context),
                titleVi = map.stringOrNull("titleVi"),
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
            RankBossInfo(
                title = map.string("title", context),
                titleVi = map.stringOrNull("titleVi"),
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
            RankActivityInfo(
                achievementTitle = map.string("achievementTitle", context),
                achievementTitleVi = map.stringOrNull("achievementTitleVi"),
                cosmeticTitle = map.stringOrNull("cosmeticTitle"),
                cosmeticIcon = map.stringOrNull("cosmeticIcon"),
                unlockedAt = map.string("unlockedAt", context),
                xpGranted = map.nonNegativeInt("xpGranted", context),
            )
        }

        return RankSnapshot(
            contractVersion = version,
            seasonXp = seasonXp,
            lifetimeXp = lifetimeXp,
            tier = RankTierInfo(
                tier = tierName,
                tierIndex = tierObject.nonNegativeInt("tierIndex", "summary.tier"),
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
            updatedAt = root.string("updatedAt", "summary"),
        )
    }

    private fun Map<String, Any?>.readIdentityItem(key: String, parent: String): RankIdentityItemInfo? {
        val value = this[key] ?: return null
        val context = "$parent.$key"
        val map = value.asObjectOrThrow(context)
        return RankIdentityItemInfo(
            title = map.string("title", context),
            titleVi = map.stringOrNull("titleVi"),
            icon = map.string("icon", context),
            color = map.string("color", context),
        )
    }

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

    private fun Map<String, Any?>.stringOrNull(key: String): String? =
        (this[key] as? String)?.takeIf { it.isNotEmpty() }

    private fun Map<String, Any?>.intOrNull(key: String): Int? =
        (this[key] as? Number)?.toInt()

    private fun Map<String, Any?>.nonNegativeInt(key: String, context: String): Int {
        val value = this[key]
        if (value !is Number) throw RankContractException("$context.$key is missing")
        val parsed = value.toInt()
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
