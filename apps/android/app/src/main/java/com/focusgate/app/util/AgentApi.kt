package com.focusgate.app.util

import android.content.Context
import com.focusgate.app.policy.UnauthorizedApiException
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

/**
 * Shared HTTP client for the agent API routes (paths starting with `/api/agent`)
 * used by the classic UI.
 *
 * The bearer token identifies the account (never a user id), the token is
 * refreshed through [PlanSyncManager.withValidToken], and error bodies are
 * `{ "error": "<token>" }`. A 401 refreshes and retries once, then throws
 * [UnauthorizedApiException].
 */
internal object AgentApi {
    const val NOT_SIGNED_IN = "not_signed_in"
    const val NETWORK_ERROR = "network_error"
    const val UNAUTHORIZED = "HTTP 401"

    private const val CONNECT_TIMEOUT_MS = 12_000
    private const val READ_TIMEOUT_MS = 20_000

    @Volatile
    var lastError: String? = null
        private set

    /** Last error token, or `network_error` when nothing was recorded. */
    fun lastErrorOrNetwork(): String = lastError ?: NETWORK_ERROR

    fun isSignedIn(context: Context): Boolean =
        !AgentPreferences.getAccessToken(context).isNullOrBlank()

    /** Returns the response body, or null after storing [lastError]. */
    fun request(
        context: Context,
        method: String,
        path: String,
        body: JSONObject? = null,
    ): String? {
        if (!isSignedIn(context)) {
            lastError = NOT_SIGNED_IN
            return null
        }
        lastError = null
        val base = AgentPreferences.DEFAULT_API_BASE_URL.trimEnd('/')
        return try {
            PlanSyncManager.withValidToken(context) { token ->
                val conn = (URL("$base$path").openConnection() as HttpURLConnection).apply {
                    requestMethod = method
                    connectTimeout = CONNECT_TIMEOUT_MS
                    readTimeout = READ_TIMEOUT_MS
                    useCaches = false
                    setRequestProperty("Authorization", "Bearer $token")
                    setRequestProperty("Accept", "application/json")
                    if (body != null) {
                        doOutput = true
                        setRequestProperty("Content-Type", "application/json")
                        outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
                    }
                }
                try {
                    val code = conn.responseCode
                    val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                    val text = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
                    if (code == 401) {
                        lastError = UNAUTHORIZED
                        throw UnauthorizedApiException()
                    }
                    if (code !in 200..299) {
                        val errMsg = runCatching { JSONObject(text).optString("error", "") }
                            .getOrNull().orEmpty()
                        lastError = if (errMsg.isNotBlank()) errMsg else "HTTP $code"
                        return@withValidToken null
                    }
                    text
                } finally {
                    conn.disconnect()
                }
            }
        } catch (_: IOException) {
            if (lastError == null) lastError = NETWORK_ERROR
            null
        } catch (e: Exception) {
            if (lastError == UNAUTHORIZED) {
                AgentPreferences.clearAuthSession(context)
            }
            if (lastError == null) lastError = e.message ?: "sync_error"
            null
        }
    }
}
