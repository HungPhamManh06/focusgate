package com.focusgate.app.util

import android.content.Context
import com.focusgate.app.policy.UnauthorizedApiException
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL

data class ServerCoinWallet(
    val balance: Int,
    val updatedAtMs: Long,
)

data class ServerCoinClaim(
    val coinsEarned: Int,
    val balance: Int,
    val updatedAtMs: Long,
    val applied: Boolean,
)

data class ServerTaiXiuRound(
    val roundId: String,
    val opensAtMs: Long,
)

data class ServerTaiXiuBet(
    val dice: List<Int>,
    val total: Int,
    val result: String,
    val won: Boolean,
    val stake: Int,
    val payout: Int,
    val net: Int,
    val balance: Int,
    val updatedAtMs: Long,
)

/**
 * Shared server coin wallet for signed-in Android users (see COIN_WALLET_SYNC.md).
 * Every method returns null when there is no session, no network, or the server
 * rejects the call, so the game can fall back to the local wallet.
 */
object CoinWalletClient {
    @Volatile
    private var migratedThisSession = false

    @Volatile
    var lastSyncError: String? = null
        private set

    private fun hasToken(context: Context): Boolean =
        !AgentPreferences.getAccessToken(context).isNullOrBlank()

    private fun request(
        context: Context,
        method: String,
        path: String,
        body: String? = null,
    ): JSONObject? {
        if (!hasToken(context)) {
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
                        val errText = runCatching { conn.errorStream?.bufferedReader()?.use { it.readText() } }.getOrNull().orEmpty()
                        val errMsg = runCatching { JSONObject(errText).optString("error", "") }.getOrNull().orEmpty()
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

    private fun parseWallet(obj: JSONObject?): ServerCoinWallet? {
        if (obj == null) return null
        if (!obj.has("balance")) return null
        return ServerCoinWallet(
            balance = obj.optInt("balance", 0),
            updatedAtMs = obj.optLong("updatedAtMs", 0L),
        )
    }

    fun applyServerCoins(context: Context, balance: Int, updatedAtMs: Long = System.currentTimeMillis()) {
        if (balance < 0) return
        val stamp = maxOf(updatedAtMs, System.currentTimeMillis())
        AgentPreferences.setSanctuaryCoinsFromWeb(context, balance, stamp)
    }

    fun fetchWallet(context: Context): ServerCoinWallet? =
        parseWallet(request(context, "GET", "/api/agent/coins"))

    fun migrateLocal(context: Context, localBalance: Int): ServerCoinWallet? {
        val body = JSONObject()
            .put("localBalance", localBalance.coerceAtLeast(0))
            .put("idempotencyKey", "android-local-wallet-migration")
            .toString()
        return parseWallet(request(context, "POST", "/api/agent/coins/migrate", body))
    }

    /**
     * Syncs the authoritative server coin balance to Android SharedPreferences.
     * Attempts one-time local wallet migration first in this app process.
     */
    fun syncWallet(context: Context): ServerCoinWallet? {
        if (!hasToken(context)) return null
        val wallet = if (!migratedThisSession) {
            migratedThisSession = true
            migrateLocal(context, AgentPreferences.getSanctuaryCoins(context))
                ?: fetchWallet(context)
        } else {
            fetchWallet(context)
        }
        if (wallet != null) {
            applyServerCoins(context, wallet.balance, wallet.updatedAtMs)
        }
        return wallet
    }

    fun claimActivity(
        context: Context,
        reason: String,
        refId: String,
        idempotencyKey: String,
        amount: Int? = null,
    ): ServerCoinClaim? {
        if (!hasToken(context)) return null
        val payload = JSONObject()
            .put("kind", "activity")
            .put("reason", reason)
            .put("refId", refId)
            .put("idempotencyKey", idempotencyKey)
        if (amount != null && amount > 0) {
            payload.put("amount", amount)
        }
        val obj = request(context, "POST", "/api/agent/coins/claim", payload.toString()) ?: return null
        if (!obj.has("balance")) return null
        val claim = ServerCoinClaim(
            coinsEarned = obj.optInt("coinsEarned", 0),
            balance = obj.optInt("balance", 0),
            updatedAtMs = obj.optLong("updatedAtMs", System.currentTimeMillis()),
            applied = obj.optBoolean("applied", false),
        )
        applyServerCoins(context, claim.balance, claim.updatedAtMs)
        return claim
    }

    fun startRound(context: Context): ServerTaiXiuRound? {
        val obj = request(context, "POST", "/api/agent/tai-xiu/start", "{}") ?: return null
        val roundId = obj.optString("roundId", "")
        if (roundId.isBlank()) return null
        return ServerTaiXiuRound(roundId = roundId, opensAtMs = obj.optLong("opensAtMs", 0L))
    }

    fun bet(
        context: Context,
        roundId: String,
        side: TaiXiuSide,
        stake: Int,
        idempotencyKey: String,
    ): ServerTaiXiuBet? {
        val sideValue = if (side == TaiXiuSide.TAI) "tai" else "xiu"
        val body = JSONObject()
            .put("roundId", roundId)
            .put("side", sideValue)
            .put("stake", stake)
            .put("idempotencyKey", idempotencyKey)
            .toString()
        val obj = request(context, "POST", "/api/agent/tai-xiu/bet", body) ?: return null
        val diceArr = obj.optJSONArray("dice") ?: return null
        if (diceArr.length() != 3) return null
        val dice = (0 until 3).map { diceArr.optInt(it, 1) }
        return ServerTaiXiuBet(
            dice = dice,
            total = obj.optInt("total", dice.sum()),
            result = if (obj.optString("result") == "tai") "tai" else "xiu",
            won = obj.optBoolean("won", false),
            stake = obj.optInt("stake", stake),
            payout = obj.optInt("payout", 0),
            net = obj.optInt("net", 0),
            balance = obj.optInt("balance", 0),
            updatedAtMs = obj.optLong("updatedAtMs", 0L),
        )
    }
}
