package com.focusgate.app.ui.v2.data

import android.content.Context
import com.focusgate.app.policy.UnauthorizedApiException
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.PlanSyncManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import androidx.compose.runtime.setValue
import com.focusgate.app.ui.v2.design.FgScreenContent
import com.focusgate.app.ui.v2.FgSheet
import com.focusgate.app.ui.v2.data.AgentMobileApi
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.material.icons.Icons
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.ui.text.style.TextAlign
import com.focusgate.app.ui.v2.design.FgPill
import com.focusgate.app.ui.v2.design.FgEmptyState
import androidx.compose.ui.Alignment
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip

class AgentApiException(
    val status: Int,
    message: String,
) : IOException(message)

/**
 * Shared authenticated JSON client for the rebuilt mobile screens.
 *
 * Uses the existing bearer session (with the same one-shot refresh behaviour as
 * PlanSyncManager) and never sends a user id: the server derives the account
 * from the token. All reward/XP/coin decisions remain server-side.
 */
object AgentMobileApi {
    private const val CONNECT_TIMEOUT_MS = 12_000
    private const val READ_TIMEOUT_MS = 20_000

    fun get(
        context: Context,
        path: String,
        query: Map<String, String?> = emptyMap(),
    ): JSONObject = execute(context, "GET", path, query, null).requireObject()

    fun getArray(
        context: Context,
        path: String,
        query: Map<String, String?> = emptyMap(),
    ): JSONArray {
        val raw = executeRaw(context, "GET", path, query, null)
        return JSONArray(raw)
    }

    fun post(context: Context, path: String, body: JSONObject = JSONObject()): JSONObject =
        execute(context, "POST", path, emptyMap(), body).requireObject()

    fun patch(context: Context, path: String, body: JSONObject): JSONObject =
        execute(context, "PATCH", path, emptyMap(), body).requireObject()

    fun delete(context: Context, path: String): JSONObject =
        execute(context, "DELETE", path, emptyMap(), null).requireObject()

    fun executeRaw(
        context: Context,
        method: String,
        path: String,
        query: Map<String, String?> = emptyMap(),
        body: JSONObject? = null,
    ): String {
        return PlanSyncManager.withValidToken(context) { token ->
            requestOnce(token, method, path, query, body)
        }
    }

    private fun execute(
        context: Context,
        method: String,
        path: String,
        query: Map<String, String?>,
        body: JSONObject?,
    ): ApiPayload = ApiPayload(executeRaw(context, method, path, query, body))

    private fun requestOnce(
        token: String,
        method: String,
        path: String,
        query: Map<String, String?>,
        body: JSONObject?,
    ): String {
        val base = AgentPreferences.DEFAULT_API_BASE_URL.trimEnd('/')
        val normalizedPath = if (path.startsWith("/")) path else "/$path"
        val queryString = query.entries
            .filter { it.value != null }
            .joinToString("&") { (key, value) ->
                "${encode(key)}=${encode(value.orEmpty())}"
            }
        val url = buildString {
            append(base)
            append(normalizedPath)
            if (queryString.isNotEmpty()) {
                append('?')
                append(queryString)
            }
        }
        val conn = (URL(url).openConnection() as HttpURLConnection).apply {
            requestMethod = method
            connectTimeout = CONNECT_TIMEOUT_MS
            readTimeout = READ_TIMEOUT_MS
            useCaches = false
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Accept", "application/json")
            setRequestProperty("Cache-Control", "no-cache")
            if (body != null || method == "POST" || method == "PATCH" || method == "PUT") {
                doOutput = true
                setRequestProperty("Content-Type", "application/json")
            }
        }
        try {
            if (body != null) {
                conn.outputStream.use { it.write(body.toString().toByteArray(Charsets.UTF_8)) }
            } else if (method == "POST" || method == "PATCH" || method == "PUT") {
                conn.outputStream.use { it.write("{}".toByteArray(Charsets.UTF_8)) }
            }
            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val raw = stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() }.orEmpty()
            if (code == 401) throw UnauthorizedApiException()
            if (code !in 200..299) {
                throw AgentApiException(code, parseErrorMessage(raw, "Request failed ($code)"))
            }
            return raw
        } finally {
            conn.disconnect()
        }
    }

    private fun parseErrorMessage(raw: String, fallback: String): String {
        if (raw.isBlank()) return fallback
        return runCatching {
            val obj = JSONObject(raw)
            obj.optString("error").takeIf { it.isNotBlank() }
                ?: obj.optString("message").takeIf { it.isNotBlank() }
                ?: fallback
        }.getOrDefault(fallback)
    }

    private fun encode(value: String): String = URLEncoder.encode(value, "UTF-8")

    private class ApiPayload(private val raw: String) {
        fun requireObject(): JSONObject {
            if (raw.isBlank()) return JSONObject()
            return JSONObject(raw)
        }
    }
}
