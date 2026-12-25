package com.focusgate.app.util

import android.content.Context
import com.focusgate.app.policy.RemotePolicySync
import org.json.JSONObject

data class PartnerStatus(
    val partnershipId: String,
    val partnerUserId: String,
    val displayName: String,
    /** "locked" | "focusing" | "open" */
    val gateStatus: String,
    val remainingTasks: Int,
    val completedToday: Int,
    val lastCheerMessage: String?,
    val lastCheerAt: String?,
)

data class PartnerOverview(
    val pendingInviteCode: String?,
    val partners: List<PartnerStatus>,
)

/**
 * Accountability Partner ("Bạn đồng hành · Co-Focus") client.
 *
 * Reuses the existing REST resource `GET /api/agent/partners` (overview) and
 * `POST /api/agent/partners` (actions: invite | accept | cheer). The account
 * comes from the bearer token only; the phone never sends its own user id.
 * Errors are read from the server `{ "error": "..." }` body via [AgentApi].
 */
object PartnersClient {
    private const val PATH = "/api/agent/partners"

    const val DEFAULT_CHEER_EN = "Cheers! Keep your gate locked & stay strong"
    const val DEFAULT_CHEER_VI = "Cụng ly! Giữ vững nhịp tập trung nhé"

    val GATE_STATUSES = setOf("locked", "focusing", "open")

    /** Last error token from the shared agent client. */
    val lastSyncError: String?
        get() = AgentApi.lastError

    fun fetchOverview(context: Context): PartnerOverview? =
        parseOverview(AgentApi.request(context, "GET", PATH))

    fun createInvite(context: Context): String? {
        val body = JSONObject().put("action", "invite")
        return parseInviteCode(AgentApi.request(context, "POST", PATH, body))
    }

    fun acceptInvite(context: Context, code: String): PartnerOverview? {
        val trimmed = code.trim()
        if (trimmed.isEmpty()) return null
        val body = JSONObject().put("action", "accept").put("code", trimmed)
        return parseOverview(AgentApi.request(context, "POST", PATH, body))
    }

    fun sendCheer(context: Context, partnerUserId: String, message: String): Boolean {
        if (partnerUserId.isBlank()) return false
        val text = message.trim().ifBlank { DEFAULT_CHEER_EN }.take(160)
        val body = JSONObject()
            .put("action", "cheer")
            .put("partnerUserId", partnerUserId)
            .put("message", text)
        return parseCheerSent(AgentApi.request(context, "POST", PATH, body))
    }

    /** Pure parser for `GET /api/agent/partners` (also returned by accept). */
    fun parseOverview(rawJson: String?): PartnerOverview? {
        if (rawJson.isNullOrBlank()) return null
        val root = runCatching { RemotePolicySync.parseJsonObject(rawJson) }.getOrNull() ?: return null
        val pending = (root["pendingInviteCode"] as? String)?.takeIf { it.isNotBlank() }
        val rawPartners = root["partners"] as? List<*> ?: emptyList<Any?>()
        val partners = rawPartners.mapNotNull { entry ->
            val map = entry as? Map<*, *> ?: return@mapNotNull null
            val partnershipId = (map["partnershipId"] as? String)?.takeIf { it.isNotBlank() }
                ?: return@mapNotNull null
            val partnerUserId = (map["partnerUserId"] as? String)?.takeIf { it.isNotBlank() }
                ?: return@mapNotNull null
            val gateStatus = (map["gateStatus"] as? String)?.lowercase()?.takeIf { it in GATE_STATUSES }
                ?: "open"
            val cheer = map["lastCheer"] as? Map<*, *>
            PartnerStatus(
                partnershipId = partnershipId,
                partnerUserId = partnerUserId,
                displayName = (map["displayName"] as? String)?.takeIf { it.isNotBlank() } ?: "Partner",
                gateStatus = gateStatus,
                remainingTasks = map["remainingTasks"].asInt().coerceAtLeast(0),
                completedToday = map["completedToday"].asInt().coerceAtLeast(0),
                lastCheerMessage = (cheer?.get("message") as? String)?.takeIf { it.isNotBlank() },
                lastCheerAt = (cheer?.get("createdAt") as? String)?.takeIf { it.isNotBlank() },
            )
        }
        return PartnerOverview(pendingInviteCode = pending, partners = partners)
    }

    /** Pure parser for `POST /api/agent/partners {action:"invite"}` → `{inviteCode}`. */
    fun parseInviteCode(rawJson: String?): String? {
        if (rawJson.isNullOrBlank()) return null
        val root = runCatching { RemotePolicySync.parseJsonObject(rawJson) }.getOrNull() ?: return null
        return (root["inviteCode"] as? String)?.takeIf { it.isNotBlank() }
    }

    /** Pure parser for `POST /api/agent/partners {action:"cheer"}` → `{sent}`. */
    fun parseCheerSent(rawJson: String?): Boolean {
        if (rawJson.isNullOrBlank()) return false
        val root = runCatching { RemotePolicySync.parseJsonObject(rawJson) }.getOrNull() ?: return false
        return root["sent"] == true
    }

    fun gateStatusLabel(gateStatus: String, isVi: Boolean): String = when (gateStatus) {
        "focusing" -> if (isVi) "Đang tập trung" else "Focusing"
        "locked" -> if (isVi) "Đang khóa cổng" else "Gate locked"
        else -> if (isVi) "Đã mở cổng" else "Gate open"
    }

    private fun Any?.asInt(): Int = when (this) {
        is Number -> toInt()
        is String -> toIntOrNull() ?: 0
        else -> 0
    }
}
