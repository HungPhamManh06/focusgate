package com.focusgate.app.util

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.os.VibrationEffect
import android.os.Vibrator
import com.focusgate.app.service.FocusNotificationActionReceiver
import com.focusgate.app.ui.FocusGateWidgetProvider
import kotlinx.coroutines.*
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.util.UUID

/** One alarm owner per process, independent of Compose screens and the optional Guard service. */
internal object FocusAlarm {
    val state = MutableStateFlow(AlarmUi())
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    private val requests = Mutex()
    private var timer: Job? = null
    private var poll: Job? = null
    private var player: MediaPlayer? = null
    private var vibrator: Vibrator? = null
    private var lastVersion = -1L
    private var acknowledged = false
    private fun store(c: Context) = c.getSharedPreferences("focus_alarm", Context.MODE_PRIVATE)

    @Synchronized fun clientId(c: Context): String = store(c).getString("client", null)
        ?: UUID.randomUUID().toString().also { store(c).edit().putString("client", it).apply() }

    fun rememberStarter(c: Context, id: String) = store(c).edit().putString("starter", id).apply()
    fun waiting() = state.value.target != null
    fun audioAvailable(c: Context) = AgentPreferences.getSessionEndAlertMode(c) != "vibrate" &&
        c.getSystemService(AudioManager::class.java).getStreamVolume(AudioManager.STREAM_ALARM) > 0

    fun restore(c: Context) {
        val saved = store(c)
        val end = saved.getLong("break", 0L)
        if (end > 0L && saved.getString("breakUser", null) == AgentPreferences.getUserId(c)) {
            startBreak(c, end, saved.getString("task", null))
        } else if (saved.contains("active") && saved.getString("active", null) == current(c).key) {
            enter(c, current(c))
        } else arm(c)
    }

    private fun current(c: Context) = AlarmTarget(AgentPreferences.getUserId(c),
        AgentPreferences.getActiveFocusSessionId(c), AgentPreferences.getActiveFocusPlannedMinutes(c),
        AgentPreferences.getActiveFocusEndsAt(c))

    private fun wake(c: Context, due: Long) {
        val alarm = c.getSystemService(AlarmManager::class.java)
        val intent = PendingIntent.getBroadcast(c, 97, Intent(c, FocusNotificationActionReceiver::class.java)
            .setAction(FocusNotificationActionReceiver.ACTION_CHECK_TIMER), PendingIntent.FLAG_IMMUTABLE)
        if (due <= 0) alarm.cancel(intent)
        else alarm.setAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, due, intent)
    }

    @Synchronized fun arm(context: Context) {
        val c = context.applicationContext
        if (waiting() || !AgentPreferences.isActiveFocusRunning(c)) return
        if (state.value.rested || state.value.breakEnd > 0) resetBreak(c)
        val due = AgentPreferences.getActiveFocusEndsAt(c)
        if (due <= 0 || AgentPreferences.getActiveFocusMode(c) == "open_ended") return
        timer?.cancel()
        wake(c, due)
        timer = scope.launch {
            delay((due - System.currentTimeMillis()).coerceAtLeast(0))
            checkDue(c)
        }
    }

    @Synchronized fun checkDue(context: Context): Boolean {
        if (waiting()) return true
        val c = context.applicationContext
        val target = current(c)
        if (!reachedGoal(AgentPreferences.getActiveFocusMode(c), AgentPreferences.isActiveFocusRunning(c),
                System.currentTimeMillis(), target.due)) return false
        enter(c, target)
        return true
    }

    @Synchronized fun onSnapshot(context: Context, minutes: Int, status: String, mode: String, elapsed: Long) {
        val c = context.applicationContext
        if (mode != "open_ended" && elapsed >= minutes * 60L) {
            if (state.value.target?.key != current(c).key) enter(c, current(c))
            AgentPreferences.setActiveFocusRunning(c, false)
        } else {
            if (waiting()) clearSession(c)
            if (status == "running" && state.value.breakEnd > 0) resetBreak(c)
        }
    }

    @Synchronized private fun enter(c: Context, target: AlarmTarget) {
        val prefs = store(c)
        stopSound()
        poll?.cancel()
        lastVersion = -1L
        acknowledged = false
        val muted = prefs.getString("muted", null) == target.key
        prefs.edit().putString("active", target.key).apply()
        state.value = AlarmUi(target, muted)
        AgentPreferences.setActiveFocusRunning(c, false)
        AgentPreferences.setFlipFocusSessionActive(c, false)
        AgentPreferences.setPendingBreakAfterFocus(c, false)
        Notifications.cancelFlipUpWarningNotification(c)
        Notifications.showGoal(c, target, muted)
        FocusGateWidgetProvider.updateAll(c)
        poll = scope.launch {
            while (isActive && state.value.target == target) {
                sync(c, target)
                val remaining = target.due + 30_000L - System.currentTimeMillis()
                delay(if (state.value.muted) 12_000L else if (remaining in 1..2999) remaining else 3000L)
            }
        }
    }

    @Synchronized fun silence(context: Context, key: String) {
        val c = context.applicationContext
        val target = state.value.target ?: return
        if (target.key != key || state.value.muted) return
        store(c).edit().putString("muted", key).putString("outbox", key).apply()
        stopSound()
        state.value = state.value.copy(muted = true, playing = false, pending = target.id != null)
        Notifications.showGoal(c, target, true)
        if (target.id != null) scope.launch { sync(c, target) }
    }

    @Synchronized fun choose(context: Context, target: AlarmTarget, action: String, extra: Int? = null) {
        if (target != state.value.target || !state.value.muted || state.value.busy) return
        if (action !in listOf("extend", "new", "break") || (action == "extend" && !target.canExtend(extra ?: 0))) return
        state.value = state.value.copy(busy = true)
        scope.launch {
            val c = context.applicationContext
            if (target.id == null) localChoice(c, target, action, extra ?: 0)
            else sync(c, target, action, extra)
            synchronized(this@FocusAlarm) {
                if (state.value.target == target) state.value = state.value.copy(busy = false)
            }
        }
    }

    // A silence is durable until acknowledged. A lost choice response is reconciled by
    // status, never by starting another session or granting a speculative reward.
    private suspend fun sync(c: Context, target: AlarmTarget, choice: String? = null, extra: Int? = null) = requests.withLock {
        if (state.value.target != target) return@withLock
        val prefs = store(c)
        if (target.id == null) {
            play(c, target)
            return@withLock
        }
        try {
            fun send(action: String) = PlanSyncManager.alarmRequest(c, target, action, if (action == "extend") extra else null)
            var result = if (prefs.getString("outbox", null) == target.key) send("silence")
                else send(if (state.value.muted) "status" else "claim")
            if (state.value.target != target) return@withLock
            if (result.optString("phase") == "silenced" && result.getInt("plannedMinutes") == target.minutes) {
                prefs.edit().remove("outbox").apply()
                if (choice != null) result = send(choice)
            }
            val phase = result.getString("phase")
            val now = System.currentTimeMillis()
            val elapsedSinceDecision = runCatching {
                val server = java.time.Instant.parse(result.getString("serverNow"))
                val decision = java.time.Instant.parse(result.getString("decidedAt"))
                java.time.Duration.between(decision, server).toMillis().coerceAtLeast(0)
            }.getOrDefault(0)
            val task = PlanSyncManager.activeTaskId(c)
            synchronized(this@FocusAlarm) {
                if (state.value.target != target || result.getString("sessionId") != target.id ||
                    result.getLong("version") < lastVersion) return@withLock
                lastVersion = result.getLong("version")
                acknowledged = result.optBoolean("ringing")
                if (phase == "silenced" && result.getInt("plannedMinutes") == target.minutes) {
                    stopSound()
                    prefs.edit().putString("muted", target.key).apply()
                    state.value = state.value.copy(muted = true, playing = false, pending = false)
                    Notifications.showGoal(c, target, true)
                    return@withLock
                }
                if (phase != "alarm" || !result.optBoolean("owner")) stopSound()
                if (phase == "alarm" && !state.value.muted) state.value = state.value.copy(pending = false)
            }
            if (phase != "alarm" || result.getInt("plannedMinutes") != target.minutes) {
                if (state.value.target != target || AgentPreferences.getUserId(c) != target.user) return@withLock
                if (choice in listOf("extend", "new") && choice == result.optString("choice")) {
                    rememberStarter(c, if (choice == "extend") target.id else result.optString("nextSessionId"))
                }
                val balance = result.optInt("coinBalance", -1)
                if (balance >= 0) CoinWalletClient.applyServerCoins(c, balance)
                val active = PlanSyncManager.reconcileFocusSession(c)
                if (result.optString("choice") == "break" && !active) {
                    startBreak(c, now + 300_000L - elapsedSinceDecision.coerceAtMost(300_000L), task)
                }
                return@withLock
            }
            if (state.value.muted || !result.getBoolean("owner")) return@withLock
            val audible = play(c, target)
            if (!state.value.muted && state.value.target == target && (!acknowledged || !audible)) {
                send(if (audible) "ringing" else "fail")
            }
        } catch (_: Exception) {
            synchronized(this@FocusAlarm) {
                if (state.value.target != target) return@withLock
                state.value = state.value.copy(pending = true)
                if (target.offlinePlayback(System.currentTimeMillis(), prefs.getString("starter", null) == target.id, acknowledged))
                    play(c, target)
            }
        }
    }

    @Suppress("DEPRECATION")
    @Synchronized private fun play(c: Context, target: AlarmTarget): Boolean {
        if (state.value.target != target || state.value.muted) return false
        if (runCatching { player?.isPlaying == true }.getOrDefault(false) && audioAvailable(c)) return true
        if (player != null) stopSound()
        val mode = AgentPreferences.getSessionEndAlertMode(c)
        if (mode != "sound" && vibrator == null) runCatching {
            vibrator = c.getSystemService(Vibrator::class.java)
            vibrator?.vibrate(VibrationEffect.createWaveform(longArrayOf(0, 220, 120, 220, 2000), 0))
        }
        if (!audioAvailable(c)) return false
        return runCatching {
            val sound = MediaPlayer()
            player = sound
            sound.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build())
            sound.setDataSource(c, RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM))
            sound.isLooping = true
            sound.prepare()
            sound.start()
            check(sound.isPlaying)
            FocusSoundscapePlayer.alarmGain = 0.2f
            state.value = state.value.copy(playing = true)
            true
        }.getOrElse {
            player?.release()
            player = null
            false
        }
    }

    private fun stopSound() {
        player?.release()
        player = null
        vibrator?.cancel()
        vibrator = null
        FocusSoundscapePlayer.alarmGain = 1f
        if (state.value.playing) state.value = state.value.copy(playing = false)
    }

    @Synchronized fun clearSession(c: Context) {
        if (state.value.breakEnd > 0 || state.value.rested) return
        stopSound()
        poll?.cancel()
        if (timer == null && !waiting() && !store(c).contains("active")) return
        timer?.cancel()
        timer = null
        wake(c, 0)
        store(c).edit().remove("active").remove("outbox").remove("muted").apply()
        state.value = AlarmUi()
    }

    @Synchronized fun signOut(c: Context) {
        resetBreak(c)
        clearSession(c)
        AgentPreferences.setActiveFocusSessionId(c, null)
        AgentPreferences.setActiveFocusRunning(c, false)
        AgentPreferences.setActiveFocusEndsAt(c, 0)
        Notifications.cancelLiveFocusNotification(c)
    }

    @Synchronized private fun localChoice(c: Context, target: AlarmTarget, action: String, extra: Int) {
        if (state.value.target != target) return
        clearSession(c)
        if (action != "extend") {
            MobileRpgEngine.recordFocusWin(c, target.minutes)
            AgentPreferences.recordStreakShieldActivity(c)
        }
        if (action == "break") {
            AgentPreferences.setActiveFocusEndsAt(c, 0)
            startBreak(c, System.currentTimeMillis() + 300_000L, null)
            return
        }
        val now = System.currentTimeMillis()
        val duration = if (action == "extend") extra else target.minutes
        val due = now + duration * 60_000L
        AgentPreferences.setActiveFocusStartedAt(c, due - (target.minutes + extra) * 60_000L)
        AgentPreferences.setActiveFocusPlannedMinutes(c, target.minutes + extra)
        AgentPreferences.setActiveFocusEndsAt(c, due)
        AgentPreferences.setActiveFocusRunning(c, true)
        Notifications.showLiveFocusNotification(c, AgentPreferences.getActiveFocusTitle(c) ?: "FocusGate", due)
    }

    @Synchronized fun startBreak(context: Context, end: Long, task: String?) {
        val c = context.applicationContext
        if (waiting() || AgentPreferences.isActiveFocusRunning(c)) return
        store(c).edit().putLong("break", end).putString("breakUser", AgentPreferences.getUserId(c)).putString("task", task).apply()
        AgentPreferences.setBreakEndsAtMs(c, end)
        state.value = AlarmUi(breakEnd = end, completedTask = task)
        Notifications.cancelLiveFocusNotification(c)
        wake(c, end)
        timer?.cancel()
        timer = scope.launch {
            delay((end - System.currentTimeMillis()).coerceAtLeast(0))
            synchronized(this@FocusAlarm) {
                if (state.value.breakEnd == end) {
                    resetBreak(c)
                    state.value = AlarmUi(rested = true, completedTask = task)
                    Notifications.showBreakEndedResumeNotification(c)
                }
            }
        }
    }

    @Synchronized fun resetBreak(c: Context) {
        timer?.cancel()
        wake(c, 0)
        AgentPreferences.setBreakEndsAtMs(c, 0)
        store(c).edit().remove("break").remove("task").apply()
        state.value = AlarmUi()
    }
}
