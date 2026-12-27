package com.focusgate.app.util

import android.content.Context
import android.os.Build
import com.focusgate.app.BuildConfig
import com.focusgate.app.data.FocusGateDatabase
import com.focusgate.app.policy.RemoteAgentSyncClient
import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.policy.pendingMustDoCount
import com.focusgate.app.policy.UnauthorizedApiException
import com.focusgate.app.ui.FocusGateWidgetProvider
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

    fun syncNow(context: Context): RemotePlanSnapshot {
        return withValidToken(context) { token ->
            val deviceId = ensureRegisteredDevice(context, token)
            val planSnapshot = client.fetchTodayPlan(AgentPreferences.DEFAULT_API_BASE_URL, token)
            val remotePolicy = runCatching {
                client.pullPolicy(AgentPreferences.DEFAULT_API_BASE_URL, token, deviceId)
            }.getOrNull()
            val policyUnlocked = remotePolicy?.lockActive == false
            if (remotePolicy != null) {
                AgentPreferences.setEarnedMinutesBalance(context, remotePolicy.earnedMinutesBalance)
                AgentPreferences.setWhitelistFocusMode(context, remotePolicy.whitelistFocusMode)
                AgentPreferences.setActiveFocusRunning(context, remotePolicy.activeFocusRunning)
                AgentPreferences.setBedtimeWindow(context, remotePolicy.bedtimeStart, remotePolicy.bedtimeEnd)
                AgentPreferences.setLanguage(context, remotePolicy.language)
            }
            val unlocked = planSnapshot.unlocked || policyUnlocked
            AgentPreferences.setPlanUnlocked(context, unlocked)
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

    fun activateUnlockPassAndSync(context: Context, minutes: Int = 10): RemotePlanSnapshot {
        return withValidToken(context) { token ->
            val remaining = client.activateUnlockPass(AgentPreferences.DEFAULT_API_BASE_URL, token, minutes)
            AgentPreferences.setEarnedMinutesBalance(context, remaining)
            syncNow(context)
        }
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
        AgentPreferences.setPlanSummaryText(context, summary)
        FocusGateWidgetProvider.updateAll(context)
    }

    /** Titles of today's plan tasks that are already completed, for the Victory Jar. */
    fun fetchTodayCompletedTaskTitles(context: Context): List<String> {
        return withValidToken(context) { token ->
            client.fetchTodayPlan(AgentPreferences.DEFAULT_API_BASE_URL, token)
                .plan?.tasks.orEmpty()
                .filter { it.status.equals("completed", ignoreCase = true) }
                .map { it.title }
                .filter { it.isNotBlank() }
        }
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

    fun syncRemoteFocusSession(context: Context): Boolean {
        return runCatching {
            withValidToken(context) { token ->
                val url = java.net.URL("${AgentPreferences.DEFAULT_API_BASE_URL}/api/agent/focus-session")
                val conn = (url.openConnection() as java.net.HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 8_000
                    readTimeout = 8_000
                    setRequestProperty("Authorization", "Bearer $token")
                }
                try {
                    if (conn.responseCode !in 200..299) return@withValidToken false
                    val body = conn.inputStream.bufferedReader().use { it.readText() }
                    val json = org.json.JSONObject(body)
                    val active = json.optBoolean("active", false)
                    val session = json.optJSONObject("session")
                    if (active && session != null) {
                        val id = session.optString("id", "")
                        val rawTitle = if (session.isNull("taskTitle")) "" else session.optString("taskTitle", "").trim()
                        val existingLocalTitle = AgentPreferences.getActiveFocusTitle(context)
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
                        val nowMs = System.currentTimeMillis()
                        val startedAtMs = nowMs - elapsedSec * 1000L
                        val endsAt = if (mode == "open_ended") 0L else nowMs + remainingSec * 1000L
                        AgentPreferences.setActiveFocusRunning(context, status == "running")
                        AgentPreferences.setActiveFocusSessionId(context, id)
                        AgentPreferences.setActiveFocusTitle(context, title)
                        AgentPreferences.setActiveFocusMode(context, mode)
                        AgentPreferences.setActiveFocusPlannedMinutes(context, plannedMinutes)
                        AgentPreferences.setActiveFocusStartedAt(context, startedAtMs)
                        AgentPreferences.setActiveFocusEndsAt(context, endsAt)
                        Notifications.showLiveFocusNotification(
                            context = context,
                            taskTitle = title,
                            endsAtEpochMs = if (mode == "open_ended") 0L else endsAt,
                            isPaused = status == "paused",
                        )
                        true
                    } else {
                        AgentPreferences.setActiveFocusRunning(context, false)
                        AgentPreferences.setActiveFocusSessionId(context, null)
                        AgentPreferences.setActiveFocusEndsAt(context, 0L)
                        AgentPreferences.setActiveFocusStartedAt(context, 0L)
                        Notifications.cancelLiveFocusNotification(context)
                        false
                    }
                } finally {
                    conn.disconnect()
                }
            }
        }.getOrDefault(false)
    }

    fun startRemoteFocusSession(
        context: Context,
        plannedMinutes: Int = 25,
        sessionType: String? = null,
        taskId: String? = null,
    ) {
        withValidToken(context) { token ->
            val url = java.net.URL("${AgentPreferences.DEFAULT_API_BASE_URL}/api/agent/focus-session")
            val conn = (url.openConnection() as java.net.HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 8_000
                readTimeout = 8_000
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("Content-Type", "application/json")
            }
            try {
                val resolvedType = sessionType ?: if (plannedMinutes == 2) "quick_focus_2m" else "standard_focus"
                val payload = org.json.JSONObject()
                    .put("action", "start")
                    .put("plannedMinutes", plannedMinutes)
                    .put("mode", if (plannedMinutes == 2) "custom" else "pomodoro_25_5")
                    .put("sessionType", resolvedType)
                    .apply { if (!taskId.isNullOrBlank()) put("taskId", taskId) }
                    .toString()
                conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                if (conn.responseCode in 200..299) {
                    val body = conn.inputStream.bufferedReader().use { it.readText() }
                    val session = org.json.JSONObject(body).optJSONObject("session")
                    if (session != null) {
                        AgentPreferences.setActiveFocusSessionId(context, session.optString("id", ""))
                    }
                }
            } finally {
                conn.disconnect()
            }
        }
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
        return withValidToken(context) { token ->
            val url = java.net.URL("${AgentPreferences.DEFAULT_API_BASE_URL}/api/agent/focus-session")
            val conn = (url.openConnection() as java.net.HttpURLConnection).apply {
                requestMethod = "POST"
                doOutput = true
                connectTimeout = 8_000
                readTimeout = 8_000
                setRequestProperty("Authorization", "Bearer $token")
                setRequestProperty("Content-Type", "application/json")
            }
            try {
                val payload = org.json.JSONObject()
                    .put("action", action)
                    .put("sessionId", sessionId)
                    .toString()
                conn.outputStream.use { it.write(payload.toByteArray(Charsets.UTF_8)) }
                var earned = 0
                if (conn.responseCode in 200..299) {
                    val body = conn.inputStream.bufferedReader().use { it.readText() }
                    val json = runCatching { org.json.JSONObject(body) }.getOrNull()
                    if (json != null && json.has("coinBalance") && !json.isNull("coinBalance")) {
                        val bal = json.optInt("coinBalance", -1)
                        if (bal >= 0) CoinWalletClient.applyServerCoins(context, bal)
                    }
                    earned = json?.optInt("coinsEarned", 0) ?: 0
                    if (action == "complete" || action == "cancel") {
                        AgentPreferences.setActiveFocusSessionId(context, null)
                    }
                }
                earned
            } finally {
                conn.disconnect()
            }
        }
    }

    /**
     * Bulletproof cross-platform session sync: resolves the live server sessionId even if local
     * preferences don't have it cached yet (e.g. session started on Web or rapid cancel), then
     * sends complete / pause / resume / cancel to /api/agent/focus-session so Web stops immediately.
     */
    fun updateActiveRemoteFocusSession(context: Context, action: String): Int {
        var sessionId = AgentPreferences.getActiveFocusSessionId(context)
        if (sessionId.isNullOrBlank()) {
            // Fetch live active session ID from server first
            withValidToken(context) { token ->
                val url = java.net.URL("${AgentPreferences.DEFAULT_API_BASE_URL}/api/agent/focus-session")
                val conn = (url.openConnection() as java.net.HttpURLConnection).apply {
                    requestMethod = "GET"
                    connectTimeout = 6_000
                    readTimeout = 6_000
                    setRequestProperty("Authorization", "Bearer $token")
                }
                try {
                    if (conn.responseCode in 200..299) {
                        val body = conn.inputStream.bufferedReader().use { it.readText() }
                        val json = org.json.JSONObject(body)
                        val session = json.optJSONObject("session")
                        if (json.optBoolean("active", false) && session != null) {
                            sessionId = session.optString("id", "").takeIf { it.isNotBlank() }
                        }
                    }
                } finally {
                    conn.disconnect()
                }
            }
        }
        val resolvedId = sessionId?.takeIf { it.isNotBlank() } ?: return 0
        return updateRemoteFocusSession(context, action = action, sessionId = resolvedId)
    }
}
