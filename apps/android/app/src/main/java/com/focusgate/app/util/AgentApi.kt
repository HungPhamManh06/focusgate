package com.focusgate.app.util

import android.content.Context
import com.focusgate.app.policy.UnauthorizedApiException
import com.focusgate.app.ui.v2.data.AgentApiException
import com.focusgate.app.ui.v2.data.AgentMobileApi
import org.json.JSONObject
import java.io.IOException

/**
 * Legacy facade over [AgentMobileApi] kept for the classic UI clients
 * (Discover, Partners, Victory Jar, Replay, Time Capsules).
 *
 * Delegates the actual HTTP work, bearer refresh/retry and error-body parsing
 * to [AgentMobileApi] so there is a single transport for the agent API.
 * Returns `null` on failure after recording [lastError]; a 401 after refresh
 * clears the stored session and records [UNAUTHORIZED].
 */
internal object AgentApi {
    const val NOT_SIGNED_IN = "not_signed_in"
    const val NETWORK_ERROR = "network_error"
    const val UNAUTHORIZED = "HTTP 401"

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
        return try {
            AgentMobileApi.executeRaw(context, method, path, body = body)
        } catch (e: UnauthorizedApiException) {
            lastError = UNAUTHORIZED
            AgentPreferences.clearAuthSession(context)
            null
        } catch (e: AgentApiException) {
            lastError = e.message?.takeIf { it.isNotBlank() } ?: "HTTP ${e.status}"
            null
        } catch (_: IOException) {
            if (lastError == null) lastError = NETWORK_ERROR
            null
        } catch (e: Exception) {
            if (lastError == null) lastError = e.message ?: "sync_error"
            null
        }
    }
}
