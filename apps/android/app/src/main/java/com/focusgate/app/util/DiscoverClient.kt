package com.focusgate.app.util

import android.content.Context
import android.content.SharedPreferences
import com.focusgate.app.policy.RemotePolicySync
import org.json.JSONObject

data class VictoryNote(
    val id: String,
    val body: String,
    val isPinned: Boolean,
)

data class TimeCapsuleInfo(
    val id: String,
    val unlockKind: String,
    val unlockDate: String?,
    val targetFocusMinutes: Int?,
    val currentFocusMinutes: Int?,
    val state: String,
)

data class DiscoverSummary(
    val victoryNotes: Int,
    val timeCapsules: Int,
    val replayHasActivity: Boolean,
)

data class ReplaySummary(
    val periodDays: Int,
    val startDate: String,
    val endDate: String,
    val hasActivity: Boolean,
    val focusMinutes: Int,
    val previousFocusMinutes: Int,
    val validSessionCount: Int,
    val completedSessionCount: Int,
    val activeDays: Int,
    val peakHour: Int?,
    val tasksCompleted: Int,
    val guardHeldDays: Int,
    val shieldDays: Int,
    val rescuedDays: Int,
    val brokenDays: Int,
    val blockedAttempts: Int,
    val coinsEarned: Int,
    val xpEarned: Int,
    val titleId: String,
)

/**
 * Discover client for the classic Android UI.
 *
 * REST resources under `/api/agent/discover`:
 * - `victory-notes` (GET list, POST create, PATCH pin, DELETE)
 * - `victory-notes/draw` (POST: draw one random note)
 * - `time-capsules` (GET list, POST create, DELETE, POST `/{id}/open`)
 * - `replay?days=7|30` (GET summary)
 *
 * HTTP, token and error handling live in [AgentApi]; parsers are pure Kotlin so
 * JVM tests run without Android stubs.
 */
object DiscoverClient {
    private const val BASE_PATH = "/api/agent/discover"

    val CAPSULE_DATE_PRESETS = listOf(7, 30, 90, 180, 365)
    val CAPSULE_FOCUS_PRESETS = listOf(60, 120, 300, 600)
    const val VICTORY_NOTE_BODY_MAX = 280
    const val TIME_CAPSULE_BODY_MIN = 20
    const val TIME_CAPSULE_BODY_MAX = 1200

    // ---- Victory Jar ----

    fun listVictoryNotes(context: Context): List<VictoryNote>? {
        val raw = AgentApi.request(context, "GET", "$BASE_PATH/victory-notes")
        if (raw != null) {
            cacheRaw(context, "victory-notes", raw)
            return parseVictoryNotes(raw)
        }
        return cacheRaw(context, "victory-notes")?.let(::parseVictoryNotes)
    }

    fun addVictoryNote(context: Context, body: String): VictoryNote? {
        val payload = JSONObject().put("body", body)
        return parseVictoryNote(AgentApi.request(context, "POST", "$BASE_PATH/victory-notes", payload))
    }

    fun drawVictoryNote(context: Context): VictoryNote? =
        parseDrawnVictoryNote(AgentApi.request(context, "POST", "$BASE_PATH/victory-notes/draw"))

    fun setVictoryPinned(context: Context, id: String, isPinned: Boolean): VictoryNote? {
        if (id.isBlank()) return null
        val payload = JSONObject().put("isPinned", isPinned)
        return parseVictoryNote(
            AgentApi.request(context, "PATCH", "$BASE_PATH/victory-notes/$id", payload),
        )
    }

    fun deleteVictoryNote(context: Context, id: String): Boolean =
        id.isNotBlank() && AgentApi.request(context, "DELETE", "$BASE_PATH/victory-notes/$id") != null

    // ---- Time Capsules ----

    fun listTimeCapsules(context: Context): List<TimeCapsuleInfo>? {
        val raw = AgentApi.request(context, "GET", "$BASE_PATH/time-capsules")
        if (raw != null) {
            cacheRaw(context, "time-capsules", raw)
            return parseTimeCapsules(raw)
        }
        return cacheRaw(context, "time-capsules")?.let(::parseTimeCapsules)
    }

    fun createTimeCapsule(
        context: Context,
        body: String,
        unlockKind: String,
        unlockDate: String?,
        targetFocusMinutes: Int?,
    ): TimeCapsuleInfo? {
        val payload = JSONObject()
            .put("body", body)
            .put("unlockKind", unlockKind)
        if (unlockDate != null) payload.put("unlockDate", unlockDate)
        if (targetFocusMinutes != null) payload.put("targetFocusMinutes", targetFocusMinutes)
        return parseTimeCapsule(AgentApi.request(context, "POST", "$BASE_PATH/time-capsules", payload))
    }

    /** Returns the letter body, or null after storing the error in [AgentApi]. */
    fun openTimeCapsule(context: Context, id: String): String? {
        if (id.isBlank()) return null
        return parseOpenedBody(AgentApi.request(context, "POST", "$BASE_PATH/time-capsules/$id/open"))
    }

    fun deleteTimeCapsule(context: Context, id: String): Boolean =
        id.isNotBlank() && AgentApi.request(context, "DELETE", "$BASE_PATH/time-capsules/$id") != null

    // ---- Discover Summary ----

    fun fetchDiscoverSummary(context: Context): DiscoverSummary? {
        val raw = AgentApi.request(context, "GET", "$BASE_PATH/summary")
        if (raw != null) {
            cacheRaw(context, "summary", raw)
            return parseDiscoverSummary(raw)
        }
        return cacheRaw(context, "summary")?.let(::parseDiscoverSummary)
    }

    fun parseDiscoverSummary(rawJson: String?): DiscoverSummary? {
        val root = parseObject(rawJson) ?: return null
        return DiscoverSummary(
            victoryNotes = root["victoryNotes"].asInt().coerceAtLeast(0),
            timeCapsules = root["timeCapsules"].asInt().coerceAtLeast(0),
            replayHasActivity = root["replayHasActivity"] == true,
        )
    }

    // ---- 7-Day Replay ----

    fun fetchReplay(context: Context, days: Int): ReplaySummary? {
        val period = if (days == 30) 30 else 7
        val path = "$BASE_PATH/replay?days=$period"
        val raw = AgentApi.request(context, "GET", path)
        if (raw != null) {
            cacheRaw(context, "replay-$period", raw)
            return parseReplaySummary(raw)
        }
        return cacheRaw(context, "replay-$period")?.let(::parseReplaySummary)
    }

    // ---- Pure parsers ----

    fun parseVictoryNotes(rawJson: String?): List<VictoryNote>? {
        val root = parseObject(rawJson) ?: return null
        val items = root["notes"] as? List<*> ?: return emptyList()
        return items.mapNotNull { entry -> (entry as? Map<*, *>)?.let(::readVictoryNote) }
    }

    fun parseVictoryNote(rawJson: String?): VictoryNote? {
        val root = parseObject(rawJson) ?: return null
        return readVictoryNote(root)
    }

    /** Returns null when the jar is empty (`{ "note": null }`). */
    fun parseDrawnVictoryNote(rawJson: String?): VictoryNote? {
        val root = parseObject(rawJson) ?: return null
        val note = root["note"] as? Map<*, *> ?: return null
        return readVictoryNote(note)
    }

    fun parseTimeCapsules(rawJson: String?): List<TimeCapsuleInfo>? {
        val root = parseObject(rawJson) ?: return null
        val items = root["capsules"] as? List<*> ?: return emptyList()
        return items.mapNotNull { entry -> (entry as? Map<*, *>)?.let(::readTimeCapsule) }
    }

    fun parseTimeCapsule(rawJson: String?): TimeCapsuleInfo? {
        val root = parseObject(rawJson) ?: return null
        return readTimeCapsule(root)
    }

    fun parseOpenedBody(rawJson: String?): String? {
        val root = parseObject(rawJson) ?: return null
        return (root["body"] as? String)?.takeIf { it.isNotBlank() }
    }

    fun parseReplaySummary(rawJson: String?): ReplaySummary? {
        val root = parseObject(rawJson) ?: return null
        val summary = root["summary"] as? Map<*, *> ?: return null
        return ReplaySummary(
            periodDays = summary["periodDays"].asInt().let { if (it == 30) 30 else 7 },
            startDate = summary["startDate"].asString() ?: "",
            endDate = summary["endDate"].asString() ?: "",
            hasActivity = summary["hasActivity"] == true,
            focusMinutes = summary["focusMinutes"].asInt().coerceAtLeast(0),
            previousFocusMinutes = summary["previousFocusMinutes"].asInt().coerceAtLeast(0),
            validSessionCount = summary["validSessionCount"].asInt().coerceAtLeast(0),
            completedSessionCount = summary["completedSessionCount"].asInt().coerceAtLeast(0),
            activeDays = summary["activeDays"].asInt().coerceAtLeast(0),
            peakHour = summary["peakHour"].asNullableInt(),
            tasksCompleted = summary["tasksCompleted"].asInt().coerceAtLeast(0),
            guardHeldDays = summary["guardHeldDays"].asInt().coerceAtLeast(0),
            shieldDays = summary["shieldDays"].asInt().coerceAtLeast(0),
            rescuedDays = summary["rescuedDays"].asInt().coerceAtLeast(0),
            brokenDays = summary["brokenDays"].asInt().coerceAtLeast(0),
            blockedAttempts = summary["blockedAttempts"].asInt().coerceAtLeast(0),
            coinsEarned = summary["coinsEarned"].asInt().coerceAtLeast(0),
            xpEarned = summary["xpEarned"].asInt().coerceAtLeast(0),
            titleId = summary["titleId"].asString() ?: "foundation_builder",
        )
    }

    private fun readVictoryNote(map: Map<*, *>): VictoryNote? {
        val id = map["id"].asString() ?: return null
        val body = map["body"] as? String ?: return null
        return VictoryNote(id = id, body = body, isPinned = map["isPinned"] == true)
    }

    private fun readTimeCapsule(map: Map<*, *>): TimeCapsuleInfo? {
        val id = map["id"].asString() ?: return null
        val unlockKind = (map["unlockKind"] as? String)
            ?.takeIf { it == "date" || it == "focus_minutes" } ?: return null
        val state = (map["state"] as? String)
            ?.takeIf { it == "sealed" || it == "ready" || it == "opened" } ?: "sealed"
        return TimeCapsuleInfo(
            id = id,
            unlockKind = unlockKind,
            unlockDate = map["unlockDate"].asString(),
            targetFocusMinutes = map["targetFocusMinutes"].asNullableInt(),
            currentFocusMinutes = map["currentFocusMinutes"].asNullableInt(),
            state = state,
        )
    }

    private fun cachePrefs(context: Context): SharedPreferences =
        context.getSharedPreferences("focusgate_discover_cache", Context.MODE_PRIVATE)

    private fun cacheRaw(context: Context, key: String, raw: String? = null): String? {
        val prefs = cachePrefs(context)
        return if (raw == null) {
            prefs.getString(key, null)
        } else {
            prefs.edit().putString(key, raw).apply()
            raw
        }
    }

    private fun parseObject(rawJson: String?): Map<String, Any?>? {
        if (rawJson.isNullOrBlank()) return null
        return runCatching { RemotePolicySync.parseJsonObject(rawJson) }.getOrNull()
    }

    private fun Any?.asString(): String? = (this as? String)?.takeIf { it.isNotBlank() }

    private fun Any?.asInt(): Int = when (this) {
        is Number -> toInt()
        is String -> toIntOrNull() ?: 0
        else -> 0
    }

    private fun Any?.asNullableInt(): Int? = when (this) {
        is Number -> toInt()
        is String -> toIntOrNull()
        else -> null
    }
}
