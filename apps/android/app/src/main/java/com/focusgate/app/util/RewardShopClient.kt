package com.focusgate.app.util

import android.content.Context
import com.focusgate.app.policy.UnauthorizedApiException
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

data class ServerRewardRedeem(
    val balance: Int,
    val coinsCharged: Int,
    val snapshot: RewardShopSnapshot?,
)

/**
 * Talks to the same server endpoints the web shop uses
 * (`/api/agent/rewards*`, backed by migration 0037). Every call returns null when
 * there is no session or no network so the sheet can simply show "offline" and
 * keep the local wallet untouched — the server is the only place coins move.
 */
object RewardShopClient {
    @Volatile
    var lastSyncError: String? = null
        private set

    private fun request(
        context: Context,
        method: String,
        path: String,
        body: String? = null,
    ): JSONObject? {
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
                    if (text.isBlank()) null else JSONObject(text)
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

    private fun parseItem(obj: JSONObject?, coinsPerVnd: Int): RewardShopItem? {
        if (obj == null) return null
        val id = obj.optString("id", "")
        if (id.isBlank()) return null
        val priceVnd = obj.optInt("priceVnd", 0)
        return RewardShopItem(
            id = id,
            title = obj.optString("title", "Reward"),
            emoji = obj.optString("emoji", "🎁").ifBlank { "🎁" },
            category = obj.optString("category", "other"),
            priceVnd = priceVnd,
            coins = if (obj.has("coins")) {
                obj.optInt("coins", 0)
            } else {
                RewardShopEngine.coinsForPrice(priceVnd, coinsPerVnd)
            },
        )
    }

    private fun parseClaim(obj: JSONObject?): RewardClaim? {
        if (obj == null) return null
        val id = obj.optString("id", "")
        if (id.isBlank()) return null
        return RewardClaim(
            id = id,
            title = obj.optString("title", "Reward"),
            emoji = obj.optString("emoji", "🎁").ifBlank { "🎁" },
            category = obj.optString("category", "other"),
            priceVnd = obj.optInt("priceVnd", 0),
            coinsCharged = obj.optInt("coinsCharged", 0),
            status = RewardClaimStatus.fromApi(obj.optString("status", "open")),
            createdAtMs = obj.optLong("createdAtMs", 0L),
        )
    }

    private fun parseClaims(array: JSONArray?): List<RewardClaim> {
        if (array == null) return emptyList()
        val claims = ArrayList<RewardClaim>(array.length())
        for (index in 0 until array.length()) {
            parseClaim(array.optJSONObject(index))?.let { claims.add(it) }
        }
        return claims
    }

    fun parseSnapshot(obj: JSONObject?): RewardShopSnapshot? {
        if (obj == null) return null
        if (!obj.has("balance")) return null
        val coinsPerVnd = RewardShopEngine.clampCoinsPerVnd(obj.optInt("coinsPerVnd", 1))
        val items = ArrayList<RewardShopItem>()
        val rawItems = obj.optJSONArray("items")
        if (rawItems != null) {
            for (index in 0 until rawItems.length()) {
                parseItem(rawItems.optJSONObject(index), coinsPerVnd)?.let { items.add(it) }
            }
        }
        val stats = obj.optJSONObject("stats")
        return RewardShopSnapshot(
            coinsPerVnd = coinsPerVnd,
            balance = obj.optInt("balance", 0),
            items = items,
            openClaims = parseClaims(obj.optJSONArray("openClaims")),
            recentClaims = parseClaims(obj.optJSONArray("recentClaims")),
            coinsThisMonth = stats?.optInt("coinsThisMonth", 0) ?: 0,
            boughtCount = stats?.optInt("boughtCount", 0) ?: 0,
            cancelledCount = stats?.optInt("cancelledCount", 0) ?: 0,
        )
    }

    fun fetchShop(context: Context): RewardShopSnapshot? =
        parseSnapshot(request(context, "GET", "/api/agent/rewards"))

    fun upsertItem(
        context: Context,
        id: String?,
        title: String,
        emoji: String,
        category: String,
        priceVnd: Int,
    ): RewardShopSnapshot? {
        val body = JSONObject().apply {
            put("op", "upsert")
            if (id.isNullOrBlank()) put("id", JSONObject.NULL) else put("id", id)
            put("title", title)
            put("emoji", emoji)
            put("category", category)
            put("priceVnd", priceVnd)
        }
        return parseSnapshot(request(context, "POST", "/api/agent/rewards/items", body.toString()))
    }

    fun archiveItem(context: Context, id: String, archived: Boolean = true): RewardShopSnapshot? {
        val body = JSONObject().apply {
            put("op", "archive")
            put("id", id)
            put("archived", archived)
        }
        return parseSnapshot(request(context, "POST", "/api/agent/rewards/items", body.toString()))
    }

    fun setRatio(context: Context, coinsPerVnd: Int): RewardShopSnapshot? {
        val body = JSONObject().apply {
            put("op", "ratio")
            put("coinsPerVnd", RewardShopEngine.clampCoinsPerVnd(coinsPerVnd))
        }
        return parseSnapshot(request(context, "POST", "/api/agent/rewards/items", body.toString()))
    }

    fun redeem(context: Context, itemId: String, idempotencyKey: String): ServerRewardRedeem? {
        val body = JSONObject().apply {
            put("itemId", itemId)
            put("idempotencyKey", idempotencyKey)
        }
        val obj = request(context, "POST", "/api/agent/rewards/redeem", body.toString()) ?: return null
        return ServerRewardRedeem(
            balance = obj.optInt("balance", 0),
            coinsCharged = obj.optInt("coinsCharged", 0),
            snapshot = parseSnapshot(obj.optJSONObject("snapshot")),
        )
    }

    fun markBought(context: Context, redemptionId: String): RewardShopSnapshot? {
        val body = JSONObject().apply {
            put("op", "bought")
            put("redemptionId", redemptionId)
        }
        return parseSnapshot(request(context, "POST", "/api/agent/rewards/claim", body.toString()))
    }

    fun cancel(context: Context, redemptionId: String, reason: String?): RewardShopSnapshot? {
        val body = JSONObject().apply {
            put("op", "cancel")
            put("redemptionId", redemptionId)
            if (reason.isNullOrBlank()) put("reason", JSONObject.NULL) else put("reason", reason)
        }
        return parseSnapshot(request(context, "POST", "/api/agent/rewards/claim", body.toString()))
    }
}
