package com.focusgate.app.ui

import android.content.Intent
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.Crossfade
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.SwipeToDismissBox
import androidx.compose.material3.SwipeToDismissBoxValue
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.MoreVert
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.rememberSwipeToDismissBoxState
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.StrokeJoin
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.input.PasswordVisualTransformation
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.unit.sp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import kotlin.math.roundToInt
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.focusgate.app.BuildConfig
import com.focusgate.app.FocusGateApp
import com.focusgate.app.R
import com.focusgate.app.admin.EmergencyPresentationState
import com.focusgate.app.admin.EmergencyStatusEvaluator
import com.focusgate.app.admin.ManagedDeviceController
import com.focusgate.app.admin.ManagedPolicyAudit
import com.focusgate.app.admin.PolicyOperationOutcome
import com.focusgate.app.data.FocusGateDatabase
import com.focusgate.app.policy.GuardExitEvaluator
import com.focusgate.app.policy.GuardExitState
import com.focusgate.app.policy.PolicyEvaluator
import com.focusgate.app.policy.ProtectionEvaluator
import com.focusgate.app.policy.ProtectionLevel
import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.service.AppUsageMonitorService
import com.focusgate.app.service.GuardReminderWorker
import com.focusgate.app.service.VictoryNoteReminderWorker
import com.focusgate.app.ui.rank.RankSummaryCard
import com.focusgate.app.ui.rank.rememberRankSummaryState
import com.focusgate.app.ui.v2.FgHostState
import com.focusgate.app.ui.v2.FgSheet
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.discover.DiscoverJarScreen
import com.focusgate.app.ui.v2.discover.DiscoverLettersScreen
import com.focusgate.app.ui.v2.discover.DiscoverReplayScreen
import com.focusgate.app.ui.v2.focus.FocusScreen
import com.focusgate.app.ui.v2.nav.AppRoute
import com.focusgate.app.ui.v2.nav.rememberAppNavigator
import com.focusgate.app.ui.v2.progress.RankScreen
import com.focusgate.app.ui.v2.progress.StatisticsScreen
import com.focusgate.app.ui.v2.progress.WalletScreen
import com.focusgate.app.ui.v2.settings.DevicesScreen
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.DiscoverClient
import com.focusgate.app.util.AppUpdateInfo
import com.focusgate.app.util.AppUpdater
import com.focusgate.app.util.EmergencyAccess
import com.focusgate.app.util.EntertainmentBudgetTracker
import com.focusgate.app.util.FocusSoundscapePlayer
import com.focusgate.app.util.GuardEventReporter
import com.focusgate.app.util.Notifications
import com.focusgate.app.util.SoundscapeMode
import com.focusgate.app.util.PermissionChecks
import com.focusgate.app.util.PlanSyncManager
import com.focusgate.app.util.ProtectionWatchdog
import com.focusgate.app.util.RestartContinuationTask
import com.focusgate.app.util.SystemPackages
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import kotlin.math.ceil

private const val PASSIVE_WEB_SYNC_INTERVAL_MS = 60_000L

private enum class AppTab { RESTRICT, EXEMPT }
private enum class HomeBottomTab { TODAY, PLAN, FOCUS, GUARD, MORE }

private fun matchesAppCategory(packageName: String, label: String, category: String): Boolean {
    if (category == "all") return true
    val key = "${packageName.lowercase()} ${label.lowercase()}"
    return when (category) {
        "social" -> listOf("facebook", "instagram", "twitter", "threads", "tiktok", "musically", "reddit", "snapchat", "zalo", "messenger", "discord", "telegram").any { key.contains(it) }
        "video" -> listOf("youtube", "netflix", "twitch", "bilibili", "vimeo", "primevideo", "disney", "spotify", "vieon", "fptplay").any { key.contains(it) }
        "game" -> listOf("game", "garena", "pubg", "roblox", "minecraft", "mihoyo", "genshin", "supercell", "riot", "mobile.legends", "arena").any { key.contains(it) }
        else -> true
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalFoundationApi::class)
@Composable
fun HomeScreen(
    onOpenSetup: () -> Unit,
    openAddTaskOnLaunch: Boolean = false,
    startQuickFocusOnLaunch: Boolean = false,
    openScratchpadOnLaunch: Boolean = false,
    openDiscoverOnLaunch: String? = null,
    themePreset: String = "auto",
    onThemePresetChange: (String) -> Unit = {},
) {
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val lifecycleOwner = LocalLifecycleOwner.current
    val database = remember { FocusGateDatabase.get(context) }
    val managedController = remember { ManagedDeviceController(context) }
    val coordinator = remember { FocusGateApp.coordinator(context) }

    var apps by remember { mutableStateOf<List<InstalledApp>>(emptyList()) }
    var autoNightOled by remember { mutableStateOf(AgentPreferences.isAutoNightOledEnabled(context)) }
    LaunchedEffect(startQuickFocusOnLaunch) {
        if (startQuickFocusOnLaunch) {
            if (!AgentPreferences.isActiveFocusRunning(context)) {
                val endsAt = System.currentTimeMillis() + 25 * 60_000L
                AgentPreferences.setActiveFocusRunning(context, true)
                AgentPreferences.setActiveFocusEndsAt(context, endsAt)
                AgentPreferences.setActiveFocusTitle(context, if (AgentPreferences.getLanguage(context) == "vi") "Tập trung nhanh (25p)" else "Quick Focus (25m)")
                Notifications.showLiveFocusNotification(
                    context = context,
                    taskTitle = AgentPreferences.getActiveFocusTitle(context) ?: "Focus (25m)",
                    endsAtEpochMs = endsAt,
                    isPaused = false,
                )
                FocusGateWidgetProvider.updateAll(context)
                withContext(Dispatchers.IO) {
                    runCatching { PlanSyncManager.startRemoteFocusSession(context, 25) }
                }
            }
        }
    }
    var ruleLabels by remember { mutableStateOf<Map<String, String>>(emptyMap()) }
    // Separate persisted/applied policy from unsaved UI edits so protection
    // status never claims Protected for changes that have not been saved.
    var savedBlocked by remember { mutableStateOf<Set<String>>(emptySet()) }
    var savedExempt by remember { mutableStateOf<Set<String>>(emptySet()) }
    var pendingBlocked by remember { mutableStateOf<Set<String>>(emptySet()) }
    var pendingExempt by remember { mutableStateOf<Set<String>>(emptySet()) }
    var search by remember { mutableStateOf("") }
    var tab by remember { mutableStateOf(AppTab.RESTRICT) }
    var appCategory by remember { mutableStateOf("all") }
    var showSanctuaryFullscreen by remember { mutableStateOf(false) }
    var showTopMenu by remember { mutableStateOf(false) }
    var showQuickStatsSheet by remember { mutableStateOf(false) }
    var showSoundscapeSheet by remember { mutableStateOf(false) }
    var showScratchpadSheet by remember { mutableStateOf(openScratchpadOnLaunch) }
    LaunchedEffect(openScratchpadOnLaunch) {
        if (openScratchpadOnLaunch) {
            showScratchpadSheet = true
        }
    }
    var showChillSheet by remember { mutableStateOf(false) }
    var showMoodRecoverySheet by remember { mutableStateOf(false) }
    var showLuckyDiceSheet by remember { mutableStateOf(false) }
    var showRewardShopSheet by remember { mutableStateOf(false) }
    var coinsRefreshTick by remember { mutableIntStateOf(0) }
    var showThemePickerSheet by remember { mutableStateOf(false) }
    var showLockScreenThemeSheet by remember { mutableStateOf(false) }
    var showExploreHubSheet by remember { mutableStateOf(false) }
    var showQuickOrbMenu by remember { mutableStateOf(false) }
    var activeHubRoute by remember { mutableStateOf<HubDestination?>(null) }
    val hubNavigator = rememberAppNavigator(AppRoute.TODAY)
    val hubHost = remember { FgHostState() }
    var showAiSheet by remember { mutableStateOf(false) }
    var aiSheetAutoVoice by remember { mutableStateOf(false) }
    var gateBotCheerText by remember { mutableStateOf<String?>(null) }
    var aiOrbOffsetX by remember { mutableFloatStateOf(0f) }
    var aiOrbOffsetY by remember { mutableFloatStateOf(0f) }
    var dailyFocusGoalMin by remember { mutableIntStateOf(90) }
    var activeSoundMode by remember { mutableStateOf(FocusSoundscapePlayer.getMode()) }
    var lastSyncedAtMs by remember { mutableLongStateOf(System.currentTimeMillis()) }

    var usageGranted by remember { mutableStateOf(PermissionChecks.hasUsageAccess(context)) }
    var overlayGranted by remember { mutableStateOf(PermissionChecks.hasOverlayAccess(context)) }
    var availableUpdate by remember { mutableStateOf<AppUpdateInfo?>(null) }
    var updatingApp by remember { mutableStateOf(false) }
    var strictFrictionMode by remember {
        mutableStateOf(AgentPreferences.isStrictFrictionMode(context))
    }
    var showCompletedTodayTasks by remember { mutableStateOf(false) }

    val rankState = rememberRankSummaryState(context)

    LaunchedEffect(Unit) {
        VictoryNoteReminderWorker.scheduleDaily(context)
    }

    LaunchedEffect(Unit) {
        availableUpdate = AppUpdater.checkForUpdate()
        if (AgentPreferences.getAccessToken(context) != null) {
            withContext(Dispatchers.IO) {
                PlanSyncManager.syncRemoteFocusSession(context)
            }
        }
    }
    var notificationsGranted by remember {
        mutableStateOf(PermissionChecks.hasNotificationPermission(context))
    }
    var monitorEnabled by remember { mutableStateOf(AgentPreferences.isMonitorEnabled(context)) }
    var managedEnabled by remember {
        mutableStateOf(AgentPreferences.isManagedEnforcementEnabled(context))
    }
    var deviceOwner by remember { mutableStateOf(managedController.isDeviceOwner()) }
    var managedAudit by remember {
        mutableStateOf(ManagedPolicyAudit(deviceOwnerValid = managedController.isDeviceOwner()))
    }
    var deviceEssential by remember { mutableStateOf(SystemPackages.deviceEssential(context)) }
    var serviceRunning by remember { mutableStateOf(AppUsageMonitorService.isRunning) }
    var monitorAppliedBlocked by remember {
        mutableStateOf(AppUsageMonitorService.appliedBlockedPackages)
    }
    var monitorAppliedExempt by remember {
        mutableStateOf(AppUsageMonitorService.appliedExemptPackages)
    }
    var emergencyRemaining by remember { mutableLongStateOf(EmergencyAccess.remainingMillis(context)) }

    var banner by remember { mutableStateOf<String?>(null) }
    var showEmergencyDialog by remember { mutableStateOf(false) }
    var activeOperations by remember { mutableIntStateOf(0) }
    var operationSequence by remember { mutableIntStateOf(0) }
    val isOperationInProgress = activeOperations > 0

    var signedInEmail by remember { mutableStateOf(AgentPreferences.getUserEmail(context)) }
    var requestedWebUrl by remember { mutableStateOf<String?>(null) }
    var requestedWebUrlVersion by remember { mutableIntStateOf(0) }
    var emailInput by remember { mutableStateOf(AgentPreferences.getUserEmail(context) ?: "") }
    var language by remember { mutableStateOf(AgentPreferences.getLanguage(context)) }
    val isVi = language == "vi"
    fun tr(en: String, vi: String): String = if (isVi) vi else en
    var healthStepsInput by remember { mutableStateOf("8000") }
    var healthCaloriesInput by remember { mutableStateOf("300") }
    var healthSleepInput by remember { mutableStateOf("7.5") }
    var healthWeightInput by remember { mutableStateOf("") }
    var healthSyncBusy by remember { mutableStateOf(false) }
    var healthSyncMessage by remember { mutableStateOf<String?>(null) }
    var bottomTab by remember { mutableStateOf(HomeBottomTab.TODAY) }
    var showAddTaskDialog by remember { mutableStateOf(openAddTaskOnLaunch && signedInEmail != null) }
    LaunchedEffect(openAddTaskOnLaunch, signedInEmail) {
        if (openAddTaskOnLaunch && signedInEmail != null) {
            showAddTaskDialog = true
        }
    }
    var newTaskTitle by remember { mutableStateOf("") }
    var newTaskKind by remember { mutableStateOf("must_do") }
    var newTaskFocusMinutes by remember { mutableIntStateOf(0) }
    var newTaskAddToToday by remember { mutableStateOf(true) }
    var newTaskDayOffset by remember { mutableIntStateOf(0) }
    var addTaskBusy by remember { mutableStateOf(false) }
    var passwordInput by remember { mutableStateOf("") }
    var planSnapshot by remember { mutableStateOf<RemotePlanSnapshot?>(null) }
    var planUnlocked by remember { mutableStateOf(AgentPreferences.isPlanUnlocked(context)) }
    var planSyncBusy by remember { mutableStateOf(false) }
    var completingTaskId by remember { mutableStateOf<String?>(null) }
    var syncError by remember { mutableStateOf<String?>(null) }
    var bedtimeEnabled by remember { mutableStateOf(AgentPreferences.isBedtimeEnabled(context)) }
    var strictNoEmergency by remember { mutableStateOf(AgentPreferences.isStrictNoEmergency(context)) }
    var settingsGuardEnabled by remember { mutableStateOf(AgentPreferences.isSettingsGuardEnabled(context)) }
    var soundscapePlaying by remember { mutableStateOf(FocusSoundscapePlayer.isPlaying()) }
    var earnedMinutesBalance by remember { mutableStateOf(AgentPreferences.getEarnedMinutesBalance(context)) }
    var userPullRefreshing by remember { mutableStateOf(false) }
    var backgroundSyncInFlight by remember { mutableStateOf(false) }
    var focusSyncVersion by remember { mutableIntStateOf(0) }
    var guardExitState by remember { mutableStateOf<GuardExitState?>(null) }
    var guardOverviewSummary by remember { mutableStateOf(AgentPreferences.getGuardOverviewSummary(context)) }
    var strongGateEnabled by remember { mutableStateOf(AgentPreferences.isStrongGateEnabled(context)) }
    var guardNotifyPartner by remember { mutableStateOf(AgentPreferences.isGuardNotifyPartner(context)) }
    var entertainmentBudgetMinutes by remember { mutableIntStateOf(AgentPreferences.getEntertainmentBudgetMinutes(context)) }
    var entertainmentRemainingMinutes by remember { mutableIntStateOf(EntertainmentBudgetTracker.remainingMinutes(context)) }
    var entertainmentSpentMinutes by remember { mutableIntStateOf(EntertainmentBudgetTracker.spentMinutesToday(context)) }

    fun syncPlanFromWeb(silent: Boolean = false, fromPullToRefresh: Boolean = false) {
        if (AgentPreferences.getAccessToken(context) == null) return
        if (silent && (backgroundSyncInFlight || planSyncBusy || userPullRefreshing)) return
        if (!silent && planSyncBusy) return
        backgroundSyncInFlight = true
        if (fromPullToRefresh) userPullRefreshing = true
        else if (!silent) planSyncBusy = true
        if (!silent) syncError = null
        scope.launch {
            try {
                val snapshot = withContext(Dispatchers.IO) {
                    PlanSyncManager.syncRemoteFocusSession(context)
                    PlanSyncManager.pollAndExecuteRemoteCommands(context) {
                        showSanctuaryFullscreen = true
                    }
                    PlanSyncManager.syncNow(context)
                }
                planSnapshot = snapshot
                planUnlocked = snapshot.unlocked
                signedInEmail = AgentPreferences.getUserEmail(context)
                earnedMinutesBalance = AgentPreferences.getEarnedMinutesBalance(context)
                guardOverviewSummary = AgentPreferences.getGuardOverviewSummary(context)
                entertainmentBudgetMinutes = AgentPreferences.getEntertainmentBudgetMinutes(context)
                entertainmentRemainingMinutes = EntertainmentBudgetTracker.remainingMinutes(context)
                entertainmentSpentMinutes = EntertainmentBudgetTracker.spentMinutesToday(context)
                lastSyncedAtMs = System.currentTimeMillis()
                focusSyncVersion += 1
                coinsRefreshTick += 1
                val topMustDos = snapshot.plan?.tasks
                    ?.filter { it.kind == "must_do" && it.status != "completed" }
                    ?.take(3)
                    ?.joinToString("\n") { "• ${it.title}" }
                    .orEmpty()
                AgentPreferences.setWidgetTasksPreview(context, topMustDos)
                val now = System.currentTimeMillis()
                if (now - AgentPreferences.getDiscoverSummaryLastAt(context) > 6 * 60 * 60 * 1000L) {
                    runCatching {
                        withContext(Dispatchers.IO) {
                            DiscoverClient.fetchDiscoverSummary(context)
                        }?.let { summary ->
                            val text = if (isVi) {
                                "Hũ: ${summary.victoryNotes} · Thư: ${summary.timeCapsules} · Replay: ${if (summary.replayHasActivity) "có" else "chưa"}"
                            } else {
                                "Jar: ${summary.victoryNotes} · Capsules: ${summary.timeCapsules} · Replay: ${if (summary.replayHasActivity) "active" else "none"}"
                            }
                            AgentPreferences.setDiscoverSummaryText(context, text)
                            AgentPreferences.setDiscoverSummaryLastAt(context, now)
                        }
                    }
                }
                FocusGateWidgetProvider.updateAll(context)
                if (!silent) {
                    launch { rankState.refresh() }
                }
            } catch (e: Exception) {
                if (!silent) syncError = e.message ?: "Could not sync plan."
            } finally {
                backgroundSyncInFlight = false
                if (fromPullToRefresh) userPullRefreshing = false
                if (!silent && !fromPullToRefresh) planSyncBusy = false
            }
        }
    }

    fun signInToWeb() {
        val email = emailInput.trim()
        if (email.isBlank() || passwordInput.isBlank()) {
            syncError = "Enter your email and password."
            return
        }
        planSyncBusy = true
        syncError = null
        scope.launch {
            try {
                val snapshot = withContext(Dispatchers.IO) {
                    PlanSyncManager.signInAndSync(context, email, passwordInput)
                }
                passwordInput = ""
                signedInEmail = AgentPreferences.getUserEmail(context)
                planSnapshot = snapshot
                planUnlocked = snapshot.unlocked
                coinsRefreshTick += 1
                banner = "Synced with FocusGate web."
                launch { rankState.refresh() }
            } catch (e: Exception) {
                syncError = e.message ?: "Sign in failed."
            } finally {
                planSyncBusy = false
            }
        }
    }

    fun completeTaskFromPhone(planTaskId: String) {
        if (completingTaskId != null) return
        completingTaskId = planTaskId
        syncError = null
        scope.launch {
            try {
                val snapshot = withContext(Dispatchers.IO) {
                    PlanSyncManager.completeTaskAndSync(context, planTaskId)
                }
                planSnapshot = snapshot
                planUnlocked = snapshot.unlocked
                earnedMinutesBalance = AgentPreferences.getEarnedMinutesBalance(context)
                coinsRefreshTick += 1
                AgentPreferences.recordStreakShieldActivity(context)
                val coinTag = if (snapshot.coinsEarned > 0) " · +${snapshot.coinsEarned} 🪙" else ""
                gateBotCheerText = if (snapshot.unlocked) {
                    tr("Gate unlocked!$coinTag 🎉", "Cổng đã mở!$coinTag 🎉")
                } else {
                    tr("Awesome! +5m earned$coinTag 🎉", "Tuyệt vời! +5p thưởng$coinTag 🎉")
                }
                scope.launch {
                    delay(3000L)
                    gateBotCheerText = null
                }
                if (snapshot.unlocked) {
                    banner = "All planned tasks completed — restricted apps are now unlocked!"
                }
            } catch (e: Exception) {
                syncError = e.message ?: "Could not complete task."
            } finally {
                completingTaskId = null
            }
        }
    }

    fun signOutFromWeb() {
        AgentPreferences.clearAuthSession(context)
        rankState.clear()
        signedInEmail = null
        planSnapshot = null
        planUnlocked = false
        syncError = null
    }

    fun applyOutcome(outcome: PolicyOperationOutcome, seq: Int? = null) {
        val state = outcome.state
        val hadUnsaved = pendingBlocked != savedBlocked || pendingExempt != savedExempt
        savedBlocked = state.savedBlocked
        savedExempt = state.savedExempt
        if (!hadUnsaved && outcome.savedSuccessfully) {
            pendingBlocked = state.savedBlocked
            pendingExempt = state.savedExempt
        }
        monitorEnabled = state.monitorEnabled
        managedEnabled = state.managedEnabled
        deviceOwner = state.deviceOwner
        managedAudit = outcome.audit
        deviceEssential = state.deviceEssential
        serviceRunning = AppUsageMonitorService.isRunning
        monitorAppliedBlocked = AppUsageMonitorService.appliedBlockedPackages
        monitorAppliedExempt = AppUsageMonitorService.appliedExemptPackages
        emergencyRemaining = EmergencyAccess.remainingMillis(context)
        if (seq == null || seq == operationSequence) {
            outcome.bannerMessage?.let { banner = it }
        }
    }

    fun runPolicyOperation(
        clearPendingIfSaved: Boolean = false,
        block: suspend () -> PolicyOperationOutcome,
    ) {
        val seq = ++operationSequence
        activeOperations++
        scope.launch {
            try {
                val outcome = withContext(Dispatchers.IO) { block() }
                if (clearPendingIfSaved && outcome.savedSuccessfully) {
                    pendingBlocked = outcome.state.savedBlocked
                    pendingExempt = outcome.state.savedExempt
                }
                applyOutcome(outcome, seq)
            } finally {
                activeOperations = (activeOperations - 1).coerceAtLeast(0)
            }
        }
    }

    fun refreshRuntime() {
        usageGranted = PermissionChecks.hasUsageAccess(context)
        overlayGranted = PermissionChecks.hasOverlayAccess(context)
        notificationsGranted = PermissionChecks.hasNotificationPermission(context)
        val prevEssential = deviceEssential
        scope.launch {
            val outcome = withContext(Dispatchers.IO) { coordinator.auditCurrentPolicy() }
            applyOutcome(outcome)
            if (outcome.state.deviceEssential != prevEssential) {
                apps = withContext(Dispatchers.IO) { loadLauncherApps(context) }
            }
        }
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) {
                refreshRuntime()
                syncPlanFromWeb(silent = true)
                if (AgentPreferences.getAccessToken(context) != null) {
                    scope.launch { rankState.refresh() }
                }
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    LaunchedEffect(signedInEmail) {
        if (signedInEmail != null) {
            rankState.refresh()
            while (true) {
                syncPlanFromWeb(silent = true)
                delay(PASSIVE_WEB_SYNC_INTERVAL_MS)
            }
        } else {
            rankState.clear()
        }
    }

    LaunchedEffect(Unit) {
        apps = withContext(Dispatchers.IO) { loadLauncherApps(context) }
        val rows = withContext(Dispatchers.IO) {
            database.blockedAppDao().observeAll().first()
        }
        ruleLabels = rows.associate { it.packageName to it.label }
        val loadedBlocked = rows.filter { it.enabled && !it.isExempt }.map { it.packageName }.toSet()
        val loadedExempt = rows.filter { it.enabled && it.isExempt }.map { it.packageName }.toSet()
        savedBlocked = loadedBlocked
        savedExempt = loadedExempt
        pendingBlocked = loadedBlocked
        pendingExempt = loadedExempt
        refreshRuntime()
    }

    LaunchedEffect(Unit) {
        var wasEmergency = EmergencyAccess.remainingMillis(context) > 0L
        while (true) {
            val nextRemaining = EmergencyAccess.remainingMillis(context)
            emergencyRemaining = nextRemaining
            guardOverviewSummary = AgentPreferences.getGuardOverviewSummary(context)
            entertainmentBudgetMinutes = AgentPreferences.getEntertainmentBudgetMinutes(context)
            entertainmentRemainingMinutes = EntertainmentBudgetTracker.remainingMinutes(context)
            entertainmentSpentMinutes = EntertainmentBudgetTracker.spentMinutesToday(context)
            serviceRunning = AppUsageMonitorService.isRunning
            monitorAppliedBlocked = AppUsageMonitorService.appliedBlockedPackages
            monitorAppliedExempt = AppUsageMonitorService.appliedExemptPackages
            val nowEmergency = nextRemaining > 0L
            if (wasEmergency && !nowEmergency) {
                refreshRuntime()
            }
            wasEmergency = nowEmergency
            delay(1_000)
        }
    }

    val hasUnsavedChanges = pendingBlocked != savedBlocked || pendingExempt != savedExempt
    val managedActive = managedEnabled && deviceOwner
    val managedDeviceOwnerLost = BuildConfig.MANAGED_MODE &&
        (managedEnabled || managedAudit.trackedPackages.isNotEmpty()) &&
        !deviceOwner
    val savedEffectiveBlocked = PolicyEvaluator.effectiveBlocked(
        blockedPackages = savedBlocked,
        exemptPackages = savedExempt,
        ownPackage = context.packageName,
        deviceEssential = deviceEssential,
    )
    val emergencyActive = emergencyRemaining > 0L
    val managedUnsuspended = if (managedActive && monitorEnabled && !emergencyActive) {
        managedAudit.requiredNotSuspended.size
    } else {
        0
    }
    val managedExtraSuspended = when {
        !BuildConfig.MANAGED_MODE -> 0
        !monitorEnabled || emergencyActive -> managedAudit.verifiedSuspended.size
        managedActive -> managedAudit.extraSuspended.size
        else -> managedAudit.verifiedSuspended.size
    }
    val managedUnknown = if (BuildConfig.MANAGED_MODE &&
        (managedEnabled || managedAudit.trackedPackages.isNotEmpty() || managedAudit.unknownPackages.isNotEmpty())
    ) {
        managedAudit.unknownPackages.size
    } else {
        0
    }
    val monitorPolicySynced = !serviceRunning || (
        PolicyEvaluator.effectiveBlocked(
            blockedPackages = monitorAppliedBlocked,
            exemptPackages = monitorAppliedExempt,
            ownPackage = context.packageName,
            deviceEssential = deviceEssential,
        ) == savedEffectiveBlocked
        )
    val protection = ProtectionEvaluator.evaluate(
        monitorEnabled = monitorEnabled,
        restrictedAppCount = savedEffectiveBlocked.size,
        usageAccess = usageGranted,
        overlayAccess = overlayGranted,
        serviceRunning = serviceRunning,
        managedEnforced = managedActive && !emergencyActive,
        emergencyActive = emergencyActive,
        managedUnsuspendedCount = managedUnsuspended,
        managedExtraSuspendedCount = managedExtraSuspended,
        managedUnknownCount = managedUnknown,
        managedDeviceOwnerLost = managedDeviceOwnerLost,
        hasUnsavedChanges = hasUnsavedChanges,
        monitorPolicySynced = monitorPolicySynced,
    )

    fun savePolicy() {
        val nextBlocked = pendingBlocked
        val nextExempt = pendingExempt
        runPolicyOperation(clearPendingIfSaved = true) {
            coordinator.savePolicy(nextBlocked, nextExempt)
        }
    }

    fun applyManagedPolicy() {
        runPolicyOperation { coordinator.applyManagedPolicy() }
    }

    fun clearManagedSuspensions() {
        runPolicyOperation { coordinator.restoreSuspendedApps() }
    }

    fun setMonitoring(enabled: Boolean) {
        if (enabled && AgentPreferences.getGuardLastDisableReason(context) != null) {
            GuardReminderWorker.cancel(context)
            Notifications.cancelGuardNotifications(context)
            AgentPreferences.setGuardPendingMustDo(context, 0)
            AgentPreferences.setGuardPendingRemainingFocus(context, 0)
            AgentPreferences.setGuardLastDisableReason(context, null)
            scope.launch {
                runCatching {
                    GuardEventReporter.recordEvent(
                        context = context,
                        eventType = "monitoring_rearmed",
                        reasonCode = "manual",
                        pendingMustDo = 0,
                        remainingFocusMinutes = 0,
                    )
                }
            }
        }
        runPolicyOperation { coordinator.setMonitoring(enabled) }
    }

    fun requestDisableMonitoring() {
        val state = GuardExitEvaluator.evaluate(
            monitorEnabled = monitorEnabled,
            emergencyActive = emergencyActive,
            plan = planSnapshot?.plan,
        )
        if (state.guarded) {
            guardExitState = state
        } else {
            AgentPreferences.setGuardPendingMustDo(context, 0)
            AgentPreferences.setGuardPendingRemainingFocus(context, 0)
            setMonitoring(false)
        }
    }

    fun disableMonitoringViaGuard(state: GuardExitState, reason: String, boundedBreak: Boolean) {
        val storedReason = if (boundedBreak) "bounded_break" else reason
        AgentPreferences.setGuardPendingMustDo(context, state.pendingMustDoCount)
        AgentPreferences.setGuardPendingRemainingFocus(context, state.remainingFocusMinutes)
        AgentPreferences.setGuardLastDisableReason(context, storedReason)
        guardExitState = null
        runPolicyOperation { coordinator.setMonitoring(false) }
        if (boundedBreak) {
            GuardReminderWorker.scheduleAutoReArm(context, 15L)
        } else {
            GuardReminderWorker.scheduleReminder(context, 10L)
        }
        scope.launch {
            runCatching {
                GuardEventReporter.recordEvent(
                    context = context,
                    eventType = if (boundedBreak) "bounded_break_started" else "monitoring_disabled",
                    reasonCode = storedReason,
                    pendingMustDo = state.pendingMustDoCount,
                    remainingFocusMinutes = state.remainingFocusMinutes,
                )
            }
            if (!boundedBreak) {
                withContext(Dispatchers.IO) { GuardEventReporter.refreshOverview(context) }
                guardOverviewSummary = AgentPreferences.getGuardOverviewSummary(context)
            }
        }
    }

    fun startGuardFocus(minutes: Int, title: String?, taskId: String?) {
        if (AgentPreferences.isActiveFocusRunning(context)) {
            banner = tr("A focus session is already running.", "Đang có phiên tập trung chạy.")
            return
        }
        val endsAt = System.currentTimeMillis() + minutes * 60_000L
        val focusTitle = title?.takeIf { it.isNotBlank() }
            ?: tr("Quick Focus (${minutes}m)", "Tập trung nhanh (${minutes}p)")
        AgentPreferences.setActiveFocusRunning(context, true)
        AgentPreferences.setActiveFocusEndsAt(context, endsAt)
        AgentPreferences.setActiveFocusTitle(context, focusTitle)
        Notifications.showLiveFocusNotification(
            context = context,
            taskTitle = focusTitle,
            endsAtEpochMs = endsAt,
            isPaused = false,
        )
        FocusGateWidgetProvider.updateAll(context)
        guardExitState = null
        scope.launch {
            withContext(Dispatchers.IO) {
                runCatching {
                    PlanSyncManager.startRemoteFocusSession(
                        context = context,
                        plannedMinutes = minutes,
                        sessionType = if (minutes == 2) "quick_focus_2m" else "standard_focus",
                        taskId = taskId,
                    )
                }
            }
            focusSyncVersion += 1
            coinsRefreshTick += 1
        }
    }

    fun setManaged(enabled: Boolean) {
        runPolicyOperation { coordinator.setManagedMode(enabled) }
    }

    fun startEmergency() {
        runPolicyOperation { coordinator.startEmergency(EmergencyAccess.DEFAULT_MINUTES) }
    }

    fun endEmergency() {
        runPolicyOperation { coordinator.endEmergency() }
    }

    if (showEmergencyDialog) {
        AlertDialog(
            onDismissRequest = { showEmergencyDialog = false },
            title = { Text(tr("Use emergency access?", "Dùng quyền truy cập khẩn cấp?")) },
            text = {
                Text(
                    tr(
                        "This pauses all FocusGate restrictions for 10 minutes. The status " +
                            "screen will show that protection is paused, and it resumes automatically.",
                        "Thao tác này tạm dừng toàn bộ giới hạn FocusGate trong 10 phút. Màn hình " +
                            "trạng thái sẽ hiển thị đang tạm dừng và tự kích hoạt lại sau đó.",
                    ),
                )
            },
            confirmButton = {
                TextButton(
                    onClick = {
                        showEmergencyDialog = false
                        startEmergency()
                    },
                ) { Text(tr("Start 10-minute access", "Bắt đầu 10 phút khẩn cấp")) }
            },
            dismissButton = {
                TextButton(onClick = { showEmergencyDialog = false }) {
                    Text(tr("Cancel", "Hủy"))
                }
            },
        )
    }

    guardExitState?.let { state ->
        GuardOffSheet(
            isVi = isVi,
            state = state,
            strongGateEnabled = strongGateEnabled,
            notifyPartner = guardNotifyPartner,
            emergencyAvailable = AgentPreferences.canUseEmergencyToday(context),
            onKeep = { guardExitState = null },
            onStartQuickFocus = { minutes ->
                val current = guardExitState ?: state
                startGuardFocus(minutes, current.nextTaskTitle, current.nextTaskId)
            },
            onEmergency = {
                guardExitState = null
                showEmergencyDialog = true
            },
            onBoundedBreak = { disableMonitoringViaGuard(state, "bounded_break", boundedBreak = true) },
            onDisable = { reason -> disableMonitoringViaGuard(state, reason, boundedBreak = false) },
            onToggleNotifyPartner = { checked ->
                guardNotifyPartner = checked
                AgentPreferences.setGuardNotifyPartner(context, checked)
            },
        )
    }

    if (showAddTaskDialog) {
        ModalBottomSheet(
            onDismissRequest = { if (!addTaskBusy) showAddTaskDialog = false },
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp)
                    .padding(bottom = 28.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Text(
                    tr("Add new task", "Thêm nhiệm vụ mới"),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.SemiBold,
                    modifier = Modifier.semantics { heading() },
                )
                OutlinedTextField(
                    value = newTaskTitle,
                    onValueChange = { newTaskTitle = it },
                    label = { Text(tr("Task title", "Tên nhiệm vụ")) },
                    singleLine = true,
                    modifier = Modifier.fillMaxWidth(),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        "must_do" to tr("Must do", "Bắt buộc"),
                        "should_do" to tr("Should do", "Nên làm"),
                        "bonus" to tr("Bonus", "Thưởng"),
                    ).forEach { (kindKey, label) ->
                        FilterChip(
                            selected = newTaskKind == kindKey,
                            onClick = { newTaskKind = kindKey },
                            label = { Text(label) },
                        )
                    }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(0, 15, 25, 45).forEach { mins ->
                        FilterChip(
                            selected = newTaskFocusMinutes == mins,
                            onClick = { newTaskFocusMinutes = mins },
                            label = {
                                Text(
                                    if (mins == 0) tr("0m", "0p") else "${mins}m",
                                )
                            },
                        )
                    }
                }
                // FocusGate 31.0: Todoist-style Quick Future Date Selector
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    listOf(
                        0 to tr("Today", "Hôm nay"),
                        1 to tr("Tomorrow", "Ngày mai"),
                        2 to tr("+2d", "Ngày kia"),
                        7 to tr("Next wk", "Tuần sau"),
                    ).forEach { (offset, label) ->
                        FilterChip(
                            selected = newTaskDayOffset == offset,
                            onClick = {
                                newTaskDayOffset = offset
                                newTaskAddToToday = (offset == 0)
                            },
                            label = { Text(label, maxLines = 1, softWrap = false) },
                        )
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        tr("Add to today's plan", "Thêm vào kế hoạch hôm nay"),
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.weight(1f),
                    )
                    Switch(
                        checked = newTaskAddToToday,
                        onCheckedChange = {
                            newTaskAddToToday = it
                            if (it) newTaskDayOffset = 0
                        },
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    OutlinedButton(
                        enabled = !addTaskBusy,
                        onClick = { showAddTaskDialog = false },
                        modifier = Modifier.weight(1f),
                    ) {
                        Text(tr("Cancel", "Hủy"))
                    }
                    Button(
                        enabled = !addTaskBusy && newTaskTitle.trim().isNotEmpty(),
                        modifier = Modifier.weight(1f),
                        onClick = {
                            val title = newTaskTitle.trim()
                            if (title.isEmpty()) return@Button
                            addTaskBusy = true
                            syncError = null
                            val scheduledDateIso = run {
                                val cal = java.util.Calendar.getInstance()
                                cal.add(java.util.Calendar.DAY_OF_YEAR, newTaskDayOffset)
                                java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.US).format(cal.time)
                            }
                            scope.launch {
                                try {
                                    val snap = withContext(Dispatchers.IO) {
                                        PlanSyncManager.createTaskAndSync(
                                            context = context,
                                            title = title,
                                            kind = newTaskKind,
                                            requiredFocusMinutes = newTaskFocusMinutes,
                                            addToTodayPlan = newTaskAddToToday,
                                            dueDate = scheduledDateIso,
                                        )
                                    }
                                    planSnapshot = snap
                                    planUnlocked = snap.unlocked
                                    language = AgentPreferences.getLanguage(context)
                                    val isFutureTask = newTaskDayOffset > 0
                                    newTaskTitle = ""
                                    newTaskDayOffset = 0
                                    newTaskAddToToday = true
                                    showAddTaskDialog = false
                                    banner = if (isFutureTask) {
                                        tr(
                                            "Scheduled for $scheduledDateIso & synced to Web.",
                                            "Đã lên lịch cho ngày $scheduledDateIso & đồng bộ lên Web.",
                                        )
                                    } else {
                                        tr(
                                            "Task saved and synced to FocusGate Web.",
                                            "Đã thêm nhiệm vụ và đồng bộ lên FocusGate Web.",
                                        )
                                    }
                                } catch (t: Throwable) {
                                    syncError = t.message ?: tr("Could not add task", "Không thể thêm nhiệm vụ")
                                    showAddTaskDialog = false
                                } finally {
                                    addTaskBusy = false
                                }
                            }
                        },
                    ) {
                        Text(if (addTaskBusy) tr("Saving...", "Đang lưu...") else tr("Save", "Lưu"))
                    }
                }
            }
        }
    }

    LaunchedEffect(hubHost.sheet) {
        when (hubHost.sheet) {
            FgSheet.AI -> showAiSheet = true
            FgSheet.SCRATCHPAD -> showScratchpadSheet = true
            FgSheet.MOOD -> showMoodRecoverySheet = true
            FgSheet.SOUNDSCAPE -> showSoundscapeSheet = true
            FgSheet.REWARD_SHOP -> showRewardShopSheet = true
            FgSheet.DICE -> showLuckyDiceSheet = true
            FgSheet.THEME -> showThemePickerSheet = true
            null -> {}
        }
        if (hubHost.sheet != null) {
            hubHost.sheet = null
        }
    }

    LaunchedEffect(hubNavigator.current) {
        when (hubNavigator.current) {
            AppRoute.RANK -> activeHubRoute = HubDestination.RANK
            AppRoute.WALLET -> activeHubRoute = HubDestination.WALLET
            AppRoute.STATISTICS -> activeHubRoute = HubDestination.STATISTICS
            AppRoute.DEVICES -> activeHubRoute = HubDestination.DEVICES
            AppRoute.DISCOVER_REPLAY -> activeHubRoute = HubDestination.DISCOVER_REPLAY
            AppRoute.DISCOVER_LETTERS -> activeHubRoute = HubDestination.DISCOVER_LETTERS
            AppRoute.DISCOVER_JAR -> activeHubRoute = HubDestination.DISCOVER_JAR
            AppRoute.CHILL -> {
                showChillSheet = true
                hubNavigator.replace(AppRoute.TODAY)
            }
            AppRoute.THEMES -> {
                showThemePickerSheet = true
                hubNavigator.replace(AppRoute.TODAY)
            }
            AppRoute.WEB_FALLBACK -> activeHubRoute = HubDestination.WEB_HOME
            AppRoute.PLAN -> {
                activeHubRoute = null
                bottomTab = HomeBottomTab.PLAN
            }
            AppRoute.FOCUS -> {
                activeHubRoute = null
                bottomTab = HomeBottomTab.FOCUS
            }
            AppRoute.GUARD -> {
                activeHubRoute = null
                bottomTab = HomeBottomTab.GUARD
            }
            AppRoute.EXPLORE -> {
                showExploreHubSheet = true
                hubNavigator.replace(AppRoute.TODAY)
            }
            else -> {}
        }
    }

    BackHandler(enabled = activeHubRoute != null) {
        activeHubRoute = null
    }

    if (showExploreHubSheet) {
        val hubSheetState = androidx.compose.material3.rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            sheetState = hubSheetState,
            onDismissRequest = { showExploreHubSheet = false },
        ) {
            val baseUrl = AgentPreferences.DEFAULT_API_BASE_URL.trimEnd('/')
            FloatingExploreHubSheetContent(
                isVi = isVi,
                coinBalance = AgentPreferences.getSanctuaryCoins(context),
                onSelect = { dest ->
                    showExploreHubSheet = false
                    when (dest) {
                        HubDestination.REWARD_SHOP -> showRewardShopSheet = true
                        HubDestination.LUCKY_DICE -> showLuckyDiceSheet = true
                        HubDestination.CHILL -> showChillSheet = true
                        HubDestination.SOUNDSCAPE -> showSoundscapeSheet = true
                        HubDestination.MOOD_RECOVERY -> showMoodRecoverySheet = true
                        HubDestination.AI_ASSISTANT -> showAiSheet = true
                        HubDestination.SCRATCHPAD -> showScratchpadSheet = true
                        HubDestination.THEME_PICKER -> showThemePickerSheet = true
                        HubDestination.SETTINGS_SETUP -> onOpenSetup()
                        HubDestination.ROOM_3D -> {
                            requestedWebUrl = "$baseUrl/?view=room"
                            requestedWebUrlVersion += 1
                            activeHubRoute = dest
                        }
                        HubDestination.WEB_HOME -> {
                            requestedWebUrl = "$baseUrl/"
                            requestedWebUrlVersion += 1
                            activeHubRoute = dest
                        }
                        HubDestination.WEB_TASKS -> {
                            requestedWebUrl = "$baseUrl/tasks"
                            requestedWebUrlVersion += 1
                            activeHubRoute = dest
                        }
                        HubDestination.WEB_PLANNER -> {
                            requestedWebUrl = "$baseUrl/planner"
                            requestedWebUrlVersion += 1
                            activeHubRoute = dest
                        }
                        HubDestination.WEB_DISCOVER -> {
                            requestedWebUrl = "$baseUrl/discover"
                            requestedWebUrlVersion += 1
                            activeHubRoute = dest
                        }
                        HubDestination.WEB_RELAX -> {
                            requestedWebUrl = "$baseUrl/relax"
                            requestedWebUrlVersion += 1
                            activeHubRoute = dest
                        }
                        else -> activeHubRoute = dest
                    }
                },
            )
        }
    }

    if (showQuickOrbMenu) {
        ModalBottomSheet(onDismissRequest = { showQuickOrbMenu = false }) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 20.dp, vertical = 10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = tr("Quick Actions", "Thao tác nhanh"),
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Button(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        onClick = {
                            showQuickOrbMenu = false
                            showAddTaskDialog = true
                        },
                    ) {
                        Text(tr("+ Add Task", "+ Thêm việc"), maxLines = 1)
                    }
                    OutlinedButton(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        onClick = {
                            showQuickOrbMenu = false
                            activeHubRoute = null
                            bottomTab = HomeBottomTab.FOCUS
                        },
                    ) {
                        Text(tr("▶ Focus 25m", "▶ Tập trung"), maxLines = 1)
                    }
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    OutlinedButton(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        onClick = {
                            showQuickOrbMenu = false
                            showAiSheet = true
                        },
                    ) {
                        Text("🤖 GateBot", maxLines = 1)
                    }
                    OutlinedButton(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        onClick = {
                            showQuickOrbMenu = false
                            showScratchpadSheet = true
                        },
                    ) {
                        Text(tr("📝 Brain Dump", "📝 Sổ nháp"), maxLines = 1)
                    }
                }
                Spacer(Modifier.height(14.dp))
            }
        }
    }

    if (showSanctuaryFullscreen) {
        val endsAt = AgentPreferences.getActiveFocusEndsAt(context)
            .takeIf { it > System.currentTimeMillis() }
            ?: (System.currentTimeMillis() + 25 * 60_000L)
        FocusSanctuaryOverlay(
            taskTitle = AgentPreferences.getActiveFocusTitle(context)
                ?: tr("Deep Focus Sprint", "Phiên tập trung sâu"),
            endsAtEpochMs = endsAt,
            startedAtEpochMs = AgentPreferences.getActiveFocusStartedAt(context),
            isOpenEnded = AgentPreferences.getActiveFocusMode(context) == "open_ended",
            totalDurationMs = AgentPreferences.getActiveFocusPlannedMinutes(context) * 60_000L,
            themePreset = themePreset,
            isVi = isVi,
            onComplete = {
                AgentPreferences.setActiveFocusRunning(context, false)
                AgentPreferences.setActiveFocusEndsAt(context, 0L)
                AgentPreferences.recordStreakShieldActivity(context)
                Notifications.cancelLiveFocusNotification(context)
                showSanctuaryFullscreen = false
                coinsRefreshTick += 1
                scope.launch {
                    withContext(Dispatchers.IO) {
                        val earned = runCatching {
                            PlanSyncManager.updateActiveRemoteFocusSession(context, "complete")
                        }.getOrDefault(0)
                        if (earned <= 0) {
                            runCatching { com.focusgate.app.util.CoinWalletClient.syncWallet(context) }
                        }
                    }
                    coinsRefreshTick += 1
                }
            },
            onDismiss = { showSanctuaryFullscreen = false },
        )
    }

    if (showThemePickerSheet) {
        ModalBottomSheet(onDismissRequest = { showThemePickerSheet = false }) {
            ThemePickerSheetContent(
                currentPreset = themePreset,
                isVi = isVi,
                onSelect = { preset ->
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onThemePresetChange(preset)
                    showThemePickerSheet = false
                },
                onOpenLockScreenThemes = {
                    showThemePickerSheet = false
                    showLockScreenThemeSheet = true
                },
            )
        }
    }

    if (showLockScreenThemeSheet) {
        val todayTasks = planSnapshot?.plan?.tasks.orEmpty()
        val completedCount = todayTasks.count { it.status == "completed" }
        val dashboardData = remember(todayTasks, isVi) {
            val weeklyActivity = List(7) { idx ->
                if (idx == 6) completedCount else (completedCount.coerceAtLeast(1))
            }
            val streakBase = if (completedCount > 0) 5 else 1
            val orderedTasks = todayTasks.sortedBy { if (it.status == "completed") 1 else 0 }
            LockScreenDashboardData(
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
        }
        ModalBottomSheet(onDismissRequest = { showLockScreenThemeSheet = false }) {
            LockScreenThemeSheetContent(
                dashboardData = dashboardData,
                isVi = isVi,
                onApplied = { msg ->
                    android.widget.Toast.makeText(context, msg, android.widget.Toast.LENGTH_SHORT).show()
                    showLockScreenThemeSheet = false
                },
            )
        }
    }

    LaunchedEffect(planSnapshot?.plan?.tasks) {
        if (!AgentPreferences.isAutoLockWallpaperEnabled(context)) return@LaunchedEffect
        val todayTasks = planSnapshot?.plan?.tasks.orEmpty()
        if (todayTasks.isEmpty()) return@LaunchedEffect
        withContext(Dispatchers.IO) {
            val completedCount = todayTasks.count { it.status == "completed" }
            val weeklyActivity = List(7) { idx ->
                if (idx == 6) completedCount else (completedCount.coerceAtLeast(1))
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
            val theme = LockScreenTheme.fromId(AgentPreferences.getLockScreenTheme(context))
            LockScreenWallpaperRenderer.applyWallpaper(context, data, theme, applyHomeToo = false)
        }
    }

    if (showMoodRecoverySheet) {
        val recoveryTasks = remember(planSnapshot) {
            val planTasks = planSnapshot?.plan?.tasks.orEmpty()
                .filter { it.status != "completed" && it.status != "cancelled" }
                .map {
                    RestartContinuationTask(
                        id = it.taskId,
                        title = it.title,
                        status = it.status,
                        inTodayPlan = true,
                    )
                }
            val seen = planTasks.map { it.id }.toSet()
            val openTasks = planSnapshot?.openTasks.orEmpty()
                .filter { it.taskId !in seen && it.status != "completed" && it.status != "cancelled" }
                .map {
                    RestartContinuationTask(
                        id = it.taskId,
                        title = it.title,
                        status = it.status,
                        inTodayPlan = false,
                    )
                }
            planTasks + openTasks
        }
        ModalBottomSheet(onDismissRequest = { showMoodRecoverySheet = false }) {
            MoodRecoverySheetContent(
                isVi = isVi,
                tasks = recoveryTasks,
                onStartFocus = { minutes, _taskId, taskTitle ->
                    showMoodRecoverySheet = false
                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                    val duration = minutes.coerceIn(1, 180)
                    val now = System.currentTimeMillis()
                    val endsAt = now + duration * 60_000L
                    val fallbackTitle = when {
                        duration <= 1 -> tr("1-minute focus", "Tập trung 1 phút")
                        duration <= 2 -> tr("2-minute momentum", "Mốc 2 phút")
                        duration <= 5 -> tr("5-minute momentum", "Khởi động 5 phút")
                        duration <= 10 -> tr("10-minute Mini-Win", "Mini-Win 10 phút")
                        else -> tr("Focus session", "Phiên tập trung")
                    }
                    val focusTitle = taskTitle?.takeIf { it.isNotBlank() } ?: fallbackTitle
                    AgentPreferences.setActiveFocusRunning(context, true)
                    AgentPreferences.setActiveFocusEndsAt(context, endsAt)
                    AgentPreferences.setActiveFocusTitle(context, focusTitle)
                    AgentPreferences.setActiveFocusStartedAt(context, now)
                    AgentPreferences.setActiveFocusPlannedMinutes(context, duration)
                    AgentPreferences.setActiveFocusMode(
                        context,
                        when {
                            duration <= 1 -> "micro_1"
                            duration <= 5 -> "quick_5"
                            duration <= 10 -> "mini_win_10"
                            else -> "pomodoro_25_5"
                        },
                    )
                    Notifications.showLiveFocusNotification(
                        context = context,
                        taskTitle = focusTitle,
                        endsAtEpochMs = endsAt,
                        isPaused = false,
                    )
                    FocusGateWidgetProvider.updateAll(context)
                    showSanctuaryFullscreen = true
                    scope.launch {
                        withContext(Dispatchers.IO) {
                            runCatching { PlanSyncManager.startRemoteFocusSession(context, duration) }
                        }
                        focusSyncVersion += 1
                        coinsRefreshTick += 1
                    }
                },
                onOpenChill = {
                    showMoodRecoverySheet = false
                    showChillSheet = true
                },
                onOpenSoundscape = {
                    showMoodRecoverySheet = false
                    showSoundscapeSheet = true
                },
                onDismiss = { showMoodRecoverySheet = false },
            )
        }
    }

    if (showChillSheet) {
        ModalBottomSheet(onDismissRequest = { showChillSheet = false }) {
            ChillLoungeSheetContent(
                isVi = isVi,
                onDismiss = { showChillSheet = false },
            )
        }
    }

    if (showLuckyDiceSheet) {
        // Always fully expanded: never settle on a half-height detent between rounds.
        val luckySheetState = androidx.compose.material3.rememberModalBottomSheetState(skipPartiallyExpanded = true)
        ModalBottomSheet(
            sheetState = luckySheetState,
            onDismissRequest = {
                showLuckyDiceSheet = false
                coinsRefreshTick += 1
            },
            containerColor = Color(0xFF0C0705),
            contentColor = Color(0xFFF3E1BD),
            dragHandle = { BottomSheetDefaults.DragHandle(color = Color(0xFFB68947)) },
        ) {
            LuckyDiceSheetContent(
                isVi = isVi,
                onCoinsChanged = { coinsRefreshTick += 1 },
                onDismiss = {
                    showLuckyDiceSheet = false
                    coinsRefreshTick += 1
                },
            )
        }
    }

    if (showRewardShopSheet) {
        ModalBottomSheet(
            onDismissRequest = {
                showRewardShopSheet = false
                coinsRefreshTick += 1
            },
            containerColor = Color(0xFF0C0705),
            contentColor = Color(0xFFF3E1BD),
            dragHandle = { BottomSheetDefaults.DragHandle(color = Color(0xFFB68947)) },
        ) {
            RewardShopSheetContent(
                isVi = isVi,
                onCoinsChanged = { coinsRefreshTick += 1 },
                onDismiss = {
                    showRewardShopSheet = false
                    coinsRefreshTick += 1
                },
            )
        }
    }

    if (showScratchpadSheet) {
        ModalBottomSheet(onDismissRequest = { showScratchpadSheet = false }) {
            ScratchpadSheetContent(
                initialText = AgentPreferences.getQuickScratchpad(context),
                isVi = isVi,
                onSave = { AgentPreferences.setQuickScratchpad(context, it) },
                onDismiss = { showScratchpadSheet = false },
                onPromoteToTask = { line ->
                    newTaskTitle = line
                    newTaskKind = "must_do"
                    showAddTaskDialog = true
                },
            )
        }
    }

    if (showSoundscapeSheet) {
        ModalBottomSheet(onDismissRequest = { showSoundscapeSheet = false }) {
            SoundscapeMixerSheetContent(
                isPlaying = soundscapePlaying,
                activeMode = activeSoundMode,
                isVi = isVi,
                onSelectMode = { mode ->
                    activeSoundMode = mode
                    FocusSoundscapePlayer.setMode(mode)
                    if (!soundscapePlaying) {
                        FocusSoundscapePlayer.start(mode)
                        soundscapePlaying = true
                    }
                },
                onTogglePlay = {
                    if (soundscapePlaying) {
                        FocusSoundscapePlayer.stop()
                        soundscapePlaying = false
                    } else {
                        FocusSoundscapePlayer.start(activeSoundMode)
                        soundscapePlaying = true
                    }
                },
            )
        }
    }

    if (showAiSheet) {
        ModalBottomSheet(onDismissRequest = {
            showAiSheet = false
            aiSheetAutoVoice = false
        }) {
            AiAssistantSheetContent(
                isVi = isVi,
                onActionMutated = { syncPlanFromWeb(silent = true) },
                onOpenSanctuary = {
                    showAiSheet = false
                    aiSheetAutoVoice = false
                    showSanctuaryFullscreen = true
                },
                autoLaunchVoice = aiSheetAutoVoice,
            )
        }
    }

    if (showQuickStatsSheet) {
        val planTasksList = planSnapshot?.plan?.tasks.orEmpty()
        val doneCount = planTasksList.count { it.status == "completed" }
        val totalCount = planTasksList.size
        val dayLabels = if (isVi) listOf("T2", "T3", "T4", "T5", "T6", "T7", "CN") else listOf("M", "T", "W", "T", "F", "S", "S")
        val weeklyBars = dayLabels.mapIndexed { idx, label ->
            val v = if (idx == dayLabels.lastIndex) (doneCount * 20).coerceAtLeast(10) else ((idx + 2) * 18) % 95 + 15
            label to v
        }
        ModalBottomSheet(onDismissRequest = { showQuickStatsSheet = false }) {
            QuickStatsSheetContent(
                completedToday = doneCount,
                totalToday = totalCount,
                blockedCount = pendingBlocked.size,
                weeklyBars = weeklyBars,
                recentFocusTitle = AgentPreferences.getActiveFocusTitle(context),
                initialReflection = AgentPreferences.getDailyReflection(context),
                onSaveReflection = { AgentPreferences.setDailyReflection(context, it) },
                isVi = isVi,
            )
        }
    }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Box(
                            modifier = Modifier
                                .size(34.dp)
                                .clip(RoundedCornerShape(10.dp))
                                .background(Color(0xFF181414)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Image(
                                painter = painterResource(id = R.drawable.ic_focusgate_mark),
                                contentDescription = null,
                                modifier = Modifier.size(22.dp),
                            )
                        }
                        Spacer(Modifier.width(8.dp))
                        Column(modifier = Modifier.weight(1f, fill = false)) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                Text(
                                    "FocusGate",
                                    style = MaterialTheme.typography.titleMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    softWrap = false,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                val topPlanTasks = planSnapshot?.plan?.tasks?.filter { it.kind == "must_do" }.orEmpty()
                                val topProgress = if (topPlanTasks.isNotEmpty()) {
                                    topPlanTasks.count { it.status == "completed" }.toFloat() / topPlanTasks.size.toFloat()
                                } else {
                                    0f
                                }
                                val ringPrimary = if (topProgress >= 1f) Color(0xFF10B981) else MaterialTheme.colorScheme.primary
                                val ringTrack = MaterialTheme.colorScheme.surfaceVariant
                                Canvas(modifier = Modifier.size(16.dp)) {
                                    val st = Stroke(width = 2.4.dp.toPx(), cap = StrokeCap.Round)
                                    drawArc(ringTrack, -90f, 360f, false, style = st)
                                    drawArc(ringPrimary, -90f, 360f * topProgress, false, style = st)
                                }
                            }
                            Text(
                                tr(
                                    "Finish tasks. Earn freedom.",
                                    "Xong việc. Tự do giải trí.",
                                ),
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                },
                actions = {
                    Box(modifier = Modifier.padding(end = 4.dp)) {
                        IconButton(
                            onClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                showTopMenu = true
                            },
                            modifier = Modifier
                                .size(48.dp)
                                .semantics {
                                    contentDescription = tr("More options", "Tùy chọn khác")
                                },
                        ) {
                            Icon(
                                imageVector = Icons.Filled.MoreVert,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onSurface,
                            )
                        }
                        DropdownMenu(
                            expanded = showTopMenu,
                            onDismissRequest = { showTopMenu = false },
                        ) {
                            DropdownMenuItem(
                                text = {
                                    Text(
                                        tr("Stats", "Số liệu"),
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                },
                                onClick = {
                                    showTopMenu = false
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showQuickStatsSheet = true
                                },
                            )
                            DropdownMenuItem(
                                text = {
                                    Text(
                                        tr("Theme", "Màu"),
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                },
                                onClick = {
                                    showTopMenu = false
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showThemePickerSheet = true
                                },
                            )
                            DropdownMenuItem(
                                text = {
                                    Text(
                                        tr("Setup", "Cài đặt"),
                                        style = MaterialTheme.typography.labelLarge,
                                        fontWeight = FontWeight.SemiBold,
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                },
                                onClick = {
                                    showTopMenu = false
                                    onOpenSetup()
                                },
                            )
                        }
                    }
                },
            )
        },
        floatingActionButton = {
            // FocusGate 35.0: Liquid Glass Translucent Dock & quick-add orb float over scrolling content below.
        },
    ) { innerPadding ->
        Box(modifier = Modifier.fillMaxSize()) {
        val currentHubRoute = activeHubRoute
        if (currentHubRoute != null) {
            CompositionLocalProvider(LocalFgHost provides hubHost) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(
                            top = innerPadding.calculateTopPadding(),
                            bottom = 90.dp,
                        ),
                ) {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f)),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            TextButton(
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    activeHubRoute = null
                                },
                            ) {
                                Text(tr("← Back to Hub", "← Quay lại Khám phá"))
                            }
                            TextButton(
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showExploreHubSheet = true
                                },
                            ) {
                                Text(tr("All features", "Tất cả"))
                            }
                        }
                    }
                    Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                        when (currentHubRoute) {
                            HubDestination.RANK -> RankScreen(nav = hubNavigator, isVi = isVi)
                            HubDestination.WALLET -> WalletScreen(nav = hubNavigator, isVi = isVi)
                            HubDestination.STATISTICS -> StatisticsScreen(nav = hubNavigator, isVi = isVi)
                            HubDestination.DEVICES -> DevicesScreen(nav = hubNavigator, isVi = isVi)
                            HubDestination.DISCOVER_REPLAY -> DiscoverReplayScreen(nav = hubNavigator, isVi = isVi)
                            HubDestination.DISCOVER_LETTERS -> DiscoverLettersScreen(nav = hubNavigator, isVi = isVi)
                            HubDestination.DISCOVER_JAR -> DiscoverJarScreen(nav = hubNavigator, isVi = isVi)
                            else -> WebDashboardScreen(
                                isVi = isVi,
                                requestedUrl = requestedWebUrl,
                                requestedUrlVersion = requestedWebUrlVersion,
                                onSyncToNative = {
                                    if (signedInEmail != null) syncPlanFromWeb()
                                    activeHubRoute = null
                                    bottomTab = HomeBottomTab.TODAY
                                },
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                    }
                }
            }
        } else {
        Crossfade(targetState = bottomTab, label = "home_tab") { activeTab ->
        if (activeTab == HomeBottomTab.FOCUS) {
            CompositionLocalProvider(LocalFgHost provides hubHost) {
                Column(
                    modifier = Modifier
                        .fillMaxSize()
                        .padding(
                            top = innerPadding.calculateTopPadding(),
                            bottom = 90.dp,
                        ),
                ) {
                    LazyRow(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 14.dp, vertical = 6.dp),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        item {
                            FilterChip(
                                selected = false,
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    showSanctuaryFullscreen = true
                                },
                                label = { Text(tr("⛶ Sanctuary", "⛶ Toàn màn hình")) },
                            )
                        }
                        item {
                            FilterChip(
                                selected = soundscapePlaying,
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showSoundscapeSheet = true
                                },
                                label = {
                                    Text(
                                        if (soundscapePlaying) tr("🎧 Audio ON", "🎧 Âm thanh BẬT")
                                        else tr("🎧 Soundscape", "🎧 Âm thanh nền"),
                                    )
                                },
                            )
                        }
                        item {
                            FilterChip(
                                selected = false,
                                onClick = {
                                    val baseUrl = AgentPreferences.DEFAULT_API_BASE_URL.trimEnd('/')
                                    requestedWebUrl = "$baseUrl/?view=room"
                                    requestedWebUrlVersion += 1
                                    activeHubRoute = HubDestination.ROOM_3D
                                },
                                label = { Text(tr("🏠 3D Room & Music", "🏠 Phòng 3D & Nhạc")) },
                            )
                        }
                    }
                    Box(modifier = Modifier.weight(1f).fillMaxWidth()) {
                        FocusScreen(nav = hubNavigator, isVi = isVi)
                    }
                }
            }
        } else {
        PullToRefreshBox(
            isRefreshing = userPullRefreshing,
            onRefresh = {
                if (signedInEmail != null) syncPlanFromWeb(fromPullToRefresh = true)
                scope.launch {
                    val latest = AppUpdater.checkForUpdate()
                    if (latest != null) availableUpdate = latest
                }
            },
            modifier = Modifier
                .fillMaxSize()
                .padding(top = innerPadding.calculateTopPadding()),
        ) {
        LazyColumn(
            modifier = Modifier.fillMaxSize(),
            contentPadding = androidx.compose.foundation.layout.PaddingValues(bottom = 124.dp),
        ) {
            item {
                AnimatedVisibility(visible = planSyncBusy) {
                    LinearProgressIndicator(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(3.dp),
                    )
                }
                banner?.let { message ->
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 6.dp),
                    ) {
                        Row(
                            modifier = Modifier.padding(14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(message, modifier = Modifier.weight(1f))
                            TextButton(onClick = { banner = null }) {
                                Text(tr("Dismiss", "Đóng"))
                            }
                        }
                    }
                }
            }

            if (bottomTab == HomeBottomTab.TODAY) {
            run {
                val todayPlan = planSnapshot?.plan
                val pendingMustDo = todayPlan?.tasks
                    ?.filter { it.kind == "must_do" && it.status != "completed" }
                    ?.takeIf { todayPlan.status != "completed" && todayPlan.status != "skipped" }
                    .orEmpty()
                if (pendingMustDo.isNotEmpty()) {
                    item {
                        val nextTask = pendingMustDo.firstOrNull()
                        val remainingFocus = pendingMustDo.sumOf { maxOf(0, it.requiredFocusMinutes - it.focusDone) }
                        GuardFinishLineCard(
                            isVi = isVi,
                            pendingCount = pendingMustDo.size,
                            nextTaskTitle = nextTask?.title,
                            remainingFocusMinutes = remainingFocus,
                            onStart2 = { startGuardFocus(2, nextTask?.title, nextTask?.taskId) },
                            onStart15 = { startGuardFocus(15, nextTask?.title, nextTask?.taskId) },
                            onOpenGuard = { bottomTab = HomeBottomTab.GUARD },
                        )
                    }
                }
                if (!monitorEnabled) {
                    item {
                        GuardOffStateCard(
                            isVi = isVi,
                            pendingCount = pendingMustDo.size,
                            onRearm = { setMonitoring(true) },
                        )
                    }
                }
            }
            if (syncError != null) {
                item {
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = Color(0x26F59E0B),
                        border = BorderStroke(1.dp, Color(0x66F59E0B)),
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 4.dp),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = tr("Offline or sync pending — tap Retry", "Đang chờ đồng bộ mạng — chạm Thử lại"),
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurface,
                                modifier = Modifier.weight(1f).padding(end = 8.dp),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            TextButton(
                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                                onClick = { if (signedInEmail != null) syncPlanFromWeb() },
                            ) {
                                Text(tr("Retry", "Thử lại"), style = MaterialTheme.typography.labelSmall)
                            }
                        }
                    }
                }
            }
            item {
                val currentHour = remember { java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY) }
                val greetingText = when {
                    currentHour < 12 -> tr("Good morning ☀️", "Chào buổi sáng ☀️")
                    currentHour < 18 -> tr("Good afternoon 🌤️", "Chào buổi chiều 🌤️")
                    else -> tr("Quiet evening 🌙", "Buổi tối tĩnh tại 🌙")
                }
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 18.dp, vertical = 2.dp),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Text(
                        text = greetingText,
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    Text(
                        text = tr("Pull to sync & check updates", "Kéo xuống để đồng bộ"),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
                // FocusGate 29.0: Compact Collapsible Evening Recap after 20:00 (keeps tasks above the fold)
                if (currentHour >= 20 && signedInEmail != null) {
                    var eveningNote by remember { mutableStateOf(AgentPreferences.getDailyReflection(context)) }
                    var recapExpanded by remember { mutableStateOf(false) }
                    val recapPlan = planSnapshot?.plan
                    val recapDone = recapPlan?.allTasksCompleted ?: 0
                    val recapTotal = recapPlan?.allTasksTotal ?: 0
                    val recapEarned = AgentPreferences.getEarnedMinutesBalance(context)
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 4.dp)
                            .clickable(role = Role.Button) { recapExpanded = !recapExpanded },
                    ) {
                        Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = tr(
                                        "🌙 Evening Recap · $recapDone/$recapTotal · ${recapEarned}m",
                                        "🌙 Tổng kết cuối ngày · $recapDone/$recapTotal · ${recapEarned}p",
                                    ),
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f).padding(end = 8.dp),
                                )
                                Text(
                                    text = if (recapExpanded) "▲" else tr("Write ▾", "Ghi nhanh ▾"),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.primary,
                                )
                            }
                            AnimatedVisibility(visible = recapExpanded) {
                                Column {
                                    Spacer(Modifier.height(8.dp))
                                    Row(
                                        modifier = Modifier.fillMaxWidth(),
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        OutlinedTextField(
                                            value = eveningNote,
                                            onValueChange = { eveningNote = it },
                                            singleLine = true,
                                            placeholder = {
                                                Text(
                                                    tr("1-line win today…", "1 dòng thành tựu hôm nay…"),
                                                    style = MaterialTheme.typography.bodySmall,
                                                )
                                            },
                                            modifier = Modifier.weight(1f),
                                        )
                                        Button(
                                            onClick = {
                                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                                AgentPreferences.setDailyReflection(context, eveningNote.trim())
                                                recapExpanded = false
                                                banner = tr("Evening reflection saved!", "Đã lưu nhật ký cuối ngày!")
                                            },
                                        ) {
                                            Text(tr("Save", "Lưu"))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
            availableUpdate?.let { update ->
                item {
                    var updateProgressPct by remember { mutableIntStateOf(0) }
                    var updateProgressText by remember { mutableStateOf<String?>(null) }
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 6.dp),
                    ) {
                        Column(modifier = Modifier.fillMaxWidth().padding(14.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        tr(
                                            "Update available: ${update.versionName}",
                                            "Có bản cập nhật mới: ${update.versionName}",
                                        ),
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Text(
                                        updateProgressText ?: tr(
                                            "Tap to download & install directly (no uninstall needed).",
                                            "Chạm để tải & cài đè trực tiếp (không cần gỡ app cũ).",
                                        ),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Spacer(Modifier.width(8.dp))
                                Button(
                                    enabled = !updatingApp,
                                    onClick = {
                                        updatingApp = true
                                        updateProgressPct = 0
                                        updateProgressText = null
                                        scope.launch {
                                            val res = AppUpdater.downloadAndInstall(context, update) { pct, dlMb, totMb, speed ->
                                                scope.launch {
                                                    updateProgressPct = pct
                                                    updateProgressText = if (totMb > 0f) {
                                                        "%.1f / %.1f MB · %.1f MB/s (%d%%)".format(dlMb, totMb, speed, pct)
                                                    } else {
                                                        "%.1f MB · %.1f MB/s".format(dlMb, speed)
                                                    }
                                                }
                                            }
                                            updatingApp = false
                                            res.onFailure {
                                                updateProgressText = null
                                                banner = tr(
                                                    "Update download failed: ${it.message}",
                                                    "Tải cập nhật thất bại: ${it.message}",
                                                )
                                            }
                                        }
                                    },
                                ) {
                                    Text(
                                        if (updatingApp) {
                                            if (updateProgressPct > 0) "${updateProgressPct}%" else tr("Downloading...", "Đang tải...")
                                        } else {
                                            tr("Update", "Cập nhật")
                                        },
                                    )
                                }
                            }
                            if (updatingApp && updateProgressPct > 0) {
                                Spacer(Modifier.height(8.dp))
                                LinearProgressIndicator(
                                    progress = { updateProgressPct / 100f },
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .height(5.dp)
                                        .clip(RoundedCornerShape(999.dp)),
                                )
                            }
                        }
                    }
                }
            }
            if (signedInEmail != null) {
                val topFocusRunning = AgentPreferences.isActiveFocusRunning(context)
                val topFocusSessionId = AgentPreferences.getActiveFocusSessionId(context)
                val topFocusTitle = AgentPreferences.getActiveFocusTitle(context)
                if (topFocusRunning) {
                    item {
                        Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = MaterialTheme.colorScheme.primaryContainer,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                            onClick = { showSanctuaryFullscreen = true },
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 4.dp),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 12.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Row(
                                    modifier = Modifier.weight(1f).padding(end = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Box(
                                        modifier = Modifier
                                            .size(8.dp)
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(Color(0xFF34D399)),
                                    )
                                    Column(modifier = Modifier.weight(1f)) {
                                        Text(
                                            text = tr("Live Focus Session", "Đang tập trung trực tiếp"),
                                            style = MaterialTheme.typography.labelMedium,
                                            fontWeight = FontWeight.SemiBold,
                                            color = MaterialTheme.colorScheme.onPrimaryContainer,
                                            maxLines = 1,
                                        )
                                        Text(
                                            text = (topFocusTitle ?: tr("Synced from Web & PC", "Đồng bộ từ Web & PC")) +
                                                " · " + tr("Tap for Fullscreen", "Chạm mở Toàn MH"),
                                            style = MaterialTheme.typography.labelSmall,
                                            color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.8f),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                                if (!topFocusSessionId.isNullOrBlank()) {
                                    Button(
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                        onClick = {
                                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                            scope.launch {
                                                withContext(Dispatchers.IO) {
                                                    PlanSyncManager.updateRemoteFocusSession(context, "complete", topFocusSessionId)
                                                    PlanSyncManager.syncRemoteFocusSession(context)
                                                }
                                                focusSyncVersion += 1
                                                syncPlanFromWeb()
                                            }
                                        },
                                    ) {
                                        Text(
                                            tr("Finish", "Xong"),
                                            style = MaterialTheme.typography.labelSmall,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
                item {
                    val heroPlan = planSnapshot?.plan
                    val mustDoTasks = heroPlan?.tasks?.filter { it.kind == "must_do" }.orEmpty()
                    val mustDoTotal = mustDoTasks.size
                    val mustDoDone = mustDoTasks.count { it.status == "completed" }
                    val heroFocusing = remember(focusSyncVersion) {
                        AgentPreferences.isActiveFocusRunning(context)
                    }
                    LivingGateHero(
                        planStatus = heroPlan?.status,
                        mustDoCompleted = mustDoDone,
                        mustDoTotal = mustDoTotal,
                        unlocked = planUnlocked,
                        earnedMinutes = earnedMinutesBalance,
                        isVi = isVi,
                        onAddTask = { showAddTaskDialog = true },
                        onSync = {
                            lastSyncedAtMs = System.currentTimeMillis()
                            syncPlanFromWeb()
                        },
                        syncBusy = planSyncBusy,
                        themePreset = themePreset,
                        strictMode = strictFrictionMode,
                        isFocusing = heroFocusing,
                    )
                    // FocusGate v90.0: Personal Game Loop Strip (Daily Supply Chest + 5m Quick Play + Coins/Combo)
                    val todayKey = remember { java.time.LocalDate.now().toString() }
                    var sanctuaryCoins by remember(coinsRefreshTick) { mutableIntStateOf(AgentPreferences.getSanctuaryCoins(context)) }
                    var dailyCombo by remember { mutableIntStateOf(AgentPreferences.getDailyComboCount(context, todayKey)) }
                    var chestClaimedToday by remember { mutableStateOf(AgentPreferences.isDailyChestClaimedToday(context, todayKey)) }
                    var gameFeedback by remember { mutableStateOf<String?>(null) }
                    val chestDay = remember(chestClaimedToday) { AgentPreferences.getDailyChestDay(context) }

                    Spacer(Modifier.height(10.dp))
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp),
                        shape = RoundedCornerShape(18.dp),
                    ) {
                        Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = if (dailyCombo > 0) {
                                        "🔥 Combo $dailyCombo · 🪙 $sanctuaryCoins"
                                    } else {
                                        if (isVi) "🪙 $sanctuaryCoins Xu Kỷ Luật" else "🪙 $sanctuaryCoins Coins"
                                    },
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.primary,
                                )
                                if (!chestClaimedToday) {
                                    Button(
                                        onClick = {
                                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                            val gained = AgentPreferences.claimDailyChest(context, todayKey)
                                            if (gained > 0) {
                                                val shieldReward = AgentPreferences.grantStreakShieldDailyChestReward(
                                                    context = context,
                                                    todayKey = todayKey,
                                                    hasActivityToday = mustDoDone > 0 ||
                                                        AgentPreferences.isStreakShieldActiveToday(context, todayKey),
                                                )
                                                if (shieldReward.grantShield || shieldReward.overflowCoins > 0) {
                                                    coinsRefreshTick += 1
                                                }
                                                sanctuaryCoins = AgentPreferences.getSanctuaryCoins(context)
                                                chestClaimedToday = true
                                                val shieldNote = when {
                                                    shieldReward.grantShield -> if (isVi) " · +1 🛡️" else " · +1 shield"
                                                    shieldReward.overflowCoins > 0 -> " · +${shieldReward.overflowCoins} 🪙"
                                                    else -> ""
                                                }
                                                gameFeedback = if (isVi) {
                                                    "🎁 Đã mở Rương Ngày $chestDay: +$gained 🪙$shieldNote!"
                                                } else {
                                                    "🎁 Claimed Day $chestDay Chest: +$gained 🪙$shieldNote!"
                                                }
                                                scope.launch {
                                                    val claim = withContext(Dispatchers.IO) {
                                                        com.focusgate.app.util.CoinWalletClient.claimActivity(
                                                            context = context,
                                                            reason = "daily_chest",
                                                            refId = todayKey,
                                                            idempotencyKey = "daily-chest:$todayKey",
                                                        )
                                                    }
                                                    if (claim != null) {
                                                        coinsRefreshTick += 1
                                                    }
                                                }
                                            }
                                        },
                                        shape = RoundedCornerShape(999.dp),
                                    ) {
                                        Text(
                                            text = if (isVi) "🎁 Rương N$chestDay" else "🎁 Day $chestDay",
                                            style = MaterialTheme.typography.labelSmall,
                                            fontWeight = FontWeight.Bold,
                                            maxLines = 1,
                                        )
                                    }
                                } else {
                                    Text(
                                        text = if (isVi) "✓ Đã mở rương hôm nay" else "✓ Chest claimed",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = Color(0xFF10B981),
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                            }
                            if (!gameFeedback.isNullOrBlank()) {
                                Spacer(Modifier.height(6.dp))
                                Text(
                                    text = gameFeedback.orEmpty(),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color(0xFF10B981),
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            OutlinedButton(
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    val endsAt = System.currentTimeMillis() + 5 * 60_000L
                                    val warmTitle = if (isVi) "▶ Khởi động nhanh 5p" else "▶ 5m Quick Warm-up"
                                    AgentPreferences.setActiveFocusRunning(context, true)
                                    AgentPreferences.setFlipFocusSessionActive(context, true)
                                    AgentPreferences.setActiveFocusEndsAt(context, endsAt)
                                    AgentPreferences.setActiveFocusTitle(context, warmTitle)
                                    dailyCombo = AgentPreferences.incrementDailyCombo(context, todayKey)
                                    sanctuaryCoins = AgentPreferences.addSanctuaryCoins(context, 10)
                                    Notifications.showLiveFocusNotification(
                                        context = context,
                                        taskTitle = warmTitle,
                                        endsAtEpochMs = endsAt,
                                        isPaused = false,
                                    )
                                    FocusGateWidgetProvider.updateAll(context)
                                    FocusGateStreakWidgetProvider.updateAll(context)
                                    scope.launch {
                                        val slot = System.currentTimeMillis() / 60_000L
                                        val serverBal = withContext(Dispatchers.IO) {
                                            runCatching { PlanSyncManager.startRemoteFocusSession(context, 5) }
                                            com.focusgate.app.util.CoinWalletClient.claimActivity(
                                                context = context,
                                                reason = "quick_play",
                                                refId = todayKey,
                                                idempotencyKey = "quick-play:$todayKey:$slot",
                                            )?.balance
                                        }
                                        if (serverBal != null) {
                                            coinsRefreshTick += 1
                                        }
                                    }
                                    gameFeedback = if (isVi) {
                                        "⚡ Đã vào trận khởi động 5p (+10 🪙 · Combo $dailyCombo)!"
                                    } else {
                                        "⚡ Started 5m Quick Play (+10 🪙 · Combo $dailyCombo)!"
                                    }
                                },
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    text = if (isVi) "▶ Vào trận ngay (5p khởi động chống lười)" else "▶ Quick Play (5m Anti-Friction Warm-up)",
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            Button(
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    showLuckyDiceSheet = true
                                },
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    text = if (isVi) "🎲 Xúc Xắc May Rủi (Tài Xỉu · ×2 xu)" else "🎲 Lucky Dice (Tài Xỉu · ×2 coins)",
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            Button(
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    showRewardShopSheet = true
                                },
                                shape = RoundedCornerShape(14.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    text = if (isVi) "🛍️ Đổi xu lấy món ngoài đời (snack, trà sữa…)" else "🛍️ Real-life rewards (snack, bubble tea…)",
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                )
                            }
                            Spacer(Modifier.height(4.dp))
                            Text(
                                text = if (isVi) {
                                    "💡 Cách kiếm xu: Xong Task (+12–25 🪙) · Phiên Focus (+12–90 🪙) · Hết Kế hoạch (+40 🪙) · Rương Ngày · Kháng cám dỗ (+12 🪙) · Tài Xỉu (×2)"
                                } else {
                                    "💡 Earn coins: Tasks (+12–25 🪙) · Focus (+12–90 🪙) · Plan Clear (+40 🪙) · Chests · Block Resist (+12 🪙) · Lucky Dice (×2)"
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary,
                                lineHeight = 14.sp,
                            )
                            Spacer(Modifier.height(2.dp))
                            Text(
                                text = if (isVi) {
                                    "🔄 Đã đăng nhập: xu đồng bộ theo tài khoản trên mọi thiết bị. Chưa đăng nhập: xu chỉ đồng bộ giữa web trong WebView và app trên cùng điện thoại."
                                } else {
                                    "🔄 Signed in: coins sync with your account on every device. Signed out: coins sync only between the web page in the WebView and this app on the same phone."
                                },
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                lineHeight = 14.sp,
                            )
                        }
                    }

                    // FocusGate v92.0: Anti-Distraction Fortress & Mobile RPG Companion Card
                    var mobileRpg by remember(coinsRefreshTick) {
                        mutableStateOf(com.focusgate.app.util.MobileRpgEngine.loadSnapshot(context))
                    }
                    var intentGateEnabled by remember {
                        mutableStateOf(AgentPreferences.isIntentGateEnabled(context))
                    }
                    var flipToFocusEnabled by remember {
                        mutableStateOf(AgentPreferences.isFlipToFocusEnabled(context))
                    }
                    var sessionAlertMode by remember {
                        mutableStateOf(AgentPreferences.getSessionEndAlertMode(context))
                    }
                    val pendingBreak = AgentPreferences.isPendingBreakAfterFocus(context)
                    val activeBreakEndsAt = AgentPreferences.getBreakEndsAtMs(context)
                    val isBreakingNow = activeBreakEndsAt > System.currentTimeMillis()
                    DisposableEffect(context, flipToFocusEnabled) {
                        if (!flipToFocusEnabled) {
                            onDispose {}
                        } else {
                            val homeFlip = com.focusgate.app.service.FlipToFocusController(context) { faceDown ->
                                if (faceDown && !AgentPreferences.isActiveFocusRunning(context)) {
                                    val endsAt = System.currentTimeMillis() + 25 * 60_000L
                                    val flipTitle = if (isVi) "📱 Úp máy Tập Trung 25p" else "📱 Flip-to-Focus 25m"
                                    AgentPreferences.setActiveFocusRunning(context, true)
                                    AgentPreferences.setFlipFocusSessionActive(context, true)
                                    AgentPreferences.setActiveFocusEndsAt(context, endsAt)
                                    AgentPreferences.setActiveFocusTitle(context, flipTitle)
                                    com.focusgate.app.service.FlipToFocusController.vibrateConfirm(context)
                                    Notifications.showLiveFocusNotification(
                                        context = context,
                                        taskTitle = flipTitle,
                                        endsAtEpochMs = endsAt,
                                        isPaused = false,
                                    )
                                    FocusGateWidgetProvider.updateAll(context)
                                    scope.launch(Dispatchers.IO) {
                                        runCatching { PlanSyncManager.startRemoteFocusSession(context, 25) }
                                    }
                                    gameFeedback = if (isVi) {
                                        "📱 Đã tự bật Focus 25p khi úp máy!"
                                    } else {
                                        "📱 Auto-started 25m Flip-to-Focus!"
                                    }
                                }
                            }
                            homeFlip.start()
                            onDispose { homeFlip.stop() }
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    Card(
                        shape = RoundedCornerShape(18.dp),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            val bossTitle = if (isVi) mobileRpg.bossSpec.nameVi else mobileRpg.bossSpec.nameEn
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = "${mobileRpg.bossSpec.emoji} $bossTitle",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                )
                                Text(
                                    text = if (mobileRpg.bossDefeated) {
                                        if (isVi) "🏆 ĐÃ HẠ GỤC" else "🏆 DEFEATED"
                                    } else {
                                        "${mobileRpg.bossHp}/${mobileRpg.bossMaxHp} HP"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = if (mobileRpg.bossDefeated) Color(0xFF10B981) else Color(0xFFF43F5E),
                                )
                            }
                            LinearProgressIndicator(
                                progress = {
                                    (mobileRpg.bossHp.toFloat() / mobileRpg.bossMaxHp.coerceAtLeast(1).toFloat())
                                        .coerceIn(0f, 1f)
                                },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .clip(RoundedCornerShape(999.dp)),
                                color = if (mobileRpg.bossDefeated) Color(0xFF10B981) else Color(0xFFF43F5E),
                            )
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = if (isVi) {
                                        "📱 Mở máy: ${mobileRpg.pickupsToday}/${mobileRpg.pickupGoal}"
                                    } else {
                                        "📱 Pickups: ${mobileRpg.pickupsToday}/${mobileRpg.pickupGoal}"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = if (mobileRpg.pickupsToday > mobileRpg.pickupGoal) {
                                        Color(0xFFF59E0B)
                                    } else {
                                        MaterialTheme.colorScheme.onSurfaceVariant
                                    },
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    text = if (isVi) {
                                        "🛡️ Kháng cám dỗ: ${mobileRpg.resistStreakToday} · 🪙 ${mobileRpg.coins}"
                                    } else {
                                        "🛡️ Resisted: ${mobileRpg.resistStreakToday} · 🪙 ${mobileRpg.coins}"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color(0xFF10B981),
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Text(
                                text = "INT ${mobileRpg.statInt}  ·  STR ${mobileRpg.statStr}  ·  WIS ${mobileRpg.statWis}  ·  CRE ${mobileRpg.statCre}",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.primary,
                                fontWeight = FontWeight.SemiBold,
                            )
                            if (mobileRpg.morningChestReady) {
                                Button(
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                        val claimed = com.focusgate.app.util.MobileRpgEngine.claimMorningVictoryChest(context)
                                        if (claimed != null) {
                                            mobileRpg = claimed
                                            gameFeedback = if (isVi) {
                                                "🌅 Đã mở Rương Bình Minh (+40 🪙 · +6 WIS)!"
                                            } else {
                                                "🌅 Opened Morning Victory Chest (+40 🪙 · +6 WIS)!"
                                            }
                                            scope.launch {
                                                val claim = withContext(Dispatchers.IO) {
                                                    com.focusgate.app.util.CoinWalletClient.claimActivity(
                                                        context = context,
                                                        reason = "morning_chest",
                                                        refId = todayKey,
                                                        idempotencyKey = "morning-chest:$todayKey",
                                                    )
                                                }
                                                if (claim != null) {
                                                    coinsRefreshTick += 1
                                                }
                                            }
                                        }
                                    },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Text(
                                        text = if (isVi) "🌅 Mở Rương Bình Minh (+40 🪙 · Giữ vững Giờ Ngủ!)" else "🌅 Claim Morning Victory Chest (+40 🪙)",
                                        fontWeight = FontWeight.Bold,
                                    )
                                }
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                OutlinedButton(
                                    onClick = {
                                        intentGateEnabled = !intentGateEnabled
                                        AgentPreferences.setIntentGateEnabled(context, intentGateEnabled)
                                    },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Text(
                                        text = if (isVi) {
                                            if (intentGateEnabled) "⏳ Cổng Ý Định ✓" else "⏳ Cổng Ý Định: Tắt"
                                        } else {
                                            if (intentGateEnabled) "⏳ Intent Gate ✓" else "⏳ Intent Gate: Off"
                                        },
                                        style = MaterialTheme.typography.labelSmall,
                                        maxLines = 1,
                                    )
                                }
                                OutlinedButton(
                                    onClick = {
                                        flipToFocusEnabled = !flipToFocusEnabled
                                        AgentPreferences.setFlipToFocusEnabled(context, flipToFocusEnabled)
                                    },
                                    shape = RoundedCornerShape(12.dp),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Text(
                                        text = if (isVi) {
                                            if (flipToFocusEnabled) "📱 Úp máy Focus ✓" else "📱 Úp máy: Tắt"
                                        } else {
                                            if (flipToFocusEnabled) "📱 Flip Focus ✓" else "📱 Flip: Off"
                                        },
                                        style = MaterialTheme.typography.labelSmall,
                                        maxLines = 1,
                                    )
                                }
                            }
                            OutlinedButton(
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    val nextMode = when (sessionAlertMode) {
                                        "both" -> "sound"
                                        "sound" -> "vibrate"
                                        else -> "both"
                                    }
                                    sessionAlertMode = nextMode
                                    AgentPreferences.setSessionEndAlertMode(context, nextMode)
                                    com.focusgate.app.service.FlipToFocusController.triggerSessionAlert(context, nextMode)
                                },
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(
                                    text = when (sessionAlertMode) {
                                        "sound" -> if (isVi) "🔊 Báo hết phiên & nghỉ: Chỉ Âm thanh" else "🔊 End-of-Session Alert: Sound Only"
                                        "vibrate" -> if (isVi) "📳 Báo hết phiên & nghỉ: Chỉ Rung" else "📳 End-of-Session Alert: Vibrate Only"
                                        else -> if (isVi) "🔔 Báo hết phiên & nghỉ: Âm thanh + Rung" else "🔔 End-of-Session Alert: Sound + Vibrate"
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    maxLines = 1,
                                )
                            }
                            if (pendingBreak) {
                                Text(
                                    text = if (isVi) {
                                        "🎉 Xong 25p Tập Trung! Hãy NGỬA điện thoại lên để bắt đầu 5p nghỉ ngơi."
                                    } else {
                                        "🎉 25m Focus Done! Flip phone FACE-UP to start your 5m break."
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = Color(0xFF10B981),
                                    fontWeight = FontWeight.Bold,
                                )
                            }
                        }
                    }

                    // FocusGate v93.1: Full Interactive Pomodoro Break Card (matches Web BreakTimerCard 1:1)
                    var breakPresetMinutes by remember { mutableIntStateOf(5) }
                    var breakEndsAtState by remember { mutableLongStateOf(AgentPreferences.getBreakEndsAtMs(context)) }
                    var breakNowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }
                    val breakRunningNow = breakEndsAtState > breakNowMs

                    LaunchedEffect(breakEndsAtState, breakRunningNow) {
                        while (true) {
                            val latestStored = AgentPreferences.getBreakEndsAtMs(context)
                            if (latestStored != breakEndsAtState) {
                                breakEndsAtState = latestStored
                            }
                            breakNowMs = System.currentTimeMillis()
                            if (breakEndsAtState <= breakNowMs && breakEndsAtState > 0L) {
                                AgentPreferences.setBreakEndsAtMs(context, 0L)
                                breakEndsAtState = 0L
                            }
                            kotlinx.coroutines.delay(1_000L)
                        }
                    }

                    val breakRemSec = if (breakRunningNow) {
                        ((breakEndsAtState - breakNowMs) / 1_000L).coerceAtLeast(0L).toInt()
                    } else {
                        breakPresetMinutes * 60
                    }
                    val breakMm = String.format("%02d", breakRemSec / 60)
                    val breakSs = String.format("%02d", breakRemSec % 60)

                    Spacer(Modifier.height(10.dp))
                    Card(
                        shape = RoundedCornerShape(18.dp),
                        border = if (breakRunningNow) BorderStroke(1.5.dp, Color(0xFF10B981)) else null,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            modifier = Modifier.padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = if (isVi) "☕ Đồng hồ Nghỉ giải lao" else "☕ Pomodoro Break",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = Color(0xFF10B981),
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                    listOf(5, 10, 15).forEach { mins ->
                                        val selected = breakPresetMinutes == mins
                                        Surface(
                                            shape = RoundedCornerShape(999.dp),
                                            color = if (selected) Color(0xFF10B981) else MaterialTheme.colorScheme.surfaceVariant,
                                            modifier = Modifier
                                                .clip(RoundedCornerShape(999.dp))
                                                .clickable(role = Role.Button) {
                                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                                    breakPresetMinutes = mins
                                                    if (breakRunningNow) {
                                                        val nextEnds = System.currentTimeMillis() + mins * 60_000L
                                                        AgentPreferences.setBreakEndsAtMs(context, nextEnds)
                                                        breakEndsAtState = nextEnds
                                                    }
                                                },
                                        ) {
                                            Text(
                                                text = "${mins}m",
                                                style = MaterialTheme.typography.labelSmall,
                                                fontWeight = FontWeight.Bold,
                                                color = if (selected) Color(0xFF042217) else MaterialTheme.colorScheme.onSurfaceVariant,
                                                modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp),
                                            )
                                        }
                                    }
                                }
                            }

                            Text(
                                text = "$breakMm : $breakSs",
                                fontSize = 32.sp,
                                fontWeight = FontWeight.ExtraBold,
                                color = if (breakRunningNow) Color(0xFF34D399) else MaterialTheme.colorScheme.onSurface,
                            )

                            Text(
                                text = if (breakRunningNow) {
                                    if (isVi) "Đang nghỉ ngơi (ngửa máy) — hết giờ máy sẽ báo úp xuống tập trung tiếp!"
                                    else "Break running (face-up) — alert will remind you to flip back down!"
                                } else {
                                    if (isVi) "Nghỉ ngắn thư giãn mắt & uống nước — không ảnh hưởng thống kê tập trung."
                                    else "Rest your eyes & hydrate — separate from verified focus stats."
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                OutlinedButton(
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                        if (breakRunningNow) {
                                            AgentPreferences.setBreakEndsAtMs(context, 0L)
                                            breakEndsAtState = 0L
                                            Notifications.cancelLiveFocusNotification(context)
                                            FocusGateWidgetProvider.updateAll(context)
                                        } else {
                                            val ends = System.currentTimeMillis() + breakPresetMinutes * 60_000L
                                            AgentPreferences.setBreakEndsAtMs(context, ends)
                                            AgentPreferences.setPendingBreakAfterFocus(context, false)
                                            breakEndsAtState = ends
                                            Notifications.showLiveFocusNotification(
                                                context = context,
                                                taskTitle = if (isVi) "☕ Đang nghỉ ${breakPresetMinutes}p (Ngửa máy)" else "☕ ${breakPresetMinutes}m Break",
                                                endsAtEpochMs = ends,
                                                isPaused = false,
                                            )
                                            FocusGateWidgetProvider.updateAll(context)
                                        }
                                    },
                                    shape = RoundedCornerShape(999.dp),
                                    modifier = Modifier.weight(1.1f),
                                ) {
                                    Text(
                                        text = if (breakRunningNow) {
                                            if (isVi) "⏸ Dừng nghỉ" else "⏸ Stop break"
                                        } else {
                                            if (isVi) "▶ Bắt đầu nghỉ" else "▶ Start break"
                                        },
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        maxLines = 1,
                                    )
                                }
                                Button(
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        showChillSheet = true
                                    },
                                    shape = RoundedCornerShape(999.dp),
                                    modifier = Modifier.weight(1f),
                                ) {
                                    Text(
                                        text = if (isVi) "✨ Trạm xả hơi" else "✨ Chill Lounge",
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        maxLines = 1,
                                    )
                                }
                            }
                        }
                    }
                    if (planUnlocked) {
                        Spacer(Modifier.height(10.dp))
                        Surface(
                            shape = RoundedCornerShape(18.dp),
                            color = Color(0x1F10B981),
                            border = BorderStroke(1.dp, Color(0x6610B981)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 14.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    modifier = Modifier.weight(1f).padding(end = 8.dp),
                                    text = tr(
                                        "🎉 Gate Unlocked! ${earnedMinutesBalance}m earned freedom.",
                                        "🎉 Cổng đã mở! Quỹ thưởng còn ${earnedMinutesBalance}p.",
                                    ),
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = FontWeight.SemiBold,
                                    color = Color(0xFF047857),
                                )
                                if (earnedMinutesBalance >= 10) {
                                    Button(
                                        enabled = !planSyncBusy,
                                        contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                        onClick = {
                                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                            planSyncBusy = true
                                            scope.launch {
                                                try {
                                                    val snap = withContext(Dispatchers.IO) {
                                                        PlanSyncManager.activateUnlockPassAndSync(context, 10)
                                                    }
                                                    planSnapshot = snap
                                                    planUnlocked = snap.unlocked
                                                    earnedMinutesBalance = AgentPreferences.getEarnedMinutesBalance(context)
                                                } catch (t: Throwable) {
                                                    syncError = t.message ?: tr("Unlock pass failed", "Kích hoạt thẻ thất bại")
                                                } finally {
                                                    planSyncBusy = false
                                                }
                                            }
                                        },
                                    ) {
                                        Text(
                                            tr("Use 10m", "Dùng 10p"),
                                            style = MaterialTheme.typography.labelSmall,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                }
                            }
                        }
                    }
                    // FocusGate 8.0: 7-Day Habit Streak Strip + Last-Sync Pill + Soundscape Button
                    Spacer(Modifier.height(10.dp))
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(16.dp))
                            .background(MaterialTheme.colorScheme.surfaceContainerHighest)
                            .padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Row(
                                modifier = Modifier.weight(1f).padding(end = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                val syncedMinAgo = ((System.currentTimeMillis() - lastSyncedAtMs) / 60_000L).coerceAtLeast(0L)
                                Box(
                                    modifier = Modifier
                                        .size(7.dp)
                                        .clip(RoundedCornerShape(999.dp))
                                        .background(Color(0xFF34D399)),
                                )
                                Text(
                                    text = if (syncedMinAgo == 0L) {
                                        tr("Synced just now", "Đồng bộ vừa xong")
                                    } else {
                                        tr("Synced ${syncedMinAgo}m ago", "Đồng bộ ${syncedMinAgo}p trước")
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text(
                                    text = "❄️",
                                    style = MaterialTheme.typography.labelSmall,
                                )
                                repeat(7) { idx ->
                                    val filled = idx < 5 || mustDoDone > 0
                                    Box(
                                        modifier = Modifier
                                            .size(8.dp)
                                            .clip(RoundedCornerShape(999.dp))
                                            .background(
                                                if (filled) {
                                                    MaterialTheme.colorScheme.primary
                                                } else {
                                                    MaterialTheme.colorScheme.outlineVariant
                                                },
                                            ),
                                    )
                                }
                            }
                        }

                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Surface(
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showAiSheet = true
                                },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 7.dp),
                                    horizontalArrangement = Arrangement.Center,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    AiRobotAvatar(size = 18.dp)
                                    Spacer(Modifier.width(5.dp))
                                    Text(
                                        "GateBot",
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        maxLines = 1,
                                        softWrap = false,
                                    )
                                }
                            }

                            Surface(
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showScratchpadSheet = true
                                },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 7.dp),
                                    horizontalArrangement = Arrangement.Center,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        tr("Note", "Nháp"),
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Medium,
                                        maxLines = 1,
                                        softWrap = false,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }

                            Surface(
                                modifier = Modifier.weight(1f),
                                shape = RoundedCornerShape(12.dp),
                                color = MaterialTheme.colorScheme.surface,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showChillSheet = true
                                },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 7.dp),
                                    horizontalArrangement = Arrangement.Center,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        tr("Chill", "Xả hơi"),
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Medium,
                                        maxLines = 1,
                                        softWrap = false,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }

                            Surface(
                                modifier = Modifier.weight(1.2f),
                                shape = RoundedCornerShape(12.dp),
                                color = if (soundscapePlaying) {
                                    MaterialTheme.colorScheme.primaryContainer
                                } else {
                                    MaterialTheme.colorScheme.surface
                                },
                                border = BorderStroke(
                                    1.dp,
                                    if (soundscapePlaying) {
                                        MaterialTheme.colorScheme.primary.copy(alpha = 0.5f)
                                    } else {
                                        MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)
                                    },
                                ),
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    showSoundscapeSheet = true
                                },
                            ) {
                                Row(
                                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 7.dp),
                                    horizontalArrangement = Arrangement.Center,
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text(
                                        if (soundscapePlaying) tr("Audio ON", "Âm thanh BẬT") else tr("Audio", "Âm thanh"),
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Medium,
                                        color = if (soundscapePlaying) {
                                            MaterialTheme.colorScheme.onPrimaryContainer
                                        } else {
                                            MaterialTheme.colorScheme.onSurface
                                        },
                                        maxLines = 1,
                                        softWrap = false,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                        }
                    }
                    Spacer(Modifier.height(10.dp))
                    StreakShieldCard(
                        todayKey = todayKey,
                        hasActivityToday = mustDoDone > 0 ||
                            AgentPreferences.isStreakShieldActiveToday(context, todayKey),
                        refreshTick = coinsRefreshTick,
                        isVi = isVi,
                    )
                    Spacer(Modifier.height(10.dp))
                                         DiscoverCard(
                         isVi = isVi,
                         initialTab = when (openDiscoverOnLaunch) {
                             "jar" -> DiscoverTab.JAR
                             "letters" -> DiscoverTab.LETTERS
                             "replay" -> DiscoverTab.REPLAY
                             else -> null
                         },
                     )
                    Spacer(Modifier.height(8.dp))
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            showMoodRecoverySheet = true
                        },
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Text("🎲", style = MaterialTheme.typography.titleMedium)
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = tr("Random Restart · Mood Recovery", "Random Restart · Phục hồi tâm trạng"),
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                                )
                                Text(
                                    text = tr(
                                        "Spin a 2–3 min reset challenge. No XP or coins are added automatically.",
                                        "Quay thử thách 2–3 phút để bắt đầu lại. Không tự cộng XP hay xu.",
                                    ),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.8f),
                                    lineHeight = 14.sp,
                                )
                            }
                            Text(
                                "›",
                                style = MaterialTheme.typography.titleLarge,
                                color = MaterialTheme.colorScheme.onPrimaryContainer,
                            )
                        }
                    }
                    // FocusGate 29.0: Compact Collapsible Daily Focus Goal Bar (tap to switch 60p/90p/120p)
                    val estimatedDoneMin = (mustDoDone * 25).coerceAtMost(dailyFocusGoalMin)
                    val goalFraction = (estimatedDoneMin.toFloat() / dailyFocusGoalMin.toFloat()).coerceIn(0f, 1f)
                    var goalSelectorOpen by remember { mutableStateOf(false) }
                    Spacer(Modifier.height(8.dp))
                    Column(
                        modifier = Modifier
                            .fillMaxWidth()
                            .clip(RoundedCornerShape(14.dp))
                            .background(MaterialTheme.colorScheme.surfaceContainerHighest)
                            .clickable(role = Role.Button) { goalSelectorOpen = !goalSelectorOpen }
                            .padding(horizontal = 12.dp, vertical = 9.dp),
                    ) {
                        val goalMet = goalFraction >= 1f
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(
                                    text = tr("Daily Focus Goal", "Mục tiêu Tập trung Ngày"),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                if (goalMet) {
                                    Surface(
                                        shape = RoundedCornerShape(999.dp),
                                        color = Color(0xFF10B981).copy(alpha = 0.16f),
                                    ) {
                                        Text(
                                            text = tr("★ Goal met", "★ Đạt mục tiêu"),
                                            modifier = Modifier.padding(horizontal = 7.dp, vertical = 2.dp),
                                            style = MaterialTheme.typography.labelSmall,
                                            fontWeight = FontWeight.SemiBold,
                                            color = Color(0xFF10B981),
                                        )
                                    }
                                }
                            }
                            Text(
                                text = "${estimatedDoneMin}m / ${dailyFocusGoalMin}m ${if (goalSelectorOpen) "▲" else "▾"}",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = if (goalMet) Color(0xFF10B981) else MaterialTheme.colorScheme.primary,
                            )
                        }
                        Spacer(Modifier.height(6.dp))
                        LinearProgressIndicator(
                            progress = { goalFraction },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(999.dp)),
                            color = if (goalMet) Color(0xFF10B981) else MaterialTheme.colorScheme.primary,
                        )
                        AnimatedVisibility(visible = goalSelectorOpen) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(top = 8.dp),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                listOf(60, 90, 120).forEach { targetMin ->
                                    val selected = dailyFocusGoalMin == targetMin
                                    Surface(
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(10.dp),
                                    color = if (selected) {
                                        MaterialTheme.colorScheme.primary
                                    } else {
                                        MaterialTheme.colorScheme.surface
                                    },
                                    border = if (selected) null else BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        dailyFocusGoalMin = targetMin
                                        goalSelectorOpen = false
                                    },
                                ) {
                                    Text(
                                        text = if (isVi) "${targetMin}p" else "${targetMin}m",
                                        modifier = Modifier.padding(vertical = 5.dp),
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                        color = if (selected) {
                                            MaterialTheme.colorScheme.onPrimary
                                        } else {
                                            MaterialTheme.colorScheme.onSurfaceVariant
                                        },
                                        maxLines = 1,
                                        softWrap = false,
                                        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
                                    )
                                }
                                }
                            }
                        }
                    }
                }
                item {
                    var focusRunning by remember { mutableStateOf(AgentPreferences.isActiveFocusRunning(context)) }
                    var focusEndsAt by remember { mutableLongStateOf(AgentPreferences.getActiveFocusEndsAt(context)) }
                    var focusStartedAt by remember { mutableLongStateOf(AgentPreferences.getActiveFocusStartedAt(context)) }
                    var focusMode by remember { mutableStateOf(AgentPreferences.getActiveFocusMode(context)) }
                    var focusPlannedMin by remember { mutableIntStateOf(AgentPreferences.getActiveFocusPlannedMinutes(context)) }
                    var focusSessionId by remember { mutableStateOf(AgentPreferences.getActiveFocusSessionId(context)) }
                    var focusTitle by remember { mutableStateOf(AgentPreferences.getActiveFocusTitle(context)) }
                    var focusBusy by remember { mutableStateOf(false) }
                    var nowTick by remember { mutableLongStateOf(System.currentTimeMillis()) }

                    LaunchedEffect(focusSyncVersion) {
                        focusRunning = AgentPreferences.isActiveFocusRunning(context)
                        focusEndsAt = AgentPreferences.getActiveFocusEndsAt(context)
                        focusStartedAt = AgentPreferences.getActiveFocusStartedAt(context)
                        focusMode = AgentPreferences.getActiveFocusMode(context)
                        focusPlannedMin = AgentPreferences.getActiveFocusPlannedMinutes(context)
                        focusSessionId = AgentPreferences.getActiveFocusSessionId(context)
                        focusTitle = AgentPreferences.getActiveFocusTitle(context)
                    }

                    LaunchedEffect(focusRunning) {
                        while (focusRunning) {
                            nowTick = System.currentTimeMillis()
                            delay(1_000L)
                        }
                    }

                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 6.dp),
                    ) {
                        Column(Modifier.padding(16.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    if (focusRunning) {
                                        InteractiveGateBuddy(
                                            size = 48.dp,
                                            baseMood = RobotMood.FOCUS,
                                            isVi = isVi,
                                        )
                                    }
                                    Text(
                                        tr("Quick Focus Timer", "Tập trung nhanh"),
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                }
                                if (focusRunning) {
                                    val isOpenEnded = focusMode == "open_ended"
                                    val displaySec = if (isOpenEnded && focusStartedAt > 0L) {
                                        ((nowTick - focusStartedAt).coerceAtLeast(0L) / 1000L).toInt()
                                    } else {
                                        ((focusEndsAt - nowTick).coerceAtLeast(0L) / 1000L).toInt()
                                    }
                                    val hrs = displaySec / 3600
                                    val mm = (displaySec % 3600) / 60
                                    val ss = displaySec % 60
                                    val clockText = if (hrs > 0) {
                                        "%d:%02d".format(hrs, mm)
                                    } else {
                                        "%02d:%02d".format(mm, ss)
                                    }
                                    val ringPrimary = MaterialTheme.colorScheme.primary
                                    val ringTrack = MaterialTheme.colorScheme.outline.copy(alpha = 0.45f)
                                    val denom = if (isOpenEnded) 3600f else (focusPlannedMin * 60f).coerceAtLeast(60f)
                                    val sweep = if (isOpenEnded) {
                                        (((displaySec % 3600).toFloat() / denom).coerceIn(0.04f, 1f)) * 360f
                                    } else {
                                        ((displaySec.toFloat() / denom).coerceIn(0.04f, 1f)) * 360f
                                    }
                                    Box(
                                        modifier = Modifier.size(62.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Canvas(modifier = Modifier.size(62.dp)) {
                                            val stroke = Stroke(width = 5.dp.toPx(), cap = StrokeCap.Round)
                                            drawArc(
                                                color = ringTrack,
                                                startAngle = -90f,
                                                sweepAngle = 360f,
                                                useCenter = false,
                                                style = stroke,
                                            )
                                            drawArc(
                                                color = ringPrimary,
                                                startAngle = -90f,
                                                sweepAngle = sweep,
                                                useCenter = false,
                                                style = stroke,
                                            )
                                        }
                                        Text(
                                            text = clockText,
                                            style = MaterialTheme.typography.labelMedium,
                                            fontWeight = FontWeight.Bold,
                                            color = ringPrimary,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                    }
                                }
                            }
                            Spacer(Modifier.height(4.dp))
                            val cleanFocusTitle = focusTitle?.takeIf {
                                it.isNotBlank() && !it.equals("null", ignoreCase = true)
                            }
                            Text(
                                text = if (focusRunning) {
                                    cleanFocusTitle ?: tr("Deep Focus Sprint · Synced with Web", "Phiên tập trung sâu · Đồng bộ Web")
                                } else {
                                    tr("Start a synced focus block right from your phone.", "Bắt đầu phiên tập trung đồng bộ ngay trên điện thoại.")
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(Modifier.height(10.dp))
                            if (!focusRunning) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    listOf(
                                        15 to tr("Warm-up", "Khởi động"),
                                        25 to tr("Pomodoro", "Nhịp chuẩn"),
                                        50 to tr("Deep Work", "Tập trung sâu"),
                                    ).forEach { (mins, subtitle) ->
                                        Button(
                                            modifier = Modifier.weight(1f),
                                            enabled = !focusBusy,
                                            shape = RoundedCornerShape(14.dp),
                                            contentPadding = PaddingValues(horizontal = 6.dp, vertical = 10.dp),
                                            onClick = {
                                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                                focusBusy = true
                                                scope.launch {
                                                    try {
                                                        withContext(Dispatchers.IO) {
                                                            PlanSyncManager.startRemoteFocusSession(context, mins)
                                                            PlanSyncManager.syncRemoteFocusSession(context)
                                                        }
                                                        focusRunning = AgentPreferences.isActiveFocusRunning(context)
                                                        focusEndsAt = AgentPreferences.getActiveFocusEndsAt(context)
                                                        focusSessionId = AgentPreferences.getActiveFocusSessionId(context)
                                                        focusTitle = AgentPreferences.getActiveFocusTitle(context)
                                                        focusSyncVersion += 1
                                                    } finally {
                                                        focusBusy = false
                                                    }
                                                }
                                            },
                                        ) {
                                            Column(horizontalAlignment = Alignment.CenterHorizontally) {
                                                Text(
                                                    tr("${mins}m Focus", "Tập trung ${mins}p"),
                                                    style = MaterialTheme.typography.labelLarge,
                                                    fontWeight = FontWeight.SemiBold,
                                                    maxLines = 1,
                                                    softWrap = false,
                                                )
                                                Text(
                                                    subtitle,
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.8f),
                                                    maxLines = 1,
                                                    softWrap = false,
                                                )
                                            }
                                        }
                                    }
                                }
                            } else {
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(
                                        enabled = !focusBusy && !focusSessionId.isNullOrBlank(),
                                        onClick = {
                                            val sid = focusSessionId ?: return@Button
                                            focusBusy = true
                                            scope.launch {
                                                try {
                                                    withContext(Dispatchers.IO) {
                                                        PlanSyncManager.updateRemoteFocusSession(context, "complete", sid)
                                                        PlanSyncManager.syncRemoteFocusSession(context)
                                                    }
                                                    focusRunning = AgentPreferences.isActiveFocusRunning(context)
                                                    focusSessionId = AgentPreferences.getActiveFocusSessionId(context)
                                                    syncPlanFromWeb()
                                                } finally {
                                                    focusBusy = false
                                                }
                                            }
                                        },
                                    ) {
                                        Text(tr("Complete", "Hoàn thành"))
                                    }
                                    OutlinedButton(
                                        enabled = !focusBusy && !focusSessionId.isNullOrBlank(),
                                        onClick = {
                                            val sid = focusSessionId ?: return@OutlinedButton
                                            focusBusy = true
                                            scope.launch {
                                                try {
                                                    withContext(Dispatchers.IO) {
                                                        PlanSyncManager.updateRemoteFocusSession(context, "cancel", sid)
                                                        PlanSyncManager.syncRemoteFocusSession(context)
                                                    }
                                                    focusRunning = AgentPreferences.isActiveFocusRunning(context)
                                                    focusSessionId = AgentPreferences.getActiveFocusSessionId(context)
                                                } finally {
                                                    focusBusy = false
                                                }
                                            }
                                        },
                                    ) {
                                        Text(tr("Cancel", "Hủy"))
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (signedInEmail == null) {
                item {
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 6.dp),
                    ) {
                        Column(Modifier.padding(16.dp)) {
                            Text(tr("FocusGate Web Sync", "Đồng bộ Web FocusGate"), fontWeight = FontWeight.SemiBold)
                            Spacer(Modifier.height(4.dp))
                            Text(
                                tr(
                                    "Sign in with your FocusGate web account to sync today's planned tasks and unlock apps when all tasks are done.",
                                    "Đăng nhập tài khoản web FocusGate để đồng bộ kế hoạch hôm nay và mở khóa ứng dụng khi xong hết việc.",
                                ),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(Modifier.height(10.dp))
                            OutlinedTextField(
                                value = emailInput,
                                onValueChange = { emailInput = it },
                                label = { Text("Email") },
                                singleLine = true,
                                modifier = Modifier.fillMaxWidth(),
                            )
                            Spacer(Modifier.height(8.dp))
                            OutlinedTextField(
                                value = passwordInput,
                                onValueChange = { passwordInput = it },
                                label = { Text(tr("Password", "Mật khẩu")) },
                                singleLine = true,
                                visualTransformation = PasswordVisualTransformation(),
                                modifier = Modifier.fillMaxWidth(),
                            )
                            if (syncError != null) {
                                Text(
                                    syncError!!,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.error,
                                    modifier = Modifier.padding(top = 6.dp),
                                )
                            }
                            Button(
                                onClick = ::signInToWeb,
                                enabled = !planSyncBusy,
                                modifier = Modifier.padding(top = 10.dp),
                            ) {
                                Text(
                                    if (planSyncBusy) {
                                        tr("Signing in...", "Đang đăng nhập...")
                                    } else {
                                        tr("Sign in & Sync", "Đăng nhập & Đồng bộ")
                                    },
                                )
                            }
                        }
                    }
                }
            }

            if (signedInEmail != null) {
                item {
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 6.dp),
                    ) {
                        Column(Modifier.padding(16.dp)) {
                            val currentPlan = planSnapshot?.plan
                            val openWebTasks = planSnapshot?.openTasks.orEmpty()
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    if (currentPlan != null && currentPlan.tasks.isNotEmpty()) {
                                        tr("Today's Planned Tasks", "Kế hoạch hôm nay")
                                    } else if (openWebTasks.isNotEmpty()) {
                                        tr(
                                            "Open Web Tasks (${openWebTasks.size})",
                                            "Nhiệm vụ đang mở (${openWebTasks.size})",
                                        )
                                    } else {
                                        tr("Today's Planned Tasks", "Kế hoạch hôm nay")
                                    },
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.weight(1f),
                                )
                                if (currentPlan != null && currentPlan.allTasksTotal > 0) {
                                    Text(
                                        "${currentPlan.allTasksCompleted}/${currentPlan.allTasksTotal}",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = if (currentPlan.allCompleted) {
                                            MaterialTheme.colorScheme.primary
                                        } else {
                                            MaterialTheme.colorScheme.onSurfaceVariant
                                        },
                                    )
                                }
                                TextButton(
                                    onClick = { showAddTaskDialog = true },
                                    enabled = !planSyncBusy,
                                ) {
                                    Text(tr("+ Add", "+ Thêm"))
                                }
                            }
                            Spacer(Modifier.height(6.dp))
                            when {
                                (currentPlan == null || currentPlan.tasks.isEmpty()) && openWebTasks.isEmpty() -> {
                                    Text(
                                        tr(
                                            "No tasks in today's plan yet. Build today's plan from habits & Must-Dos, or add tasks on FocusGate Web.",
                                            "Chưa có nhiệm vụ trong kế hoạch hôm nay. Bạn có thể tạo tự động từ thói quen & việc Bắt buộc, hoặc thêm trên Web.",
                                        ),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                    Spacer(Modifier.height(8.dp))
                                    LazyRow(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        modifier = Modifier.padding(bottom = 8.dp),
                                    ) {
                                        val quickSuggestions = listOf(
                                            tr("Meditate 10m", "Thiền 10p"),
                                            tr("Read 20m", "Đọc sách 20p"),
                                            tr("Exercise 30m", "Tập thể dục 30p"),
                                        )
                                        items(quickSuggestions) { title ->
                                            FilterChip(
                                                selected = false,
                                                onClick = {
                                                    newTaskTitle = title
                                                    newTaskKind = "must_do"
                                                    showAddTaskDialog = true
                                                },
                                                label = { Text("+ $title") },
                                            )
                                        }
                                    }
                                    Button(
                                        enabled = !planSyncBusy,
                                        onClick = {
                                            planSyncBusy = true
                                            syncError = null
                                            scope.launch {
                                                try {
                                                    val snap = withContext(Dispatchers.IO) {
                                                        PlanSyncManager.buildTodayPlanAndSync(context)
                                                    }
                                                    planSnapshot = snap
                                                    planUnlocked = snap.unlocked
                                                    language = AgentPreferences.getLanguage(context)
                                                } catch (t: Throwable) {
                                                    syncError = t.message ?: tr("Could not build plan", "Không thể lập kế hoạch")
                                                } finally {
                                                    planSyncBusy = false
                                                }
                                            }
                                        },
                                    ) {
                                        Text(
                                            if (planSyncBusy) {
                                                tr("Building...", "Đang tạo...")
                                            } else {
                                                tr("Build Today's Plan", "Lập kế hoạch hôm nay")
                                            },
                                        )
                                    }
                                }
                                (currentPlan == null || currentPlan.tasks.isEmpty()) && openWebTasks.isNotEmpty() -> {
                                    Text(
                                        "Not added to Today's Plan yet — go to Planner on Web to lock them in today's gate:",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.padding(bottom = 6.dp),
                                    )
                                    openWebTasks.take(10).forEach { task ->
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(vertical = 4.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Column(Modifier.weight(1f)) {
                                                Text(
                                                    task.title,
                                                    style = MaterialTheme.typography.bodyMedium,
                                                    fontWeight = FontWeight.Medium,
                                                    maxLines = 2,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                                val meta = buildString {
                                                    append(
                                                        when (task.kind) {
                                                            "must_do" -> "Must do"
                                                            "should_do" -> "Should do"
                                                            else -> "Bonus"
                                                        },
                                                    )
                                                    if (task.requiredFocusMinutes > 0) {
                                                        append(tr(" • Focus ${task.requiredFocusMinutes}m", " • Tập trung ${task.requiredFocusMinutes}p"))
                                                    }
                                                }
                                                Text(
                                                    meta,
                                                    style = MaterialTheme.typography.bodySmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                )
                                            }
                                        }
                                    }
                                    Spacer(Modifier.height(8.dp))
                                    LazyRow(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        modifier = Modifier.padding(bottom = 8.dp),
                                    ) {
                                        val quickSuggestions = listOf(
                                            tr("Meditate 10m", "Thiền 10p"),
                                            tr("Read 20m", "Đọc sách 20p"),
                                            tr("Exercise 30m", "Tập thể dục 30p"),
                                        )
                                        items(quickSuggestions) { title ->
                                            FilterChip(
                                                selected = false,
                                                onClick = {
                                                    newTaskTitle = title
                                                    newTaskKind = "must_do"
                                                    showAddTaskDialog = true
                                                },
                                                label = { Text("+ $title") },
                                            )
                                        }
                                    }
                                    Button(
                                        enabled = !planSyncBusy,
                                        onClick = {
                                            planSyncBusy = true
                                            syncError = null
                                            scope.launch {
                                                try {
                                                    val snap = withContext(Dispatchers.IO) {
                                                        PlanSyncManager.buildTodayPlanAndSync(context)
                                                    }
                                                    planSnapshot = snap
                                                    planUnlocked = snap.unlocked
                                                    language = AgentPreferences.getLanguage(context)
                                                } catch (t: Throwable) {
                                                    syncError = t.message ?: tr("Could not build plan", "Không thể lập kế hoạch")
                                                } finally {
                                                    planSyncBusy = false
                                                }
                                            }
                                        },
                                    ) {
                                        Text(
                                            if (planSyncBusy) {
                                                tr("Building...", "Đang tạo...")
                                            } else {
                                                tr("Build Today's Plan", "Lập kế hoạch hôm nay")
                                            },
                                        )
                                    }
                                }
                                currentPlan != null -> {
                                    if (currentPlan.allTasksTotal > 0) {
                                        val progressFrac = (currentPlan.allTasksCompleted.toFloat() / currentPlan.allTasksTotal.toFloat()).coerceIn(0f, 1f)
                                        LinearProgressIndicator(
                                            progress = { progressFrac },
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .height(5.dp)
                                                .clip(RoundedCornerShape(999.dp)),
                                            color = if (currentPlan.allCompleted) Color(0xFF34D399) else MaterialTheme.colorScheme.primary,
                                        )
                                        Spacer(Modifier.height(8.dp))
                                    }
                                    var todayFilter by remember { mutableStateOf("all") }
                                    val allCount = currentPlan.tasks.size
                                    val mustDoCount = currentPlan.tasks.count { it.kind == "must_do" }
                                    val pendingCount = currentPlan.tasks.count { it.status != "completed" }
                                    Row(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        modifier = Modifier.padding(bottom = 6.dp),
                                    ) {
                                        FilterChip(
                                            selected = todayFilter == "all",
                                            onClick = { todayFilter = "all" },
                                            label = { Text("${tr("All", "Tất cả")} ($allCount)") },
                                        )
                                        FilterChip(
                                            selected = todayFilter == "must_do",
                                            onClick = { todayFilter = "must_do" },
                                            label = { Text("${tr("Must do", "Bắt buộc")} ($mustDoCount)") },
                                        )
                                        FilterChip(
                                            selected = todayFilter == "pending",
                                            onClick = { todayFilter = "pending" },
                                            label = { Text("${tr("Pending", "Chưa xong")} ($pendingCount)") },
                                        )
                                    }
                                    val filteredSource = when (todayFilter) {
                                        "must_do" -> currentPlan.tasks.filter { it.kind == "must_do" }
                                        "pending" -> currentPlan.tasks.filter { it.status != "completed" }
                                        else -> currentPlan.tasks
                                    }
                                    val pendingTasks = filteredSource.filter { it.status != "completed" }
                                    val completedTasks = filteredSource.filter { it.status == "completed" }
                                    val orderedTasks = if (showCompletedTodayTasks) {
                                        pendingTasks + completedTasks
                                    } else {
                                        pendingTasks
                                    }
                                    orderedTasks.forEachIndexed { idx, task ->
                                        androidx.compose.runtime.key(task.planTaskId) {
                                        val isDone = task.status == "completed"
                                        val dotColor = when (task.kind) {
                                            "must_do" -> MaterialTheme.colorScheme.primary
                                            "should_do" -> Color(0xFFD97706)
                                            else -> Color(0xFF10B981)
                                        }
                                        val taskRowContent: @Composable () -> Unit = {
                                            Row(
                                                modifier = Modifier
                                                    .fillMaxWidth()
                                                    .background(MaterialTheme.colorScheme.surfaceContainerHighest)
                                                    .padding(vertical = 8.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                            ) {
                                                Box(
                                                    modifier = Modifier
                                                        .width(3.5.dp)
                                                        .height(34.dp)
                                                        .clip(RoundedCornerShape(999.dp))
                                                        .background(if (isDone) Color(0xFF34D399) else dotColor),
                                                )
                                                Spacer(Modifier.width(10.dp))
                                                Column(Modifier.weight(1f)) {
                                                    Text(
                                                        task.title,
                                                        style = MaterialTheme.typography.bodyMedium,
                                                        fontWeight = if (isDone) FontWeight.Normal else FontWeight.Medium,
                                                        color = if (isDone) {
                                                            MaterialTheme.colorScheme.onSurfaceVariant
                                                        } else {
                                                            MaterialTheme.colorScheme.onSurface
                                                        },
                                                        textDecoration = if (isDone) TextDecoration.LineThrough else TextDecoration.None,
                                                        maxLines = 2,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                    val meta = buildString {
                                                        append(
                                                            when (task.kind) {
                                                                "must_do" -> tr("Must do", "Bắt buộc")
                                                                "should_do" -> tr("Should do", "Nên làm")
                                                                else -> tr("Bonus", "Thưởng")
                                                            },
                                                        )
                                                        if (task.requiredFocusMinutes > 0) {
                                                            append(tr(" • Focus ${task.focusDone}/${task.requiredFocusMinutes}m", " • Tập trung ${task.focusDone}/${task.requiredFocusMinutes}p"))
                                                        }
                                                    }
                                                    Text(
                                                        meta,
                                                        style = MaterialTheme.typography.bodySmall,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                    )
                                                    if (!isDone && task.requiredFocusMinutes > 0) {
                                                        val pct = (task.focusDone.toFloat() / task.requiredFocusMinutes.toFloat()).coerceIn(0f, 1f)
                                                        LinearProgressIndicator(
                                                            progress = { pct },
                                                            modifier = Modifier
                                                                .fillMaxWidth(0.72f)
                                                                .padding(top = 5.dp)
                                                                .height(3.5.dp)
                                                                .clip(RoundedCornerShape(999.dp)),
                                                            color = if (pct >= 1f) Color(0xFF10B981) else dotColor,
                                                            trackColor = MaterialTheme.colorScheme.surfaceVariant,
                                                        )
                                                    }
                                                }
                                                Spacer(Modifier.width(8.dp))
                                                if (isDone) {
                                                    Box(
                                                        modifier = Modifier
                                                            .clip(RoundedCornerShape(999.dp))
                                                            .background(Color(0x1F34D399))
                                                            .padding(horizontal = 10.dp, vertical = 5.dp),
                                                    ) {
                                                        Text(
                                                            tr("✓ Done", "✓ Đã xong"),
                                                            style = MaterialTheme.typography.labelMedium,
                                                            color = Color(0xFF34D399),
                                                            fontWeight = FontWeight.SemiBold,
                                                            maxLines = 1,
                                                            softWrap = false,
                                                        )
                                                    }
                                                } else {
                                                    Row(
                                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                        verticalAlignment = Alignment.CenterVertically,
                                                    ) {
                                                        Surface(
                                                            shape = RoundedCornerShape(999.dp),
                                                            color = MaterialTheme.colorScheme.primaryContainer,
                                                            onClick = {
                                                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                                                scope.launch {
                                                                    withContext(Dispatchers.IO) {
                                                                        PlanSyncManager.startRemoteFocusSession(context, 25)
                                                                        PlanSyncManager.syncRemoteFocusSession(context)
                                                                    }
                                                                    focusSyncVersion += 1
                                                                }
                                                            },
                                                        ) {
                                                            Text(
                                                                text = "▶",
                                                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 7.dp),
                                                                style = MaterialTheme.typography.labelMedium,
                                                                color = MaterialTheme.colorScheme.onPrimaryContainer,
                                                            )
                                                        }
                                                        OutlinedButton(
                                                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                                                            onClick = { completeTaskFromPhone(task.planTaskId) },
                                                            enabled = completingTaskId == null,
                                                        ) {
                                                            Text(
                                                                if (completingTaskId == task.planTaskId) "..." else tr("Done", "Xong"),
                                                                maxLines = 1,
                                                                softWrap = false,
                                                            )
                                                        }
                                                    }
                                                }
                                            }
                                        }
                                        if (!isDone) {
                                            val currentTask by androidx.compose.runtime.rememberUpdatedState(task)
                                            val currentCompletingId by androidx.compose.runtime.rememberUpdatedState(completingTaskId)
                                            val swipeState = rememberSwipeToDismissBoxState(
                                                confirmValueChange = { value ->
                                                    if (value == SwipeToDismissBoxValue.StartToEnd && currentCompletingId == null) {
                                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                                        completeTaskFromPhone(currentTask.planTaskId)
                                                    } else if (value == SwipeToDismissBoxValue.EndToStart) {
                                                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                                        val endsAt = System.currentTimeMillis() + 25 * 60_000L
                                                        AgentPreferences.setActiveFocusRunning(context, true)
                                                        AgentPreferences.setActiveFocusEndsAt(context, endsAt)
                                                        AgentPreferences.setActiveFocusTitle(context, currentTask.title)
                                                        Notifications.showLiveFocusNotification(
                                                            context = context,
                                                            taskTitle = currentTask.title,
                                                            endsAtEpochMs = endsAt,
                                                            isPaused = false,
                                                        )
                                                        showSanctuaryFullscreen = true
                                                    }
                                                    false
                                                },
                                            )
                                            SwipeToDismissBox(
                                                state = swipeState,
                                                enableDismissFromEndToStart = true,
                                                backgroundContent = {
                                                    val swipingRight = swipeState.dismissDirection == SwipeToDismissBoxValue.StartToEnd
                                                    val swipingLeft = swipeState.dismissDirection == SwipeToDismissBoxValue.EndToStart
                                                    val swipeBg by animateColorAsState(
                                                        targetValue = when {
                                                            swipingRight -> Color(0xFF10B981).copy(alpha = 0.22f)
                                                            swipingLeft -> MaterialTheme.colorScheme.primaryContainer
                                                            else -> Color.Transparent
                                                        },
                                                        animationSpec = tween(durationMillis = 160),
                                                        label = "task_swipe_bg",
                                                    )
                                                    Box(
                                                        modifier = Modifier
                                                            .fillMaxSize()
                                                            .clip(RoundedCornerShape(14.dp))
                                                            .background(swipeBg)
                                                            .padding(horizontal = 16.dp),
                                                        contentAlignment = if (swipingLeft) Alignment.CenterEnd else Alignment.CenterStart,
                                                    ) {
                                                        if (swipingRight) {
                                                            Surface(
                                                                shape = RoundedCornerShape(99.dp),
                                                                color = Color(0xFF10B981),
                                                            ) {
                                                                Text(
                                                                    tr("✓ Complete", "✓ Hoàn thành"),
                                                                    style = MaterialTheme.typography.labelMedium,
                                                                    color = Color.White,
                                                                    fontWeight = FontWeight.Bold,
                                                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                                                                )
                                                            }
                                                        } else if (swipingLeft) {
                                                            Surface(
                                                                shape = RoundedCornerShape(99.dp),
                                                                color = MaterialTheme.colorScheme.primary,
                                                            ) {
                                                                Text(
                                                                    tr("⚡ Focus 25m", "⚡ Tập trung 25p"),
                                                                    style = MaterialTheme.typography.labelMedium,
                                                                    color = MaterialTheme.colorScheme.onPrimary,
                                                                    fontWeight = FontWeight.Bold,
                                                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                                                                )
                                                            }
                                                        }
                                                    }
                                                },
                                                content = { taskRowContent() },
                                            )
                                        } else {
                                            taskRowContent()
                                        }
                                        if (idx < orderedTasks.lastIndex) {
                                            HorizontalDivider(
                                                thickness = 0.5.dp,
                                                color = MaterialTheme.colorScheme.outline.copy(alpha = 0.45f),
                                            )
                                        }
                                        } // end key(task.planTaskId)
                                    }

                                    if (completedTasks.isNotEmpty()) {
                                        TextButton(
                                            onClick = { showCompletedTodayTasks = !showCompletedTodayTasks },
                                            modifier = Modifier.padding(top = 2.dp),
                                        ) {
                                            Text(
                                                if (showCompletedTodayTasks) {
                                                    tr(
                                                        "Hide completed (${completedTasks.size}) ▴",
                                                        "Ẩn việc đã xong (${completedTasks.size}) ▴",
                                                    )
                                                } else {
                                                    tr(
                                                        "Completed (${completedTasks.size}) ▾",
                                                        "Đã hoàn thành (${completedTasks.size} việc) ▾",
                                                    )
                                                },
                                                color = Color(0xFF34D399),
                                                style = MaterialTheme.typography.labelMedium,
                                            )
                                        }
                                    }

                                    val mustDos = currentPlan.tasks.filter { it.kind == "must_do" }
                                    val allMustDosDone = mustDos.isNotEmpty() && mustDos.all { it.status == "completed" }
                                    if ((currentPlan.status == "draft" || currentPlan.status == "confirmed") && mustDos.isNotEmpty()) {
                                        Spacer(Modifier.height(10.dp))
                                        Button(
                                            enabled = !planSyncBusy,
                                            onClick = {
                                                planSyncBusy = true
                                                syncError = null
                                                scope.launch {
                                                    try {
                                                        val snap = withContext(Dispatchers.IO) {
                                                            PlanSyncManager.confirmAndActivatePlanAndSync(context)
                                                        }
                                                        planSnapshot = snap
                                                        planUnlocked = snap.unlocked
                                                        banner = tr(
                                                            "Today's plan confirmed and started.",
                                                            "Đã chốt và bắt đầu kế hoạch hôm nay.",
                                                        )
                                                    } catch (t: Throwable) {
                                                        syncError = t.message ?: tr("Could not start plan", "Không thể bắt đầu kế hoạch")
                                                    } finally {
                                                        planSyncBusy = false
                                                    }
                                                }
                                            },
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            Text(tr("Confirm & Start Plan", "Xác nhận & bắt đầu kế hoạch"))
                                        }
                                    } else if (currentPlan.status == "active" && allMustDosDone) {
                                        Spacer(Modifier.height(10.dp))
                                        Button(
                                            enabled = !planSyncBusy,
                                            onClick = {
                                                planSyncBusy = true
                                                syncError = null
                                                scope.launch {
                                                    try {
                                                        val (snap, granted) = withContext(Dispatchers.IO) {
                                                            PlanSyncManager.completePlanAndClaimAndSync(context)
                                                        }
                                                        planSnapshot = snap
                                                        planUnlocked = snap.unlocked
                                                        banner = if (granted > 0) {
                                                            tr(
                                                                "Day completed! Unlocked with +${granted}m reward.",
                                                                "Hoàn thành ngày! Đã nhận +${granted} phút thưởng.",
                                                            )
                                                        } else {
                                                            tr(
                                                                "Today's plan completed!",
                                                                "Đã hoàn thành kế hoạch hôm nay!",
                                                            )
                                                        }
                                                    } catch (t: Throwable) {
                                                        syncError = t.message ?: tr("Could not complete day", "Không thể chốt hoàn thành ngày")
                                                    } finally {
                                                        planSyncBusy = false
                                                    }
                                                }
                                            },
                                            modifier = Modifier.fillMaxWidth(),
                                        ) {
                                            Text(tr("Finish Day & Claim Reward", "Hoàn thành ngày & nhận thưởng"))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (signedInEmail != null) {
                item {
                    RankSummaryCard(
                        snapshot = rankState.snapshot,
                        isVi = isVi,
                        loading = rankState.loading,
                        stale = rankState.stale,
                        errorMessage = rankState.error,
                        lastSyncLabel = rankState.lastSyncLabel(),
                        statusKind = rankState.statusKind,
                        onRefresh = { scope.launch { rankState.refresh() } },
                        onOpenWeb = {
                            activeHubRoute = HubDestination.RANK
                        },
                        modifier = Modifier.padding(horizontal = 16.dp, vertical = 6.dp),
                    )
                }
                item {
                    LaunchedEffect(planSyncBusy) {
                        language = AgentPreferences.getLanguage(context)
                    }
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 6.dp),
                    ) {
                        Column(Modifier.padding(16.dp)) {
                            Text(
                                tr("Daily Health Quick-Log", "Ghi nhanh sức khỏe hôm nay"),
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                tr(
                                    "Log today's steps, active calories, sleep hours, and weight directly to FocusGate Web.",
                                    "Lưu số bước, calo vận động, giờ ngủ và cân nặng hôm nay lên web FocusGate.",
                                ),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 2.dp),
                            )
                            Spacer(Modifier.height(10.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                OutlinedTextField(
                                    value = healthStepsInput,
                                    onValueChange = { healthStepsInput = it },
                                    label = { Text(tr("Steps", "Bước chân")) },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                OutlinedTextField(
                                    value = healthCaloriesInput,
                                    onValueChange = { healthCaloriesInput = it },
                                    label = { Text(tr("Calories (kcal)", "Calo (kcal)")) },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            Spacer(Modifier.height(8.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                OutlinedTextField(
                                    value = healthSleepInput,
                                    onValueChange = { healthSleepInput = it },
                                    label = { Text(tr("Sleep (hours)", "Ngủ (giờ)")) },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                                OutlinedTextField(
                                    value = healthWeightInput,
                                    onValueChange = { healthWeightInput = it },
                                    label = { Text(tr("Weight (kg)", "Cân nặng (kg)")) },
                                    singleLine = true,
                                    modifier = Modifier.weight(1f),
                                )
                            }
                            healthSyncMessage?.let { msg ->
                                Text(
                                    msg,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.primary,
                                    modifier = Modifier.padding(top = 6.dp),
                                )
                            }
                            Spacer(Modifier.height(10.dp))
                            Button(
                                enabled = !healthSyncBusy,
                                onClick = {
                                    val steps = healthStepsInput.trim().toIntOrNull() ?: 0
                                    val calories = healthCaloriesInput.trim().toIntOrNull() ?: 0
                                    val sleepHours = healthSleepInput.trim().replace(',', '.').toDoubleOrNull() ?: 0.0
                                    val sleepMinutes = kotlin.math.round(sleepHours * 60.0).toInt().coerceIn(0, 1440)
                                    val weightKg = healthWeightInput.trim().replace(',', '.').toDoubleOrNull()
                                    healthSyncBusy = true
                                    healthSyncMessage = null
                                    scope.launch {
                                        try {
                                            withContext(Dispatchers.IO) {
                                                PlanSyncManager.saveHealthMetricAndSync(
                                                    context = context,
                                                    steps = steps,
                                                    activeCalories = calories,
                                                    sleepMinutes = sleepMinutes,
                                                    weightKg = weightKg,
                                                )
                                            }
                                            healthSyncMessage = tr(
                                                "Saved today's health log to FocusGate Web.",
                                                "Đã lưu chỉ số sức khỏe hôm nay lên web.",
                                            )
                                        } catch (t: Throwable) {
                                            healthSyncMessage = t.message ?: tr("Health sync failed", "Lưu sức khỏe thất bại")
                                        } finally {
                                            healthSyncBusy = false
                                        }
                                    }
                                },
                            ) {
                                Text(
                                    if (healthSyncBusy) {
                                        tr("Saving...", "Đang lưu...")
                                    } else {
                                        tr("Save Health Today", "Lưu sức khỏe hôm nay")
                                    },
                                )
                            }
                        }
                    }
                }
            }
            } // end HomeBottomTab.TODAY

            if (bottomTab == HomeBottomTab.PLAN) {
                item {
                    val currentPlan = planSnapshot?.plan
                    val openWebTasks = planSnapshot?.openTasks.orEmpty()
                    val baseUrl = AgentPreferences.DEFAULT_API_BASE_URL.trimEnd('/')
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 8.dp),
                    ) {
                        Column(
                            modifier = Modifier.padding(16.dp),
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = tr("Today's Plan & Tasks", "Kế hoạch & Việc hôm nay"),
                                        style = MaterialTheme.typography.titleMedium,
                                        fontWeight = FontWeight.Bold,
                                    )
                                    val doneCount = currentPlan?.allTasksCompleted ?: 0
                                    val totalCount = currentPlan?.allTasksTotal ?: 0
                                    Text(
                                        text = tr(
                                            "$doneCount/$totalCount planned done · ${openWebTasks.size} backlog",
                                            "Đã xong $doneCount/$totalCount việc · ${openWebTasks.size} việc chờ",
                                        ),
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Button(
                                    onClick = { showAddTaskDialog = true },
                                    shape = RoundedCornerShape(12.dp),
                                    contentPadding = PaddingValues(horizontal = 12.dp, vertical = 8.dp),
                                ) {
                                    Text(tr("+ Add", "+ Thêm"), maxLines = 1)
                                }
                            }

                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                OutlinedButton(
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(12.dp),
                                    onClick = {
                                        requestedWebUrl = "$baseUrl/tasks"
                                        requestedWebUrlVersion += 1
                                        activeHubRoute = HubDestination.WEB_TASKS
                                    },
                                ) {
                                    Text(tr("All Web Tasks", "Mở Web Tasks"), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                                OutlinedButton(
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(12.dp),
                                    onClick = {
                                        requestedWebUrl = "$baseUrl/planner"
                                        requestedWebUrlVersion += 1
                                        activeHubRoute = HubDestination.WEB_PLANNER
                                    },
                                ) {
                                    Text(tr("Web Planner", "Mở Web Planner"), maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }

                            if (currentPlan == null || currentPlan.tasks.isEmpty()) {
                                Text(
                                    text = tr(
                                        "No tasks in today's plan yet. Tap + Add or build automatically from habits & Must-Dos.",
                                        "Chưa có việc trong kế hoạch hôm nay. Chạm + Thêm hoặc lập tự động từ thói quen & Must-do.",
                                    ),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Button(
                                    enabled = !planSyncBusy && signedInEmail != null,
                                    onClick = {
                                        planSyncBusy = true
                                        syncError = null
                                        scope.launch {
                                            try {
                                                val snap = withContext(Dispatchers.IO) {
                                                    PlanSyncManager.buildTodayPlanAndSync(context)
                                                }
                                                planSnapshot = snap
                                                planUnlocked = snap.unlocked
                                            } catch (t: Throwable) {
                                                syncError = t.message ?: tr("Could not build plan", "Không thể lập kế hoạch")
                                            } finally {
                                                planSyncBusy = false
                                            }
                                        }
                                    },
                                ) {
                                    Text(tr("Build Today's Plan", "Lập kế hoạch hôm nay"))
                                }
                            } else {
                                currentPlan.tasks.forEach { task ->
                                    val isDone = task.status == "completed"
                                    Surface(
                                        modifier = Modifier.fillMaxWidth(),
                                        shape = RoundedCornerShape(14.dp),
                                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                                        border = BorderStroke(
                                            1.dp,
                                            MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f),
                                        ),
                                    ) {
                                        Row(
                                            modifier = Modifier
                                                .fillMaxWidth()
                                                .padding(horizontal = 12.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        ) {
                                            Column(modifier = Modifier.weight(1f)) {
                                                Text(
                                                    text = task.title,
                                                    style = MaterialTheme.typography.bodyMedium,
                                                    fontWeight = FontWeight.SemiBold,
                                                    textDecoration = if (isDone) TextDecoration.LineThrough else null,
                                                    color = if (isDone) MaterialTheme.colorScheme.onSurfaceVariant else MaterialTheme.colorScheme.onSurface,
                                                    maxLines = 2,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                                val kindLabel = when (task.kind) {
                                                    "must_do" -> "Must-do"
                                                    "should_do" -> "Should-do"
                                                    else -> "Bonus"
                                                }
                                                val focusMeta = if (task.requiredFocusMinutes > 0) {
                                                    " · ${task.focusDone}/${task.requiredFocusMinutes}p"
                                                } else ""
                                                Text(
                                                    text = "$kindLabel$focusMeta",
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                )
                                            }
                                            if (!isDone) {
                                                Button(
                                                    enabled = completingTaskId == null,
                                                    contentPadding = PaddingValues(horizontal = 10.dp, vertical = 4.dp),
                                                    onClick = { completeTaskFromPhone(task.planTaskId) },
                                                ) {
                                                    Text(
                                                        if (completingTaskId == task.planTaskId) "..." else tr("Done", "Xong"),
                                                        style = MaterialTheme.typography.labelSmall,
                                                    )
                                                }
                                            } else {
                                                Text(
                                                    "✓",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    color = Color(0xFF10B981),
                                                    fontWeight = FontWeight.Bold,
                                                )
                                            }
                                        }
                                    }
                                }
                            }

                            if (openWebTasks.isNotEmpty()) {
                                HorizontalDivider(modifier = Modifier.padding(vertical = 4.dp))
                                Text(
                                    text = tr("Backlog Tasks (${openWebTasks.size})", "Việc đang chờ (${openWebTasks.size})"),
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = FontWeight.Bold,
                                    color = MaterialTheme.colorScheme.primary,
                                )
                                openWebTasks.take(12).forEach { task ->
                                    Row(
                                        modifier = Modifier
                                            .fillMaxWidth()
                                            .padding(vertical = 3.dp),
                                        horizontalArrangement = Arrangement.SpaceBetween,
                                        verticalAlignment = Alignment.CenterVertically,
                                    ) {
                                        Text(
                                            text = "• ${task.title}",
                                            style = MaterialTheme.typography.bodySmall,
                                            modifier = Modifier.weight(1f),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        if (task.requiredFocusMinutes > 0) {
                                            Text(
                                                text = "${task.requiredFocusMinutes}m",
                                                style = MaterialTheme.typography.labelSmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            } // end HomeBottomTab.PLAN

            if (bottomTab == HomeBottomTab.GUARD) {
            if (!monitorEnabled) {
                item {
                    GuardOffStateCard(
                        isVi = isVi,
                        pendingCount = planSnapshot?.plan?.tasks?.count { it.kind == "must_do" && it.status != "completed" } ?: 0,
                        onRearm = { setMonitoring(true) },
                    )
                }
            }
            item {
                GuardShieldCard(
                    isVi = isVi,
                    summary = guardOverviewSummary,
                )
            }
            item {
                GuardBudgetCard(
                    isVi = isVi,
                    budgetMinutes = entertainmentBudgetMinutes,
                    remainingMinutes = entertainmentRemainingMinutes,
                    spentMinutes = entertainmentSpentMinutes,
                )
            }
            item {
                GuardSettingsCard(
                    isVi = isVi,
                    strongGateEnabled = strongGateEnabled,
                    notifyPartner = guardNotifyPartner,
                    onStrongGateChange = { checked ->
                        strongGateEnabled = checked
                        AgentPreferences.setStrongGateEnabled(context, checked)
                    },
                    onNotifyPartnerChange = { checked ->
                        guardNotifyPartner = checked
                        AgentPreferences.setGuardNotifyPartner(context, checked)
                    },
                )
            }
            item {
                PartnersCard(
                    isVi = isVi,
                    refreshKey = lastSyncedAtMs,
                )
            }
            item {
                // FocusGate 37.0: Guard Shield Status Hero Card
                val gateOpenNow = planSnapshot?.plan?.status == "completed" ||
                    (planSnapshot?.plan?.tasks?.filter { it.kind == "must_do" }?.let { m ->
                        m.isNotEmpty() && m.all { it.status == "completed" }
                    } == true)
                val shieldAccent = if (gateOpenNow) Color(0xFF10B981) else MaterialTheme.colorScheme.primary
                Surface(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                    shape = RoundedCornerShape(20.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerHighest,
                    border = BorderStroke(1.dp, shieldAccent.copy(alpha = 0.35f)),
                ) {
                    Column(modifier = Modifier.padding(horizontal = 16.dp, vertical = 14.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = if (gateOpenNow) {
                                        tr("🔓 Gate Open · Free Leisure", "🔓 Cổng đang mở · Tự do giải trí")
                                    } else {
                                        tr("🛡️ Shield Active (${pendingBlocked.size} apps)", "🛡️ Khiên đang bật (${pendingBlocked.size} app)")
                                    },
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = shieldAccent,
                                )
                                Text(
                                    text = if (gateOpenNow) {
                                        tr("Today's commitment is complete. Enjoy your earned time.", "Bạn đã hoàn thành cam kết hôm nay. Hãy tận hưởng thời gian thưởng.")
                                    } else {
                                        tr("Distracting apps stay paused until today's Must-dos finish.", "Các ứng dụng gây xao nhãng đang tạm khóa đến khi xong việc Bắt buộc.")
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(top = 2.dp),
                                )
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            val usageOk = PermissionChecks.hasUsageAccess(context)
                            val overlayOk = PermissionChecks.hasOverlayAccess(context)
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = (if (usageOk) Color(0xFF10B981) else Color(0xFFEF4444)).copy(alpha = 0.14f),
                            ) {
                                Text(
                                    text = if (usageOk) tr("✓ Usage Access", "✓ Quyền sử dụng") else tr("✕ Usage Access", "✕ Thiếu Quyền SD"),
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (usageOk) Color(0xFF10B981) else Color(0xFFEF4444),
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                )
                            }
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = (if (overlayOk) Color(0xFF10B981) else Color(0xFFEF4444)).copy(alpha = 0.14f),
                            ) {
                                Text(
                                    text = if (overlayOk) tr("✓ Overlay", "✓ Hiển thị trên app") else tr("✕ Overlay", "✕ Thiếu Overlay"),
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (overlayOk) Color(0xFF10B981) else Color(0xFFEF4444),
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                )
                            }
                        }
                    }
                }
            }
            item {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Surface(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerHighest,
                    ) {
                        Column(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Text(
                                text = "${pendingBlocked.size}",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.primary,
                            )
                            Text(
                                text = tr("Blocked", "App chặn"),
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                            )
                        }
                    }
                    Surface(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerHighest,
                    ) {
                        Column(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Text(
                                text = if (isVi) "${earnedMinutesBalance}p" else "${earnedMinutesBalance}m",
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.primary,
                            )
                            Text(
                                text = tr("Earned", "Quỹ thưởng"),
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                            )
                        }
                    }
                    Surface(
                        modifier = Modifier.weight(1f),
                        shape = RoundedCornerShape(14.dp),
                        color = if (planUnlocked) Color(0x1F10B981) else MaterialTheme.colorScheme.surfaceContainerHighest,
                    ) {
                        Column(
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                        ) {
                            Text(
                                text = if (planUnlocked) tr("Open", "Đã mở") else tr("Locked", "Đang khóa"),
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                                color = if (planUnlocked) Color(0xFF047857) else MaterialTheme.colorScheme.primary,
                                maxLines = 1,
                            )
                            Text(
                                text = tr("Gate", "Cổng"),
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
            item {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                ) {
                    Column(Modifier.padding(16.dp)) {
                        Text(
                            tr("Appearance · Theme Studio", "Giao diện · 5 Bảng màu"),
                            fontWeight = FontWeight.SemiBold,
                        )
                        Spacer(Modifier.height(4.dp))
                        Text(
                            tr(
                                "Pick a signature color mood for FocusGate.",
                                "Chọn phong cách màu sắc bạn yêu thích cho FocusGate.",
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Spacer(Modifier.height(10.dp))
                        val presets = listOf(
                            Triple("auto", tr("Auto", "Tự động"), Color(0xFF78716C)),
                            Triple("crimson", "Crimson", Color(0xFFB91C1C)),
                            Triple("espresso", "Espresso", Color(0xFF28181A)),
                            Triple("obsidian", "Obsidian OLED", Color(0xFF07070A)),
                            Triple("matcha", "Kyoto Matcha", Color(0xFF3F6A49)),
                            Triple("nordic", "Nordic Slate", Color(0xFF3B82F6)),
                        )
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(presets) { (id, label, swatch) ->
                                FilterChip(
                                    selected = themePreset == id,
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        onThemePresetChange(id)
                                    },
                                    leadingIcon = {
                                        Box(
                                            modifier = Modifier
                                                .size(10.dp)
                                                .clip(RoundedCornerShape(999.dp))
                                                .background(swatch),
                                        )
                                    },
                                    label = { Text(label) },
                                )
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Text(
                                text = tr("Language", "Ngôn ngữ"),
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.Medium,
                            )
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                FilterChip(
                                    selected = isVi,
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        AgentPreferences.setLanguage(context, "vi")
                                        language = "vi"
                                    },
                                    label = { Text("Tiếng Việt") },
                                )
                                FilterChip(
                                    selected = !isVi,
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        AgentPreferences.setLanguage(context, "en")
                                        language = "en"
                                    },
                                    label = { Text("English") },
                                )
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f).padding(end = 10.dp)) {
                                Text(
                                    text = tr("Auto Obsidian OLED after 22:00", "Tự bật Obsidian OLED sau 22:00"),
                                    style = MaterialTheme.typography.labelMedium,
                                    fontWeight = FontWeight.Medium,
                                )
                                Text(
                                    text = tr("Protects eyes and saves AMOLED battery overnight.", "Bảo vệ mắt và tiết kiệm pin AMOLED vào ban đêm."),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Switch(
                                checked = autoNightOled,
                                onCheckedChange = { enabled ->
                                    autoNightOled = enabled
                                    AgentPreferences.setAutoNightOledEnabled(context, enabled)
                                    if (enabled) {
                                        val hr = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
                                        if (hr >= 22 || hr < 6) onThemePresetChange("obsidian")
                                    }
                                },
                            )
                        }
                    }
                }
            }
            if (signedInEmail != null) {
                item {
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 6.dp),
                    ) {
                        Column(Modifier.padding(16.dp)) {
                            Text(tr("Account & Sync", "Tài khoản & Đồng bộ"), fontWeight = FontWeight.SemiBold)
                            Spacer(Modifier.height(4.dp))
                            Text(
                                tr("Signed in as $signedInEmail", "Đang đăng nhập: $signedInEmail"),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(Modifier.height(8.dp))
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                OutlinedButton(
                                    onClick = ::syncPlanFromWeb,
                                    enabled = !planSyncBusy,
                                ) {
                                    Text(if (planSyncBusy) "..." else tr("Sync now", "Đồng bộ ngay"))
                                }
                                TextButton(onClick = ::signOutFromWeb) {
                                    Text(tr("Sign out", "Đăng xuất"))
                                }
                            }
                        }
                    }
                }
                item {
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 4.dp),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                        ) {
                            Text(
                                tr("Emergency Unlock Friction", "Ma sát khi mở khẩn cấp"),
                                fontWeight = FontWeight.Medium,
                            )
                            Text(
                                if (strictFrictionMode) {
                                    tr(
                                        "Strict: must type commitment phrase before emergency-unlock.",
                                        "Nghiêm ngặt: bắt buộc gõ câu cam kết trước khi xin mở khẩn cấp.",
                                    )
                                } else {
                                    tr(
                                        "Standard: 30s calm breathing countdown before unlock.",
                                        "Chuẩn: chờ đếm ngược 30 giây hít thở trước khi mở.",
                                    )
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Spacer(Modifier.height(10.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                FilterChip(
                                    selected = !strictFrictionMode,
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        strictFrictionMode = false
                                        AgentPreferences.setStrictFrictionMode(context, false)
                                    },
                                    label = {
                                        Text(
                                            tr("Standard · 30s", "Chuẩn · 30s thở"),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    },
                                )
                                FilterChip(
                                    selected = strictFrictionMode,
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        strictFrictionMode = true
                                        AgentPreferences.setStrictFrictionMode(context, true)
                                    },
                                    label = {
                                        Text(
                                            tr("Strict · Type phrase", "Nghiêm ngặt · Gõ cam kết"),
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    },
                                )
                            }
                        }
                    }
                }
                item {
                    // FocusGate 27.0: 1-Tap Deep Lock 1h for urgent deadlines
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 4.dp),
                    ) {
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(modifier = Modifier.weight(1f).padding(end = 10.dp)) {
                                Text(
                                    tr("Deep Lock · 1 Hour", "Khóa cứng nhanh · 1 giờ"),
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    tr(
                                        "Immediately locks distractions & launches a 60m sprint.",
                                        "Khóa ngay toàn bộ ứng dụng giải trí và chạy phiên 60p.",
                                    ),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Button(
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    val endsAt = System.currentTimeMillis() + 60 * 60_000L
                                    AgentPreferences.setMonitorEnabled(context, true)
                                    AgentPreferences.setActiveFocusRunning(context, true)
                                    AgentPreferences.setFlipFocusSessionActive(context, true)
                                    AgentPreferences.setActiveFocusEndsAt(context, endsAt)
                                    AgentPreferences.setActiveFocusTitle(
                                        context,
                                        tr("Deep Lock Sprint (60m)", "Khóa cứng tập trung (60p)"),
                                    )
                                    Notifications.showLiveFocusNotification(
                                        context = context,
                                        taskTitle = tr("Deep Lock (60m)", "Khóa cứng (60p)"),
                                        endsAtEpochMs = endsAt,
                                        isPaused = false,
                                    )
                                    FocusGateWidgetProvider.updateAll(context)
                                    focusSyncVersion += 1
                                    scope.launch {
                                        withContext(Dispatchers.IO) {
                                            runCatching { PlanSyncManager.startRemoteFocusSession(context, 60) }
                                        }
                                    }
                                    banner = tr("Deep Lock 1h activated!", "Đã bật Khóa cứng 1 giờ!")
                                },
                            ) {
                                Text(tr("Lock 1h", "Khóa 1h"), maxLines = 1)
                            }
                        }
                    }
                }
            }
            item {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                ) {
                    Column(Modifier.padding(16.dp)) {
                        Text(tr("Protection status", "Trạng thái bảo vệ"), fontWeight = FontWeight.SemiBold)
                        Spacer(Modifier.height(6.dp))
                        Text(
                            when (protection.level) {
                                ProtectionLevel.PROTECTED -> tr("Protected", "Đang bảo vệ")
                                ProtectionLevel.DEGRADED -> tr("Degraded", "Chưa đầy đủ")
                                ProtectionLevel.OFF -> tr("Off", "Đang tắt")
                            },
                            style = MaterialTheme.typography.headlineSmall,
                            color = when (protection.level) {
                                ProtectionLevel.PROTECTED -> MaterialTheme.colorScheme.primary
                                ProtectionLevel.DEGRADED -> MaterialTheme.colorScheme.tertiary
                                ProtectionLevel.OFF -> MaterialTheme.colorScheme.error
                            },
                        )
                        Text(
                            when (protection.level) {
                                ProtectionLevel.PROTECTED ->
                                    tr("Policy verified and fully applied.", "Chính sách đã được xác minh và áp dụng.")
                                ProtectionLevel.DEGRADED ->
                                    tr(
                                        "Action needed: protection is incomplete or has unverified apps.",
                                        "Cần kiểm tra: bảo vệ chưa hoàn tất hoặc có ứng dụng chưa xác minh.",
                                    )
                                ProtectionLevel.OFF ->
                                    tr(
                                        "No active policy and no apps suspended by FocusGate.",
                                        "Chưa có chính sách hoạt động và chưa có ứng dụng nào bị tạm dừng.",
                                    )
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 2.dp),
                        )
                        if (protection.issues.isNotEmpty()) {
                            Text(
                                protection.issues.joinToString(" • "),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(top = 4.dp),
                            )
                        }
                        if (protection.level == ProtectionLevel.DEGRADED &&
                            (protection.managedMissingCount > 0 ||
                                protection.managedExtraSuspendedCount > 0 ||
                                protection.managedUnknownCount > 0)
                        ) {
                            Text(
                                "Not suspended: ${protection.managedMissingCount} • " +
                                    "Extra suspended: ${protection.managedExtraSuspendedCount} • " +
                                    "Unverified: ${protection.managedUnknownCount}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.tertiary,
                                modifier = Modifier.padding(top = 4.dp),
                            )
                            if (deviceOwner) {
                                OutlinedButton(
                                    onClick = {
                                        if (protection.needsManagedRestore) {
                                            clearManagedSuspensions()
                                        } else {
                                            applyManagedPolicy()
                                        }
                                    },
                                    enabled = !isOperationInProgress,
                                    modifier = Modifier.padding(top = 8.dp),
                                ) {
                                    Text(
                                        when {
                                            isOperationInProgress -> "Working..."
                                            protection.needsManagedRestore -> "Restore suspended apps"
                                            else -> "Re-apply policy"
                                        },
                                    )
                                }
                            }
                        }
                        if (protection.hasUnsavedChanges) {
                            Text(
                                "Unsaved changes — active protection still uses the last saved policy.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.tertiary,
                                modifier = Modifier.padding(top = 4.dp),
                            )
                        }
                        Text(
                            if (managedActive) {
                                tr("Mode: Managed Device (Device Owner policy)", "Chế độ: Thiết bị được quản lý (Device Owner)")
                            } else {
                                tr("Mode: Personal Strict Mode", "Chế độ: Nghiêm ngặt Cá nhân")
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 6.dp),
                        )

                        Spacer(Modifier.height(10.dp))
                        StatusRow(
                            title = tr("Usage Access", "Quyền truy cập sử dụng"),
                            granted = usageGranted,
                            grantedLabel = tr("Granted", "Đã cấp"),
                            notGrantedLabel = tr("Not granted", "Chưa cấp"),
                            actionLabel = if (usageGranted) tr("Settings", "Cài đặt") else tr("Grant", "Cấp quyền"),
                            onAction = { PermissionChecks.openUsageAccessSettings(context) },
                        )
                        StatusRow(
                            title = tr("Display over other apps", "Hiển thị trên ứng dụng khác"),
                            granted = overlayGranted,
                            grantedLabel = tr("Granted", "Đã cấp"),
                            notGrantedLabel = tr("Not granted", "Chưa cấp"),
                            actionLabel = if (overlayGranted) tr("Settings", "Cài đặt") else tr("Grant", "Cấp quyền"),
                            onAction = { PermissionChecks.openOverlaySettings(context) },
                        )
                        StatusRow(
                            title = tr("Notifications", "Thông báo"),
                            granted = notificationsGranted,
                            grantedLabel = tr("Granted", "Đã cấp"),
                            notGrantedLabel = tr("Not granted", "Chưa cấp"),
                            actionLabel = tr("Settings", "Cài đặt"),
                            onAction = { PermissionChecks.openAppNotificationSettings(context) },
                        )

                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(tr("Monitoring", "Giám sát"))
                                Text(
                                    when {
                                        managedActive -> tr("Managed by Device Owner policy", "Quản lý bởi Device Owner")
                                        serviceRunning -> tr("Foreground service running", "Dịch vụ nền đang chạy")
                                        monitorEnabled -> tr("Enabled, service not running", "Đã bật, dịch vụ chưa chạy")
                                        else -> tr("Off", "Tắt")
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (!managedActive && monitorEnabled && !serviceRunning) {
                                TextButton(onClick = { setMonitoring(true) }) {
                                    Text(tr("Restart", "Khởi động lại"))
                                }
                            }
                            Switch(
                                checked = monitorEnabled,
                                onCheckedChange = { checked ->
                                    if (checked) setMonitoring(true) else requestDisableMonitoring()
                                },
                                enabled = !isOperationInProgress,
                            )
                        }
                        Spacer(Modifier.height(10.dp))
                        PermissionHealthCard(
                            usageGranted = usageGranted,
                            overlayGranted = overlayGranted,
                            notificationsGranted = notificationsGranted,
                            isVi = isVi,
                            onOpenSetup = onOpenSetup,
                        )
                        Spacer(Modifier.height(10.dp))
                        val emergencyAvailable = AgentPreferences.canUseEmergencyToday(context)
                        Card(modifier = Modifier.fillMaxWidth()) {
                            Row(
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 16.dp, vertical = 12.dp),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(modifier = Modifier.weight(1f)) {
                                    Text(
                                        text = tr("Emergency Access (10m/day)", "Quyền Khẩn cấp (10p/ngày)"),
                                        style = MaterialTheme.typography.titleSmall,
                                        fontWeight = FontWeight.SemiBold,
                                    )
                                    Text(
                                        text = if (emergencyAvailable) {
                                            tr("Ready (1/1 remaining today)", "Sẵn sàng (còn 1/1 lần hôm nay)")
                                        } else {
                                            tr("Used today · Resets at 00:00", "Đã dùng hôm nay · Đặt lại lúc 00:00")
                                        },
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Text(
                                    text = if (emergencyAvailable) "1/1" else "0/1",
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = if (emergencyAvailable) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                                )
                            }
                        }
                        Spacer(Modifier.height(10.dp))
                        BedtimeArcCard(
                            enabled = bedtimeEnabled,
                            onToggle = { enabled ->
                                bedtimeEnabled = enabled
                                AgentPreferences.setBedtimeEnabled(context, enabled)
                            },
                            isVi = isVi,
                        )
                        Spacer(Modifier.height(10.dp))
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(tr("Settings anti-tamper guard", "Chống gỡ qua Cài đặt hệ thống"))
                                Text(
                                    if (settingsGuardEnabled) {
                                        tr("Blocks System Settings while tasks are locked", "Chặn Cài đặt hệ thống khi đang khóa")
                                    } else {
                                        tr("Off", "Tắt")
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Switch(
                                checked = settingsGuardEnabled,
                                onCheckedChange = { enabled ->
                                    settingsGuardEnabled = enabled
                                    AgentPreferences.setSettingsGuardEnabled(context, enabled)
                                },
                            )
                        }
                        Spacer(Modifier.height(10.dp))
                        var soundscapeMode by remember { mutableStateOf(FocusSoundscapePlayer.getMode()) }
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.SpaceBetween,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(tr("Focus Soundscape", "Âm thanh tập trung"))
                                Text(
                                    if (soundscapePlaying) {
                                        tr(
                                            "Playing: ${soundscapeMode.labelEn}",
                                            "Đang phát: ${soundscapeMode.labelVi}",
                                        )
                                    } else {
                                        tr("Off", "Tắt")
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Switch(
                                checked = soundscapePlaying,
                                onCheckedChange = {
                                    soundscapePlaying = FocusSoundscapePlayer.toggle(soundscapeMode)
                                },
                            )
                        }
                        LazyRow(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 6.dp),
                            contentPadding = PaddingValues(end = 16.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            items(SoundscapeMode.entries) { mode ->
                                FilterChip(
                                    selected = soundscapeMode == mode,
                                    onClick = {
                                        soundscapeMode = mode
                                        FocusSoundscapePlayer.setMode(mode)
                                        if (!soundscapePlaying) {
                                            soundscapePlaying = FocusSoundscapePlayer.toggle(mode)
                                        }
                                    },
                                    label = { Text(if (isVi) mode.labelVi else mode.labelEn) },
                                )
                            }
                        }
                        if (signedInEmail != null) {
                            Spacer(Modifier.height(10.dp))
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    tr("Earned Time: ${earnedMinutesBalance}m", "Thời gian tích lũy: ${earnedMinutesBalance}p"),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                OutlinedButton(
                                    enabled = !planSyncBusy && earnedMinutesBalance >= 10,
                                    onClick = {
                                        planSyncBusy = true
                                        syncError = null
                                        scope.launch {
                                            try {
                                                val snap = withContext(Dispatchers.IO) {
                                                    PlanSyncManager.activateUnlockPassAndSync(context, 10)
                                                }
                                                planSnapshot = snap
                                                planUnlocked = snap.unlocked
                                                earnedMinutesBalance = AgentPreferences.getEarnedMinutesBalance(context)
                                            } catch (t: Throwable) {
                                                syncError = t.message ?: tr("Unlock pass failed", "Kích hoạt thẻ thất bại")
                                            } finally {
                                                planSyncBusy = false
                                            }
                                        }
                                    },
                                ) {
                                    Text(tr("Use 10m Pass", "Dùng thẻ 10p"))
                                }
                            }
                        }
                    }
                }
            }

            item {
                val emergencyPresentation = EmergencyStatusEvaluator.evaluateState(
                    emergencyActive = emergencyActive,
                    audit = managedAudit,
                    deviceOwner = deviceOwner,
                    managedEnabled = managedEnabled,
                )
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                ) {
                    Column(Modifier.padding(16.dp)) {
                        Text(tr("Emergency access", "Truy cập khẩn cấp"), fontWeight = FontWeight.SemiBold)
                        Text(
                            if (emergencyActive) {
                                "${emergencyPresentation.message} ${tr("Remaining", "Còn lại")}: ${formatRemaining(emergencyRemaining)}."
                            } else {
                                tr(
                                    "Temporarily pause restrictions for up to 15 minutes. Use it for urgent access only.",
                                    "Tạm dừng giới hạn tối đa 15 phút. Chỉ sử dụng khi thật sự khẩn cấp.",
                                )
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = if (emergencyPresentation.state == EmergencyPresentationState.EMERGENCY_ACTIVE_DEGRADED) {
                                MaterialTheme.colorScheme.tertiary
                            } else {
                                MaterialTheme.colorScheme.onSurfaceVariant
                            },
                            modifier = Modifier.padding(top = 4.dp),
                        )
                        if (emergencyPresentation.state == EmergencyPresentationState.EMERGENCY_ACTIVE_DEGRADED) {
                            Text(
                                "Still suspended: ${emergencyPresentation.suspendedCount} • " +
                                    "Unknown: ${emergencyPresentation.unknownCount}",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.tertiary,
                                modifier = Modifier.padding(top = 4.dp),
                            )
                            if (deviceOwner) {
                                OutlinedButton(
                                    onClick = ::clearManagedSuspensions,
                                    enabled = !isOperationInProgress,
                                    modifier = Modifier.padding(top = 8.dp),
                                ) {
                                    Text(if (isOperationInProgress) "Working..." else "Restore suspended apps")
                                }
                            }
                        }
                        if (emergencyActive) {
                            OutlinedButton(
                                onClick = ::endEmergency,
                                enabled = !isOperationInProgress,
                                modifier = Modifier.padding(top = 8.dp),
                            ) { Text(tr("End emergency access now", "Kết thúc khẩn cấp ngay")) }
                        } else {
                            Button(
                                onClick = { showEmergencyDialog = true },
                                enabled = !isOperationInProgress,
                                modifier = Modifier.padding(top = 8.dp),
                            ) { Text(tr("Emergency access (10 min)", "Truy cập khẩn cấp (10 phút)")) }
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text(tr("Strict mode (disable emergency)", "Chế độ nghiêm ngặt (tắt khẩn cấp)"))
                                Text(
                                    if (strictNoEmergency) {
                                        tr("Emergency button hidden on lock screen", "Ẩn nút khẩn cấp trên màn hình khóa")
                                    } else {
                                        tr("Max 1/day · 30s wait", "Tối đa 1 lần/ngày · chờ 30 giây")
                                    },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Switch(
                                checked = strictNoEmergency,
                                onCheckedChange = { strict ->
                                    strictNoEmergency = strict
                                    AgentPreferences.setStrictNoEmergency(context, strict)
                                },
                            )
                        }
                    }
                }
            }

            if (BuildConfig.MANAGED_MODE) {
                item {
                    Card(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 16.dp, vertical = 6.dp),
                    ) {
                        Column(Modifier.padding(16.dp)) {
                            Text("Managed Device mode", fontWeight = FontWeight.SemiBold)
                            Text(
                                when {
                                    deviceOwner ->
                                        "This device is a Device Owner. Managed mode suspends selected " +
                                            "apps with Android device policy instead of an overlay. It does " +
                                            "not require Usage Access or overlay access."
                                    managedEnabled || managedAudit.trackedPackages.isNotEmpty() -> {
                                        val pendingCount = maxOf(
                                            managedAudit.trackedPackages.size,
                                            managedAudit.unknownPackages.size,
                                        )
                                        if (pendingCount > 0) {
                                            "Device Owner permission was lost. $pendingCount app(s) still " +
                                                "require verification or recovery. Switch to Personal Mode or " +
                                                "restore Device Owner to resume them."
                                        } else {
                                            "Device Owner permission was lost. Switch to Personal Mode to " +
                                                "continue using Personal Strict Mode."
                                        }
                                    }
                                    else ->
                                        "Requires Device Owner provisioning on a fully managed or " +
                                            "dedicated device (usually a factory-reset device). Personal " +
                                            "phones use Personal Strict Mode. FocusGate does not attempt " +
                                            "to become Device Owner by itself."
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = if (!deviceOwner && (managedEnabled || managedAudit.trackedPackages.isNotEmpty())) {
                                    MaterialTheme.colorScheme.tertiary
                                } else {
                                    MaterialTheme.colorScheme.onSurfaceVariant
                                },
                                modifier = Modifier.padding(top = 4.dp),
                            )
                            if (deviceOwner) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .padding(top = 8.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    Text("Apply Device Owner policy", modifier = Modifier.weight(1f))
                                    Switch(
                                        checked = managedEnabled,
                                        onCheckedChange = ::setManaged,
                                        enabled = !isOperationInProgress,
                                    )
                                }
                            } else if (managedEnabled) {
                                OutlinedButton(
                                    onClick = { setManaged(false) },
                                    enabled = !isOperationInProgress,
                                    modifier = Modifier.padding(top = 8.dp),
                                ) {
                                    Text(if (isOperationInProgress) "Switching..." else "Switch to Personal Mode")
                                }
                            }
                        }
                    }
                }
            }

            item {
                Card(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(horizontal = 16.dp, vertical = 6.dp),
                ) {
                    Column(Modifier.padding(16.dp)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(tr("Rules", "Quy tắc chặn"), fontWeight = FontWeight.SemiBold)
                            Surface(
                                shape = RoundedCornerShape(999.dp),
                                color = if (pendingBlocked.isNotEmpty()) {
                                    MaterialTheme.colorScheme.primaryContainer
                                } else {
                                    MaterialTheme.colorScheme.surfaceVariant
                                },
                            ) {
                                Text(
                                    text = if (isVi) {
                                        "Đang khóa ${pendingBlocked.size} ứng dụng"
                                    } else {
                                        "${pendingBlocked.size} apps blocked"
                                    },
                                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 3.dp),
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    color = if (pendingBlocked.isNotEmpty()) {
                                        MaterialTheme.colorScheme.onPrimaryContainer
                                    } else {
                                        MaterialTheme.colorScheme.onSurfaceVariant
                                    },
                                )
                            }
                        }
                        Text(
                            tr(
                                "Restricted apps show the block screen. Exempt apps are never blocked, even if they also appear on the restricted list. Phone, messages, settings, permission controllers and the Play Store are always allowed.",
                                "Ứng dụng bị hạn chế sẽ hiển thị màn hình khóa. Ứng dụng miễn trừ không bao giờ bị chặn. Điện thoại, tin nhắn, cài đặt và Play Store luôn được phép.",
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(top = 4.dp),
                        )
                        Row(
                            modifier = Modifier.padding(top = 10.dp),
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            FilterChip(
                                selected = tab == AppTab.RESTRICT,
                                onClick = { tab = AppTab.RESTRICT },
                                label = { Text("${tr("Restrict", "Chặn")} (${pendingBlocked.size})") },
                            )
                            FilterChip(
                                selected = tab == AppTab.EXEMPT,
                                onClick = { tab = AppTab.EXEMPT },
                                label = { Text("${tr("Exempt", "Miễn trừ")} (${pendingExempt.size})") },
                            )
                        }
                        // FocusGate 26.0: Context Quick-Block Profiles (Study / Sleep / Weekend)
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            val profiles = listOf(
                                "work" to tr("Study", "Học tập"),
                                "sleep" to tr("Sleep", "Ngủ sâu"),
                                "weekend" to tr("Weekend", "Cuối tuần"),
                            )
                            profiles.forEach { (profileId, profileLabel) ->
                                val savedSet = AgentPreferences.getQuickBlockProfile(context, profileId)
                                val isActiveProfile = savedSet.isNotEmpty() && savedSet == pendingBlocked
                                FilterChip(
                                    selected = isActiveProfile,
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        if (savedSet.isEmpty() && pendingBlocked.isNotEmpty()) {
                                            AgentPreferences.setQuickBlockProfile(context, profileId, pendingBlocked)
                                            banner = tr(
                                                "Saved ${pendingBlocked.size} apps to $profileLabel profile.",
                                                "Đã lưu ${pendingBlocked.size} ứng dụng vào hồ sơ $profileLabel.",
                                            )
                                        } else if (savedSet.isNotEmpty()) {
                                            pendingBlocked = savedSet
                                            banner = tr(
                                                "Loaded $profileLabel profile (${savedSet.size} apps). Tap Save rules to apply.",
                                                "Đã nạp hồ sơ $profileLabel (${savedSet.size} app). Bấm Lưu quy tắc để áp dụng.",
                                            )
                                        }
                                    },
                                    label = {
                                        Text(
                                            if (savedSet.isNotEmpty()) "$profileLabel (${savedSet.size})" else "+ $profileLabel",
                                            style = MaterialTheme.typography.labelSmall,
                                            maxLines = 1,
                                        )
                                    },
                                )
                            }
                        }
                        OutlinedTextField(
                            value = search,
                            onValueChange = { search = it },
                            label = { Text(tr("Search apps", "Tìm ứng dụng")) },
                            trailingIcon = if (search.isNotEmpty()) {
                                {
                                    TextButton(onClick = { search = "" }) {
                                        Text("✕")
                                    }
                                }
                            } else null,
                            singleLine = true,
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 10.dp),
                        )
                        // FocusGate 7.0: App Picker 2.0 Smart Categories + Bulk Block
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 8.dp),
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            listOf(
                                "all" to tr("All", "Tất cả"),
                                "social" to tr("Social", "Mạng XH"),
                                "video" to tr("Video", "Video"),
                                "game" to tr("Games", "Game"),
                            ).forEach { (catKey, catLabel) ->
                                FilterChip(
                                    selected = appCategory == catKey,
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        appCategory = catKey
                                    },
                                    label = { Text(catLabel, maxLines = 1) },
                                )
                            }
                        }
                        if (appCategory != "all" && tab == AppTab.RESTRICT) {
                            TextButton(
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    val matching = apps.filter { matchesAppCategory(it.packageName, it.label, appCategory) }
                                        .map { it.packageName }
                                    pendingBlocked = pendingBlocked + matching
                                    pendingExempt = pendingExempt - matching.toSet()
                                },
                                modifier = Modifier.padding(top = 2.dp),
                            ) {
                                Text(tr("Block all in this category", "Chặn nhanh tất cả nhóm này"))
                            }
                        }
                        Row(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(top = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                if (hasUnsavedChanges) {
                                    tr("Unsaved changes", "Có thay đổi chưa lưu")
                                } else {
                                    tr("Policy is saved", "Chính sách đã được lưu")
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = if (hasUnsavedChanges) {
                                    MaterialTheme.colorScheme.tertiary
                                } else {
                                    MaterialTheme.colorScheme.onSurfaceVariant
                                },
                                modifier = Modifier.weight(1f),
                            )
                            Button(
                                onClick = ::savePolicy,
                                enabled = hasUnsavedChanges && !isOperationInProgress,
                            ) {
                                Text(
                                    if (isOperationInProgress) tr("Applying…", "Đang lưu…") else tr("Save policy", "Lưu quy tắc"),
                                )
                            }
                        }
                    }
                }
            }

            val visibleApps = apps.filter { app ->
                val matchesSearch = search.isBlank() ||
                    app.label.contains(search, ignoreCase = true) ||
                    app.packageName.contains(search, ignoreCase = true)
                matchesSearch && matchesAppCategory(app.packageName, app.label, appCategory)
            }

            if (visibleApps.isEmpty()) {
                item {
                    Text(
                        "No launchable apps match this search. System apps and FocusGate " +
                            "itself are excluded.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(20.dp),
                    )
                }
            }

            items(visibleApps, key = { it.packageName }) { app ->
                val isRestricted = app.packageName in pendingBlocked
                val isExempt = app.packageName in pendingExempt
                val checked = if (tab == AppTab.RESTRICT) isRestricted else isExempt

                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clickable(role = Role.Button) {
                            if (tab == AppTab.RESTRICT) {
                                if (isRestricted) {
                                    pendingBlocked = pendingBlocked - app.packageName
                                } else {
                                    pendingBlocked = pendingBlocked + app.packageName
                                    pendingExempt = pendingExempt - app.packageName
                                }
                            } else {
                                if (isExempt) {
                                    pendingExempt = pendingExempt - app.packageName
                                } else {
                                    pendingExempt = pendingExempt + app.packageName
                                    pendingBlocked = pendingBlocked - app.packageName
                                }
                            }
                        }
                        .padding(horizontal = 18.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(
                            app.label,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            if (isRestricted) "${app.packageName} • restricted"
                            else if (isExempt) "${app.packageName} • exempt"
                            else app.packageName,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                    Spacer(Modifier.width(12.dp))
                    Switch(
                        checked = checked,
                        onCheckedChange = { enable ->
                            if (tab == AppTab.RESTRICT) {
                                if (enable) {
                                    pendingBlocked = pendingBlocked + app.packageName
                                    pendingExempt = pendingExempt - app.packageName
                                } else {
                                    pendingBlocked = pendingBlocked - app.packageName
                                }
                            } else {
                                if (enable) {
                                    pendingExempt = pendingExempt + app.packageName
                                    pendingBlocked = pendingBlocked - app.packageName
                                } else {
                                    pendingExempt = pendingExempt - app.packageName
                                }
                            }
                        },
                    )
                }
            }

            item {
                Text(
                    "No root, no exploits, no hidden surveillance. FocusGate cannot prevent " +
                        "uninstallation or a determined user from revoking permissions. Managed " +
                        "Device mode is the only mode that uses real device policy, and only on " +
                        "legitimately provisioned devices.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(20.dp),
                )
            }
            } // end HomeBottomTab.GUARD
        }
        } // end PullToRefreshBox
        }
        } // end Crossfade
        } // end activeHubRoute == null

        // Subtle bottom gradient scrim so scrolling content fades cleanly before hitting the dock
        Box(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .height(112.dp)
                .background(
                    Brush.verticalGradient(
                        colors = listOf(
                            Color.Transparent,
                            MaterialTheme.colorScheme.background.copy(alpha = 0.78f),
                            MaterialTheme.colorScheme.background.copy(alpha = 0.94f),
                        ),
                    ),
                ),
        )

        // FocusGate 35.0: High-readability Frosted Liquid Glass Floating Bottom Dock
        Column(
            modifier = Modifier
                .align(Alignment.BottomCenter)
                .fillMaxWidth()
                .navigationBarsPadding()
                .padding(horizontal = 12.dp, vertical = 10.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val isDarkSurface = MaterialTheme.colorScheme.background.luminance() < 0.5f
            val glassFill = Brush.verticalGradient(
                colors = if (isDarkSurface) {
                    listOf(
                        Color(0xFF222024).copy(alpha = 0.92f),
                        Color(0xFF131215).copy(alpha = 0.96f),
                    )
                } else {
                    listOf(
                        Color.White.copy(alpha = 0.94f),
                        Color(0xFFF3EFEA).copy(alpha = 0.97f),
                    )
                },
            )
            val glassBorder = Brush.verticalGradient(
                colors = if (isDarkSurface) {
                    listOf(
                        Color.White.copy(alpha = 0.28f),
                        Color.White.copy(alpha = 0.08f),
                        Color.White.copy(alpha = 0.16f),
                    )
                } else {
                    listOf(
                        Color.White.copy(alpha = 0.95f),
                        Color.Black.copy(alpha = 0.08f),
                        Color.Black.copy(alpha = 0.12f),
                    )
                },
            )
            val activeFocusRunning = AgentPreferences.isActiveFocusRunning(context)
            val activeFocusTitle = AgentPreferences.getActiveFocusTitle(context)
            if (soundscapePlaying || activeFocusRunning) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(22.dp))
                        .background(glassFill)
                        .border(1.dp, glassBorder, RoundedCornerShape(22.dp))
                        .padding(horizontal = 14.dp, vertical = 9.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(9.dp)
                                .clip(CircleShape)
                                .background(Color(0xFF34D399)),
                        )
                        Column {
                            Text(
                                text = if (activeFocusRunning) {
                                    activeFocusTitle ?: tr("Focus session running", "Đang tập trung")
                                } else {
                                    tr("Ambient soundscape playing", "Đang phát âm thanh tập trung")
                                },
                                style = MaterialTheme.typography.labelMedium,
                                fontWeight = FontWeight.SemiBold,
                                color = if (isDarkSurface) Color.White else MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                text = if (soundscapePlaying) {
                                    tr("Tap Stop to mute audio", "Chạm Dừng để tắt âm thanh")
                                } else {
                                    tr("Tap Web to open timer", "Mở tab Web để xem đồng hồ")
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = if (isDarkSurface) Color.White.copy(alpha = 0.68f) else MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                            )
                        }
                    }
                    if (soundscapePlaying) {
                        TextButton(
                            onClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                FocusSoundscapePlayer.stop()
                                soundscapePlaying = false
                            },
                        ) {
                            Text(tr("Stop", "Dừng"))
                        }
                    } else {
                        Row(horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                            TextButton(
                                onClick = {
                                    haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                    showSanctuaryFullscreen = true
                                },
                            ) {
                                Text(tr("Full", "Toàn MH"))
                            }
                            TextButton(onClick = {
                                activeHubRoute = null
                                bottomTab = HomeBottomTab.FOCUS
                            }) {
                                Text(tr("Open", "Mở"))
                            }
                        }
                    }
                }
            }

            val mustDoRemaining = remember(planSnapshot) {
                planSnapshot?.plan?.tasks?.count {
                    it.kind == "must_do" && it.status != "completed"
                } ?: 0
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                // Main Liquid Glass 5-tab Capsule (All Web features 1-2 taps away)
                Row(
                    modifier = Modifier
                        .weight(1f)
                        .clip(RoundedCornerShape(32.dp))
                        .background(glassFill)
                        .border(1.dp, glassBorder, RoundedCornerShape(32.dp))
                        .padding(horizontal = 4.dp, vertical = 4.dp),
                    horizontalArrangement = Arrangement.SpaceEvenly,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    val navTabs = listOf(
                        Triple(HomeBottomTab.TODAY, tr("Today", "Hôm nay"), mustDoRemaining),
                        Triple(HomeBottomTab.PLAN, tr("Tasks", "Việc"), planSnapshot?.openTasks?.size ?: 0),
                        Triple(HomeBottomTab.FOCUS, tr("Focus", "Tập trung"), if (activeFocusRunning) 1 else 0),
                        Triple(HomeBottomTab.GUARD, tr("Guard", "Bảo vệ"), pendingBlocked.size),
                        Triple(HomeBottomTab.MORE, tr("Explore", "Khám phá"), 0),
                    )
                    navTabs.forEach { (itemTab, itemLabel, badgeCount) ->
                        val selected = when {
                            activeHubRoute != null -> itemTab == HomeBottomTab.MORE
                            showExploreHubSheet -> itemTab == HomeBottomTab.MORE
                            else -> bottomTab == itemTab
                        }
                        val bubbleFill by animateColorAsState(
                            targetValue = when {
                                selected && isDarkSurface -> Color.White.copy(alpha = 0.16f)
                                selected -> MaterialTheme.colorScheme.primary.copy(alpha = 0.16f)
                                else -> Color.Transparent
                            },
                            animationSpec = tween(durationMillis = 220),
                            label = "glass_bubble_bg",
                        )
                        val bubbleBorder by animateColorAsState(
                            targetValue = when {
                                selected && isDarkSurface -> Color.White.copy(alpha = 0.28f)
                                selected -> MaterialTheme.colorScheme.primary.copy(alpha = 0.30f)
                                else -> Color.Transparent
                            },
                            animationSpec = tween(durationMillis = 220),
                            label = "glass_bubble_border",
                        )
                        val labelColor by animateColorAsState(
                            targetValue = when {
                                selected && isDarkSurface -> Color.White
                                selected -> MaterialTheme.colorScheme.primary
                                isDarkSurface -> Color.White.copy(alpha = 0.78f)
                                else -> MaterialTheme.colorScheme.onSurfaceVariant
                            },
                            animationSpec = tween(durationMillis = 220),
                            label = "glass_label_fg",
                        )
                        Column(
                            modifier = Modifier
                                .weight(1f)
                                .heightIn(min = 48.dp)
                                .clip(RoundedCornerShape(26.dp))
                                .background(bubbleFill)
                                .border(0.8.dp, bubbleBorder, RoundedCornerShape(26.dp))
                                .semantics {
                                    this.selected = selected
                                    stateDescription = if (selected) tr("Selected", "Đang chọn") else tr("Not selected", "Chưa chọn")
                                }
                                .clickable(role = Role.Tab) {
                                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                    if (itemTab == HomeBottomTab.MORE) {
                                        showExploreHubSheet = true
                                    } else {
                                        activeHubRoute = null
                                        if (itemTab == HomeBottomTab.TODAY && bottomTab != HomeBottomTab.TODAY) {
                                            bottomTab = HomeBottomTab.TODAY
                                            if (signedInEmail != null) syncPlanFromWeb(silent = true)
                                        } else {
                                            bottomTab = itemTab
                                        }
                                    }
                                }
                                .padding(vertical = 6.dp, horizontal = 2.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(2.dp, Alignment.CenterVertically),
                        ) {
                            Box(contentAlignment = Alignment.TopEnd) {
                                Box(modifier = Modifier.padding(horizontal = 6.dp, vertical = 1.dp)) {
                                    when (itemTab) {
                                        HomeBottomTab.TODAY -> NavHomeIcon(active = selected)
                                        HomeBottomTab.PLAN -> NavPlanIcon(active = selected)
                                        HomeBottomTab.FOCUS -> NavFocusIcon(active = selected)
                                        HomeBottomTab.GUARD -> NavGuardIcon(active = selected)
                                        HomeBottomTab.MORE -> NavExploreIcon(active = selected)
                                    }
                                }
                                if (badgeCount > 0) {
                                    val isUrgentToday = itemTab == HomeBottomTab.TODAY
                                    Box(
                                        modifier = Modifier
                                            .clip(CircleShape)
                                            .background(
                                                if (isUrgentToday) {
                                                    MaterialTheme.colorScheme.primary
                                                } else {
                                                    Color(0xFF34D399)
                                                },
                                            )
                                            .padding(horizontal = 4.dp, vertical = 0.5.dp),
                                        contentAlignment = Alignment.Center,
                                    ) {
                                        Text(
                                            text = if (badgeCount > 99) "99+" else badgeCount.toString(),
                                            fontSize = 8.sp,
                                            lineHeight = 9.sp,
                                            fontWeight = FontWeight.Bold,
                                            color = Color.White,
                                            maxLines = 1,
                                        )
                                    }
                                }
                            }
                            Text(
                                text = itemLabel,
                                fontSize = 10.sp,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                                color = labelColor,
                                maxLines = 1,
                                softWrap = false,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }

                // Companion Liquid Glass Quick-Add Orb (+ tap = Add task, long press = Quick Actions)
                Box(
                    modifier = Modifier
                        .size(54.dp)
                        .clip(CircleShape)
                        .background(glassFill)
                        .border(1.dp, glassBorder, CircleShape)
                        .semantics {
                            contentDescription = tr("Add task or quick actions", "Thêm việc hoặc thao tác nhanh")
                        }
                        .combinedClickable(
                            role = Role.Button,
                            onClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                showAddTaskDialog = true
                            },
                            onLongClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                showQuickOrbMenu = true
                            },
                        ),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "+",
                        fontSize = 24.sp,
                        fontWeight = FontWeight.Light,
                        color = if (isDarkSurface) Color.White else MaterialTheme.colorScheme.onSurface,
                    )
                }
            }
        }
        } // end root overlay Box
    }
}

@Composable
private fun StatusRow(
    title: String,
    granted: Boolean,
    grantedLabel: String = "Granted",
    notGrantedLabel: String = "Not granted",
    actionLabel: String,
    onAction: () -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 3.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(title)
            Text(
                if (granted) grantedLabel else notGrantedLabel,
                style = MaterialTheme.typography.bodySmall,
                color = if (granted) {
                    MaterialTheme.colorScheme.primary
                } else {
                    MaterialTheme.colorScheme.error
                },
            )
        }
        TextButton(onClick = onAction) { Text(actionLabel) }
    }
}

private fun formatRemaining(millis: Long): String {
    val seconds = ceil(millis / 1000.0).toLong().coerceAtLeast(0)
    return "${seconds / 60}m ${seconds % 60}s"
}

@Composable
private fun NavHomeIcon(active: Boolean) {
    val color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Canvas(modifier = Modifier.size(20.dp)) {
        val w = size.width
        val h = size.height
        val stroke = Stroke(width = if (active) 2.2.dp.toPx() else 1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val path = Path().apply {
            moveTo(w * 0.14f, h * 0.48f)
            lineTo(w * 0.50f, h * 0.16f)
            lineTo(w * 0.86f, h * 0.48f)
            moveTo(w * 0.24f, h * 0.44f)
            lineTo(w * 0.24f, h * 0.84f)
            lineTo(w * 0.76f, h * 0.84f)
            lineTo(w * 0.76f, h * 0.44f)
        }
        drawPath(path = path, color = color, style = stroke)
    }
}

@Composable
private fun NavWebIcon(active: Boolean) {
    val color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Canvas(modifier = Modifier.size(20.dp)) {
        val w = size.width
        val h = size.height
        val r = w * 0.38f
        val stroke = Stroke(width = if (active) 2.2.dp.toPx() else 1.8.dp.toPx(), cap = StrokeCap.Round)
        drawCircle(color = color, radius = r, center = Offset(w / 2f, h / 2f), style = stroke)
        drawLine(color = color, start = Offset(w / 2f - r, h / 2f), end = Offset(w / 2f + r, h / 2f), strokeWidth = stroke.width)
        drawLine(color = color, start = Offset(w / 2f, h / 2f - r), end = Offset(w / 2f, h / 2f + r), strokeWidth = stroke.width)
    }
}

@Composable
private fun NavPlanIcon(active: Boolean) {
    val color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Canvas(modifier = Modifier.size(20.dp)) {
        val w = size.width
        val h = size.height
        val stroke = Stroke(width = if (active) 2.2.dp.toPx() else 1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        drawLine(color = color, start = Offset(w * 0.22f, h * 0.28f), end = Offset(w * 0.80f, h * 0.28f), strokeWidth = stroke.width, cap = StrokeCap.Round)
        drawLine(color = color, start = Offset(w * 0.22f, h * 0.52f), end = Offset(w * 0.80f, h * 0.52f), strokeWidth = stroke.width, cap = StrokeCap.Round)
        drawLine(color = color, start = Offset(w * 0.22f, h * 0.76f), end = Offset(w * 0.60f, h * 0.76f), strokeWidth = stroke.width, cap = StrokeCap.Round)
    }
}

@Composable
private fun NavFocusIcon(active: Boolean) {
    val color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Canvas(modifier = Modifier.size(20.dp)) {
        val w = size.width
        val h = size.height
        val r = w * 0.36f
        val stroke = Stroke(width = if (active) 2.2.dp.toPx() else 1.8.dp.toPx(), cap = StrokeCap.Round)
        drawCircle(color = color, radius = r, center = Offset(w / 2f, h * 0.54f), style = stroke)
        drawLine(color = color, start = Offset(w * 0.38f, h * 0.14f), end = Offset(w * 0.62f, h * 0.14f), strokeWidth = stroke.width, cap = StrokeCap.Round)
        drawLine(color = color, start = Offset(w / 2f, h * 0.54f), end = Offset(w * 0.66f, h * 0.40f), strokeWidth = stroke.width, cap = StrokeCap.Round)
    }
}

@Composable
private fun NavExploreIcon(active: Boolean) {
    val color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Canvas(modifier = Modifier.size(20.dp)) {
        val w = size.width
        val h = size.height
        val r = w * 0.12f
        val stroke = Stroke(width = if (active) 2.0.dp.toPx() else 1.6.dp.toPx(), cap = StrokeCap.Round)
        listOf(
            Offset(w * 0.32f, h * 0.32f),
            Offset(w * 0.68f, h * 0.32f),
            Offset(w * 0.32f, h * 0.68f),
            Offset(w * 0.68f, h * 0.68f),
        ).forEach { c ->
            drawCircle(color = color, radius = r, center = c, style = stroke)
        }
    }
}

@Composable
private fun NavGuardIcon(active: Boolean) {
    val color = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant
    Canvas(modifier = Modifier.size(20.dp)) {
        val w = size.width
        val h = size.height
        val stroke = Stroke(width = if (active) 2.2.dp.toPx() else 1.8.dp.toPx(), cap = StrokeCap.Round, join = StrokeJoin.Round)
        val path = Path().apply {
            moveTo(w * 0.50f, h * 0.14f)
            lineTo(w * 0.82f, h * 0.26f)
            lineTo(w * 0.82f, h * 0.52f)
            cubicTo(w * 0.82f, h * 0.72f, w * 0.65f, h * 0.83f, w * 0.50f, h * 0.88f)
            cubicTo(w * 0.35f, h * 0.83f, w * 0.18f, h * 0.72f, w * 0.18f, h * 0.52f)
            lineTo(w * 0.18f, h * 0.26f)
            close()
        }
        drawPath(path = path, color = color, style = stroke)
    }
}
