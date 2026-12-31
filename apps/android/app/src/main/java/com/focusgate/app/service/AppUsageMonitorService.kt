package com.focusgate.app.service

import android.app.AlarmManager
import android.app.KeyguardManager
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.app.usage.UsageEvents
import android.app.usage.UsageStatsManager
import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.os.Build
import android.os.IBinder
import android.os.PowerManager
import android.os.SystemClock
import android.util.Log
import androidx.core.content.ContextCompat
import com.focusgate.app.FocusGateApp
import com.focusgate.app.admin.EmergencyPresentationState
import com.focusgate.app.admin.EmergencyStatusEvaluator
import com.focusgate.app.admin.EmergencyStatusPresentation
import com.focusgate.app.data.BlockedApp
import com.focusgate.app.data.FocusGateDatabase
import com.focusgate.app.data.UsageEvent
import com.focusgate.app.policy.PolicyEvaluator
import com.focusgate.app.ui.FocusGateStreakWidgetProvider
import com.focusgate.app.ui.FocusGateWidgetProvider
import com.focusgate.app.ui.LockActivity
import com.focusgate.app.ui.LockScreenDashboardData
import com.focusgate.app.ui.LockScreenHabitRow
import com.focusgate.app.ui.LockScreenTheme
import com.focusgate.app.ui.LockScreenWallpaperRenderer
import com.focusgate.app.ui.MainActivity
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.EmergencyAccess
import com.focusgate.app.util.MobileRpgEngine
import com.focusgate.app.util.NotificationIds
import com.focusgate.app.util.Notifications
import com.focusgate.app.util.PermissionChecks
import com.focusgate.app.util.PlanSyncManager
import com.focusgate.app.util.ProtectionWatchdog
import com.focusgate.app.util.SystemPackages
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.cancel
import kotlinx.coroutines.channels.Channel
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.catch
import kotlinx.coroutines.isActive
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeoutOrNull

/**
 * Foreground monitor for Personal Strict Mode.
 *
 * UsageStatsManager only reports foreground events; it does not enforce.
 * Enforcement is a user-granted full-screen overlay, which avoids background
 * activity launches. No AccessibilityService is used.
 */
class AppUsageMonitorService : Service() {

    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private lateinit var overlayController: BlockOverlayController
    private val focusClockOverlay by lazy { FocusClockOverlay(this) }

    @Volatile
    private var blockedPackages: Set<String> = emptySet()

    @Volatile
    private var exemptPackages: Set<String> = emptySet()

    private var lastEventTimestamp = 0L
    private var foregroundPackage: String? = null
    // Tracks currently resumed activities keyed by "packageName/className" in recency order.
    // Prevents an app's SplashActivity STOPPED event from clearing its active MainActivity,
    // while reliably clearing the app when its MainActivity pauses/stops on Home or swipe-kill.
    private val activeActivities = LinkedHashMap<String, String>()
    private var openUsageEventId: Long? = null
    private var lastShownBlockFor: String? = null
    private var lastBudgetTickAtMs: Long = 0L
    private var lastBlockFailureAt = 0L
    private var lastUsageGranted = true
    private var lastOverlayGranted = true
    private var wasUsable = true
    private var started = false

    @Volatile
    private var deviceEssential: Set<String> = emptySet()
    private var deviceEssentialRefreshedAt = 0L

    // After "Back home"/"Open FocusGate" the next foreground event may arrive
    // a moment later than the next poll. Suppress the overlay for that package
    // briefly so it does not flash over the launcher; the window is bounded so
    // a missing event can never leave a restricted app usable.
    @Volatile
    private var suppressedPackage: String? = null
    @Volatile
    private var suppressedAt = 0L
    @Volatile
    private var suppressedUntil = 0L

    @Volatile
    private var lastEmergencyPresentation: EmergencyStatusPresentation? = null

    @Volatile
    private var screenInteractive = true
    private val screenWakeChannel = Channel<Unit>(Channel.CONFLATED)
    private val syncWakeChannel = Channel<Unit>(Channel.CONFLATED)
    private var screenReceiverRegistered = false
    private var flipToFocusController: FlipToFocusController? = null
    private var timedPauseResumeJob: kotlinx.coroutines.Job? = null
    private var focusCompletionJob: kotlinx.coroutines.Job? = null
    private var breakCompletionJob: kotlinx.coroutines.Job? = null

    private val screenStateReceiver = object : BroadcastReceiver() {
        override fun onReceive(context: Context?, intent: Intent?) {
            when (intent?.action) {
                Intent.ACTION_SCREEN_OFF -> {
                    screenInteractive = false
                    // Keep Flip-to-Focus registered: the wake-up accelerometer still
                    // delivers face-down samples while the screen is off.
                }
                Intent.ACTION_SCREEN_ON -> {
                    screenInteractive = true
                    if (AgentPreferences.isFlipToFocusEnabled(this@AppUsageMonitorService)) {
                        flipToFocusController?.start()
                    }
                    // First check wall-clock 25m completion (immune to Xiaomi/Android Doze pausing delay()!)
                    if (checkAndCompleteFocusIfDue(phoneIsFaceUp = flipToFocusController?.isCurrentlyFaceDown() != true)) {
                        // Already transitioned to 5m Break!
                    } else if (AgentPreferences.isPendingBreakAfterFocus(this@AppUsageMonitorService) &&
                        flipToFocusController?.isCurrentlyFaceDown() != true
                    ) {
                        startFiveMinuteBreak()
                    } else if (AgentPreferences.isActiveFocusRunning(this@AppUsageMonitorService) &&
                        AgentPreferences.isFlipFocusSessionActive(this@AppUsageMonitorService) &&
                        flipToFocusController?.isCurrentlyFaceDown() != true
                    ) {
                        triggerFlipUpDecisionOverlay()
                    }
                    screenWakeChannel.trySend(Unit)
                    syncWakeChannel.trySend(Unit)
                }
                Intent.ACTION_USER_PRESENT -> {
                    screenInteractive = true
                    if (AgentPreferences.isFlipToFocusEnabled(this@AppUsageMonitorService)) {
                        flipToFocusController?.start()
                    }
                    MobileRpgEngine.recordPhonePickup(this@AppUsageMonitorService)
                    if (AgentPreferences.isBedtimeEnabled(this@AppUsageMonitorService) &&
                        !AgentPreferences.isCurrentlyBedtime(this@AppUsageMonitorService) &&
                        AgentPreferences.canUseEmergencyToday(this@AppUsageMonitorService)
                    ) {
                        MobileRpgEngine.markBedtimeSurvived(this@AppUsageMonitorService)
                    }
                    FocusGateWidgetProvider.updateAll(this@AppUsageMonitorService)
                    // Re-trigger on unlock: check wall-clock 25m completion FIRST so completed sessions
                    // enter 5m Break instead of showing the 15s Flip-Up Lock Overlay!
                    if (checkAndCompleteFocusIfDue(phoneIsFaceUp = flipToFocusController?.isCurrentlyFaceDown() != true)) {
                        // Already transitioned to 5m Break!
                    } else if (AgentPreferences.isPendingBreakAfterFocus(this@AppUsageMonitorService) &&
                        flipToFocusController?.isCurrentlyFaceDown() != true
                    ) {
                        startFiveMinuteBreak()
                    } else if (AgentPreferences.isActiveFocusRunning(this@AppUsageMonitorService) &&
                        AgentPreferences.isFlipFocusSessionActive(this@AppUsageMonitorService) &&
                        flipToFocusController?.isCurrentlyFaceDown() != true
                    ) {
                        triggerFlipUpDecisionOverlay()
                    }
                    screenWakeChannel.trySend(Unit)
                    syncWakeChannel.trySend(Unit)
                }
            }
        }
    }

    private fun handleFlipToFocus(faceDown: Boolean) {
        if (!AgentPreferences.isFlipToFocusEnabled(this)) return

        if (faceDown) {
            // Case A: User flipped back face-down during the 15s Decision Overlay -> auto-resume!
            if (overlayController.isShowingFlipDecision()) {
                hideOverlayNow()
                Notifications.cancelFlipUpWarningNotification(this)
                FlipToFocusController.vibrateConfirm(this)
                return
            }
            // Case B: Focus already running -> mark this session as flip-tracked so lifting triggers 15s decision
            if (AgentPreferences.isActiveFocusRunning(this)) {
                AgentPreferences.setFlipFocusSessionActive(this, true)
                return
            }

            // Case C: Start a fresh 25-minute Deep Focus session automatically!
            // Also cancels any active 5m break if the user chooses to flip back down early.
            breakCompletionJob?.cancel()
            AgentPreferences.setPendingBreakAfterFocus(this, false)
            AgentPreferences.setBreakEndsAtMs(this, 0L)

            val now = System.currentTimeMillis()
            val endsAt = now + 25 * 60_000L
            val isVi = AgentPreferences.getLanguage(this) == "vi"
            val title = if (isVi) "📱 Úp máy Tập Trung 25p" else "📱 Flip-to-Focus 25m"

            AgentPreferences.setActiveFocusRunning(this, true)
            AgentPreferences.setFlipFocusSessionActive(this, true)
            AgentPreferences.setActiveFocusMode(this, "pomodoro_25_5")
            AgentPreferences.setActiveFocusPlannedMinutes(this, 25)
            AgentPreferences.setActiveFocusStartedAt(this, now)
            AgentPreferences.setActiveFocusEndsAt(this, endsAt)
            AgentPreferences.setActiveFocusTitle(this, title)
            FlipToFocusController.vibrateConfirm(this)

            val nm = getSystemService(NotificationManager::class.java)
            if (nm != null && nm.isNotificationPolicyAccessGranted) {
                runCatching {
                    nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
                }
            }

            Notifications.showLiveFocusNotification(
                context = this,
                taskTitle = title,
                endsAtEpochMs = endsAt,
                isPaused = false,
            )
            FocusGateWidgetProvider.updateAll(this)
            scheduleFocusCompletionTimer(endsAt)
            scope.launch(Dispatchers.IO) {
                runCatching { PlanSyncManager.startRemoteFocusSession(this@AppUsageMonitorService, 25) }
            }
        } else {
            // Phone lifted FACE-UP:
            // 0) Wall-clock check: if 25m focus ALREADY finished while screen was asleep/Doze,
            //    immediately complete focus & enter 5-minute Break instead of showing 15s lock overlay!
            if (checkAndCompleteFocusIfDue(phoneIsFaceUp = true)) {
                return
            }
            // 1) If we just finished a 25m Focus session -> transition into the 5-minute Break!
            if (AgentPreferences.isPendingBreakAfterFocus(this)) {
                startFiveMinuteBreak()
                return
            }
            // 2) Otherwise, if currently inside an active Flip-to-Focus session -> show 15s Decision Overlay!
            triggerFlipUpDecisionOverlay()
        }
    }

    /**
     * Wall-clock check for completed timed Focus sessions (immune to Doze freezing coroutine delay()).
     * Returns true if the session had reached >= planned duration and was completed + moved to break.
     */
    private fun checkAndCompleteFocusIfDue(phoneIsFaceUp: Boolean): Boolean {
        if (!AgentPreferences.isActiveFocusRunning(this)) return false
        val mode = AgentPreferences.getActiveFocusMode(this)
        if (mode == "open_ended") return false
        val now = System.currentTimeMillis()
        val endsAt = AgentPreferences.getActiveFocusEndsAt(this)
        val startedAt = AgentPreferences.getActiveFocusStartedAt(this)
        val plannedMs = AgentPreferences.getActiveFocusPlannedMinutes(this).coerceAtLeast(1) * 60_000L
        val dueByEndsAt = endsAt > 0L && now >= endsAt
        val dueByElapsed = startedAt > 0L && (now - startedAt) >= plannedMs
        if (!dueByEndsAt && !dueByElapsed) return false

        completeFocusAndEnterBreakFlow(phoneIsFaceUp)
        return true
    }

    private fun completeFocusAndEnterBreakFlow(phoneIsFaceUp: Boolean) {
        focusCompletionJob?.cancel()
        val plannedMins = AgentPreferences.getActiveFocusPlannedMinutes(this).coerceAtLeast(5)
        MobileRpgEngine.recordFocusWin(this, plannedMins)
        AgentPreferences.recordStreakShieldActivity(this)
        AgentPreferences.setActiveFocusRunning(this, false)
        AgentPreferences.setFlipFocusSessionActive(this, false)
        AgentPreferences.setActiveFocusEndsAt(this, 0L)
        AgentPreferences.setPendingBreakAfterFocus(this, true)
        Notifications.cancelLiveFocusNotification(this)
        Notifications.cancelFlipUpWarningNotification(this)
        scope.launch(Dispatchers.Main.immediate) { hideOverlayNow() }

        val alertMode = AgentPreferences.getSessionEndAlertMode(this)
        FlipToFocusController.triggerSessionAlert(this, alertMode)
        Notifications.showSessionCompleteBreakReadyNotification(this)
        FocusGateWidgetProvider.updateAll(this)
        scope.launch(Dispatchers.IO) {
            runCatching {
                PlanSyncManager.updateActiveRemoteFocusSession(this@AppUsageMonitorService, "complete")
            }
        }
        if (phoneIsFaceUp) {
            startFiveMinuteBreak()
        }
    }

    private fun scheduleFocusCompletionTimer(endsAtMs: Long) {
        focusCompletionJob?.cancel()
        val delayMs = (endsAtMs - System.currentTimeMillis()).coerceAtLeast(1_000L)
        focusCompletionJob = scope.launch {
            delay(delayMs)
            if (!AgentPreferences.isActiveFocusRunning(this@AppUsageMonitorService)) return@launch
            completeFocusAndEnterBreakFlow(
                phoneIsFaceUp = flipToFocusController?.isCurrentlyFaceDown() != true,
            )
        }
    }

    private fun startFiveMinuteBreak() {
        if (!AgentPreferences.isPendingBreakAfterFocus(this)) return
        AgentPreferences.setPendingBreakAfterFocus(this, false)
        val breakEndsAt = System.currentTimeMillis() + 5 * 60_000L
        AgentPreferences.setBreakEndsAtMs(this, breakEndsAt)
        restoreNormalDnd()
        FlipToFocusController.vibrateConfirm(this)

        val isVi = AgentPreferences.getLanguage(this) == "vi"
        val breakTitle = if (isVi) "☕ Đang nghỉ 5 phút (Ngửa máy)" else "☕ 5-Min Break (Face-Up)"
        Notifications.showLiveFocusNotification(
            context = this,
            taskTitle = breakTitle,
            endsAtEpochMs = breakEndsAt,
            isPaused = false,
        )
        FocusGateWidgetProvider.updateAll(this)

        breakCompletionJob?.cancel()
        breakCompletionJob = scope.launch {
            delay(5 * 60_000L)
            if (AgentPreferences.getBreakEndsAtMs(this@AppUsageMonitorService) != breakEndsAt) return@launch
            AgentPreferences.setBreakEndsAtMs(this@AppUsageMonitorService, 0L)
            Notifications.cancelLiveFocusNotification(this@AppUsageMonitorService)
            val alertMode = AgentPreferences.getSessionEndAlertMode(this@AppUsageMonitorService)
            FlipToFocusController.triggerSessionAlert(this@AppUsageMonitorService, alertMode)
            Notifications.showBreakEndedResumeNotification(this@AppUsageMonitorService)
            FocusGateWidgetProvider.updateAll(this@AppUsageMonitorService)
        }
    }

    private fun triggerFlipUpDecisionOverlay() {
        // Safety guard: if 25m focus ALREADY finished by wall-clock time, enter 5m Break instead of locking!
        if (checkAndCompleteFocusIfDue(phoneIsFaceUp = true)) return
        if (!AgentPreferences.isActiveFocusRunning(this)) return
        if (!AgentPreferences.isFlipFocusSessionActive(this)) return
        if (overlayController.isShowingFlipDecision()) return

        val activeTitle = AgentPreferences.getActiveFocusTitle(this)
            ?.takeIf { it.isNotBlank() && !it.equals("null", ignoreCase = true) }
            ?: if (AgentPreferences.getLanguage(this) == "vi") "📱 Úp máy Tập Trung 25p" else "📱 Flip-to-Focus 25m"

        Notifications.showFlipUpWarningNotification(this, activeTitle)
        FlipToFocusController.vibrateConfirm(this)

        scope.launch(Dispatchers.Main.immediate) {
            val shown = overlayController.showFlipDecision(
                taskTitle = activeTitle,
                focusEndsAtMs = AgentPreferences.getActiveFocusEndsAt(this@AppUsageMonitorService),
                focusStartedAtMs = AgentPreferences.getActiveFocusStartedAt(this@AppUsageMonitorService),
                onContinueFocus = {
                    Notifications.cancelFlipUpWarningNotification(this@AppUsageMonitorService)
                    hideOverlayNow()
                },
                onPauseFocus = { pauseMinutes ->
                    Notifications.cancelFlipUpWarningNotification(this@AppUsageMonitorService)
                    hideOverlayNow()
                    val nowMs = System.currentTimeMillis()
                    val remainingMs = (AgentPreferences.getActiveFocusEndsAt(this@AppUsageMonitorService) - nowMs)
                        .coerceAtLeast(60_000L)
                    val resumeAtMs = nowMs + pauseMinutes * 60_000L
                    val isVi = AgentPreferences.getLanguage(this@AppUsageMonitorService) == "vi"
                    val pauseTitle = if (isVi) {
                        "⏸ Tạm dừng ${pauseMinutes}p · $activeTitle"
                    } else {
                        "⏸ Paused ${pauseMinutes}m · $activeTitle"
                    }

                    AgentPreferences.setActiveFocusRunning(this@AppUsageMonitorService, false)
                    AgentPreferences.setFlipFocusSessionActive(this@AppUsageMonitorService, false)
                    restoreNormalDnd()
                    Notifications.showLiveFocusNotification(
                        context = this@AppUsageMonitorService,
                        taskTitle = pauseTitle,
                        endsAtEpochMs = resumeAtMs,
                        isPaused = true,
                    )
                    FocusGateWidgetProvider.updateAll(this@AppUsageMonitorService)
                    scope.launch(Dispatchers.IO) {
                        runCatching {
                            PlanSyncManager.updateActiveRemoteFocusSession(this@AppUsageMonitorService, "pause")
                        }
                    }

                    // Auto-resume Focus when exact pause duration expires so rhythm is never lost!
                    focusCompletionJob?.cancel()
                    timedPauseResumeJob?.cancel()
                    timedPauseResumeJob = scope.launch {
                        delay(pauseMinutes * 60_000L)
                        val newEndsAt = System.currentTimeMillis() + remainingMs
                        AgentPreferences.setActiveFocusRunning(this@AppUsageMonitorService, true)
                        AgentPreferences.setFlipFocusSessionActive(this@AppUsageMonitorService, true)
                        AgentPreferences.setActiveFocusEndsAt(this@AppUsageMonitorService, newEndsAt)
                        AgentPreferences.setActiveFocusTitle(this@AppUsageMonitorService, activeTitle)
                        FlipToFocusController.vibrateConfirm(this@AppUsageMonitorService)
                        val nm = getSystemService(NotificationManager::class.java)
                        if (nm != null && nm.isNotificationPolicyAccessGranted) {
                            runCatching {
                                nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
                            }
                        }
                        Notifications.showLiveFocusNotification(
                            context = this@AppUsageMonitorService,
                            taskTitle = activeTitle,
                            endsAtEpochMs = newEndsAt,
                            isPaused = false,
                        )
                        FocusGateWidgetProvider.updateAll(this@AppUsageMonitorService)
                        scheduleFocusCompletionTimer(newEndsAt)
                        scope.launch(Dispatchers.IO) {
                            runCatching {
                                PlanSyncManager.updateActiveRemoteFocusSession(this@AppUsageMonitorService, "resume")
                            }
                        }
                    }
                },
                onGiveUpFocus = {
                    focusCompletionJob?.cancel()
                    timedPauseResumeJob?.cancel()
                    Notifications.cancelFlipUpWarningNotification(this@AppUsageMonitorService)
                    hideOverlayNow()
                    AgentPreferences.setActiveFocusRunning(this@AppUsageMonitorService, false)
                    AgentPreferences.setFlipFocusSessionActive(this@AppUsageMonitorService, false)
                    AgentPreferences.setActiveFocusEndsAt(this@AppUsageMonitorService, 0L)
                    restoreNormalDnd()
                    Notifications.cancelLiveFocusNotification(this@AppUsageMonitorService)
                    FocusGateWidgetProvider.updateAll(this@AppUsageMonitorService)
                    scope.launch(Dispatchers.IO) {
                        runCatching {
                            PlanSyncManager.updateActiveRemoteFocusSession(this@AppUsageMonitorService, "cancel")
                        }
                    }
                },
            )
            if (shown) isOverlayVisible = true
        }
    }

    private fun restoreNormalDnd() {
        val nm = getSystemService(NotificationManager::class.java)
        if (nm != null && nm.isNotificationPolicyAccessGranted) {
            runCatching {
                nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_ALL)
            }
        }
    }

    /**
     * Stops an active Flip-to-Focus session cleanly: focus state, alerts, DND and timer jobs.
     */
    private fun disableFlipToFocusSession() {
        val hadFlipFocus = AgentPreferences.isFlipFocusSessionActive(this)
        val inFlipBreak = AgentPreferences.isPendingBreakAfterFocus(this) ||
            AgentPreferences.getBreakEndsAtMs(this) > System.currentTimeMillis()
        if (hadFlipFocus || inFlipBreak) {
            focusCompletionJob?.cancel()
            timedPauseResumeJob?.cancel()
            breakCompletionJob?.cancel()
            if (hadFlipFocus) {
                AgentPreferences.setActiveFocusRunning(this, false)
                AgentPreferences.setActiveFocusEndsAt(this, 0L)
                AgentPreferences.setActiveFocusTitle(this, null)
            }
            AgentPreferences.setPendingBreakAfterFocus(this, false)
            AgentPreferences.setBreakEndsAtMs(this, 0L)
            Notifications.cancelLiveFocusNotification(this)
            Notifications.cancelFlipUpWarningNotification(this)
            runCatching { hideOverlayNow() }
            restoreNormalDnd()
            FocusGateWidgetProvider.updateAll(this)
            if (hadFlipFocus) {
                scope.launch(Dispatchers.IO) {
                    runCatching {
                        PlanSyncManager.updateActiveRemoteFocusSession(
                            this@AppUsageMonitorService,
                            "cancel",
                        )
                    }
                }
            }
        }
        AgentPreferences.setFlipFocusSessionActive(this, false)
    }

    /** Re-arms the wall-clock focus completion timer after a service restart. */
    private fun restoreActiveFocusTimerIfNeeded() {
        if (!AgentPreferences.isActiveFocusRunning(this)) return
        if (AgentPreferences.getActiveFocusMode(this) == "open_ended") return
        val plannedMs = AgentPreferences.getActiveFocusPlannedMinutes(this).coerceAtLeast(1) * 60_000L
        val startedAt = AgentPreferences.getActiveFocusStartedAt(this)
        val storedEndsAt = AgentPreferences.getActiveFocusEndsAt(this)
        val endsAt = when {
            storedEndsAt > 0L -> storedEndsAt
            startedAt > 0L -> startedAt + plannedMs
            else -> return
        }
        if (System.currentTimeMillis() >= endsAt) {
            completeFocusAndEnterBreakFlow(
                phoneIsFaceUp = flipToFocusController?.isCurrentlyFaceDown() != true,
            )
        } else {
            scheduleFocusCompletionTimer(endsAt)
        }
    }

    override fun onCreate() {
        super.onCreate()
        overlayController = BlockOverlayController(this)
        flipToFocusController = FlipToFocusController(this) { faceDown ->
            handleFlipToFocus(faceDown)
        }.also {
            if (AgentPreferences.isFlipToFocusEnabled(this)) it.start()
        }
        isRunning = true
        screenInteractive = getSystemService(PowerManager::class.java)?.isInteractive ?: true
        runCatching {
            val filter = IntentFilter().apply {
                addAction(Intent.ACTION_SCREEN_OFF)
                addAction(Intent.ACTION_SCREEN_ON)
                addAction(Intent.ACTION_USER_PRESENT)
            }
            registerReceiver(screenStateReceiver, filter)
            screenReceiverRegistered = true
        }
        deviceEssential = SystemPackages.deviceEssential(this)
        lastUsageGranted = PermissionChecks.hasUsageAccess(this)
        lastOverlayGranted = PermissionChecks.hasOverlayAccess(this)

        startForeground(
            NotificationIds.MONITOR_NOTIFICATION,
            Notifications.monitorNotification(
                this,
                lastUsageGranted,
                lastOverlayGranted,
                EmergencyAccess.isActive(this),
            ),
        )

        scope.launch {
            FocusGateDatabase.get(this@AppUsageMonitorService)
                .blockedAppDao()
                .observeAll()
                .catch { Log.w(TAG, "Could not observe app policy", it) }
                .collect { rules -> applyRules(rules) }
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_SHOW_FOCUS_CLOCK) {
            focusClockOverlay.show()
        } else if (intent?.action == ACTION_HIDE_FOCUS_CLOCK) {
            focusClockOverlay.hide()
        }
        if (intent?.action == ACTION_FLIP_SETTING_CHANGED) {
            if (AgentPreferences.isFlipToFocusEnabled(this)) {
                flipToFocusController?.start()
            } else {
                flipToFocusController?.stop()
                disableFlipToFocusSession()
            }
        }
        if (!started) {
            started = true
            scope.launch { monitorLoop() }
            scope.launch(Dispatchers.IO) { liveSurfaceSyncLoop() }
            restoreActiveFocusTimerIfNeeded()
        }
        return START_STICKY
    }

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onTaskRemoved(rootIntent: Intent?) {
        scheduleRestartIfNeeded()
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        focusClockOverlay.hide()
        isRunning = false
        if (screenReceiverRegistered) {
            runCatching { unregisterReceiver(screenStateReceiver) }
            screenReceiverRegistered = false
        }
        if (AgentPreferences.isFlipFocusSessionActive(this) ||
            AgentPreferences.isPendingBreakAfterFocus(this)
        ) {
            disableFlipToFocusSession()
        }
        timedPauseResumeJob?.cancel()
        focusCompletionJob?.cancel()
        breakCompletionJob?.cancel()
        flipToFocusController?.stop()
        flipToFocusController = null
        appliedBlockedPackages = emptySet()
        appliedExemptPackages = emptySet()
        hideOverlayNow()
        stopForeground(STOP_FOREGROUND_REMOVE)
        scope.cancel()
        started = false
        scheduleRestartIfNeeded()
        super.onDestroy()
    }

    private fun scheduleRestartIfNeeded() {
        if (!AgentPreferences.isMonitorEnabled(this) ||
            AgentPreferences.isManagedEnforcementEnabled(this)
        ) {
            return
        }
        val serviceIntent = Intent(applicationContext, AppUsageMonitorService::class.java)
        val pendingIntent = PendingIntent.getForegroundService(
            applicationContext,
            RESTART_REQUEST_CODE,
            serviceIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val alarmManager = getSystemService(AlarmManager::class.java)
        alarmManager?.set(
            AlarmManager.ELAPSED_REALTIME,
            SystemClock.elapsedRealtime() + RESTART_DELAY_MS,
            pendingIntent,
        )
        ProtectionWatchdog.enqueueImmediateCheck(applicationContext)
    }

    private fun applyRules(rules: List<BlockedApp>) {
        val nextBlocked = rules
            .filter { it.enabled && !it.isExempt }
            .map { it.packageName }
            .toSet()
        val nextExempt = rules
            .filter { it.enabled && it.isExempt }
            .map { it.packageName }
            .toSet()
        blockedPackages = nextBlocked
        exemptPackages = nextExempt
        appliedBlockedPackages = nextBlocked
        appliedExemptPackages = nextExempt
        deviceEssential = SystemPackages.deviceEssential(this)
        deviceEssentialRefreshedAt = System.currentTimeMillis()
    }

    private suspend fun monitorLoop() {
        while (scope.isActive) {
            if (!screenInteractive) {
                if (wasUsable) {
                    val now = System.currentTimeMillis()
                    lastBudgetTickAtMs = 0L
                    hideOverlay()
                    closeOpenEvent(now)
                    activeActivities.clear()
                    foregroundPackage = null
                    lastEventTimestamp = now
                    lastShownBlockFor = null
                    wasUsable = false
                }
                withTimeoutOrNull(5_000L) {
                    screenWakeChannel.receive()
                }
                continue
            }
            try {
                pollUsage()
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (throwable: Throwable) {
                Log.w(TAG, "Usage poll failed", throwable)
            }
            delay(POLL_INTERVAL_MS)
        }
    }

    /**
     * FocusGate v66.0: Pedometer-style continuous background sync loop (60s).
     * Refreshes Home Screen widgets, live lock-screen notification, and auto lock-screen
     * wallpaper (only re-rendered when the task signature actually changes) without
     * requiring the user to open the app.
     */
    private suspend fun liveSurfaceSyncLoop() {
        var lastWallpaperSig: String? = null
        while (scope.isActive) {
            try {
                val hasToken = !AgentPreferences.getAccessToken(this).isNullOrBlank()
                if (hasToken) {
                    val snapshot = runCatching { PlanSyncManager.syncNow(this) }.getOrNull()
                    if (snapshot != null) {
                        FocusGateWidgetProvider.updateAll(this)
                        FocusGateStreakWidgetProvider.updateAll(this)
                        Notifications.updateMonitorNotification(
                            context = this,
                            usageGranted = PermissionChecks.hasUsageAccess(this),
                            overlayGranted = PermissionChecks.hasOverlayAccess(this),
                            emergencyActive = EmergencyAccess.isActive(this),
                            emergencyPresentation = lastEmergencyPresentation,
                        )
                        if (AgentPreferences.isAutoLockWallpaperEnabled(this)) {
                            val todayTasks = snapshot.plan?.tasks.orEmpty()
                            if (todayTasks.isNotEmpty()) {
                                val completedCount = todayTasks.count { it.status == "completed" }
                                val sig = buildString {
                                    append(snapshot.unlocked).append('|')
                                    append(completedCount).append('/').append(todayTasks.size).append('|')
                                    todayTasks.forEach { t -> append(t.title).append(':').append(t.status).append(',') }
                                }
                                if (sig != lastWallpaperSig) {
                                    lastWallpaperSig = sig
                                    val isVi = AgentPreferences.getLanguage(this) == "vi"
                                    val weeklyActivity = List(7) { idx ->
                                        if (idx == 6) completedCount else completedCount.coerceAtLeast(1)
                                    }
                                    val streakBase = if (completedCount > 0) 5 else 1
                                    val orderedTasks = todayTasks.sortedBy { if (it.status == "completed") 1 else 0 }
                                    val data = LockScreenDashboardData(
                                        completedToday = completedCount,
                                        totalToday = todayTasks.size,
                                        habits = orderedTasks.mapIndexed { idx, t ->
                                            LockScreenHabitRow(
                                                title = t.title,
                                                completedToday = t.status == "completed",
                                                streakDays = if (t.status == "completed") streakBase + (idx % 4) + 1 else streakBase,
                                            )
                                        },
                                        weeklyActivity = weeklyActivity,
                                        isVi = isVi,
                                    )
                                    val theme = LockScreenTheme.fromId(AgentPreferences.getLockScreenTheme(this))
                                    runCatching {
                                        LockScreenWallpaperRenderer.applyWallpaper(this, data, theme, applyHomeToo = false)
                                    }
                                }
                            }
                        }
                    }
                }
            } catch (cancelled: CancellationException) {
                throw cancelled
            } catch (throwable: Throwable) {
                Log.w(TAG, "Background live surface sync failed", throwable)
            }
            val nextSyncWaitMs = if (screenInteractive) 60_000L else 15 * 60_000L
            withTimeoutOrNull(nextSyncWaitMs) {
                syncWakeChannel.receive()
            }
        }
    }

    private suspend fun pollUsage() {
        val now = System.currentTimeMillis()
        val usageGranted = PermissionChecks.hasUsageAccess(this)
        val overlayGranted = PermissionChecks.hasOverlayAccess(this)
        val emergencyActive = EmergencyAccess.isActive(this)
        if (!emergencyActive) {
            lastEmergencyPresentation = null
        }

        Notifications.updateMonitorNotification(
            context = this,
            usageGranted = usageGranted,
            overlayGranted = overlayGranted,
            emergencyActive = emergencyActive,
            emergencyPresentation = lastEmergencyPresentation,
        )
        reportPermissionTransitions(usageGranted, overlayGranted)

        if (!usageGranted || !overlayGranted) {
            hideOverlay()
            closeOpenEvent(now)
            activeActivities.clear()
            foregroundPackage = null
            lastEventTimestamp = now
            lastShownBlockFor = null
            wasUsable = false
            return
        }

        val powerManager = getSystemService(PowerManager::class.java)
        val keyguardManager = getSystemService(KeyguardManager::class.java)
        val usable = (powerManager?.isInteractive ?: true) &&
            (keyguardManager?.isKeyguardLocked != true)

        if (!usable) {
            hideOverlay()
            closeOpenEvent(now)
            activeActivities.clear()
            foregroundPackage = null
            lastEventTimestamp = now
            lastShownBlockFor = null
            wasUsable = false
            return
        }

        val manager = getSystemService(Context.USAGE_STATS_SERVICE) as? UsageStatsManager ?: return
        if (lastEventTimestamp == 0L) lastEventTimestamp = now - INITIAL_LOOKBACK_MS

        if (!wasUsable) {
            resyncForeground(manager, now)
        }
        wasUsable = true

        val events = manager.queryEvents(lastEventTimestamp, now) ?: return
        val event = UsageEvents.Event()
        var newestTimestamp = lastEventTimestamp

        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            if (event.timeStamp <= lastEventTimestamp) continue
            val pkg = event.packageName ?: continue
            val key = activityKey(pkg, event.className)

            when {
                isForegroundEvent(event.eventType) -> {
                    activeActivities.remove(key)
                    activeActivities[key] = pkg
                    if (pkg == suppressedPackage && event.timeStamp > suppressedAt + 150L) {
                        suppressedPackage = null
                        suppressedUntil = 0L
                    }
                    onForeground(pkg, event.timeStamp)
                }

                isBackgroundEvent(event.eventType) || isStoppedEvent(event.eventType) -> {
                    activeActivities.remove(key)
                    if (event.className.isNullOrBlank()) {
                        activeActivities.entries.removeAll { it.value == pkg }
                    }
                    if (pkg == foregroundPackage && activeActivities.values.none { it == pkg }) {
                        closeOpenEvent(event.timeStamp)
                    }
                }
            }
            newestTimestamp = maxOf(newestTimestamp, event.timeStamp)
        }
        lastEventTimestamp = newestTimestamp

        refreshDeviceEssential(now)
        val current = resolveCurrentForeground(manager, now)
        if (current != foregroundPackage) {
            foregroundPackage = current
        }

        if (overlayController.isShowingFlipDecision()) {
            return
        }

        if (current == null || current == packageName || emergencyActive) {
            lastBudgetTickAtMs = 0L
            hideOverlay()
            lastShownBlockFor = null
            return
        }

        val bedtimeNow = AgentPreferences.isCurrentlyBedtime(this)
        var budgetExhaustedNow = com.focusgate.app.util.EntertainmentBudgetTracker.isExhaustedToday(this)
        val wasUnlockedByPlan = AgentPreferences.isPlanUnlocked(this) &&
            !bedtimeNow &&
            !budgetExhaustedNow
        if (wasUnlockedByPlan &&
            blockedPackages.contains(current) &&
            !exemptPackages.contains(current) &&
            !PolicyEvaluator.isEssential(current, deviceEssential)
        ) {
            val nowMs = System.currentTimeMillis()
            if (lastBudgetTickAtMs == 0L) lastBudgetTickAtMs = nowMs
            val elapsedMs = nowMs - lastBudgetTickAtMs
            if (elapsedMs >= 1_000L) {
                val wholeSeconds = (elapsedMs / 1_000L).toInt()
                lastBudgetTickAtMs += wholeSeconds * 1_000L
                val tick = com.focusgate.app.util.EntertainmentBudgetTracker.addSpentSeconds(this, wholeSeconds)
                if (tick.warning80) {
                    com.focusgate.app.util.Notifications.notifyEntertainmentBudgetWarning(this, tick.remainingMinutes)
                }
                if (tick.exhausted) {
                    com.focusgate.app.util.Notifications.notifyEntertainmentBudgetExhausted(this)
                    budgetExhaustedNow = true
                }
            }
        } else {
            lastBudgetTickAtMs = 0L
        }
        val unlockedByPlan = AgentPreferences.isPlanUnlocked(this) &&
            !bedtimeNow &&
            !budgetExhaustedNow
        val settingsGuardHit = !unlockedByPlan &&
            AgentPreferences.isSettingsGuardEnabled(this) &&
            current in SETTINGS_GUARD_PACKAGES
        // Whitelist-only mode blocks EVERYTHING that is not exempt/essential (notes, workout,
        // browser...). It is synced silently from the server profile, so it must never override
        // an explicit blocklist: when the user picked apps to restrict, only those are blocked.
        val whitelistBlockHit = !unlockedByPlan &&
            blockedPackages.isEmpty() &&
            AgentPreferences.isWhitelistFocusMode(this) &&
            AgentPreferences.isActiveFocusRunning(this) &&
            !PolicyEvaluator.isEssential(current, deviceEssential) &&
            !exemptPackages.contains(current)
        val isBlocked = settingsGuardHit || whitelistBlockHit || (!unlockedByPlan && PolicyEvaluator.isBlocked(
            packageName = current,
            blockedPackages = blockedPackages,
            exemptPackages = exemptPackages,
            emergencyActive = emergencyActive,
            ownPackage = packageName,
            deviceEssential = deviceEssential,
        ))

        val intentGateHit = !isBlocked &&
            unlockedByPlan &&
            AgentPreferences.isIntentGateEnabled(this) &&
            current in blockedPackages &&
            !MobileRpgEngine.isIntentWindowActive(this, current, now)

        if (!isBlocked && !intentGateHit) {
            hideOverlay()
            lastShownBlockFor = null
            return
        }

        if (current == suppressedPackage && now < suppressedUntil) return
        if (lastShownBlockFor == current && isOverlayVisible && overlayController.isShowingFor(current)) {
            return
        }
        if (intentGateHit) {
            showIntentGateScreen(current)
        } else {
            showBlockScreen(current)
        }
    }

    private fun activityKey(packageName: String, className: String?): String =
        if (className.isNullOrBlank()) packageName else "$packageName/$className"

    private fun resolveCurrentForeground(manager: UsageStatsManager, now: Long): String? {
        // 1. Primary source of truth: live per-Activity state maintained continuously across polls.
        //    Immune to multi-Activity transitions (e.g., Instagram SplashActivity -> MainActivity)
        //    and immune to >20s idle scrolling without new UsageEvents.
        val liveTop = activeActivities.values.lastOrNull()
        if (liveTop != null) {
            return liveTop
        }

        // 2. Fallback scan of recent UsageEvents (e.g., right after service startup or MIUI
        //    Recents-cancel gesture where PAUSED fired without a fresh RESUMED).
        val events = manager.queryEvents(now - FOREGROUND_LOOKBACK_MS, now) ?: return null
        val event = UsageEvents.Event()
        val windowActive = LinkedHashMap<String, String>()
        var latestActiveAt = 0L
        var lastPausedPkg: String? = null
        var lastPausedAt = 0L
        val stoppedKeys = mutableSetOf<String>()

        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            val pkg = event.packageName ?: continue
            val key = activityKey(pkg, event.className)
            when {
                isForegroundEvent(event.eventType) -> {
                    windowActive.remove(key)
                    windowActive[key] = pkg
                    stoppedKeys.remove(key)
                    latestActiveAt = event.timeStamp
                    if (pkg == suppressedPackage && event.timeStamp > suppressedAt + 150L) {
                        suppressedPackage = null
                        suppressedUntil = 0L
                    }
                }
                isStoppedEvent(event.eventType) -> {
                    stoppedKeys.add(key)
                    windowActive.remove(key)
                }
                isBackgroundEvent(event.eventType) -> {
                    windowActive.remove(key)
                    lastPausedPkg = pkg
                    lastPausedAt = event.timeStamp
                }
            }
        }

        val windowTop = windowActive.values.lastOrNull()
        if (windowTop != null) {
            if (windowTop == suppressedPackage && latestActiveAt <= suppressedAt) {
                return null
            }
            activeActivities.putAll(windowActive)
            return windowTop
        }

        // Brief MIUI/HyperOS Recents-cancel grace (< 2.5s) ONLY if the paused app was not stopped
        // and not explicitly dismissed via Back Home.
        if (lastPausedPkg != null &&
            lastPausedPkg != packageName &&
            !PolicyEvaluator.isEssential(lastPausedPkg, deviceEssential) &&
            stoppedKeys.none { it.startsWith("$lastPausedPkg/") || it == lastPausedPkg } &&
            now - lastPausedAt < RECENTS_CANCEL_GRACE_MS &&
            !(lastPausedPkg == suppressedPackage && lastPausedAt <= suppressedAt)
        ) {
            val stats = manager.queryUsageStats(
                UsageStatsManager.INTERVAL_BEST,
                lastPausedAt,
                now,
            )
            val essentialUsedAfter = stats?.any { stat ->
                stat.lastTimeUsed > lastPausedAt + 250L &&
                    (stat.packageName == packageName ||
                        PolicyEvaluator.isEssential(stat.packageName, deviceEssential))
            } == true
            if (!essentialUsedAfter) {
                return lastPausedPkg
            }
        }

        return null
    }

    private fun refreshDeviceEssential(now: Long) {
        if (now - deviceEssentialRefreshedAt < ESSENTIAL_REFRESH_MS && deviceEssentialRefreshedAt != 0L) return
        deviceEssentialRefreshedAt = now
        deviceEssential = SystemPackages.deviceEssential(this)
    }

    private fun reportPermissionTransitions(usageGranted: Boolean, overlayGranted: Boolean) {
        if (lastUsageGranted && !usageGranted) {
            Notifications.notifyProtectionLost(
                this,
                "Usage Access was revoked. Protection is off until it is granted again.",
            )
        }
        if (lastOverlayGranted && !overlayGranted) {
            Notifications.notifyProtectionLost(
                this,
                "Display over other apps was revoked. The block screen cannot appear.",
            )
        }
        lastUsageGranted = usageGranted
        lastOverlayGranted = overlayGranted
    }

    private fun resyncForeground(manager: UsageStatsManager, now: Long) {
        deviceEssential = SystemPackages.deviceEssential(this)
        deviceEssentialRefreshedAt = now
        activeActivities.clear()
        val events = manager.queryEvents(now - INITIAL_LOOKBACK_MS, now) ?: return
        val event = UsageEvents.Event()

        while (events.hasNextEvent()) {
            events.getNextEvent(event)
            val pkg = event.packageName ?: continue
            val key = activityKey(pkg, event.className)
            when {
                isForegroundEvent(event.eventType) -> {
                    activeActivities.remove(key)
                    activeActivities[key] = pkg
                }
                isBackgroundEvent(event.eventType) || isStoppedEvent(event.eventType) -> {
                    activeActivities.remove(key)
                }
            }
        }

        foregroundPackage = activeActivities.values.lastOrNull()
        openUsageEventId = null
        lastEventTimestamp = now
    }

    private suspend fun onForeground(packageName: String, timestamp: Long) {
        if (packageName == foregroundPackage) return

        closeOpenEvent(timestamp)
        foregroundPackage = packageName
        lastShownBlockFor = null
        if (packageName != suppressedPackage) suppressedPackage = null

        if (packageName == this.packageName) return

        val blocked = PolicyEvaluator.isBlocked(
            packageName = packageName,
            blockedPackages = blockedPackages,
            exemptPackages = exemptPackages,
            emergencyActive = EmergencyAccess.isActive(this),
            ownPackage = this.packageName,
            deviceEssential = deviceEssential,
        )
        openUsageEventId = FocusGateDatabase.get(this).usageEventDao().insert(
            UsageEvent(packageName = packageName, startedAt = timestamp, blocked = blocked),
        )
    }

    private suspend fun closeOpenEvent(timestamp: Long) {
        val id = openUsageEventId ?: return
        FocusGateDatabase.get(this).usageEventDao().close(id, timestamp)
        openUsageEventId = null
    }

    private suspend fun showBlockScreen(packageName: String) {
        val appLabel = runCatching {
            val info = packageManager.getApplicationInfo(packageName, 0)
            packageManager.getApplicationLabel(info).toString()
        }.getOrDefault(packageName)

        val shown = withContext(Dispatchers.Main.immediate) {
            overlayController.show(
                packageName = packageName,
                appLabel = appLabel,
                isIntentGateMode = false,
                onBackHome = {
                    MobileRpgEngine.recordResistCounterAttack(this@AppUsageMonitorService)
                    FocusGateWidgetProvider.updateAll(this@AppUsageMonitorService)
                    scope.launch(Dispatchers.IO) {
                        val today = MobileRpgEngine.todayIso()
                        val slot = System.currentTimeMillis() / 60_000L
                        com.focusgate.app.util.CoinWalletClient.claimActivity(
                            context = this@AppUsageMonitorService,
                            reason = "distraction_resist",
                            refId = packageName,
                            idempotencyKey = "resist:$today:$packageName:$slot",
                        )
                    }
                    goHome()
                },
                onOpenFocusGate = {
                    MobileRpgEngine.recordResistCounterAttack(this@AppUsageMonitorService)
                    FocusGateWidgetProvider.updateAll(this@AppUsageMonitorService)
                    scope.launch(Dispatchers.IO) {
                        val today = MobileRpgEngine.todayIso()
                        val slot = System.currentTimeMillis() / 60_000L
                        com.focusgate.app.util.CoinWalletClient.claimActivity(
                            context = this@AppUsageMonitorService,
                            reason = "distraction_resist",
                            refId = packageName,
                            idempotencyKey = "resist:$today:$packageName:$slot",
                        )
                    }
                    openFocusGate()
                },
                onEmergency = ::startEmergencyFromOverlay,
            )
        }
        isOverlayVisible = shown

        if (shown) {
            lastShownBlockFor = packageName
            // Keep the system overlay active without launching LockActivity on top:
            // launching LockActivity makes UsageStats report FocusGate as foreground,
            // which immediately hides the overlay and lets swipe-up dismiss the lock!
        } else {
            lastShownBlockFor = null
            runCatching { startActivity(LockActivity.createIntent(this, appLabel)) }
            val now = System.currentTimeMillis()
            if (now - lastBlockFailureAt >= FAILURE_NOTIFY_INTERVAL_MS) {
                lastBlockFailureAt = now
                Notifications.notifyBlockScreenFailed(this, packageName)
            }
        }
    }

    private suspend fun showIntentGateScreen(packageName: String) {
        val appLabel = runCatching {
            val info = packageManager.getApplicationInfo(packageName, 0)
            packageManager.getApplicationLabel(info).toString()
        }.getOrDefault(packageName)

        val shown = withContext(Dispatchers.Main.immediate) {
            overlayController.show(
                packageName = packageName,
                appLabel = appLabel,
                isIntentGateMode = true,
                onBackHome = {
                    MobileRpgEngine.recordResistCounterAttack(
                        this@AppUsageMonitorService,
                        baseCoins = 10,
                        baseDamage = 50,
                    )
                    FocusGateWidgetProvider.updateAll(this@AppUsageMonitorService)
                    scope.launch(Dispatchers.IO) {
                        val today = MobileRpgEngine.todayIso()
                        val slot = System.currentTimeMillis() / 60_000L
                        com.focusgate.app.util.CoinWalletClient.claimActivity(
                            context = this@AppUsageMonitorService,
                            reason = "distraction_resist",
                            refId = packageName,
                            idempotencyKey = "resist:$today:$packageName:$slot",
                        )
                    }
                    goHome()
                },
                onOpenFocusGate = {
                    MobileRpgEngine.recordResistCounterAttack(
                        this@AppUsageMonitorService,
                        baseCoins = 10,
                        baseDamage = 50,
                    )
                    FocusGateWidgetProvider.updateAll(this@AppUsageMonitorService)
                    scope.launch(Dispatchers.IO) {
                        val today = MobileRpgEngine.todayIso()
                        val slot = System.currentTimeMillis() / 60_000L
                        com.focusgate.app.util.CoinWalletClient.claimActivity(
                            context = this@AppUsageMonitorService,
                            reason = "distraction_resist",
                            refId = packageName,
                            idempotencyKey = "resist:$today:$packageName:$slot",
                        )
                    }
                    openFocusGate()
                },
                onEmergency = ::startEmergencyFromOverlay,
                onGrantIntentMinutes = { mins ->
                    MobileRpgEngine.grantIntentWindow(this@AppUsageMonitorService, packageName, mins)
                    hideOverlayNow()
                    lastShownBlockFor = null
                },
            )
        }
        isOverlayVisible = shown
        if (shown) {
            lastShownBlockFor = packageName
        }
    }

    private suspend fun hideOverlay() {
        withContext(Dispatchers.Main.immediate) { hideOverlayNow() }
    }

    private fun hideOverlayNow() {
        overlayController.hide()
        isOverlayVisible = false
    }

    private fun suppressBriefly() {
        val now = System.currentTimeMillis()
        val pkg = foregroundPackage
        suppressedPackage = pkg
        suppressedAt = now
        suppressedUntil = now + SUPPRESS_AFTER_EXIT_MS
        if (pkg != null) {
            activeActivities.entries.removeAll { it.value == pkg }
        }
        foregroundPackage = null
    }

    private fun goHome() {
        suppressBriefly()
        hideOverlayNow()
        lastShownBlockFor = null
        val intent = Intent(Intent.ACTION_MAIN)
            .addCategory(Intent.CATEGORY_HOME)
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
        runCatching { startActivity(intent) }
    }

    private fun openFocusGate() {
        suppressBriefly()
        hideOverlayNow()
        lastShownBlockFor = null
        val intent = Intent(this, MainActivity::class.java).apply {
            addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP)
        }
        runCatching { startActivity(intent) }
    }

    private fun startEmergencyFromOverlay() {
        hideOverlayNow()
        lastShownBlockFor = null
        scope.launch {
            val presentation = try {
                val outcome = withContext(Dispatchers.IO) {
                    FocusGateApp.coordinator(this@AppUsageMonitorService)
                        .startEmergency(EmergencyAccess.DEFAULT_MINUTES)
                }
                EmergencyStatusEvaluator.evaluate(outcome)
            } catch (throwable: Throwable) {
                Log.w(TAG, "Emergency start failed", throwable)
                EmergencyStatusEvaluator.failed(throwable.message)
            }

            lastEmergencyPresentation = presentation
            val usageGranted = PermissionChecks.hasUsageAccess(this@AppUsageMonitorService)
            val overlayGranted = PermissionChecks.hasOverlayAccess(this@AppUsageMonitorService)
            val isEmergencyActive = presentation.state == EmergencyPresentationState.EMERGENCY_ACTIVE ||
                presentation.state == EmergencyPresentationState.EMERGENCY_ACTIVE_DEGRADED

            Notifications.updateMonitorNotification(
                context = this@AppUsageMonitorService,
                usageGranted = usageGranted,
                overlayGranted = overlayGranted,
                emergencyActive = isEmergencyActive,
                emergencyPresentation = presentation,
            )
            if (presentation.state == EmergencyPresentationState.EMERGENCY_ACTIVE_DEGRADED ||
                presentation.state == EmergencyPresentationState.EMERGENCY_FAILED
            ) {
                Notifications.notifyEmergencyIssue(this@AppUsageMonitorService, presentation)
            }
        }
    }

    private fun isForegroundEvent(type: Int): Boolean =
        type == UsageEvents.Event.MOVE_TO_FOREGROUND ||
            (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                type == UsageEvents.Event.ACTIVITY_RESUMED)

    private fun isBackgroundEvent(type: Int): Boolean =
        type == UsageEvents.Event.MOVE_TO_BACKGROUND ||
            (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
                type == UsageEvents.Event.ACTIVITY_PAUSED)

    private fun isStoppedEvent(type: Int): Boolean =
        Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q &&
            type == UsageEvents.Event.ACTIVITY_STOPPED

    companion object {
        const val ACTION_SHOW_FOCUS_CLOCK = "com.focusgate.app.action.SHOW_FOCUS_CLOCK"
        const val ACTION_HIDE_FOCUS_CLOCK = "com.focusgate.app.action.HIDE_FOCUS_CLOCK"
        const val ACTION_FLIP_SETTING_CHANGED = "com.focusgate.app.ACTION_FLIP_SETTING_CHANGED"
        private const val TAG = "FocusGateMonitor"
        private const val POLL_INTERVAL_MS = 350L
        private const val RESTART_DELAY_MS = 600L
        private const val RESTART_REQUEST_CODE = 1001
        private const val INITIAL_LOOKBACK_MS = 10_000L
        private const val FOREGROUND_LOOKBACK_MS = 20_000L
        private const val RECENTS_CANCEL_GRACE_MS = 2_500L
        private const val FAILURE_NOTIFY_INTERVAL_MS = 30_000L
        private const val ESSENTIAL_REFRESH_MS = 60_000L
        private const val SUPPRESS_AFTER_EXIT_MS = 1_500L
        private val SETTINGS_GUARD_PACKAGES = setOf(
            "com.android.settings",
            "com.miui.securitycenter",
        )

        @Volatile
        var isRunning: Boolean = false
            private set

        @Volatile
        var isOverlayVisible: Boolean = false
            private set

        @Volatile
        var appliedBlockedPackages: Set<String> = emptySet()
            private set

        @Volatile
        var appliedExemptPackages: Set<String> = emptySet()
            private set

        /** Applies a Flip-to-Focus switch change immediately while monitoring runs. */
        fun syncFlipToFocusSetting(context: Context) {
            val enabled = AgentPreferences.isFlipToFocusEnabled(context)
            if (!isRunning) {
                // Starting the service brings up the sensor listener when monitoring is armed.
                if (enabled && AgentPreferences.isMonitorEnabled(context)) {
                    runCatching {
                        ContextCompat.startForegroundService(
                            context,
                            Intent(context, AppUsageMonitorService::class.java)
                                .setAction(ACTION_FLIP_SETTING_CHANGED),
                        )
                    }
                }
                return
            }
            runCatching {
                context.startService(
                    Intent(context, AppUsageMonitorService::class.java)
                        .setAction(ACTION_FLIP_SETTING_CHANGED),
                )
            }
        }
    }
}
