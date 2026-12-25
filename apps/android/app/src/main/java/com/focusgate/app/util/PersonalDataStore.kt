package com.focusgate.app.util

import android.content.Context

data class PersonalRewardItem(
    val id: String,
    val title: String,
    val costMinutes: Int,
    val emoji: String = "",
)

data class ClaimedRewardRecord(
    val id: String,
    val title: String,
    val emoji: String,
    val costMinutes: Int,
    val claimedAt: String,
)

data class PersonalBackup(
    val personal: Map<String, String>,
    val preferences: Map<String, Any?>,
)

/**
 * Local-only personal data that mirrors web `localStorage` features which do
 * not belong on the server: the personal real-life reward wishlist, and
 * one-tap personal backup export/import.
 *
 * Kept in its own SharedPreferences file so nothing here can affect Guard
 * policy, auth sessions or server-authoritative wallet/XP state. Pure
 * serializers use [FgJson] so they are unit-testable on the JVM.
 */
object PersonalDataStore {
    const val PREFS_NAME = "focusgate_personal"
    const val KEY_REWARD_SHOP = "focusgate:personal-reward-shop"
    const val KEY_REWARD_CLAIMED = "focusgate:personal-reward-claimed"
    const val KEY_PERSONAL_MOTTO = "focusgate:personal-motto"

    private val SAFE_PREF_KEYS = listOf(
        "policy_language",
        "app_theme_preset",
        "auto_night_oled",
        "lock_screen_theme",
        "auto_lock_wallpaper",
        "quick_scratchpad",
        "daily_reflection",
        "widget_tasks_preview",
        "discover_summary_text",
    )

    val DEFAULT_REWARDS_VI = listOf(
        PersonalRewardItem("coffee", "Tự thưởng 1 ly cà phê / trà sữa ngon", 60),
        PersonalRewardItem("movie", "Xem trọn 1 tập phim / anime tối nay", 90),
        PersonalRewardItem("weekend", "Chơi game thả ga cuối tuần", 120),
    )

    val DEFAULT_REWARDS_EN = listOf(
        PersonalRewardItem("coffee", "Treat yourself to a favorite coffee / tea", 60),
        PersonalRewardItem("movie", "Watch an episode / movie guilt-free", 90),
        PersonalRewardItem("weekend", "Weekend gaming session", 120),
    )

    fun defaultRewards(isVi: Boolean): List<PersonalRewardItem> =
        if (isVi) DEFAULT_REWARDS_VI else DEFAULT_REWARDS_EN

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    // ---- Pure (de)serializers, unit-testable without Android ----

    private fun Any?.asIntOr(fallback: Int): Int = when (this) {
        is Number -> toInt()
        is String -> toIntOrNull() ?: fallback
        else -> fallback
    }

    private fun Any?.asNonBlankString(): String? =
        (this as? String)?.takeIf { it.isNotBlank() }

    fun parseRewards(raw: String?): List<PersonalRewardItem>? {
        val array = FgJson.parseArray(raw) ?: return null
        return array.mapNotNull { entry ->
            val map = entry as? Map<*, *> ?: return@mapNotNull null
            val id = map["id"].asNonBlankString() ?: return@mapNotNull null
            val title = map["title"].asNonBlankString() ?: return@mapNotNull null
            val cost = map["costMinutes"].asIntOr(60).coerceIn(15, 600)
            val emoji = map["emoji"] as? String ?: ""
            PersonalRewardItem(id, title, cost, emoji)
        }
    }

    fun encodeRewards(items: List<PersonalRewardItem>): String =
        FgJson.stringify(
            items.map {
                mapOf(
                    "id" to it.id,
                    "title" to it.title,
                    "costMinutes" to it.costMinutes,
                    "emoji" to it.emoji,
                )
            },
        )

    fun parseClaimed(raw: String?): List<ClaimedRewardRecord>? {
        val array = FgJson.parseArray(raw) ?: return null
        return array.mapNotNull { entry ->
            val map = entry as? Map<*, *> ?: return@mapNotNull null
            val id = map["id"].asNonBlankString() ?: return@mapNotNull null
            val title = map["title"].asNonBlankString() ?: return@mapNotNull null
            ClaimedRewardRecord(
                id = id,
                title = title,
                emoji = map["emoji"] as? String ?: "",
                costMinutes = map["costMinutes"].asIntOr(60),
                claimedAt = map["claimedAt"] as? String ?: "",
            )
        }
    }

    fun encodeClaimed(items: List<ClaimedRewardRecord>): String =
        FgJson.stringify(
            items.map {
                mapOf(
                    "id" to it.id,
                    "title" to it.title,
                    "emoji" to it.emoji,
                    "costMinutes" to it.costMinutes,
                    "claimedAt" to it.claimedAt,
                )
            },
        )

    // ---- Context-backed API ----

    fun loadRewardShop(context: Context, isVi: Boolean): List<PersonalRewardItem> {
        val raw = prefs(context).getString(KEY_REWARD_SHOP, null)
        val saved = parseRewards(raw)
        return if (!saved.isNullOrEmpty()) saved else defaultRewards(isVi)
    }

    fun saveRewardShop(context: Context, items: List<PersonalRewardItem>) {
        prefs(context).edit().putString(KEY_REWARD_SHOP, encodeRewards(items)).apply()
    }

    fun loadClaimedRewards(context: Context): List<ClaimedRewardRecord> =
        parseClaimed(prefs(context).getString(KEY_REWARD_CLAIMED, null)).orEmpty()

    fun claimReward(context: Context, item: PersonalRewardItem, timestampLabel: String): List<ClaimedRewardRecord> {
        val entry = ClaimedRewardRecord(
            id = "${item.id}-${System.currentTimeMillis()}",
            title = item.title,
            emoji = item.emoji,
            costMinutes = item.costMinutes,
            claimedAt = timestampLabel,
        )
        val next = (listOf(entry) + loadClaimedRewards(context)).take(8)
        prefs(context).edit().putString(KEY_REWARD_CLAIMED, encodeClaimed(next)).apply()
        return next
    }

    fun getMotto(context: Context): String =
        prefs(context).getString(KEY_PERSONAL_MOTTO, "") ?: ""

    fun setMotto(context: Context, text: String) {
        prefs(context).edit().putString(KEY_PERSONAL_MOTTO, text.trim().take(280)).apply()
    }

    // ---- Personal backup (local JSON file export / import) ----

    /** Keys in the main "focusgate" prefs that are personal preferences, not secrets/Guard state. */
    fun safeMainPreferences(context: Context): Map<String, Any?> {
        val main = context.applicationContext.getSharedPreferences("focusgate", Context.MODE_PRIVATE)
        val all = main.all
        val result = LinkedHashMap<String, Any?>()
        SAFE_PREF_KEYS.forEach { key ->
            if (all.containsKey(key)) result[key] = all[key]
        }
        return result
    }

    fun buildBackupPayload(
        personal: Map<String, String>,
        preferences: Map<String, Any?>,
        exportedAt: String,
    ): String {
        val keysCount = personal.size + preferences.size
        val payload = linkedMapOf<String, Any?>(
            "app" to "FocusGate Personal Life OS",
            "platform" to "android",
            "exportedAt" to exportedAt,
            "keysCount" to keysCount,
            "localStorage" to personal,
            "preferences" to preferences,
        )
        return FgJson.stringify(payload, pretty = true)
    }

    fun exportBackupJson(context: Context): String {
        val personalPrefs = prefs(context)
        val personal = LinkedHashMap<String, String>()
        personalPrefs.all.forEach { (key, value) ->
            if (value is String && isPersonalKey(key)) personal[key] = value
        }
        return buildBackupPayload(
            personal = personal,
            preferences = safeMainPreferences(context),
            exportedAt = java.time.Instant.now().toString(),
        )
    }

    /**
     * Parses a backup JSON string and returns sanitized personal entries to
     * restore. Throws [IllegalArgumentException] when the payload is invalid.
     */
    fun parseBackup(raw: String): PersonalBackup {
        val root = FgJson.parseObject(raw) ?: throw IllegalArgumentException("Invalid backup JSON")
        val localStorage = root["localStorage"] as? Map<*, *>
        val preferences = root["preferences"] as? Map<*, *>
        if (localStorage == null && preferences == null) {
            throw IllegalArgumentException("Invalid FocusGate backup file")
        }
        val personal = LinkedHashMap<String, String>()
        localStorage?.forEach { (rawKey, rawValue) ->
            val key = rawKey as? String ?: return@forEach
            if (!isPersonalKey(key)) return@forEach
            if (rawValue is String) personal[key] = rawValue
        }
        val safe = LinkedHashMap<String, Any?>()
        preferences?.forEach { (rawKey, value) ->
            val key = rawKey as? String ?: return@forEach
            if (key !in SAFE_PREF_KEYS) return@forEach
            val normalized: Any? = when (value) {
                is String -> value
                is Boolean -> value
                is Number -> {
                    val d = value.toDouble()
                    if (d == Math.floor(d) && Math.abs(d) < Int.MAX_VALUE) d.toInt() else d.toLong()
                }
                else -> null
            }
            if (normalized != null) safe[key] = normalized
        }
        return PersonalBackup(personal, safe)
    }

    fun importBackup(context: Context, raw: String): Int {
        val backup = parseBackup(raw)
        if (backup.personal.isNotEmpty()) {
            val editor = prefs(context).edit()
            backup.personal.forEach { (key, value) -> editor.putString(key, value) }
            editor.apply()
        }
        if (backup.preferences.isNotEmpty()) {
            val main = context.applicationContext.getSharedPreferences("focusgate", Context.MODE_PRIVATE)
            val editor = main.edit()
            backup.preferences.forEach { (key, value) ->
                when (value) {
                    is String -> editor.putString(key, value)
                    is Boolean -> editor.putBoolean(key, value)
                    is Int -> editor.putInt(key, value)
                    is Long -> editor.putLong(key, value)
                }
            }
            editor.apply()
        }
        return backup.personal.size + backup.preferences.size
    }

    fun isPersonalKey(key: String): Boolean =
        key.startsWith("focusgate:") || key.startsWith("focusgate-")
}
