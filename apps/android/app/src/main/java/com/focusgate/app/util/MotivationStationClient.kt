package com.focusgate.app.util

import android.content.Context
import com.focusgate.app.policy.UnauthorizedApiException
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

data class MotivationNudgeUpdate(
    val nudgeEnabled: Boolean,
    val snapshot: MotivationSnapshot?,
)

/**
 * Talks to the same endpoints the web station uses (`/api/agent/motivation*`,
 * backed by migration 0052). Every call returns null when there is no session or
 * no network, so the sheet can say "offline" and keep showing the last snapshot —
 * the server stays the only place cards live.
 *
 * Parsers take plain JSON text ([parseStation], [parseNudge]) so they can be unit
 * tested on the JVM without Android's `org.json` stubs.
 */
object MotivationStationClient {
    @Volatile
    var lastSyncError: String? = null
        private set

    private fun request(
        context: Context,
        method: String,
        path: String,
        body: String? = null,
    ): String? {
        if (AgentPreferences.getAccessToken(context).isNullOrBlank()) {
            lastSyncError = "not_signed_in"
            return null
        }
        val base = AgentPreferences.DEFAULT_API_BASE_URL.trimEnd('/')
        return try {
            PlanSyncManager.withValidToken(context) { token ->
                val conn = (URL("$base$path").openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    connectTimeout = 10_000
                    readTimeout = 15_000
                    setRequestProperty("Authorization", "Bearer $token")
                    setRequestProperty("Accept", "application/json")
                    if (body != null) {
                        doOutput = true
                        setRequestProperty("Content-Type", "application/json")
                        outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
                    }
                }
                try {
                    val code = conn.responseCode
                    if (code == 401) {
                        lastSyncError = "HTTP 401"
                        throw UnauthorizedApiException()
                    }
                    if (code !in 200..299) {
                        val errText = runCatching {
                            conn.errorStream?.bufferedReader()?.use { it.readText() }
                        }.getOrNull().orEmpty()
                        val errMsg = runCatching { JSONObject(errText).optString("error", "") }
                            .getOrNull().orEmpty()
                        lastSyncError = if (errMsg.isNotBlank()) "HTTP $code: $errMsg" else "HTTP $code"
                        return@withValidToken null
                    }
                    val text = conn.inputStream.bufferedReader().use { it.readText() }
                    lastSyncError = null
                    text.ifBlank { null }
                } finally {
                    conn.disconnect()
                }
            }
        } catch (_: IOException) {
            lastSyncError = "network_error"
            null
        } catch (e: Exception) {
            if (lastSyncError == null) lastSyncError = e.message ?: "sync_error"
            null
        }
    }

    // ── Parsing (pure, JVM-testable) ─────────────────────────────────────────

    private fun Any?.asStringOrNull(): String? {
        val text = this as? String ?: return null
        return text.ifBlank { null }
    }

    private fun Map<*, *>.str(key: String): String? = this[key].asStringOrNull()

    private fun Map<*, *>.num(key: String): Double = when (val value = this[key]) {
        is Number -> value.toDouble()
        is String -> value.toDoubleOrNull() ?: 0.0
        else -> 0.0
    }

    private fun Map<*, *>.int(key: String): Int = num(key).toInt()

    private fun Map<*, *>.longOrNull(key: String): Long? = when (val value = this[key]) {
        is Number -> value.toLong()
        is String -> value.toLongOrNull()
        else -> null
    }

    private fun Map<*, *>.flag(key: String): Boolean = this[key] == true

    private fun Map<*, *>.tags(key: String): List<String> {
        val raw = this[key] as? List<*> ?: return emptyList()
        return raw.mapNotNull { (it as? String)?.trim()?.takeIf { tag -> tag.isNotEmpty() } }
    }

    fun parseCard(raw: Map<*, *>?): MotivationCard? {
        if (raw == null) return null
        val id = raw.str("id") ?: return null
        return MotivationCard(
            id = id,
            title = raw.str("title") ?: "Motivation",
            url = raw.str("url"),
            storagePath = raw.str("storagePath"),
            kind = MotivationKind.fromApi(raw.str("kind")),
            provider = MotivationProvider.fromApi(raw.str("provider")),
            note = raw.str("note"),
            tags = raw.tags("tags"),
            pinned = raw.flag("pinned"),
            viewCount = raw.int("viewCount").coerceAtLeast(0),
            lastViewedAtMs = raw.longOrNull("lastViewedAtMs"),
            createdAtMs = raw.longOrNull("createdAtMs") ?: 0L,
        )
    }

    fun parseStats(raw: Map<*, *>?): MotivationStats {
        if (raw == null) return MotivationStats()
        return MotivationStats(
            total = raw.int("total"),
            videos = raw.int("videos"),
            images = raw.int("images"),
            links = raw.int("links"),
            pinned = raw.int("pinned"),
            views = raw.int("views"),
            lastViewedAtMs = raw.longOrNull("lastViewedAtMs"),
            tags = raw.tags("tags"),
        )
    }

    /** `{"items":[…],"stats":{…}}` → snapshot; null when the body is not a snapshot. */
    fun parseStation(text: String?): MotivationSnapshot? {
        val root = FgJson.parseObject(text) ?: return null
        if (!root.containsKey("items") && !root.containsKey("stats")) return null
        val rawItems = root["items"] as? List<*> ?: emptyList<Any?>()
        val cards = rawItems.mapNotNull { parseCard(it as? Map<*, *>) }
        return MotivationSnapshot(cards = cards, stats = parseStats(root["stats"] as? Map<*, *>))
    }

    /** `{"item":{…},"shownToday":false,"nudgeEnabled":true}` → nudge. */
    fun parseNudge(text: String?): MotivationNudge? {
        val root = FgJson.parseObject(text) ?: return null
        if (!root.containsKey("nudgeEnabled") && !root.containsKey("item")) return null
        return MotivationNudge(
            card = parseCard(root["item"] as? Map<*, *>),
            shownToday = root.flag("shownToday"),
            nudgeEnabled = root["nudgeEnabled"] != false,
        )
    }

    /** `{"snapshot":{…}}` wrappers from the write endpoints. */
    fun parseSnapshotWrapper(text: String?): MotivationSnapshot? {
        val root = FgJson.parseObject(text) ?: return null
        val wrapped = root["snapshot"] as? Map<*, *>
        if (wrapped != null) {
            val items = wrapped["items"] as? List<*> ?: emptyList<Any?>()
            return MotivationSnapshot(
                cards = items.mapNotNull { parseCard(it as? Map<*, *>) },
                stats = parseStats(wrapped["stats"] as? Map<*, *>),
            )
        }
        return parseStation(text)
    }

    // ── Calls ────────────────────────────────────────────────────────────────

    fun fetchStation(
        context: Context,
        kind: MotivationKind? = null,
        tag: String? = null,
        query: String? = null,
    ): MotivationSnapshot? {
        val params = ArrayList<String>()
        kind?.let { params.add("kind=${encode(it.apiValue)}") }
        if (!tag.isNullOrBlank()) params.add("tag=${encode(tag)}")
        if (!query.isNullOrBlank()) params.add("q=${encode(query)}")
        val suffix = if (params.isEmpty()) "" else "?" + params.joinToString("&")
        return parseStation(request(context, "GET", "/api/agent/motivation$suffix"))
    }

    fun upsert(
        context: Context,
        title: String,
        url: String,
        kind: MotivationKind,
        provider: MotivationProvider,
        note: String?,
        tags: List<String>,
        pinned: Boolean,
    ): MotivationSnapshot? {
        val body = JSONObject().apply {
            put("op", "upsert")
            put("title", title.trim())
            put("url", url.trim())
            put("kind", kind.apiValue)
            put("provider", provider.apiValue)
            put("note", note?.trim().takeUnless { it.isNullOrEmpty() } ?: JSONObject.NULL)
            put("tags", JSONArray(tags))
            put("pinned", pinned)
        }
        return parseSnapshotWrapper(request(context, "POST", "/api/agent/motivation/items", body.toString()))
    }

    fun setPinned(context: Context, id: String, pinned: Boolean): MotivationSnapshot? {
        val body = JSONObject().apply {
            put("op", "pin")
            put("id", id)
            put("pinned", pinned)
        }
        return parseSnapshotWrapper(request(context, "POST", "/api/agent/motivation/items", body.toString()))
    }

    fun archive(context: Context, id: String, archived: Boolean = true): MotivationSnapshot? {
        val body = JSONObject().apply {
            put("op", "archive")
            put("id", id)
            put("archived", archived)
        }
        return parseSnapshotWrapper(request(context, "POST", "/api/agent/motivation/items", body.toString()))
    }

    fun markViewed(context: Context, id: String): MotivationSnapshot? {
        val body = JSONObject().apply { put("itemId", id) }
        return parseSnapshotWrapper(request(context, "POST", "/api/agent/motivation/view", body.toString()))
    }

    /** Signed URL for one uploaded image (private bucket, own folder only). */
    fun fetchFileUrl(context: Context, path: String): String? {
        val body = JSONObject().apply { put("path", path) }
        val text = request(context, "POST", "/api/agent/motivation/file", body.toString()) ?: return null
        val root = FgJson.parseObject(text) ?: return null
        return (root["url"] as? String)?.takeIf { it.isNotBlank() }
    }

    fun fetchNudge(context: Context): MotivationNudge? =
        parseNudge(request(context, "GET", "/api/agent/motivation/nudge"))

    fun setNudgeEnabled(context: Context, enabled: Boolean): MotivationNudgeUpdate? {
        val body = JSONObject().apply { put("enabled", enabled) }
        val text = request(context, "POST", "/api/agent/motivation/nudge", body.toString()) ?: return null
        val root = FgJson.parseObject(text) ?: return null
        return MotivationNudgeUpdate(
            nudgeEnabled = root["nudgeEnabled"] != false,
            snapshot = parseSnapshotWrapper(text),
        )
    }

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")
}
