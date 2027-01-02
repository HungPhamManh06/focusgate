package com.focusgate.app.util

import android.content.Context
import android.os.Build
import com.focusgate.app.BuildConfig
import com.focusgate.app.data.FocusGateDatabase
import com.focusgate.app.policy.RemoteAgentSyncClient
import com.focusgate.app.policy.TaskPriority
import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.policy.pendingMustDoCount
import com.focusgate.app.policy.UnauthorizedApiException
import com.focusgate.app.ui.FocusGateWidgetProvider
import org.json.JSONObject
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking

object PlanSyncManager {
    private val client = RemoteAgentSyncClient()

    fun signInAndSync(
        context: Context,
        email: String,
        password: String,
    ): RemotePlanSnapshot {
        val session = client.signInWithPassword(
            supabaseUrl = AgentPreferences.DEFAULT_SUPABASE_URL,
            anonKey = AgentPreferences.DEFAULT_SUPABASE_ANON_KEY,
            email = email.trim(),
            password = password,
        )
        AgentPreferences.saveAuthSession(
            context = context,
            accessToken = session.accessToken,
            refreshToken = session.refreshToken,
            email = session.email,
            userId = session.userId,
        )
        AgentPreferences.setRankSessionVerified(context, !session.userId.isNullOrBlank())
        return syncNow(context)
    }

    fun setTaskPriority(context: Context, taskId: String?, expectedVersion: Long): TaskPriority =
        withValidToken(context) { token ->
            client.setTaskPriority(AgentPreferences.DEFAULT_API_BASE_URL, token, taskId, expectedVersion)
        }

    fun syncNow(context: Context, requirePolicy: Boolean = false): RemotePlanSnapshot {
        return withValidToken(context) { token ->
            val deviceId = ensureRegisteredDevice(context, token)
            val planSnapshot = client.fetchTodayPlan(AgentPreferences.DEFAULT_API_BASE_URL, token)
            val remotePolicy = runCatching {
                client.pullPolicy(AgentPreferences.DEFAULT_API_BASE_URL, token, deviceId)
            }.getOrElse { if (requirePolicy) throw it else null }
            val until = remotePolicy?.passUntil ?: 0L
            // A pass that expired in transit must not become a permanent plan unlock.
            val sampledAt = remotePolicy?.let { runCatching { java.time.Instant.parse(it.pulledAtUtc).toEpochMilli() }.getOrNull() }
            val timedPass = until > (sampledAt ?: System.currentTimeMillis())
            val policyUnlocked = remotePolicy?.lockActive == false && !timedPass
            if (remotePolicy != null) {
                AgentPreferences.setEarnedPassUntil(context, if (remotePolicy.lockActive) 0L else until)
                AgentPreferences.setEarnedMinutesBalance(context, remotePolicy.earnedMinutesBalance)
                AgentPreferences.setWhitelistFocusMode(context, remotePolicy.whitelistFocusMode)
                // Session GET owns the clock. A policy response may predate pause or silence.
                AgentPreferences.setBedtimeWindow(context, remotePolicy.bedtimeStart, remotePolicy.bedtimeEnd)
                AgentPreferences.setLanguage(context, remotePolicy.language)
            }
            // Keep a timed entitlement separate so the guard can re-lock even when offline.
            AgentPreferences.setPlanUnlocked(context, planSnapshot.unlocked || policyUnlocked)
            val unlocked = AgentPreferences.isPlanUnlocked(context)
            AgentPreferences.setLastSyncAt(context, System.currentTimeMillis())
            AgentPreferences.setEntertainmentBudgetMinutes(context, planSnapshot.activeGrantMinutes)
            updateWidgetState(context, planSnapshot, unlocked)
            runCatching { CoinWalletClient.syncWallet(context) }
            runCatching { pushPendingUsage(context, token, deviceId) }
            runCatching { pushLocalRules(context, token, deviceId) }
            runCatching { GuardEventReporter.flushPending(context, token, deviceId) }
            runCatching { GuardEventReporter.cacheOverview(context, token) }
            planSnapshot.copy(unlocked = unlocked)
        }
    }

    fun activateEarnedPass(context: Context, minutes: Int): com.focusgate.app.policy.EarnedPass {
        require(com.focusgate.app.policy.EarnedPass.allowed(minutes, AgentPreferences.getEarnedMinutesBalance(context)))
        val owner = checkNotNull(AgentPreferences.getUserId(context))
        val pass = withValidToken(context) { token ->
            check(owner == AgentPreferences.getUserId(context))
            client.activateUnlockPass(AgentPreferences.DEFAULT_API_BASE_URL, token, minutes)
        }
        check(owner == AgentPreferences.getUserId(context))
        AgentPreferences.setEarnedMinutesBalance(context, pass.remaining)
        AgentPreferences.setEarnedPassUntil(context, pass.expiresAt)
        return pass
    }

    private fun updateWidgetState(
        context: Context,
        snapshot: RemotePlanSnapshot,
        unlocked: Boolean,
    ) {
        AgentPreferences.setPendingMustDoCount(context, snapshot.pendingMustDoCount())
        val isVi = AgentPreferences.getLanguage(context) == "vi"
        val plan = snapshot.plan
        val summary = when {
            plan == null || plan.allTasksTotal == 0 ->
                if (isVi) "Chưa có nhiệm vụ trong kế hoạch hôm nay" else "No tasks in today's plan"
            unlocked ->
                if (isVi) "Đã mở khóa (${plan.allTasksCompleted}/${plan.allTasksTotal} xong)"
                else "Unlocked (${plan.allTasksCompleted}/${plan.allTasksTotal} done)"
            else ->
                if (isVi) "Đang khóa (${plan.allTasksCompleted}/${plan.allTasksTotal} xong)"
                else "Locked (${plan.allTasksCompleted}/${plan.allTasksTotal} tasks done)"
        }
        val dashboard = com.focusgate.app.ui.LockScreenDashboardData.from(snapshot, isVi)
        AgentPreferences.setWidgetTasks(context, dashboard.date, dashboard.completedToday, dashboard.totalToday,
            dashboard.pending.take(3).joinToString("\n") { "• $it" })
        AgentPreferences.setPlanSummaryText(context, summary)
        FocusGateWidgetProvider.updateAll(context)
    }

    fun buildTodayPlanAndSync(context: Context): RemotePlanSnapshot {
        return withValidToken(context) { token ->
            val snap = client.buildTodayPlan(AgentPreferences.DEFAULT_API_BASE_URL, token)
            AgentPreferences.setPlanUnlocked(context, snap.unlocked)
            AgentPreferences.setLastSyncAt(context, System.currentTimeMillis())
            updateWidgetState(context, snap, snap.unlocked)
            snap
        }
    }

    fun createTaskAndSync(
        context: Context,
        title: String,
        kind: String,
        requiredFocusMinutes: Int,
        addToTodayPlan: Boolean,
        dueDate: String? = null,
    ): RemotePlanSnapshot {
        return withValidToken(context) { token ->
            val snap = client.createTaskAndOptionallyPlan(
                apiBaseUrl = AgentPreferences.DEFAULT_API_BASE_URL,
                accessToken = token,
                title = title,
                kind = kind,
                requiredFocusMinutes = requiredFocusMinutes,
                addToTodayPlan = addToTodayPlan,
                dueDate = dueDate,
            )
            AgentPreferences.setPlanUnlocked(context, snap.unlocked)
            AgentPreferences.setLastSyncAt(context, System.currentTimeMillis())
            updateWidgetState(context, snap, snap.unlocked)
            snap
        }
    }

    fun confirmAndActivatePlanAndSync(context: Context): RemotePlanSnapshot {
        return withValidToken(context) { token ->
            val deviceId = ensureRegisteredDevice(context, token)
            val (snap, _) = client.runPlanLifecycle(
                apiBaseUrl = AgentPreferences.DEFAULT_API_BASE_URL,
                accessToken = token,
                action = "confirm_and_activate",
                deviceId = deviceId,
            )
            AgentPreferences.setPlanUnlocked(context, snap.unlocked)
            AgentPreferences.setLastSyncAt(context, System.currentTimeMillis())
            updateWidgetState(context, snap, snap.unlocked)
            snap
        }
    }

    fun completePlanAndClaimAndSync(context: Context): Pair<RemotePlanSnapshot, Int> {
        return withValidToken(context) { token ->
            val deviceId = ensureRegisteredDevice(context, token)
            val (snap, granted) = client.runPlanLifecycle(
                apiBaseUrl = AgentPreferences.DEFAULT_API_BASE_URL,
                accessToken = token,
                action = "complete_and_claim",
                deviceId = deviceId,
            )
            AgentPreferences.setPlanUnlocked(context, snap.unlocked)
            AgentPreferences.setLastSyncAt(context, System.currentTimeMillis())
            updateWidgetState(context, snap, snap.unlocked)
            snap to granted
        }
    }

    fun saveHealthMetricAndSync(
        context: Context,
        steps: Int,
        activeCalories: Int,
        sleepMinutes: Int,
        weightKg: Double?,
    ) {
        withValidToken(context) { token ->
            val deviceId = ensureRegisteredDevice(context, token)
            val today = java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(java.util.Date())
            client.pushDailyHealthMetric(
                apiBaseUrl = AgentPreferences.DEFAULT_API_BASE_URL,
                accessToken = token,
                deviceId = deviceId,
                date = today,
                steps = steps,
                activeCalories = activeCalories,
                sleepMinutes = sleepMinutes,
                weightKg = weightKg,
            )
        }
    }

    private fun pushLocalRules(context: Context, token: String, deviceId: String) {
        val rows = runBlocking { FocusGateDatabase.get(context).blockedAppDao().observeAll().first() }
        val rules = rows
            .filter { it.enabled && !it.isExempt }
            .map { it.packageName to it.label }
        client.pushBlockRules(
            apiBaseUrl = AgentPreferences.DEFAULT_API_BASE_URL,
            accessToken = token,
            deviceId = deviceId,
            rules = rules,
        )
    }

    private fun pushPendingUsage(context: Context, token: String, deviceId: String) {
        val dao = FocusGateDatabase.get(context).usageEventDao()
        val lastId = AgentPreferences.getLastSyncedUsageId(context)
        val pending = runBlocking { dao.unsynced(lastId, 50) }
        if (pending.isEmpty()) return

        val pm = context.packageManager
        client.pushUsageBatch(
            apiBaseUrl = AgentPreferences.DEFAULT_API_BASE_URL,
            accessToken = token,
            deviceId = deviceId,
            events = pending,
            labelLookup = { pkg ->
                runCatching {
                    val info = pm.getApplicationInfo(pkg, 0)
                    pm.getApplicationLabel(info).toString()
                }.getOrNull()
            },
        )
        AgentPreferences.setLastSyncedUsageId(context, pending.maxOf { it.id })
    }

    fun completeTaskAndSync(
        context: Context,
        planTaskId: String,
    ): RemotePlanSnapshot {
        return withValidToken(context) { token ->
            val deviceId = ensureRegisteredDevice(context, token)
            val snapshot = client.completePlanTask(
                apiBaseUrl = AgentPreferences.DEFAULT_API_BASE_URL,
                accessToken = token,
                planTaskId = planTaskId,
                deviceId = deviceId,
            )
            snapshot.coinBalance?.let { balance ->
                CoinWalletClient.applyServerCoins(context, balance)
            }
            AgentPreferences.setPlanUnlocked(context, snapshot.unlocked)
            AgentPreferences.setLastSyncAt(context, System.currentTimeMillis())
            updateWidgetState(context, snapshot, snapshot.unlocked)
            snapshot
        }
    }

    internal fun ensureRegisteredDevice(context: Context, token: String): String {
        val existing = AgentPreferences.getDeviceId(context)
        if (existing != null && !AgentPreferences.getUserId(context).isNullOrBlank()) {
            return existing
        }
        if (existing != null && AgentPreferences.getUserId(context).isNullOrBlank()) {
            // Re-resolve authoritative userId from server registration if legacy prefs lacked it.
            val deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim().ifBlank { "Android phone" }
            val reg = runCatching {
                client.registerDevice(
                    apiBaseUrl = AgentPreferences.DEFAULT_API_BASE_URL,
                    accessToken = token,
                    deviceName = deviceName,
                    appVersion = BuildConfig.VERSION_NAME,
                )
            }.getOrNull()
            if (reg?.userId != null) {
                AgentPreferences.setUserId(context, reg.userId)
                AgentPreferences.setDeviceId(context, reg.deviceId)
                AgentPreferences.setRankSessionVerified(context, true)
                return reg.deviceId
            }
            return existing
        }

        val deviceName = "${Build.MANUFACTURER} ${Build.MODEL}".trim().ifBlank { "Android phone" }
        val reg = client.registerDevice(
            apiBaseUrl = AgentPreferences.DEFAULT_API_BASE_URL,
            accessToken = token,
            deviceName = deviceName,
            appVersion = BuildConfig.VERSION_NAME,
        )
        if (reg.userId != null) {
            AgentPreferences.setUserId(context, reg.userId)
            AgentPreferences.setRankSessionVerified(context, true)
        }
        AgentPreferences.setDeviceId(context, reg.deviceId)
        return reg.deviceId
    }

    fun refreshRankAuthSession(context: Context): com.focusgate.app.rank.RankRefreshedSession? {
        val refresh = AgentPreferences.getRefreshToken(context) ?: return null
        val previousUserId = AgentPreferences.getUserId(context)
        val email = AgentPreferences.getUserEmail(context) ?: ""
        val refreshed = try {
            client.refreshSession(
                supabaseUrl = AgentPreferences.DEFAULT_SUPABASE_URL,
                anonKey = AgentPreferences.DEFAULT_SUPABASE_ANON_KEY,
                refreshToken = refresh,
                fallbackEmail = email,
            )
        } catch (_: Exception) {
            return null
        }

        val verifiedUserId = refreshed.userId?.takeIf { it.isNotBlank() } ?: return null
        if (previousUserId != null && verifiedUserId != previousUserId) {
            return null
        }

        AgentPreferences.saveAuthSession(
            context = context,
            accessToken = refreshed.accessToken,
            refreshToken = refreshed.refreshToken,
            email = refreshed.email,
            userId = verifiedUserId,
        )
        return com.focusgate.app.rank.RankRefreshedSession(
            accessToken = refreshed.accessToken,
            userId = verifiedUserId,
        )
    }

    internal fun <T> withValidToken(context: Context, block: (String) -> T): T {
        val token = AgentPreferences.getAccessToken(context)
            ?: throw IllegalStateException("Please sign in first.")
        return try {
            block(token)
        } catch (_: UnauthorizedApiException) {
            AgentPreferences.setRankSessionVerified(context, false)
            val previousUserId = AgentPreferences.getUserId(context)
            val refresh = AgentPreferences.getRefreshToken(context)
                ?: throw IllegalStateException("Session expired. Please sign in again.")
            val email = AgentPreferences.getUserEmail(context) ?: ""
            val refreshed = client.refreshSession(
                supabaseUrl = AgentPreferences.DEFAULT_SUPABASE_URL,
                anonKey = AgentPreferences.DEFAULT_SUPABASE_ANON_KEY,
                refreshToken = refresh,
                fallbackEmail = email,
            )
            if (previousUserId != null && refreshed.userId != null && refreshed.userId != previousUserId) {
                AgentPreferences.clearAuthSession(context)
                throw IllegalStateException("Session account changed. Please sign in again.")
            }
            val effectiveUserId = refreshed.userId ?: previousUserId
            AgentPreferences.saveAuthSession(
                context = context,
                accessToken = refreshed.accessToken,
                refreshToken = refreshed.refreshToken,
                email = refreshed.email,
                userId = effectiveUserId,
            )
            if (!effectiveUserId.isNullOrBlank()) {
                AgentPreferences.setRankSessionVerified(context, true)
            }
            block(refreshed.accessToken)
        }
    }

    private fun focusPrefs(context: Context) = context.getSharedPreferences(
        "focus_sync_${AgentPreferences.getUserId(context)}", Context.MODE_PRIVATE,
    )

    fun activeTaskId(context: Context): String? = focusPrefs(context).getString("taskId", null)

    fun pausedElapsedMs(context: Context): Long = FocusAlarm.state.value.target?.let { it.minutes * 60_000L } ?: focusPrefs(context).getLong("pausedElapsedMs", 0L)

    @Synchronized
    internal fun controlSession(context: Context, id: String, paused: Boolean,
                                nextTask: String? = null, minutes: Int = 25): Boolean {
        require(minutes in 1..600)
        return controlFocus(id, paused, nextTask,
            read = {
                reconcileFocusSession(context)
                SessionSnapshot(AgentPreferences.getActiveFocusSessionId(context),
                    activeTaskId(context), AgentPreferences.isActiveFocusRunning(context))
            },
            update = { action -> updateRemoteFocusSession(context, action, id) },
            start = { task -> startRemoteFocusSession(context, minutes, taskId = task) },
        )
    }

    fun fetchFocusProgress(context: Context): RemotePlanSnapshot = withValidToken(context) { token ->
        client.fetchTodayPlan(AgentPreferences.DEFAULT_API_BASE_URL, token)
    }

    private class FocusRejected(code: Int) : IllegalStateException("Focus request rejected ($code)")

    // A failed read is not proof of either an idle session or a successful write.
    private fun focusRequest(context: Context, payload: JSONObject? = null, alarm: Boolean = false): JSONObject =
        withValidToken(context) { token ->
            val url = java.net.URL("${AgentPreferences.DEFAULT_API_BASE_URL}/api/agent/${if (alarm) "focus-alarm" else "focus-session"}")
            val conn = (url.openConnection() as java.net.HttpURLConnection).apply {
                requestMethod = if (payload == null) "GET" else "POST"
                connectTimeout = 8_000
                readTimeout = 8_000
                setRequestProperty("Authorization", "Bearer $token")
            }
            try {
                if (payload != null) {
                    conn.doOutput = true
                    conn.setRequestProperty("Content-Type", "application/json")
                    val bytes = payload.toString().toByteArray(Charsets.UTF_8)
                    conn.setFixedLengthStreamingMode(bytes.size)
                    conn.outputStream.use { it.write(bytes) }
                }
                val code = conn.responseCode
                if (code == 401) throw UnauthorizedApiException()
                if (code in 400..499 && code != 408) throw FocusRejected(code)
                if (code !in 200..299) throw FocusUnconfirmedException()
                val json = JSONObject(conn.inputStream.bufferedReader().use { it.readText() })
                if (alarm) return@withValidToken json
                val session = json.optJSONObject("session")
                if (json.has("error") || !json.has("session") || json.getBoolean("active") != (session != null) ||
                    (session == null && !json.isNull("session")) ||
                    (session != null && (session.isNull("id") || session.getString("id").isBlank() ||
                        session.optString("status") !in setOf("paused", "running")))
                ) throw FocusUnconfirmedException()
                json
            } finally {
                conn.disconnect()
            }
        }

    internal fun alarmRequest(context: Context, target: AlarmTarget, action: String, minutes: Int? = null): JSONObject {
        check(target.user == AgentPreferences.getUserId(context))
        return focusRequest(context, JSONObject()
            .put("sessionId", target.id)
            .put("clientId", FocusAlarm.clientId(context))
            .put("plannedMinutes", target.minutes)
            .put("action", action)
            .put("minutes", minutes), alarm = true)
    }

    fun syncRemoteFocusSession(context: Context): Boolean =
        runCatching { reconcileFocusSession(context) }.getOrDefault(false)

    @Synchronized
    fun reconcileFocusSession(context: Context): Boolean {
        val active = applyFocusSession(context, focusRequest(context))
        focusPrefs(context).edit().remove("pending").apply()
        return active
    }

    private fun applyFocusSession(context: Context, json: JSONObject): Boolean {
        val active = json.getBoolean("active")
        val session = json.optJSONObject("session")
        return if (active && session != null) {
            val id = session.getString("id")
            require(id.isNotBlank())
            focusPrefs(context).edit().putString("taskId", session.optString("taskId").takeUnless {
                it.isBlank() || it == "null"
            }).apply()
            val rawTitle = if (session.isNull("taskTitle")) "" else session.optString("taskTitle", "").trim()
            val existingLocalTitle = AgentPreferences.getActiveFocusTitle(context)?.takeIf { id == AgentPreferences.getActiveFocusSessionId(context) }
                ?.takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
            val title = rawTitle.takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
                ?: existingLocalTitle
                ?: if (AgentPreferences.getLanguage(context) == "vi") "Phiên Tập Trung" else "Focus Sprint"
            val mode = if (session.isNull("mode")) "pomodoro_25_5" else session.optString("mode", "pomodoro_25_5")
            val plannedMinutes = session.optInt("plannedMinutes", 25).coerceAtLeast(1)
            val rawRemainingSec = if (session.isNull("remainingSeconds")) -1L else session.optLong("remainingSeconds", -1L)
            val elapsedSec = if (session.has("elapsedSeconds") && !session.isNull("elapsedSeconds")) {
                session.optLong("elapsedSeconds", 0L).coerceAtLeast(0L)
            } else if (rawRemainingSec >= 0L) {
                (plannedMinutes * 60L - rawRemainingSec).coerceAtLeast(0L)
            } else {
                0L
            }
            val remainingSec = when {
                mode == "open_ended" -> 0L
                rawRemainingSec > 0L -> rawRemainingSec
                else -> (plannedMinutes * 60L - elapsedSec).coerceAtLeast(0L)
            }
            val status = session.optString("status", "running")
            focusPrefs(context).edit().putLong("pausedElapsedMs", elapsedSec * 1000L).apply()
            val nowMs = System.currentTimeMillis()
            val startedAtMs = nowMs - elapsedSec * 1000L
            val endsAt = if (mode == "open_ended") 0L else nowMs + remainingSec * 1000L
            AgentPreferences.setActiveFocusSessionId(context, id)
            AgentPreferences.setActiveFocusTitle(context, title)
            AgentPreferences.setActiveFocusMode(context, mode)
            AgentPreferences.setActiveFocusPlannedMinutes(context, plannedMinutes)
            AgentPreferences.setActiveFocusStartedAt(context, startedAtMs)
            AgentPreferences.setActiveFocusEndsAt(context, endsAt)
            AgentPreferences.setActiveFocusRunning(context, status == "running")
            FocusAlarm.onSnapshot(context, plannedMinutes, status, mode, elapsedSec)
            if (!FocusAlarm.waiting()) Notifications.showLiveFocusNotification(
                context = context,
                taskTitle = title,
                endsAtEpochMs = if (mode == "open_ended") 0L else endsAt,
                isPaused = status == "paused",
            )
            true
        } else {
            FocusAlarm.clearSession(context)
            focusPrefs(context).edit().remove("taskId").remove("pausedElapsedMs").apply()
            AgentPreferences.setActiveFocusRunning(context, false)
            AgentPreferences.setActiveFocusSessionId(context, null)
            AgentPreferences.setActiveFocusEndsAt(context, 0L)
            AgentPreferences.setActiveFocusStartedAt(context, 0L)
            Notifications.cancelLiveFocusNotification(context)
            false
        }
    }

    // Serialize GET/POST so an older response cannot overwrite a newer timer.
    @Synchronized
    private fun submitFocus(context: Context, payload: JSONObject): JSONObject {
        val action = payload.getString("action")
        check(!FocusAlarm.waiting())
        val sid = payload.optString("sessionId").takeIf { it.isNotBlank() }
        val prefs = focusPrefs(context)
        if (prefs.contains("pending")) {
            val active = runCatching { reconcileFocusSession(context) }
                .getOrElse { throw FocusUnconfirmedException(it) }
            if ((action == "start" && active) ||
                (action != "start" && AgentPreferences.getActiveFocusSessionId(context) != sid)
            ) throw FocusUnconfirmedException()
        }
        prefs.edit().putBoolean("pending", true).apply()
        try {
            val json = focusRequest(context, payload)
            val session = json.optJSONObject("session")
            if (!focusActionConfirmed(action, sid, session?.optString("id"), session?.optString("status")) ||
                (action == "start" && payload.has("taskId") && session?.optString("taskId") != payload.getString("taskId"))
            ) throw FocusUnconfirmedException()
            if (action == "start") FocusAlarm.rememberStarter(context, session!!.getString("id"))
            applyFocusSession(context, json)
            prefs.edit().remove("pending").apply()
            return json
        } catch (error: FocusRejected) {
            prefs.edit().remove("pending").apply()
            throw error
        } catch (error: Exception) {
            throw FocusUnconfirmedException(error)
        }
    }

    fun startRemoteFocusSession(
        context: Context,
        plannedMinutes: Int = 25,
        sessionType: String? = null,
        taskId: String? = null,
        stopwatch: Boolean = false,
    ) {
        val resolvedType = sessionType ?: if (plannedMinutes == 2 && taskId.isNullOrBlank()) "quick_focus_2m" else "standard_focus"
        submitFocus(context, JSONObject()
            .put("action", "start")
            .put("clientId", FocusAlarm.clientId(context))
            .put("plannedMinutes", plannedMinutes)
            .put("mode", when {
                stopwatch -> "open_ended"
                plannedMinutes == 25 -> "pomodoro_25_5"
                plannedMinutes == 50 -> "pomodoro_50_10"
                else -> "custom"
            })
            .put("sessionType", resolvedType)
            .apply { if (!taskId.isNullOrBlank()) put("taskId", taskId) })
    }

    data class AiChatReply(
        val reply: String,
        val actionLabel: String?,
        val actionExecuted: Boolean,
        val shouldRefresh: Boolean,
        val deviceCommandJson: String? = null,
        val pendingConfirmCommandJson: String? = null,
        val pendingConfirmLabel: String? = null,
    )

    fun askAiAssistant(
        context: Context,
        message: String,
        confirmUnlock: Boolean = false,
        pendingCommandJson: String? = null,
    ): AiChatReply {
        return withValidToken(context) { token ->
            val url = java.net.URL("${AgentPreferences.DEFAULT_API_BASE_URL}/api/agent/ai")
            val conn = (url.openConnection() as java.net.HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 10_000
                readTimeout = 15_000
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("Content-Type", "application/json")
            }
            try {
                val payloadObj = org.json.JSONObject()
                    .put("message", message)
                    .put("sourcePlatform", "android")
                if (confirmUnlock) payloadObj.put("confirmUnlock", true)
                if (!pendingCommandJson.isNullOrBlank()) {
                    payloadObj.put("pendingCommand", org.json.JSONObject(pendingCommandJson))
                }
                conn.outputStream.use { it.write(payloadObj.toString().toByteArray(Charsets.UTF_8)) }
                val code = conn.responseCode
                val stream = if (code in 200..299) conn.inputStream else conn.errorStream
                val body = stream?.bufferedReader()?.use { it.readText() }.orEmpty()
                if (code == 401) throw UnauthorizedApiException()
                val json = org.json.JSONObject(if (body.isBlank()) "{}" else body)
                if (code !in 200..299) {
                    throw IllegalStateException(json.optString("error", "AI request failed ($code)"))
                }
                val actionObj = json.optJSONObject("action")
                val deviceCmdObj = json.optJSONObject("deviceCommand")
                val pendingObj = json.optJSONObject("pendingConfirmation")
                AiChatReply(
                    reply = json.optString("reply", "Done."),
                    actionLabel = actionObj?.optString("label")?.takeIf { it.isNotBlank() },
                    actionExecuted = actionObj?.optBoolean("executed", false) ?: false,
                    shouldRefresh = json.optBoolean("shouldRefresh", false),
                    deviceCommandJson = deviceCmdObj?.toString(),
                    pendingConfirmCommandJson = pendingObj?.optJSONObject("command")?.toString(),
                    pendingConfirmLabel = pendingObj?.optString("buttonLabel")?.takeIf { it.isNotBlank() },
                )
            } finally {
                conn.disconnect()
            }
        }
    }

    fun pollAndExecuteRemoteCommands(context: Context, onOpenSanctuary: () -> Unit = {}) {
        runCatching {
            withValidToken<Unit>(context) { token ->
                val url = java.net.URL("${AgentPreferences.DEFAULT_API_BASE_URL}/api/agent/commands?platform=android")
                val conn = (url.openConnection() as java.net.HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 8_000
                    readTimeout = 8_000
                    setRequestProperty("Authorization", "Bearer $token")
                }
                try {
                    if (conn.responseCode in 200..299) {
                        val body = conn.inputStream.bufferedReader().use { it.readText() }
                        val commands = org.json.JSONObject(body).optJSONArray("commands")
                        if (commands != null) {
                            for (i in 0 until commands.length()) {
                                val item = commands.optJSONObject(i) ?: continue
                                val id = item.optString("id")
                                val payload = item.optJSONObject("payload")?.toString() ?: continue
                                if (id.isBlank()) continue
                                val res = AndroidCommandExecutor.execute(context, payload, onOpenSanctuary)
                                ackRemoteCommand(token, id, res.ok, res.message)
                            }
                        }
                    }
                } finally {
                    conn.disconnect()
                }
            }
        }
    }

    private fun ackRemoteCommand(token: String, commandId: String, ok: Boolean, message: String) {
        val url = java.net.URL("${AgentPreferences.DEFAULT_API_BASE_URL}/api/agent/commands")
        val conn = (url.openConnection() as java.net.HttpURLConnection).apply {
            requestMethod = "POST"
            doOutput = true
            connectTimeout = 6_000
            readTimeout = 6_000
            setRequestProperty("Authorization", "Bearer $token")
            setRequestProperty("Content-Type", "application/json")
        }
        try {
            val payload = org.json.JSONObject()
                .put("action", "ack")
                .put("commandId", commandId)
                .put("status", if (ok) "executed" else "failed")
                .put("resultMessage", message)
                .toString()
            conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
            conn.responseCode
        } finally {
            conn.disconnect()
        }
    }

    fun updateRemoteFocusSession(context: Context, action: String, sessionId: String): Int {
        require(sessionId.isNotBlank())
        val json = submitFocus(context, JSONObject().put("action", action).put("sessionId", sessionId))
        val balance = json.optInt("coinBalance", -1)
        if (balance >= 0) CoinWalletClient.applyServerCoins(context, balance)
        return json.optInt("coinsEarned", 0)
    }

    @Synchronized
    fun updateActiveRemoteFocusSession(context: Context, action: String): Int {
        if (AgentPreferences.getActiveFocusSessionId(context).isNullOrBlank()) {
            reconcileFocusSession(context)
        }
        val id = AgentPreferences.getActiveFocusSessionId(context) ?: throw FocusUnconfirmedException()
        return updateRemoteFocusSession(context, action, id)
    }
}
