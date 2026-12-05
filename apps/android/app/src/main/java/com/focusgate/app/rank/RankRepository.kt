package com.focusgate.app.rank

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Read-only LIFE RANK client for Android (Phase 8).
 *
 * It performs exactly one GET against `/api/agent/rank`, with the stored bearer
 * token and the registered device id. There is deliberately no write method:
 * XP, quest progress, boss damage, achievements and cosmetic ownership are
 * produced by the backend from verified events, never by this app.
 *
 * Transport and storage are interfaces so JVM tests can drive every branch
 * (200 / 401 / 403 / 5xx / timeout / malformed body) without a network or a
 * device.
 */
data class RankHttpResponse(val status: Int, val body: String)

interface RankTransport {
    fun get(url: String, headers: Map<String, String>): RankHttpResponse
}

/** A previously validated snapshot plus the moment it was fetched. */
data class StoredRankSnapshot(val snapshot: RankSnapshot, val fetchedAtMs: Long)

interface RankSnapshotStore {
    fun read(): StoredRankSnapshot?
    fun write(snapshot: RankSnapshot, rawJson: String, fetchedAtMs: Long)
}

sealed interface RankLoadResult {
    /** A fresh server read, already validated. */
    data class Fresh(val snapshot: RankSnapshot, val fetchedAtMs: Long) : RankLoadResult

    /** The token is missing or rejected: the UI must ask the user to sign in. */
    data class Unauthorized(val message: String) : RankLoadResult

    /** The device was revoked or does not belong to this account. */
    data class Revoked(val message: String) : RankLoadResult

    /** Network, server or contract failure — never turned into fake zero XP. */
    data class Failed(val message: String) : RankLoadResult
}

class RankRepository(
    private val transport: RankTransport,
    private val store: RankSnapshotStore,
    private val baseUrl: String,
    private val nowMs: () -> Long = System::currentTimeMillis,
) {

    fun cached(): StoredRankSnapshot? = store.read()

    /**
     * Fetches the summary. Blocking: callers run this on `Dispatchers.IO`.
     *
     * A rejected payload is a `Failed`, not a downgraded snapshot, and the last
     * valid snapshot is left untouched so the UI can still show it as stale.
     */
    fun load(accessToken: String?, deviceId: String?): RankLoadResult {
        if (accessToken.isNullOrBlank()) {
            return RankLoadResult.Unauthorized("Not signed in")
        }

        val base = baseUrl.trimEnd('/')
        val query = if (deviceId.isNullOrBlank()) "" else "?deviceId=$deviceId"
        val url = "$base/api/agent/rank$query"
        val headers = mapOf(
            "Authorization" to "Bearer $accessToken",
            "Accept" to "application/json",
        )

        val response = try {
            transport.get(url, headers)
        } catch (error: IOException) {
            return RankLoadResult.Failed(error.message ?: "Network error")
        } catch (error: Exception) {
            return RankLoadResult.Failed(error.message ?: "Rank request failed")
        }

        when (response.status) {
            HttpURLConnection.HTTP_UNAUTHORIZED -> return RankLoadResult.Unauthorized("Unauthorized")
            HttpURLConnection.HTTP_FORBIDDEN -> return RankLoadResult.Revoked("Device revoked or unknown")
            200 -> Unit
            else -> return RankLoadResult.Failed("Rank request failed (${response.status})")
        }

        val snapshot = try {
            RankSnapshotParser.parse(response.body)
        } catch (error: RankContractException) {
            return RankLoadResult.Failed(error.message ?: "Invalid rank payload")
        }

        val fetchedAt = nowMs()
        store.write(snapshot, response.body, fetchedAt)
        return RankLoadResult.Fresh(snapshot, fetchedAt)
    }
}

/** Real transport: one short-lived HTTPS GET. */
object HttpRankTransport : RankTransport {
    override fun get(url: String, headers: Map<String, String>): RankHttpResponse {
        val connection = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 10_000
            readTimeout = 15_000
            headers.forEach { (name, value) -> setRequestProperty(name, value) }
        }
        try {
            val status = connection.responseCode
            val stream = if (status in 200..299) connection.inputStream else connection.errorStream
            val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
            return RankHttpResponse(status, body)
        } finally {
            connection.disconnect()
        }
    }
}

/**
 * Staleness policy shared by the repository and the UI.
 *
 * Rank is not polled: the card refreshes when the app becomes active, on an
 * explicit tap, and after a successful plan sync. A snapshot older than
 * [MAX_SNAPSHOT_AGE_MS] is shown with a stale badge and a last-sync time.
 */
object RankFreshness {
    const val MAX_SNAPSHOT_AGE_MS = 15L * 60L * 1000L

    fun isStale(fetchedAtMs: Long, nowMs: Long = System.currentTimeMillis()): Boolean =
        nowMs - fetchedAtMs > MAX_SNAPSHOT_AGE_MS

    fun lastSyncLabel(fetchedAtMs: Long): String {
        val format = SimpleDateFormat("HH:mm", Locale.US).apply {
            timeZone = TimeZone.getDefault()
        }
        return format.format(Date(fetchedAtMs))
    }
}
