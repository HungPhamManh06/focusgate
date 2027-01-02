package com.focusgate.app.util

import android.content.Context
import androidx.core.app.NotificationManagerCompat
import androidx.work.*
import com.focusgate.app.ui.FocusGateWidgetProvider
import com.focusgate.app.ui.LockScreenWallpaperRenderer
import com.focusgate.app.ui.v2.data.AgentMobileApi
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.LocalTime
import java.util.concurrent.TimeUnit

internal data class GateSettings(
    val disabled: Set<String> = emptySet(),
    val showTask: Boolean = false,
    val quietStart: Int = 23,
    val quietEnd: Int = 6,
) {
    fun enabled(surface: String) = surface !in disabled
    val revealTitle get() = showTask && enabled("lock")
    fun quiet(hour: Int) = when {
        quietStart == quietEnd -> false
        quietStart < quietEnd -> hour in quietStart until quietEnd
        else -> hour >= quietStart || hour < quietEnd
    }
    companion object {
        fun from(json: JSONObject): GateSettings {
            val list = json.optJSONArray("disabled")
            return GateSettings(
                List(list?.length() ?: 0) { list!!.getString(it) }.toSet(),
                json.optBoolean("showTask"), json.optInt("quietStart", 23), json.optInt("quietEnd", 6)
            )
        }
    }
}

internal data class GateNudge(val id: String, val text: String, val prompt: String)

internal object GateBot {
    private const val WORK = "gatebot-reminders"
    @Volatile var lastInteraction = 0L
    @Volatile var foreground = false
    @Volatile var chatting = false
    @Volatile var reminder: GateNudge? = null
    @Volatile var revision = 0L

    private fun store(c: Context) = c.getSharedPreferences("gatebot_surfaces", Context.MODE_PRIVATE)
    fun settings(c: Context): GateSettings {
        val owner = AgentPreferences.getUserId(c) ?: return GateSettings()
        val prefs = store(c)
        if (prefs.getString("owner", null) != owner) return GateSettings()
        return GateSettings(prefs.getStringSet("disabled", emptySet()).orEmpty(),
            prefs.getBoolean("titles", false), prefs.getInt("start", 23), prefs.getInt("end", 6))
    }

    fun clear(c: Context) {
        reminder = null
        lastInteraction = 0
        store(c).edit().clear().apply()
        NotificationManagerCompat.from(c).cancel(NotificationIds.GATEBOT)
        revision++
    }

    fun call(c: Context, body: JSONObject, owner: String): JSONObject {
        check(AgentPreferences.getUserId(c) == owner)
        val response = AgentMobileApi.post(c, "/api/agent/companion", body)
        check(AgentPreferences.getUserId(c) == owner)
        response.optJSONObject("prefs")?.let {
            val before = settings(c)
            val next = GateSettings.from(it)
            if (before != next) {
                store(c).edit().putString("owner", owner).putStringSet("disabled", next.disabled)
                    .putBoolean("titles", next.showTask).putInt("start", next.quietStart)
                    .putInt("end", next.quietEnd).apply()
                revision++
                if (!next.enabled("notification")) NotificationManagerCompat.from(c).cancel(NotificationIds.GATEBOT)
                if (before.revealTitle && !next.revealTitle) {
                    LockScreenWallpaperRenderer.redactManaged(c)
                    val alarm = FocusAlarm.state.value
                    if (alarm.target != null) Notifications.showGoal(c, alarm.target, alarm.muted)
                    else if (AgentPreferences.isActiveFocusRunning(c) || AgentPreferences.getActiveFocusSessionId(c) != null)
                        Notifications.showLiveFocusNotification(c, "", AgentPreferences.getActiveFocusEndsAt(c),
                            !AgentPreferences.isActiveFocusRunning(c))
                }
                FocusGateWidgetProvider.updateAll(c)
            }
        }
        return response
    }

    fun eligible(c: Context, background: Boolean): Boolean {
        val settings = settings(c)
        return !chatting && !FocusAlarm.waiting() && FocusAlarm.state.value.breakEnd == 0L &&
            !AgentPreferences.isActiveFocusRunning(c) && AgentPreferences.getActiveFocusSessionId(c) == null &&
            !settings.quiet(LocalTime.now().hour) && settings.enabled(if (background) "notification" else "island")
    }

    fun pulse(c: Context, owner: String, background: Boolean): GateNudge? {
        val activeAt = if (background) 0L else lastInteraction
        val data = call(c, JSONObject().put("op", "pulse").put("platform", "android")
            .put("locale", if (AgentPreferences.getLanguage(c) == "vi") "vi" else "en")
            .put("clientId", FocusAlarm.clientId(c)).put("activeAt", activeAt), owner)
        val item = data.optJSONObject("reminder") ?: return null
        if (!eligible(c, background)) return null
        return GateNudge(item.getString("id"), item.getString("text"), item.getString("prompt"))
    }

    fun feedback(c: Context, owner: String, id: String, choice: String) {
        call(c, JSONObject().put("op", "feedback").put("id", id).put("choice", choice), owner)
    }

    fun schedule(c: Context) {
        val work = PeriodicWorkRequestBuilder<GateBotWorker>(30, TimeUnit.MINUTES)
            .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build()).build()
        WorkManager.getInstance(c).enqueueUniquePeriodicWork(WORK, ExistingPeriodicWorkPolicy.KEEP, work)
    }
}

class GateBotWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = withContext(Dispatchers.IO) {
        val c = applicationContext
        val owner = AgentPreferences.getUserId(c) ?: return@withContext Result.success()
        if (!GateBot.foreground && GateBot.eligible(c, true) && NotificationManagerCompat.from(c).areNotificationsEnabled()) {
            runCatching {
                val nudge = GateBot.pulse(c, owner, true)
                if (nudge != null && !GateBot.foreground && owner == AgentPreferences.getUserId(c)) {
                    GateBot.reminder = nudge
                    Notifications.showGateBot(c, nudge)
                }
            }
        }
        Result.success()
    }
}
