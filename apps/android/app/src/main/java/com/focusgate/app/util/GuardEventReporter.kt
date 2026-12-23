package com.focusgate.app.util

import android.content.Context
import com.focusgate.app.data.FocusGateDatabase
import com.focusgate.app.policy.RemoteAgentSyncClient
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.UUID

/**
 * Queues protection off / re-arm events for the server Guard integrity log and
 * refreshes the cached Shield overview. Events contain only timestamps, the
 * chosen reason, pending Must-do count and remaining focus minutes.
 */
object GuardEventReporter {
    const val ACTION_TYPE = "protection_event"

    suspend fun recordEvent(
        context: Context,
        eventType: String,
        reasonCode: String?,
        pendingMustDo: Int,
        remainingFocusMinutes: Int,
    ) {
        val payload = JSONObject().apply {
            put("eventType", eventType)
            if (reasonCode.isNullOrBlank()) put("reasonCode", JSONObject.NULL) else put("reasonCode", reasonCode)
            put("pendingMustDo", pendingMustDo.coerceIn(0, 50))
            put("remainingFocusMinutes", remainingFocusMinutes.coerceIn(0, 2000))
            put("occurredAt", formatIsoUtc(System.currentTimeMillis()))
            put("clientKey", "android-${UUID.randomUUID()}")
            put(
                "notifyPartner",
                eventType == "monitoring_disabled" &&
                    pendingMustDo > 0 &&
                    AgentPreferences.isGuardNotifyPartner(context),
            )
        }
        OfflineSyncWorker.enqueueAction(context, ACTION_TYPE, payload)
    }

    /** Pushes one queued event. Throws on failure so the offline worker retries. */
    fun pushPayload(context: Context, payloadJson: String) {
        PlanSyncManager.withValidToken(context) { token ->
            val deviceId = PlanSyncManager.ensureRegisteredDevice(context, token)
            RemoteAgentSyncClient().pushProtectionEvent(
                apiBaseUrl = AgentPreferences.DEFAULT_API_BASE_URL,
                accessToken = token,
                deviceId = deviceId,
                payloadJson = payloadJson,
            )
        }
    }

    /** Best-effort flush used by the normal plan sync. */
    fun flushPending(context: Context, token: String, deviceId: String) {
        val dao = FocusGateDatabase.get(context).pendingSyncDao()
        val pending = runBlocking { dao.getPending() }
            .filter { it.actionType == ACTION_TYPE }
        if (pending.isEmpty()) return
        val client = RemoteAgentSyncClient()
        for (action in pending) {
            try {
                client.pushProtectionEvent(
                    apiBaseUrl = AgentPreferences.DEFAULT_API_BASE_URL,
                    accessToken = token,
                    deviceId = deviceId,
                    payloadJson = action.payloadJson,
                )
                runBlocking { dao.deleteById(action.id) }
            } catch (_: Exception) {
                runBlocking { dao.incrementRetry(action.id) }
            }
        }
    }

    fun cacheOverview(context: Context, token: String) {
        val client = RemoteAgentSyncClient()
        val raw = client.fetchGuardOverview(AgentPreferences.DEFAULT_API_BASE_URL, token)
        val obj = JSONObject(raw)
        val summary = listOf(
            obj.optInt("currentStreak", 0).toString(),
            obj.optString("todayStatus", "none"),
            obj.optInt("perfectDays", 0).toString(),
            obj.optInt("rescuedDays", 0).toString(),
            obj.optInt("brokenDays", 0).toString(),
            obj.optInt("bonusCoins", 25).toString(),
        ).joinToString("|")
        AgentPreferences.setGuardOverviewSummary(context, summary)
    }

    fun refreshOverview(context: Context) {
        runCatching {
            PlanSyncManager.withValidToken(context) { token ->
                cacheOverview(context, token)
            }
        }
    }

    fun formatIsoUtc(epochMs: Long): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        return fmt.format(Date(epochMs))
    }

    /**
     * Direct helper used by tests and notification actions where only the
     * bearer token is available; POSTs the payload without touching Room.
     */
    fun postEventDirect(
        apiBaseUrl: String,
        accessToken: String,
        deviceId: String,
        payloadJson: String,
    ) {
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/agent/protection").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 10_000
            readTimeout = 15_000
            doOutput = true
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Content-Type", "application/json")
        }
        try {
            conn.outputStream.use { it.write(payloadJson.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            if (code !in 200..299) {
                throw IOException("Protection event failed ($code)")
            }
        } finally {
            conn.disconnect()
        }
    }
}
