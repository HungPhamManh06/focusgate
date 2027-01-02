package com.focusgate.app.policy

import com.focusgate.app.data.UsageEvent
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

data class RemotePolicySnapshot(
    val pulledAtUtc: String,
    val lockActive: Boolean,
    val blockedPackages: Set<String>,
    val allowedPackages: Set<String>,
    val earnedMinutesBalance: Int = 0,
    val whitelistFocusMode: Boolean = false,
    val activeFocusRunning: Boolean = false,
    val bedtimeStart: String? = null,
    val bedtimeEnd: String? = null,
    val language: String = "en",
    val passUntil: Long? = null,
)

data class RemoteDeviceRegistration(
    val deviceId: String,
    val name: String,
    val platform: String,
    val status: String,
    val userId: String? = null,
)

data class SupabaseAuthSession(
    val accessToken: String,
    val refreshToken: String,
    val email: String,
    val userId: String? = null,
)

data class RemotePlanTask(
    val planTaskId: String,
    val taskId: String,
    val title: String,
    val kind: String,
    val status: String,
    val requiredFocusMinutes: Int,
    val focusDone: Int,
    val minValidMinutes: Int = 5,
    val focusConfirmed: Boolean = true,
)

data class RemoteDailyPlan(
    val id: String,
    val planDate: String,
    val status: String,
    val allTasksTotal: Int,
    val allTasksCompleted: Int,
    val allCompleted: Boolean,
    val tasks: List<RemotePlanTask>,
)

data class RemoteOpenTask(
    val taskId: String,
    val title: String,
    val kind: String,
    val status: String,
    val requiredFocusMinutes: Int,
)

data class TaskPriority(val taskId: String?, val version: Long) {
    companion object {
        /** Older servers omit priority. A missing version must never become a write at version zero. */
        internal fun parse(value: Any?): TaskPriority? {
            val obj = value as? Map<*, *> ?: return null
            val raw = (obj["version"] as? Number)?.toDouble() ?: return null
            if (raw !in 0.0..9007199254740991.0 || raw % 1.0 != 0.0) return null
            val version = raw.toLong()
            if (!obj.containsKey("taskId")) return null
            val id = obj["taskId"] ?: return TaskPriority(null, version)
            return (id as? String)?.takeIf { it.isNotBlank() }?.let { TaskPriority(it, version) }
        }
    }
}

data class RemotePlanSnapshot(
    val plan: RemoteDailyPlan?,
    val openTasks: List<RemoteOpenTask> = emptyList(),
    val activeGrantMinutes: Int,
    val unlocked: Boolean,
    val coinsEarned: Int = 0,
    val coinBalance: Int? = null,
    val priority: TaskPriority? = null,
)

/** Pending Must-do count for the current daily plan, or zero when no plan exists. */
fun RemotePlanSnapshot.pendingMustDoCount(): Int =
    BedtimeTaskReminder.pendingMustDoCount(plan?.tasks) ?: 0

object BedtimeTaskReminder {
    /** A null list means task state is unknown; an empty list is a confirmed zero. */
    fun pendingMustDoCount(tasks: List<RemotePlanTask>?): Int? = tasks?.count { task ->
        task.kind.equals("must_do", ignoreCase = true) &&
            !task.status.equals("completed", ignoreCase = true)
    }

    fun shouldShow(isBedtime: Boolean, pendingMustDoCount: Int?): Boolean =
        isBedtime && (pendingMustDoCount ?: 0) > 0
}

class UnauthorizedApiException : IOException("Unauthorized")

/**
 * Pure parser and policy reconciler for FocusGate `/api/agent/policy` JSON responses.
 * Uses pure Kotlin parsing (no Android `org.json` stub dependency in JVM unit tests).
 * Essential Android packages and explicit allowlisted packages always win over block rules.
 */
object RemotePolicySync {

    fun parsePolicyJson(rawJson: String): RemotePolicySnapshot {
        val obj = parseJsonObject(rawJson)
        val pulledAtUtc = (obj["pulledAtUtc"] as? String).orEmpty()
        val lockActive = (obj["lockActive"] as? Boolean) ?: false
        val blocked = (obj["blockedProcesses"] as? List<*>)
            ?.mapNotNull { (it as? String)?.trim()?.takeIf(String::isNotEmpty) }
            ?.toSet()
            ?: emptySet()
        val allowed = (obj["allowedProcesses"] as? List<*>)
            ?.mapNotNull { (it as? String)?.trim()?.takeIf(String::isNotEmpty) }
            ?.toSet()
            ?: emptySet()
        val earnedMinutesBalance = (obj["earnedMinutesBalance"] as? Number)?.toInt() ?: 0
        val whitelistFocusMode = (obj["whitelistFocusMode"] as? Boolean) ?: false
        val activeFocusObj = obj["activeFocusSession"] as? Map<*, *>
        val activeFocusRunning = (activeFocusObj?.get("status") as? String) == "running"
        val scheduleObj = obj["effectiveSchedule"] as? Map<*, *>
        val bedtimeStart = scheduleObj?.get("bedtimeStart") as? String
        val bedtimeEnd = scheduleObj?.get("bedtimeEnd") as? String
        val language = if ((obj["language"] as? String) == "vi") "vi" else "en"

        return RemotePolicySnapshot(
            pulledAtUtc = pulledAtUtc,
            lockActive = lockActive,
            blockedPackages = blocked,
            allowedPackages = allowed,
            earnedMinutesBalance = earnedMinutesBalance,
            whitelistFocusMode = whitelistFocusMode,
            activeFocusRunning = activeFocusRunning,
            bedtimeStart = bedtimeStart,
            bedtimeEnd = bedtimeEnd,
            language = language,
            passUntil = (obj["unlockPassUntil"] as? String)?.let {
                runCatching { java.time.Instant.parse(it).toEpochMilli() }.getOrNull()
            },
        )
    }

    fun toEffectiveBlockedPackages(snapshot: RemotePolicySnapshot): Set<String> {
        if (!snapshot.lockActive) return emptySet()
        return snapshot.blockedPackages
            .asSequence()
            .filter { pkg ->
                pkg.isNotBlank() &&
                    !snapshot.allowedPackages.contains(pkg) &&
                    !PolicyEvaluator.isEssential(pkg)
            }
            .toSet()
    }

    internal fun parseJsonObject(rawJson: String): Map<String, Any?> {
        val parser = MiniJsonParser(rawJson)
        val value = parser.parseValue()
        @Suppress("UNCHECKED_CAST")
        return value as? Map<String, Any?> ?: throw IllegalArgumentException("Expected JSON object")
    }

    private class MiniJsonParser(private val input: String) {
        private var pos = 0

        fun parseValue(): Any? {
            skipWhitespace()
            if (pos >= input.length) throw IllegalArgumentException("Unexpected end of JSON")
            return when (val ch = input[pos]) {
                '{' -> parseObject()
                '[' -> parseArray()
                '"' -> parseString()
                't', 'f' -> parseBoolean()
                'n' -> parseNull()
                else -> if (ch == '-' || ch.isDigit()) parseNumber() else throw IllegalArgumentException("Unexpected char: $ch")
            }
        }

        private fun parseObject(): Map<String, Any?> {
            expect('{')
            val map = linkedMapOf<String, Any?>()
            skipWhitespace()
            if (peek('}')) {
                pos++
                return map
            }
            while (true) {
                skipWhitespace()
                val key = parseString()
                skipWhitespace()
                expect(':')
                val value = parseValue()
                map[key] = value
                skipWhitespace()
                if (peek(',')) {
                    pos++
                } else {
                    expect('}')
                    return map
                }
            }
        }

        private fun parseArray(): List<Any?> {
            expect('[')
            val list = mutableListOf<Any?>()
            skipWhitespace()
            if (peek(']')) {
                pos++
                return list
            }
            while (true) {
                list.add(parseValue())
                skipWhitespace()
                if (peek(',')) {
                    pos++
                } else {
                    expect(']')
                    return list
                }
            }
        }

        private fun parseString(): String {
            expect('"')
            val sb = StringBuilder()
            while (pos < input.length) {
                val ch = input[pos++]
                if (ch == '"') return sb.toString()
                if (ch == '\\' && pos < input.length) {
                    when (val esc = input[pos++]) {
                        '"', '\\', '/' -> sb.append(esc)
                        'b' -> sb.append('\b')
                        'f' -> sb.append('\u000C')
                        'n' -> sb.append('\n')
                        'r' -> sb.append('\r')
                        't' -> sb.append('\t')
                        'u' -> {
                            val hex = input.substring(pos, pos + 4)
                            pos += 4
                            sb.append(hex.toInt(16).toChar())
                        }
                        else -> sb.append(esc)
                    }
                } else {
                    sb.append(ch)
                }
            }
            throw IllegalArgumentException("Unterminated JSON string")
        }

        private fun parseBoolean(): Boolean {
            return if (input.startsWith("true", pos)) {
                pos += 4
                true
            } else if (input.startsWith("false", pos)) {
                pos += 5
                false
            } else {
                throw IllegalArgumentException("Invalid boolean at $pos")
            }
        }

        private fun parseNull(): Any? {
            if (!input.startsWith("null", pos)) throw IllegalArgumentException("Invalid null at $pos")
            pos += 4
            return null
        }

        private fun parseNumber(): Double {
            val start = pos
            if (input[pos] == '-') pos++
            while (pos < input.length && (input[pos].isDigit() || input[pos] == '.' || input[pos] == 'e' || input[pos] == 'E' || input[pos] == '+' || input[pos] == '-')) {
                pos++
            }
            return input.substring(start, pos).toDouble()
        }

        private fun skipWhitespace() {
            while (pos < input.length && input[pos].isWhitespace()) pos++
        }

        private fun peek(expected: Char): Boolean = pos < input.length && input[pos] == expected

        private fun expect(expected: Char) {
            if (pos >= input.length || input[pos] != expected) {
                throw IllegalArgumentException("Expected '$expected' at $pos")
            }
            pos++
        }
    }
}

/**
 * Zero-dependency HTTP client for registering this Android device and pulling
 * `/api/agent/policy` snapshots from the FocusGate web API.
 */
class RemoteAgentSyncClient(
    private val connectTimeoutMs: Int = 10_000,
    private val readTimeoutMs: Int = 15_000,
) {
    fun registerDevice(
        apiBaseUrl: String,
        accessToken: String,
        deviceName: String,
        appVersion: String,
    ): RemoteDeviceRegistration {
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/devices/register").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Content-Type", "application/json")
        }

        val payload = """{"name":${quoteJson(deviceName)},"platform":"android","appVersion":${quoteJson(appVersion)}}"""
        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        val body = readResponseBody(conn, code)
        if (code !in 200..299) {
            throw IOException("Device registration failed ($code): $body")
        }

        val obj = RemotePolicySync.parseJsonObject(body)
        return RemoteDeviceRegistration(
            deviceId = obj["deviceId"] as? String ?: throw IOException("Missing deviceId"),
            name = obj["name"] as? String ?: deviceName,
            platform = obj["platform"] as? String ?: "android",
            status = obj["status"] as? String ?: "active",
            userId = (obj["userId"] as? String)?.trim()?.takeIf { it.isNotEmpty() },
        )
    }

    fun pullPolicy(
        apiBaseUrl: String,
        accessToken: String,
        deviceId: String,
    ): RemotePolicySnapshot {
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/agent/policy?deviceId=$deviceId").openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            useCaches = false
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Cache-Control", "no-cache")
        }

        val code = conn.responseCode
        val body = readResponseBody(conn, code)
        if (code !in 200..299) {
            throw IOException("Policy pull failed ($code): $body")
        }
        return RemotePolicySync.parsePolicyJson(body)
    }

    fun signInWithPassword(
        supabaseUrl: String,
        anonKey: String,
        email: String,
        password: String,
    ): SupabaseAuthSession {
        val base = supabaseUrl.trimEnd('/')
        val conn = (URL("$base/auth/v1/token?grant_type=password").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("apikey", anonKey)
            setRequestProperty("Content-Type", "application/json")
        }
        val payload = """{"email":${quoteJson(email)},"password":${quoteJson(password)}}"""
        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        val body = readResponseBody(conn, code)
        if (code !in 200..299) {
            throw IOException(parseErrorMessage(body, "Sign in failed ($code)"))
        }
        return parseAuthSession(body, email)
    }

    fun refreshSession(
        supabaseUrl: String,
        anonKey: String,
        refreshToken: String,
        fallbackEmail: String,
    ): SupabaseAuthSession {
        val base = supabaseUrl.trimEnd('/')
        val conn = (URL("$base/auth/v1/token?grant_type=refresh_token").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("apikey", anonKey)
            setRequestProperty("Content-Type", "application/json")
        }
        val payload = """{"refresh_token":${quoteJson(refreshToken)}}"""
        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        val body = readResponseBody(conn, code)
        if (code !in 200..299) {
            throw IOException("Session expired ($code)")
        }
        return parseAuthSession(body, fallbackEmail)
    }

    fun fetchTodayPlan(
        apiBaseUrl: String,
        accessToken: String,
    ): RemotePlanSnapshot {
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/agent/plan").openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            useCaches = false
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Cache-Control", "no-cache")
        }
        val code = conn.responseCode
        val body = readResponseBody(conn, code)
        if (code == 401) throw UnauthorizedApiException()
        if (code !in 200..299) {
            throw IOException(parseErrorMessage(body, "Plan sync failed ($code)"))
        }
        return parsePlanSnapshot(body)
    }

    fun setTaskPriority(
        apiBaseUrl: String,
        accessToken: String,
        taskId: String?,
        expectedVersion: Long,
    ): TaskPriority {
        require(expectedVersion >= 0 && (taskId == null || taskId.isNotBlank()))
        val base = apiBaseUrl.trimEnd('/')
        val conn = URL("$base/api/agent/plan/priority").openConnection() as HttpURLConnection
        try {
            conn.requestMethod = "POST"
            conn.connectTimeout = connectTimeoutMs
            conn.readTimeout = readTimeoutMs
            conn.doOutput = true
            conn.setRequestProperty("Authorization", "Bearer $accessToken")
            conn.setRequestProperty("Content-Type", "application/json")
            val payload = """{"taskId":${taskId?.let(::quoteJson) ?: "null"},"expectedVersion":$expectedVersion}"""
            conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            if (code == 401) throw UnauthorizedApiException()
            if (code == 409) throw IOException("Ghim đã thay đổi trên thiết bị khác. Vui lòng đồng bộ lại.")
            if (code !in 200..299) throw IOException("Không thể cập nhật ghim ($code).")
            val body = RemotePolicySync.parseJsonObject(readResponseBody(conn, code))
            return TaskPriority.parse(body["priority"]) ?: throw IOException("Dữ liệu ghim không hợp lệ.")
        } finally {
            conn.disconnect()
        }
    }

    fun completePlanTask(
        apiBaseUrl: String,
        accessToken: String,
        planTaskId: String,
        deviceId: String?,
    ): RemotePlanSnapshot {
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/agent/plan/complete").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Content-Type", "application/json")
        }
        val deviceField = if (deviceId != null) ""","deviceId":${quoteJson(deviceId)}""" else ""
        val payload = """{"planTaskId":${quoteJson(planTaskId)}$deviceField}"""
        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        val body = readResponseBody(conn, code)
        if (code == 401) throw UnauthorizedApiException()
        if (code !in 200..299) {
            throw IOException(parseErrorMessage(body, "Could not complete task ($code)"))
        }
        return parsePlanSnapshot(body)
    }

    fun pushUsageBatch(
        apiBaseUrl: String,
        accessToken: String,
        deviceId: String,
        events: List<UsageEvent>,
        labelLookup: (String) -> String?,
    ) {
        if (events.isEmpty()) return
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/agent/usage").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Content-Type", "application/json")
        }

        val itemsJson = events.joinToString(",") { evt ->
            val endedAt = evt.endedAt ?: evt.startedAt
            val durationSeconds = ((endedAt - evt.startedAt) / 1000L).coerceIn(0L, 86_400L)
            val clientEventId = "android-${deviceId.take(8)}-${evt.id}"
            val label = labelLookup(evt.packageName) ?: evt.packageName
            """{"clientEventId":${quoteJson(clientEventId)},"identifier":${quoteJson(evt.packageName)},"displayName":${quoteJson(label)},"startedAt":${quoteJson(formatIsoUtc(evt.startedAt))},"endedAt":${quoteJson(formatIsoUtc(endedAt))},"durationSeconds":$durationSeconds,"wasBlocked":${evt.blocked}}"""
        }
        val payload = """{"deviceId":${quoteJson(deviceId)},"events":[$itemsJson]}"""
        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        val body = readResponseBody(conn, code)
        if (code == 401) throw UnauthorizedApiException()
        if (code !in 200..299) {
            throw IOException(parseErrorMessage(body, "Usage sync failed ($code)"))
        }
    }

    fun pushProtectionEvent(
        apiBaseUrl: String,
        accessToken: String,
        deviceId: String,
        payloadJson: String,
    ) {
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/agent/protection").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Content-Type", "application/json")
        }
        val trimmed = payloadJson.trim().removeSuffix("}")
        val body = "$trimmed,\"deviceId\":${quoteJson(deviceId)}}"
        try {
            conn.outputStream.use { it.write(body.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val responseBody = readResponseBody(conn, code)
            if (code == 401) throw UnauthorizedApiException()
            if (code !in 200..299) {
                throw IOException(parseErrorMessage(responseBody, "Protection event sync failed ($code)"))
            }
        } finally {
            conn.disconnect()
        }
    }

    fun fetchGuardOverview(
        apiBaseUrl: String,
        accessToken: String,
    ): String {
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/agent/protection").openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            useCaches = false
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Cache-Control", "no-cache")
        }
        try {
            val code = conn.responseCode
            val body = readResponseBody(conn, code)
            if (code == 401) throw UnauthorizedApiException()
            if (code !in 200..299) {
                throw IOException(parseErrorMessage(body, "Guard overview failed ($code)"))
            }
            return body
        } finally {
            conn.disconnect()
        }
    }

    fun pushBlockRules(
        apiBaseUrl: String,
        accessToken: String,
        deviceId: String,
        rules: List<Pair<String, String>>,
    ) {
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/agent/rules").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Content-Type", "application/json")
        }

        val itemsJson = rules.joinToString(",") { (pkg, label) ->
            """{"identifier":${quoteJson(pkg)},"displayName":${quoteJson(label)}}"""
        }
        val payload = """{"deviceId":${quoteJson(deviceId)},"rules":[$itemsJson]}"""
        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
        val code = conn.responseCode
        val body = readResponseBody(conn, code)
        if (code == 401) throw UnauthorizedApiException()
        if (code !in 200..299) {
            throw IOException(parseErrorMessage(body, "Rules sync failed ($code)"))
        }
    }

    private fun formatIsoUtc(epochMs: Long): String {
        val fmt = SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.US)
        fmt.timeZone = TimeZone.getTimeZone("UTC")
        return fmt.format(Date(epochMs))
    }

    private fun parseAuthSession(body: String, fallbackEmail: String): SupabaseAuthSession {
        val obj = RemotePolicySync.parseJsonObject(body)
        val accessToken = obj["access_token"] as? String
            ?: throw IOException("Missing access_token")
        val refreshToken = obj["refresh_token"] as? String
            ?: throw IOException("Missing refresh_token")
        val userObj = obj["user"] as? Map<*, *>
        val email = (userObj?.get("email") as? String)?.takeIf { it.isNotBlank() } ?: fallbackEmail
        val userId = (userObj?.get("id") as? String)?.trim()?.takeIf { it.isNotEmpty() }
        return SupabaseAuthSession(
            accessToken = accessToken,
            refreshToken = refreshToken,
            email = email,
            userId = userId,
        )
    }

    fun activateUnlockPass(
        apiBaseUrl: String,
        accessToken: String,
        minutes: Int,
    ): EarnedPass {
        require(minutes in 5..60)
        val conn = (URL("${apiBaseUrl.trimEnd('/')}/api/agent/unlock-pass").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = 10_000
            readTimeout = 10_000
            doOutput = true
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Content-Type", "application/json")
        }
        try {
            conn.outputStream.use { out ->
                out.write("""{"minutes":$minutes}""".toByteArray(Charsets.UTF_8))
            }
            val code = conn.responseCode
            val body = readResponseBody(conn, code)
            if (code == 401) throw UnauthorizedApiException()
            if (code !in 200..299) {
                throw IOException(parseErrorMessage(body, "Unlock pass failed ($code)"))
            }
            val obj = RemotePolicySync.parseJsonObject(body)
            return EarnedPass.parse(obj, minutes)
        } finally {
            conn.disconnect()
        }
    }

    internal fun parsePlanSnapshot(body: String): RemotePlanSnapshot {
        val obj = RemotePolicySync.parseJsonObject(body)
        return parsePlanSnapshotObject(obj)
    }

    private fun parsePlanSnapshotObject(obj: Map<*, *>): RemotePlanSnapshot {
        val activeGrantMinutes = (obj["activeGrantMinutes"] as? Number)?.toInt() ?: 0
        val unlocked = obj["unlocked"] as? Boolean ?: false
        val coinsEarned = (obj["coinsEarned"] as? Number)?.toInt() ?: 0
        val coinBalance = (obj["coinBalance"] as? Number)?.toInt()
        val openTasks = (obj["openTasks"] as? List<*>)?.mapNotNull { entry ->
            val t = entry as? Map<*, *> ?: return@mapNotNull null
            RemoteOpenTask(
                taskId = t["taskId"] as? String ?: return@mapNotNull null,
                title = t["title"] as? String ?: "Untitled task",
                kind = t["kind"] as? String ?: "must_do",
                status = t["status"] as? String ?: "todo",
                requiredFocusMinutes = (t["requiredFocusMinutes"] as? Number)?.toInt() ?: 0,
            )
        }.orEmpty()
        val planObj = obj["plan"] as? Map<*, *>
        if (planObj == null) {
            return RemotePlanSnapshot(
                plan = null,
                openTasks = openTasks,
                activeGrantMinutes = activeGrantMinutes,
                unlocked = unlocked,
                coinsEarned = coinsEarned,
                coinBalance = coinBalance,
                priority = TaskPriority.parse(obj["priority"]),
            )
        }

        val rawTasks = (planObj["tasks"] as? List<*>)?.mapNotNull { entry ->
            val t = entry as? Map<*, *> ?: return@mapNotNull null
            RemotePlanTask(
                planTaskId = t["planTaskId"] as? String ?: return@mapNotNull null,
                taskId = t["taskId"] as? String ?: "",
                title = t["title"] as? String ?: "Untitled task",
                kind = t["kind"] as? String ?: "must_do",
                status = t["status"] as? String ?: "todo",
                requiredFocusMinutes = (t["requiredFocusMinutes"] as? Number)?.toInt() ?: 0,
                focusDone = (t["focusDone"] as? Number)?.toInt() ?: 0,
                focusConfirmed = (t["focusDone"] as? Number)?.toDouble()?.let { it.isFinite() && it >= 0 } == true,
                minValidMinutes = ((planObj["minValidMinutes"] as? Number)?.toInt() ?: 5).coerceAtLeast(1),
            )
        }.orEmpty()

        return RemotePlanSnapshot(
            plan = RemoteDailyPlan(
                id = planObj["id"] as? String ?: "",
                planDate = planObj["planDate"] as? String ?: "",
                status = planObj["status"] as? String ?: "draft",
                allTasksTotal = (planObj["allTasksTotal"] as? Number)?.toInt() ?: rawTasks.size,
                allTasksCompleted = (planObj["allTasksCompleted"] as? Number)?.toInt()
                    ?: rawTasks.count { it.status == "completed" },
                allCompleted = planObj["allCompleted"] as? Boolean ?: false,
                tasks = rawTasks,
            ),
            openTasks = openTasks,
            activeGrantMinutes = activeGrantMinutes,
            unlocked = unlocked,
            coinsEarned = coinsEarned,
            coinBalance = coinBalance,
            priority = TaskPriority.parse(obj["priority"]),
        )
    }

    private fun parseErrorMessage(body: String, fallback: String): String {
        return try {
            val obj = RemotePolicySync.parseJsonObject(body)
            (obj["error_description"] as? String)
                ?: (obj["msg"] as? String)
                ?: (obj["error"] as? String)
                ?: fallback
        } catch (_: Exception) {
            fallback
        }
    }

    fun buildTodayPlan(
        apiBaseUrl: String,
        accessToken: String,
    ): RemotePlanSnapshot {
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/agent/plan").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Content-Type", "application/json")
        }
        conn.outputStream.use { it.write("{}".toByteArray(Charsets.UTF_8)) }

        val code = conn.responseCode
        val body = readResponseBody(conn, code)
        if (code == 401) throw UnauthorizedApiException()
        if (code !in 200..299) throw IllegalStateException("Plan build failed ($code): $body")
        return parsePlanSnapshot(body)
    }

    fun createTaskAndOptionallyPlan(
        apiBaseUrl: String,
        accessToken: String,
        title: String,
        kind: String,
        requiredFocusMinutes: Int,
        addToTodayPlan: Boolean,
        dueDate: String? = null,
    ): RemotePlanSnapshot {
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/agent/tasks").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Content-Type", "application/json")
        }
        val dueJson = if (!dueDate.isNullOrBlank()) ""","dueDate":${quoteJson(dueDate)}""" else ""
        val payload = """{"title":${quoteJson(title.trim())},"kind":${quoteJson(kind)},"requiredFocusMinutes":${requiredFocusMinutes.coerceIn(0, 240)},"addToTodayPlan":$addToTodayPlan$dueJson}"""
        try {
            conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val body = readResponseBody(conn, code)
            if (code == 401) throw UnauthorizedApiException()
            if (code !in 200..299) {
                throw IOException(parseErrorMessage(body, "Task creation failed ($code)"))
            }
            val obj = RemotePolicySync.parseJsonObject(body)
            val snapObj = obj["snapshot"] as? Map<*, *> ?: obj
            return parsePlanSnapshotObject(snapObj)
        } finally {
            conn.disconnect()
        }
    }

    fun runPlanLifecycle(
        apiBaseUrl: String,
        accessToken: String,
        action: String,
        deviceId: String?,
    ): Pair<RemotePlanSnapshot, Int> {
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/agent/plan/lifecycle").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Content-Type", "application/json")
        }
        val devJson = if (deviceId != null) quoteJson(deviceId) else "null"
        val payload = """{"action":${quoteJson(action)},"deviceId":$devJson}"""
        try {
            conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
            val code = conn.responseCode
            val body = readResponseBody(conn, code)
            if (code == 401) throw UnauthorizedApiException()
            if (code !in 200..299) {
                throw IOException(parseErrorMessage(body, "Plan action failed ($code)"))
            }
            val obj = RemotePolicySync.parseJsonObject(body)
            val granted = (obj["grantedMinutes"] as? Number)?.toInt() ?: 0
            val snapObj = obj["snapshot"] as? Map<*, *> ?: obj
            return parsePlanSnapshotObject(snapObj) to granted
        } finally {
            conn.disconnect()
        }
    }

    fun pushDailyHealthMetric(
        apiBaseUrl: String,
        accessToken: String,
        deviceId: String?,
        date: String,
        steps: Int,
        activeCalories: Int,
        sleepMinutes: Int,
        weightKg: Double?,
    ) {
        val base = apiBaseUrl.trimEnd('/')
        val conn = (URL("$base/api/agent/health").openConnection() as HttpURLConnection).apply {
            requestMethod = "POST"
            connectTimeout = connectTimeoutMs
            readTimeout = readTimeoutMs
            doOutput = true
            setRequestProperty("Authorization", "Bearer $accessToken")
            setRequestProperty("Content-Type", "application/json")
        }

        val devJson = if (deviceId != null) quoteJson(deviceId) else "null"
        val weightJson = if (weightKg != null && weightKg > 0.0) String.format(java.util.Locale.US, "%.2f", weightKg) else "null"
        val payload = """{"deviceId":$devJson,"metrics":[{"date":${quoteJson(date)},"steps":${steps.coerceIn(0, 200_000)},"sleepMinutes":${sleepMinutes.coerceIn(0, 1440)},"activeCalories":${activeCalories.coerceIn(0, 20_000)},"weightKg":$weightJson,"source":"android_manual"}]}"""
        conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }

        val code = conn.responseCode
        val body = readResponseBody(conn, code)
        if (code == 401) throw UnauthorizedApiException()
        if (code !in 200..299) throw IllegalStateException("Health sync failed ($code): $body")
    }

    private fun readResponseBody(conn: HttpURLConnection, code: Int): String {
        val stream = if (code in 200..299) conn.inputStream else (conn.errorStream ?: conn.inputStream)
        return stream?.bufferedReader(Charsets.UTF_8)?.use { it.readText() } ?: ""
    }

    private fun quoteJson(value: String): String =
        buildString {
            append('"')
            for (ch in value) {
                when (ch) {
                    '"' -> append("\\\"")
                    '\\' -> append("\\\\")
                    '\n' -> append("\\n")
                    '\r' -> append("\\r")
                    '\t' -> append("\\t")
                    else -> append(ch)
                }
            }
            append('"')
        }
}
