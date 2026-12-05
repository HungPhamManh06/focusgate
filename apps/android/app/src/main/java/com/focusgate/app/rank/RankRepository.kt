package com.focusgate.app.rank

import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Read-only LIFE RANK client for Android (Phase 8/9).
 *
 * It performs GET against `/api/agent/rank`, with the stored bearer token and
 * the registered device id. On 401 it optionally attempts one token refresh
 * after verifying the refreshed session still belongs to the same `userId`.
 * On 403 it immediately deletes cached Rank data for `(userId, deviceId)` only.
 * There is deliberately no write method: XP, quest progress, boss damage,
 * achievements and cosmetic ownership are produced by the backend from verified
 * events, never by this app.
 */
data class RankHttpResponse(val status: Int, val body: String)

data class RankRefreshedSession(val accessToken: String, val userId: String?)

interface RankTransport {
    fun get(url: String, headers: Map<String, String>): RankHttpResponse
}

/** A previously validated snapshot plus the moment it was fetched. */
data class StoredRankSnapshot(val snapshot: RankSnapshot, val fetchedAtMs: Long)

interface RankSnapshotStore {
    fun read(expectedUserId: String?, expectedDeviceId: String?): StoredRankSnapshot?
    fun write(
        userId: String,
        deviceId: String,
        snapshot: RankSnapshot,
        rawJson: String,
        fetchedAtMs: Long,
    )
    fun clearIfMatches(expectedUserId: String?, expectedDeviceId: String?): Boolean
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
    private val sessionRefresher: (() -> RankRefreshedSession?)? = null,
    private val onSessionInvalidated: (() -> Unit)? = null,
    private val onSessionVerified: ((String?) -> Unit)? = null,
) {

    fun cached(userId: String?, deviceId: String?): StoredRankSnapshot? =
        store.read(userId, deviceId)

    fun clearCacheIfMatches(userId: String?, deviceId: String?): Boolean =
        store.clearIfMatches(userId, deviceId)

    /**
     * Fetches the summary. Blocking: callers run this on `Dispatchers.IO`.
     *
     * A rejected payload is a `Failed`, not a downgraded snapshot, and the last
     * valid same-identity snapshot is left untouched so the UI can show it as stale.
     */
    fun load(
        accessToken: String?,
        deviceId: String?,
        userId: String? = null,
    ): RankLoadResult {
        if (accessToken.isNullOrBlank()) {
            onSessionInvalidated?.invoke()
            return RankLoadResult.Unauthorized("Not signed in")
        }

        val base = baseUrl.trimEnd('/')
        val query = if (deviceId.isNullOrBlank()) "" else "?deviceId=$deviceId"
        val url = "$base/api/agent/rank$query"

        val firstResponse = executeGet(url, accessToken)
        val (status, body) = when (firstResponse) {
            is GetOutcome.Success -> firstResponse.status to firstResponse.body
            is GetOutcome.Failure -> return RankLoadResult.Failed(firstResponse.message)
        }

        if (status == HttpURLConnection.HTTP_UNAUTHORIZED) {
            val refresher = sessionRefresher
            if (refresher != null) {
                val refreshed = try {
                    refresher.invoke()
                } catch (_: Exception) {
                    null
                }

                if (refreshed != null &&
                    refreshed.accessToken.isNotBlank() &&
                    !userId.isNullOrBlank() &&
                    refreshed.userId == userId
                ) {
                    return when (val retryOutcome = executeGet(url, refreshed.accessToken)) {
                        is GetOutcome.Failure -> RankLoadResult.Failed(retryOutcome.message)
                        is GetOutcome.Success -> handleHttpResponse(
                            status = retryOutcome.status,
                            body = retryOutcome.body,
                            userId = userId,
                            deviceId = deviceId,
                        )
                    }
                }
            }

            onSessionInvalidated?.invoke()
            return RankLoadResult.Unauthorized("Unauthorized")
        }

        return handleHttpResponse(
            status = status,
            body = body,
            userId = userId,
            deviceId = deviceId,
        )
    }

    private fun handleHttpResponse(
        status: Int,
        body: String,
        userId: String?,
        deviceId: String?,
    ): RankLoadResult {
        when (status) {
            HttpURLConnection.HTTP_UNAUTHORIZED -> {
                onSessionInvalidated?.invoke()
                return RankLoadResult.Unauthorized("Unauthorized")
            }
            HttpURLConnection.HTTP_FORBIDDEN -> {
                store.clearIfMatches(userId, deviceId)
                onSessionInvalidated?.invoke()
                return RankLoadResult.Revoked("Device revoked or unknown")
            }
            200 -> Unit
            else -> return RankLoadResult.Failed("Rank request failed ($status)")
        }

        val snapshot = try {
            RankSnapshotParser.parse(body)
        } catch (error: RankContractException) {
            return RankLoadResult.Failed(error.message ?: "Invalid rank payload")
        }

        val fetchedAt = nowMs()
        if (!userId.isNullOrBlank() && !deviceId.isNullOrBlank()) {
            store.write(userId, deviceId, snapshot, body, fetchedAt)
        }
        onSessionVerified?.invoke(userId)
        return RankLoadResult.Fresh(snapshot, fetchedAt)
    }

    private sealed interface GetOutcome {
        data class Success(val status: Int, val body: String) : GetOutcome
        data class Failure(val message: String) : GetOutcome
    }

    private fun executeGet(url: String, accessToken: String): GetOutcome {
        val headers = mapOf(
            "Authorization" to "Bearer $accessToken",
            "Accept" to "application/json",
        )
        return try {
            val response = transport.get(url, headers)
            GetOutcome.Success(response.status, response.body)
        } catch (error: IOException) {
            GetOutcome.Failure(error.message ?: "Network error")
        } catch (error: Exception) {
            GetOutcome.Failure(error.message ?: "Rank request failed")
        }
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
