package com.focusgate.app.ui.v2.data

import android.content.Context
import com.focusgate.app.util.AgentPreferences
import org.json.JSONObject
import java.util.concurrent.ConcurrentHashMap

/**
 * Small JSON response cache for the rebuilt native screens.
 *
 * Lets a screen paint its last-known server state immediately (offline /
 * cold start) and then refresh from the agent API. Backed by a dedicated
 * SharedPreferences file, keyed per signed-in account so switching accounts
 * never leaks cached data. Only the v2 UI uses this; server remains the source
 * of truth for XP, coins, unlocks and plan state.
 */
object FgCache {
    private const val PREFS = "focusgate_v2_response_cache"
    private const val MAX_MEMORY_ENTRIES = 64

    private val memory = ConcurrentHashMap<String, JSONObject>()

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    private fun accountKey(context: Context): String {
        val email = AgentPreferences.getUserEmail(context)?.trim()?.lowercase()
            ?.takeIf { it.isNotBlank() }
        val userId = AgentPreferences.getUserId(context)?.takeIf { it.isNotBlank() }
        return when {
            !userId.isNullOrBlank() -> userId
            email != null -> email
            else -> "anonymous"
        }
    }

    private fun storageKey(context: Context, key: String): String =
        "${accountKey(context)}::$key"

    fun read(context: Context, key: String): JSONObject? {
        val fullKey = storageKey(context, key)
        memory[fullKey]?.let { return it }
        val raw = prefs(context).getString(fullKey, null) ?: return null
        return runCatching { JSONObject(raw) }
            .onSuccess { memory[fullKey] = it }
            .getOrNull()
    }

    fun write(context: Context, key: String, value: JSONObject) {
        val fullKey = storageKey(context, key)
        if (memory.size >= MAX_MEMORY_ENTRIES && !memory.containsKey(fullKey)) {
            memory.keys.firstOrNull()?.let { memory.remove(it) }
        }
        memory[fullKey] = value
        runCatching {
            prefs(context).edit().putString(fullKey, value.toString()).apply()
        }
    }

    /** Returns cached value if present, else runs [fetch], caches and returns it. */
    fun getOrFetch(
        context: Context,
        key: String,
        fetch: () -> JSONObject,
    ): JSONObject {
        val fresh = fetch()
        write(context, key, fresh)
        return fresh
    }

    fun remove(context: Context, key: String) {
        val fullKey = storageKey(context, key)
        memory.remove(fullKey)
        runCatching { prefs(context).edit().remove(fullKey).apply() }
    }

    fun clear(context: Context) {
        memory.clear()
        runCatching { prefs(context).edit().clear().apply() }
    }

    fun key(path: String, query: Map<String, String?> = emptyMap()): String {
        if (query.isEmpty()) return path
        val suffix = query.toSortedMap().entries
            .filter { it.value != null }
            .joinToString("&") { "${it.key}=${it.value}" }
        return if (suffix.isEmpty()) path else "$path?$suffix"
        return if (suffix.isEmpty()) path else "$path?$suffix"
    }
}
