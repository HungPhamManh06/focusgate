package com.focusgate.app.util

import android.content.Context
import java.text.SimpleDateFormat
import java.time.LocalDate
import java.util.Calendar
import java.util.Date
import java.util.Locale

object AgentPreferences {
    private const val NAME = "focusgate"
    private const val KEY_ONBOARDING_COMPLETE = "onboarding_complete"
    private const val KEY_PRIVACY_CONSENT = "privacy_consent"
    private const val KEY_MONITOR_ENABLED = "monitor_enabled"
    private const val KEY_MANAGED_ENFORCEMENT = "managed_enforcement"
    private const val KEY_ACCESS_TOKEN = "access_token"
    private const val KEY_REFRESH_TOKEN = "refresh_token"
    private const val KEY_USER_EMAIL = "user_email"
    private const val KEY_USER_ID = "user_id"
    private const val KEY_RANK_SESSION_VERIFIED = "rank_session_verified"
    private const val KEY_DEVICE_ID = "device_id"
    private const val KEY_PLAN_UNLOCKED = "plan_unlocked"
    private const val KEY_LAST_SYNC_AT = "last_sync_at"
    private const val KEY_LAST_SYNCED_USAGE_ID = "last_synced_usage_id"
    private const val KEY_STRICT_NO_EMERGENCY = "strict_no_emergency"
    private const val KEY_EMERGENCY_LAST_DATE = "emergency_last_date"
    private const val KEY_BEDTIME_ENABLED = "bedtime_enabled"
    private const val KEY_PLAN_SUMMARY_TEXT = "plan_summary_text"
    private const val KEY_PENDING_MUST_DO_COUNT = "pending_must_do_count"
    private const val KEY_PENDING_MUST_DO_DATE = "pending_must_do_date"
    private const val KEY_EARNED_MINUTES = "earned_minutes_balance"
    private const val KEY_WHITELIST_FOCUS_MODE = "whitelist_focus_mode"
    private const val KEY_ACTIVE_FOCUS_RUNNING = "active_focus_running"
    private const val KEY_BEDTIME_START = "bedtime_start"
    private const val KEY_BEDTIME_END = "bedtime_end"
    private const val KEY_SETTINGS_GUARD_ENABLED = "settings_guard_enabled"

    const val DEFAULT_API_BASE_URL = "https://focusgate-blue.vercel.app"
    const val DEFAULT_SUPABASE_URL = "https://dyfdeceiszmxozdqugon.supabase.co"
    const val DEFAULT_SUPABASE_ANON_KEY = "sb_publishable_TPpxronGIazapp2ylFORIw_ejce1q9C"

    private fun prefs(context: Context) =
        context.getSharedPreferences(NAME, Context.MODE_PRIVATE)

    fun isOnboardingComplete(context: Context): Boolean =
        prefs(context).getBoolean(KEY_ONBOARDING_COMPLETE, false)

    fun setOnboardingComplete(context: Context, complete: Boolean) {
        prefs(context).edit().putBoolean(KEY_ONBOARDING_COMPLETE, complete).apply()
    }

    fun hasPrivacyConsent(context: Context): Boolean =
        prefs(context).getBoolean(KEY_PRIVACY_CONSENT, false)

    fun setPrivacyConsent(context: Context, consent: Boolean) {
        prefs(context).edit().putBoolean(KEY_PRIVACY_CONSENT, consent).apply()
    }

    fun isMonitorEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_MONITOR_ENABLED, false)

    fun setMonitorEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_MONITOR_ENABLED, enabled).apply()
    }

    fun isManagedEnforcementEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_MANAGED_ENFORCEMENT, false)

    fun setManagedEnforcementEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_MANAGED_ENFORCEMENT, enabled).apply()
    }

    fun getAccessToken(context: Context): String? =
        prefs(context).getString(KEY_ACCESS_TOKEN, null)?.takeIf { it.isNotBlank() }

    fun getRefreshToken(context: Context): String? =
        prefs(context).getString(KEY_REFRESH_TOKEN, null)?.takeIf { it.isNotBlank() }

    fun getUserEmail(context: Context): String? =
        prefs(context).getString(KEY_USER_EMAIL, null)?.takeIf { it.isNotBlank() }

    fun getUserId(context: Context): String? =
        prefs(context).getString(KEY_USER_ID, null)?.takeIf { it.isNotBlank() }

    fun setUserId(context: Context, userId: String?) {
        val previous = getUserId(context)
        val normalized = userId?.trim()?.takeIf { it.isNotEmpty() }
        if (previous != null && normalized != null && previous != normalized) {
            GateBot.clear(context)
            FocusAlarm.signOut(context)
            clearEarnedTime(context)
            clearRankPreferences(context)
        }
        val editor = prefs(context).edit()
        if (normalized == null) {
            editor.remove(KEY_USER_ID)
        } else {
            editor.putString(KEY_USER_ID, normalized)
        }
        editor.apply()
    }

    fun isRankSessionVerified(context: Context): Boolean =
        prefs(context).getBoolean(KEY_RANK_SESSION_VERIFIED, false)

    fun setRankSessionVerified(context: Context, verified: Boolean) {
        prefs(context).edit().putBoolean(KEY_RANK_SESSION_VERIFIED, verified).apply()
    }

    fun saveAuthSession(
        context: Context,
        accessToken: String,
        refreshToken: String,
        email: String,
        userId: String? = null,
    ) {
        val previousUserId = getUserId(context)
        val normalizedUserId = userId?.trim()?.takeIf { it.isNotEmpty() }
        if (previousUserId != null && normalizedUserId != null && previousUserId != normalizedUserId) {
            GateBot.clear(context)
            clearEarnedTime(context)
            clearRankPreferences(context)
        }
        val editor = prefs(context).edit()
            .putString(KEY_ACCESS_TOKEN, accessToken)
            .putString(KEY_REFRESH_TOKEN, refreshToken)
            .putString(KEY_USER_EMAIL, email)
        if (normalizedUserId != null) {
            editor.putString(KEY_USER_ID, normalizedUserId)
        }
        editor.apply()
    }

    fun clearAuthSession(context: Context) {
        GateBot.clear(context)
        FocusAlarm.signOut(context)
        prefs(context).edit()
            .remove(KEY_ACCESS_TOKEN)
            .remove(KEY_REFRESH_TOKEN)
            .remove(KEY_USER_EMAIL)
            .remove(KEY_USER_ID)
            .putBoolean(KEY_RANK_SESSION_VERIFIED, false)
            .remove(KEY_DEVICE_ID)
            .putBoolean(KEY_PLAN_UNLOCKED, false)
            .remove(KEY_LAST_SYNC_AT)
            .remove(KEY_PLAN_SUMMARY_TEXT)
            .remove("earned_pass_until")
            .remove(KEY_EARNED_MINUTES)
            .remove("widget_tasks_preview")
            .remove("widget_date")
            .remove("widget_done")
            .remove("widget_total")
            .remove(KEY_PENDING_MUST_DO_COUNT)
            .remove(KEY_PENDING_MUST_DO_DATE)
            .apply()
        clearRankPreferences(context)
    }

    fun getDeviceId(context: Context): String? =
        prefs(context).getString(KEY_DEVICE_ID, null)?.takeIf { it.isNotBlank() }

    fun setDeviceId(context: Context, deviceId: String) {
        val previous = getDeviceId(context)
        if (previous != null && previous != deviceId) {
            clearRankPreferences(context)
        }
        prefs(context).edit().putString(KEY_DEVICE_ID, deviceId).apply()
    }

    private fun clearRankPreferences(context: Context) {
        context.applicationContext
            .getSharedPreferences("focusgate_rank", Context.MODE_PRIVATE)
            .edit()
            .clear()
            .apply()
    }

    private fun clearEarnedTime(context: Context) {
        prefs(context).edit().remove("earned_pass_until").remove(KEY_EARNED_MINUTES).remove(KEY_PLAN_UNLOCKED).apply()
    }

    fun earnedPassUntil(context: Context) = prefs(context).getLong("earned_pass_until", 0L)

    fun setEarnedPassUntil(context: Context, until: Long) {
        prefs(context).edit().putLong("earned_pass_until", until).apply()
    }

    fun isPlanUnlocked(context: Context): Boolean =
        prefs(context).getBoolean(KEY_PLAN_UNLOCKED, false) || earnedPassUntil(context) > System.currentTimeMillis()

    fun setPlanUnlocked(context: Context, unlocked: Boolean) {
        prefs(context).edit().putBoolean(KEY_PLAN_UNLOCKED, unlocked).apply()
    }

    fun getLastSyncAt(context: Context): Long =
        prefs(context).getLong(KEY_LAST_SYNC_AT, 0L)

    fun setLastSyncAt(context: Context, timestampMs: Long) {
        prefs(context).edit().putLong(KEY_LAST_SYNC_AT, timestampMs).apply()
    }

    fun getLastSyncedUsageId(context: Context): Long =
        prefs(context).getLong(KEY_LAST_SYNCED_USAGE_ID, 0L)

    fun setLastSyncedUsageId(context: Context, usageId: Long) {
        prefs(context).edit().putLong(KEY_LAST_SYNCED_USAGE_ID, usageId).apply()
    }

    fun isStrictNoEmergency(context: Context): Boolean =
        prefs(context).getBoolean(KEY_STRICT_NO_EMERGENCY, false)

    fun setStrictNoEmergency(context: Context, strict: Boolean) {
        prefs(context).edit().putBoolean(KEY_STRICT_NO_EMERGENCY, strict).apply()
    }

    fun canUseEmergencyToday(context: Context): Boolean {
        if (isStrictNoEmergency(context)) return false
        val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        return prefs(context).getString(KEY_EMERGENCY_LAST_DATE, null) != today
    }

    fun markEmergencyUsedToday(context: Context) {
        val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        prefs(context).edit().putString(KEY_EMERGENCY_LAST_DATE, today).apply()
    }

    fun isBedtimeEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_BEDTIME_ENABLED, false)

    fun setBedtimeEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_BEDTIME_ENABLED, enabled).apply()
    }

    fun isCurrentlyBedtime(context: Context): Boolean {
        val cal = Calendar.getInstance()
        val nowMinutes = cal.get(Calendar.HOUR_OF_DAY) * 60 + cal.get(Calendar.MINUTE)
        return com.focusgate.app.policy.BedtimeScheduleEvaluator.isInBedtimeWindow(
            nowMinutesOfDay = nowMinutes,
            startHhMm = getBedtimeStart(context),
            endHhMm = getBedtimeEnd(context),
            enabled = isBedtimeEnabled(context),
        )
    }

    private fun parseHhMm(raw: String?, fallbackMinutes: Int): Int {
        if (raw.isNullOrBlank()) return fallbackMinutes
        val parts = raw.trim().split(":")
        val h = parts.getOrNull(0)?.toIntOrNull() ?: return fallbackMinutes
        val m = parts.getOrNull(1)?.toIntOrNull() ?: 0
        return (h.coerceIn(0, 23) * 60) + m.coerceIn(0, 59)
    }

    fun getBedtimeStart(context: Context): String =
        prefs(context).getString(KEY_BEDTIME_START, "23:00") ?: "23:00"

    fun getBedtimeEnd(context: Context): String =
        prefs(context).getString(KEY_BEDTIME_END, "06:00") ?: "06:00"

    fun setBedtimeWindow(context: Context, start: String?, end: String?) {
        prefs(context).edit()
            .putString(KEY_BEDTIME_START, start ?: "23:00")
            .putString(KEY_BEDTIME_END, end ?: "06:00")
            .apply()
    }

    fun getEarnedMinutesBalance(context: Context): Int =
        prefs(context).getInt(KEY_EARNED_MINUTES, 0)

    fun setEarnedMinutesBalance(context: Context, minutes: Int) {
        prefs(context).edit().putInt(KEY_EARNED_MINUTES, minutes.coerceAtLeast(0)).apply()
    }

    fun isWhitelistFocusMode(context: Context): Boolean =
        prefs(context).getBoolean(KEY_WHITELIST_FOCUS_MODE, false)

    fun setWhitelistFocusMode(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_WHITELIST_FOCUS_MODE, enabled).apply()
    }

    fun isActiveFocusRunning(context: Context): Boolean =
        prefs(context).getBoolean(KEY_ACTIVE_FOCUS_RUNNING, false)

    fun setActiveFocusRunning(context: Context, running: Boolean) {
        prefs(context).edit().putBoolean(KEY_ACTIVE_FOCUS_RUNNING, running).apply()
    }

    fun isSettingsGuardEnabled(context: Context): Boolean =
        prefs(context).getBoolean(KEY_SETTINGS_GUARD_ENABLED, false)

    fun setSettingsGuardEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean(KEY_SETTINGS_GUARD_ENABLED, enabled).apply()
    }

    fun getPlanSummaryText(context: Context): String =
        prefs(context).getString(KEY_PLAN_SUMMARY_TEXT, "Sync to load today's tasks")
            ?: "Sync to load today's tasks"

    fun setPlanSummaryText(context: Context, text: String) {
        prefs(context).edit().putString(KEY_PLAN_SUMMARY_TEXT, text).apply()
    }

    /** Null until a successful plan sync has established today's task count. */
    fun getPendingMustDoCount(context: Context): Int? {
        val preferences = prefs(context)
        val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        return if (
            preferences.contains(KEY_PENDING_MUST_DO_COUNT) &&
            preferences.getString(KEY_PENDING_MUST_DO_DATE, null) == today
        ) {
            preferences.getInt(KEY_PENDING_MUST_DO_COUNT, 0).coerceAtLeast(0)
        } else {
            null
        }
    }

    fun setPendingMustDoCount(context: Context, count: Int) {
        val today = SimpleDateFormat("yyyy-MM-dd", Locale.US).format(Date())
        prefs(context).edit()
            .putInt(KEY_PENDING_MUST_DO_COUNT, count.coerceAtLeast(0))
            .putString(KEY_PENDING_MUST_DO_DATE, today)
            .apply()
    }

    fun getLanguage(context: Context): String =
        if (prefs(context).getString("policy_language", "en") == "vi") "vi" else "en"

    fun setLanguage(context: Context, language: String) {
        val normalized = if (language == "vi") "vi" else "en"
        prefs(context).edit().putString("policy_language", normalized).apply()
    }

    fun isStrictFrictionMode(context: Context): Boolean =
        prefs(context).getBoolean("strict_friction_mode", false)

    fun setStrictFrictionMode(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean("strict_friction_mode", enabled).apply()
    }

    fun getActiveFocusSessionId(context: Context): String? =
        prefs(context).getString("active_focus_session_id", null)?.takeIf { it.isNotBlank() }

    fun setActiveFocusSessionId(context: Context, sessionId: String?) {
        prefs(context).edit().putString("active_focus_session_id", sessionId).apply()
    }

    fun getActiveFocusEndsAt(context: Context): Long =
        prefs(context).getLong("active_focus_ends_at", 0L)

    fun setActiveFocusEndsAt(context: Context, endsAtMs: Long) {
        prefs(context).edit().putLong("active_focus_ends_at", endsAtMs).apply()
    }

    fun getActiveFocusTitle(context: Context): String? =
        prefs(context).getString("active_focus_title", null)?.takeIf { it.isNotBlank() }

    fun setActiveFocusTitle(context: Context, title: String?) {
        prefs(context).edit().putString("active_focus_title", title).apply()
    }

    fun getActiveFocusMode(context: Context): String =
        prefs(context).getString("active_focus_mode", "pomodoro_25_5") ?: "pomodoro_25_5"

    fun setActiveFocusMode(context: Context, mode: String) {
        prefs(context).edit().putString("active_focus_mode", mode).apply()
    }

    fun getActiveFocusStartedAt(context: Context): Long =
        prefs(context).getLong("active_focus_started_at", 0L)

    fun setActiveFocusStartedAt(context: Context, startedAtMs: Long) {
        prefs(context).edit().putLong("active_focus_started_at", startedAtMs).apply()
    }

    fun getActiveFocusPlannedMinutes(context: Context): Int =
        prefs(context).getInt("active_focus_planned_minutes", 25).coerceAtLeast(1)

    fun setActiveFocusPlannedMinutes(context: Context, minutes: Int) {
        prefs(context).edit().putInt("active_focus_planned_minutes", minutes.coerceAtLeast(1)).apply()
    }

    fun getAppThemePreset(context: Context): String =
        prefs(context).getString("app_theme_preset", "auto") ?: "auto"

    fun setAppThemePreset(context: Context, preset: String) {
        val normalized = when (preset) {
            "crimson", "espresso", "obsidian", "matcha", "nordic",
            "wellness", "velvet", "smarthome" -> preset
            else -> "auto"
        }
        prefs(context).edit().putString("app_theme_preset", normalized).apply()
    }

    fun getWidgetTasksPreview(context: Context): String =
        if (hasTodayWidgetData(context)) prefs(context).getString("widget_tasks_preview", "").orEmpty() else ""

    fun hasTodayWidgetData(context: Context) =
        prefs(context).getString("widget_date", null) == LocalDate.now().toString()

    fun widgetDone(context: Context) = prefs(context).getInt("widget_done", 0)
    fun widgetTotal(context: Context) = prefs(context).getInt("widget_total", 0)

    fun setWidgetTasks(context: Context, date: LocalDate, done: Int, total: Int, preview: String) {
        prefs(context).edit().putString("widget_date", date.toString())
            .putInt("widget_done", done).putInt("widget_total", total)
            .putString("widget_tasks_preview", preview).apply()
    }

    fun getDiscoverSummaryText(context: Context): String =
        prefs(context).getString("discover_summary_text", "") ?: ""

    fun setDiscoverSummaryText(context: Context, text: String) {
        prefs(context).edit().putString("discover_summary_text", text).apply()
    }

    fun getDiscoverSummaryLastAt(context: Context): Long =
        prefs(context).getLong("discover_summary_last_at", 0L)

    fun setDiscoverSummaryLastAt(context: Context, timestampMs: Long) {
        prefs(context).edit().putLong("discover_summary_last_at", timestampMs).apply()
    }

    fun getQuickScratchpad(context: Context): String =
        prefs(context).getString("quick_scratchpad", "") ?: ""

    fun setQuickScratchpad(context: Context, text: String) {
        prefs(context).edit().putString("quick_scratchpad", text).apply()
    }

    fun getDailyReflection(context: Context): String =
        prefs(context).getString("daily_reflection", "") ?: ""

    fun setDailyReflection(context: Context, text: String) {
        prefs(context).edit().putString("daily_reflection", text).apply()
    }

    // FocusGate 26.0: Auto Obsidian OLED after 22:00
    fun isAutoNightOledEnabled(context: Context): Boolean =
        prefs(context).getBoolean("auto_night_oled", false)

    // FocusGate 36.0: Lock Screen Dashboard Wallpaper Theme
    fun getLockScreenTheme(context: Context): String =
        prefs(context).getString("lock_screen_theme", "midnight_glass") ?: "midnight_glass"

    fun setLockScreenTheme(context: Context, themeId: String) {
        val normalized = when (themeId) {
            "midnight_glass", "aurora", "obsidian", "matcha" -> themeId
            else -> "midnight_glass"
        }
        prefs(context).edit().putString("lock_screen_theme", normalized).apply()
    }

    fun isAutoLockWallpaperEnabled(context: Context): Boolean =
        prefs(context).getBoolean("auto_lock_wallpaper", false)

    fun setAutoLockWallpaperEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean("auto_lock_wallpaper", enabled).apply()
    }

    fun setAutoNightOledEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean("auto_night_oled", enabled).apply()
    }

    // FocusGate 26.0: Impulse trigger analytics from BlockOverlayContent
    fun getImpulseCount(context: Context, tag: String): Int =
        prefs(context).getInt("impulse_count_$tag", 0)

    fun incrementImpulseCount(context: Context, tag: String) {
        val current = getImpulseCount(context, tag)
        prefs(context).edit().putInt("impulse_count_$tag", current + 1).apply()
    }

    // FocusGate 26.0: Context Quick-Block Profiles (work, sleep, weekend)
    fun getQuickBlockProfile(context: Context, profileId: String): Set<String> =
        prefs(context).getStringSet("quick_profile_$profileId", emptySet())?.toSet() ?: emptySet()

    fun setQuickBlockProfile(context: Context, profileId: String, packages: Set<String>) {
        prefs(context).edit().putStringSet("quick_profile_$profileId", packages.toSet()).apply()
    }

    // FocusGate v90.0: Personal Game Loop (7-Day Daily Supply Chest, Coins & Daily Combo)
    fun getSanctuaryCoins(context: Context): Int =
        prefs(context).getInt("game_sanctuary_coins", 25)

    fun getSanctuaryCoinsUpdatedAt(context: Context): Long =
        prefs(context).getLong("game_sanctuary_coins_updated_at", 0L)

    fun addSanctuaryCoins(context: Context, amount: Int): Int {
        val next = (getSanctuaryCoins(context) + amount).coerceAtLeast(0)
        prefs(context).edit()
            .putInt("game_sanctuary_coins", next)
            .putLong("game_sanctuary_coins_updated_at", System.currentTimeMillis())
            .apply()
        return next
    }

    /** Absolute wallet write made by a native screen (e.g. Lucky Dice). */
    fun setSanctuaryCoinsFromNative(context: Context, coins: Int): Int {
        val next = coins.coerceAtLeast(0)
        prefs(context).edit()
            .putInt("game_sanctuary_coins", next)
            .putLong("game_sanctuary_coins_updated_at", System.currentTimeMillis())
            .apply()
        return next
    }

    /**
     * Wallet write coming from the web game loop state in the WebView.
     * Last write wins: the web value is applied only when it is newer than the
     * native wallet. Returns true when the value was applied.
     */
    fun setSanctuaryCoinsFromWeb(context: Context, coins: Int, updatedAtMs: Long): Boolean {
        if (coins < 0) return false
        val p = prefs(context)
        val currentUpdatedAt = p.getLong("game_sanctuary_coins_updated_at", 0L)
        if (updatedAtMs < currentUpdatedAt) return false
        p.edit()
            .putInt("game_sanctuary_coins", coins.coerceAtLeast(0))
            .putLong("game_sanctuary_coins_updated_at", updatedAtMs.coerceAtLeast(0L))
            .apply()
        return true
    }

    fun getDailyChestDay(context: Context): Int =
        prefs(context).getInt("game_chest_day", 1).coerceIn(1, 7)

    fun isDailyChestClaimedToday(context: Context, todayIso: String): Boolean =
        prefs(context).getString("game_chest_last_iso", null) == todayIso

    fun claimDailyChest(context: Context, todayIso: String): Int {
        if (isDailyChestClaimedToday(context, todayIso)) return 0
        val day = getDailyChestDay(context)
        val coinsReward = when (day) {
            1 -> 20
            2 -> 30
            3 -> 25
            4 -> 35
            5 -> 45
            6 -> 60
            else -> 120
        }
        val nextDay = if (day >= 7) 1 else day + 1
        addSanctuaryCoins(context, coinsReward)
        prefs(context).edit()
            .putString("game_chest_last_iso", todayIso)
            .putInt("game_chest_day", nextDay)
            .apply()
        return coinsReward
    }

    fun getDailyComboCount(context: Context, todayIso: String): Int {
        val savedDate = prefs(context).getString("game_combo_iso", null)
        return if (savedDate == todayIso) prefs(context).getInt("game_combo_count", 0) else 0
    }

    fun incrementDailyCombo(context: Context, todayIso: String): Int {
        val next = getDailyComboCount(context, todayIso) + 1
        prefs(context).edit()
            .putString("game_combo_iso", todayIso)
            .putInt("game_combo_count", next)
            .apply()
        return next
    }

    // FocusGate v92.0: Anti-Distraction Fortress settings (Flip-to-Focus, 5s Intent Gate, Pickup Goal)
    fun isFlipToFocusEnabled(context: Context): Boolean =
        prefs(context).getBoolean("v92_flip_to_focus_enabled", false)

    fun setFlipToFocusEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean("v92_flip_to_focus_enabled", enabled).apply()
    }

    fun isFlipFocusSessionActive(context: Context): Boolean =
        prefs(context).getBoolean("v92_flip_focus_session_active", false)

    fun setFlipFocusSessionActive(context: Context, active: Boolean) {
        prefs(context).edit().putBoolean("v92_flip_focus_session_active", active).apply()
    }

    /** "both" | "sound" | "vibrate" */
    fun getSessionEndAlertMode(context: Context): String =
        prefs(context).getString("v92_session_end_alert_mode", "both") ?: "both"

    fun setSessionEndAlertMode(context: Context, mode: String) {
        val safe = if (mode in setOf("both", "sound", "vibrate")) mode else "both"
        prefs(context).edit().putString("v92_session_end_alert_mode", safe).apply()
    }

    /** True ONLY immediately after a 25m focus session finishes, waiting for the user to flip face-up for 5m break. */
    fun isPendingBreakAfterFocus(context: Context): Boolean =
        prefs(context).getBoolean("v92_pending_break_after_focus", false)

    fun setPendingBreakAfterFocus(context: Context, pending: Boolean) {
        prefs(context).edit().putBoolean("v92_pending_break_after_focus", pending).apply()
    }

    fun getBreakEndsAtMs(context: Context): Long =
        prefs(context).getLong("v92_break_ends_at_ms", 0L)

    fun setBreakEndsAtMs(context: Context, endsAtMs: Long) {
        prefs(context).edit().putLong("v92_break_ends_at_ms", endsAtMs).apply()
    }

    fun isIntentGateEnabled(context: Context): Boolean =
        prefs(context).getBoolean("v92_intent_gate_enabled", true)

    fun setIntentGateEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean("v92_intent_gate_enabled", enabled).apply()
    }

    fun getPickupDailyGoal(context: Context): Int =
        prefs(context).getInt("v92_pickup_daily_goal", 25).coerceIn(5, 100)

    fun setPickupDailyGoal(context: Context, goal: Int) {
        prefs(context).edit().putInt("v92_pickup_daily_goal", goal.coerceIn(5, 100)).apply()
    }

    // Guard integrity (Hold the Gate + Shield Day)
    fun isGuardNotifyPartner(context: Context): Boolean =
        prefs(context).getBoolean("guard_notify_partner", false)

    fun setGuardNotifyPartner(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean("guard_notify_partner", enabled).apply()
    }

    fun isStrongGateEnabled(context: Context): Boolean =
        prefs(context).getBoolean("guard_strong_gate_enabled", false)

    fun setStrongGateEnabled(context: Context, enabled: Boolean) {
        prefs(context).edit().putBoolean("guard_strong_gate_enabled", enabled).apply()
    }

    fun getGuardPendingMustDo(context: Context): Int =
        prefs(context).getInt("guard_pending_must_do", 0).coerceIn(0, 50)

    fun setGuardPendingMustDo(context: Context, count: Int) {
        prefs(context).edit().putInt("guard_pending_must_do", count.coerceIn(0, 50)).apply()
    }

    fun getGuardPendingRemainingFocus(context: Context): Int =
        prefs(context).getInt("guard_pending_remaining_focus", 0).coerceAtLeast(0)

    fun setGuardPendingRemainingFocus(context: Context, minutes: Int) {
        prefs(context).edit().putInt("guard_pending_remaining_focus", minutes.coerceAtLeast(0)).apply()
    }

    fun getGuardLastDisableReason(context: Context): String? =
        prefs(context).getString("guard_last_disable_reason", null)

    fun setGuardLastDisableReason(context: Context, reason: String?) {
        prefs(context).edit().putString("guard_last_disable_reason", reason).apply()
    }

    /** Cached server Shield summary: streak|todayStatus|perfect|rescued|broken|bonus. */
    fun getGuardOverviewSummary(context: Context): String? =
        prefs(context).getString("guard_overview_summary", null)

    fun setGuardOverviewSummary(context: Context, summary: String) {
        prefs(context).edit().putString("guard_overview_summary", summary).apply()
    }

    // Entertainment budget (local day-scoped tracking of the server grant minutes)
    fun getEntertainmentBudgetMinutes(context: Context): Int =
        prefs(context).getInt("ent_budget_minutes", 0).coerceAtLeast(0)

    fun setEntertainmentBudgetMinutes(context: Context, minutes: Int) {
        prefs(context).edit().putInt("ent_budget_minutes", minutes.coerceIn(0, 1440)).apply()
    }

    fun getEntertainmentBudgetDate(context: Context): String? =
        prefs(context).getString("ent_budget_date", null)

    fun setEntertainmentBudgetDate(context: Context, date: String) {
        prefs(context).edit().putString("ent_budget_date", date).apply()
    }

    fun getEntertainmentSpentSeconds(context: Context): Int =
        prefs(context).getInt("ent_budget_spent_seconds", 0).coerceAtLeast(0)

    fun setEntertainmentSpentSeconds(context: Context, seconds: Int) {
        prefs(context).edit().putInt("ent_budget_spent_seconds", seconds.coerceAtLeast(0)).apply()
    }

    fun isEntertainmentWarning80Shown(context: Context, date: String): Boolean =
        prefs(context).getString("ent_budget_warn80_date", null) == date

    fun markEntertainmentWarning80Shown(context: Context, date: String) {
        prefs(context).edit().putString("ent_budget_warn80_date", date).apply()
    }

    fun isEntertainmentExhaustedNotified(context: Context, date: String): Boolean =
        prefs(context).getString("ent_budget_exhausted_date", null) == date

    fun markEntertainmentExhaustedNotified(context: Context, date: String) {
        prefs(context).edit().putString("ent_budget_exhausted_date", date).apply()
    }

    // FocusGate: Streak Shield ("Khiên Giữ Chuỗi") — local state driven by the pure
    // logic ported from apps/web/lib/domain/streak-shield.ts.

    fun getStreakShieldCount(context: Context): Int =
        StreakShield.clampShieldCount(prefs(context).getInt("streak_shield_count", 0))

    private fun setStreakShieldCount(context: Context, count: Int) {
        prefs(context).edit()
            .putInt("streak_shield_count", StreakShield.clampShieldCount(count))
            .apply()
    }

    /** Last local date key (YYYY-MM-DD) that had activity OR was shielded. */
    fun getStreakShieldLastActiveKey(context: Context): String? =
        prefs(context).getString("streak_shield_last_active_key", null)

    private fun setStreakShieldLastActiveKey(context: Context, dateKey: String?) {
        prefs(context).edit().putString("streak_shield_last_active_key", dateKey).apply()
    }

    /** True when activity was already recorded today (anchor reached today). */
    fun isStreakShieldActiveToday(context: Context, todayKey: String): Boolean =
        getStreakShieldLastActiveKey(context) == todayKey

    /** Date keys recently protected by a shield (oldest first). */
    fun getStreakShieldFrozenDates(context: Context): List<String> =
        prefs(context).getString("streak_shield_frozen_dates", null)
            ?.split(",")
            ?.filter { it.isNotBlank() }
            .orEmpty()

    /**
     * Reconciles missed days with shields, then records today's activity.
     * The gap is always computed from the old anchor first, so recording
     * today's activity cannot hide a missed day a shield should protect.
     */
    fun reconcileStreakShield(
        context: Context,
        todayKey: String,
        hasActivityToday: Boolean,
    ): StreakShield.ReconciliationPlan {
        val anchor = getStreakShieldLastActiveKey(context)
        val count = getStreakShieldCount(context)
        val plan = StreakShield.planReconciliation(todayKey, anchor, count)
        var nextAnchor = anchor
        if (plan.shieldsUsed > 0) {
            setStreakShieldCount(context, plan.shieldCountAfter)
            saveStreakShieldFrozenDates(context, plan.usedDates)
            nextAnchor = plan.usedDates.lastOrNull() ?: nextAnchor
        }
        if (hasActivityToday && (nextAnchor == null || nextAnchor < todayKey)) {
            nextAnchor = todayKey
        }
        if (nextAnchor != anchor) setStreakShieldLastActiveKey(context, nextAnchor)
        return plan
    }

    /** Records today's activity (completed task or finished focus session). */
    fun recordStreakShieldActivity(context: Context) {
        reconcileStreakShield(context, LocalDate.now().toString(), hasActivityToday = true)
    }

    private fun saveStreakShieldFrozenDates(context: Context, usedDates: List<String>) {
        val merged = (getStreakShieldFrozenDates(context) + usedDates)
            .distinct()
            .sorted()
            .takeLast(14)
        prefs(context).edit()
            .putString("streak_shield_frozen_dates", merged.joinToString(","))
            .apply()
    }

    /**
     * Daily chest shield reward: grants 1 shield on an active day, or 20 overflow
     * coins when the shield cap is reached. Granted at most once per day.
     */
    fun grantStreakShieldDailyChestReward(
        context: Context,
        todayKey: String,
        hasActivityToday: Boolean,
    ): StreakShield.DailyChestShieldResult {
        if (prefs(context).getString("streak_shield_chest_date", null) == todayKey) {
            return StreakShield.DailyChestShieldResult(grantShield = false, overflowCoins = 0)
        }
        val current = getStreakShieldCount(context)
        val reward = StreakShield.dailyChestShieldReward(hasActivityToday, current)
        if (reward.grantShield) setStreakShieldCount(context, current + 1)
        if (reward.overflowCoins > 0) addSanctuaryCoins(context, reward.overflowCoins)
        if (reward.grantShield || reward.overflowCoins > 0) {
            prefs(context).edit().putString("streak_shield_chest_date", todayKey).apply()
        }
        return reward
    }
}
