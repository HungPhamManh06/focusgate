package com.focusgate.app.ui.v2.focus

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.TextButton
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import android.content.Intent
import com.focusgate.app.service.AppUsageMonitorService
import com.focusgate.app.util.PermissionChecks
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.util.focusRelayMinutes
import com.focusgate.app.util.focusDisplaySeconds
import com.focusgate.app.ui.HubDestination
import com.focusgate.app.ui.StudioDialog
import com.focusgate.app.ui.RoadmapScreen
import com.focusgate.app.ui.MissionCard
import com.focusgate.app.ui.SessionButton
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.material3.CircularProgressIndicator
import com.focusgate.app.util.FocusUnconfirmedException
import com.focusgate.app.ui.FocusGateWidgetProvider
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.data.AgentRepository
import com.focusgate.app.ui.v2.design.FgCard
import com.focusgate.app.ui.v2.design.FgNotice
import com.focusgate.app.ui.v2.design.FgNoticeTone
import com.focusgate.app.ui.v2.design.FgPill
import com.focusgate.app.ui.v2.design.FgSectionHeader
import com.focusgate.app.ui.v2.design.FgSpace
import com.focusgate.app.ui.v2.design.FgStat
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.ui.v2.nav.AppTab
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.FocusAlarm
import androidx.compose.runtime.collectAsState
import com.focusgate.app.util.Notifications
import com.focusgate.app.util.PlanSyncManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.util.Locale

private data class FocusPreset(
    val minutes: Int,
    val icon: String,
    val titleEn: String,
    val titleVi: String,
    val subEn: String,
    val subVi: String,
)

private val FOCUS_PRESETS = listOf(
    FocusPreset(15, "⚡", "Warm-up", "Khởi động", "15m light", "15p nhẹ nhàng"),
    FocusPreset(25, "🍅", "Pomodoro", "Nhịp chuẩn", "25m / 5m", "25p / 5p nghỉ"),
    FocusPreset(50, "🧠", "Deep Work", "Tập trung sâu", "50m block", "50p chuyên sâu"),
    FocusPreset(2, "🔥", "2m Ignition", "Khởi tốc 2p", "Beat inertia", "Phá sức ỳ"),
)

@Composable
fun FocusScreen(
    onGateBot: () -> Unit = {},
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
    plannedTasks: List<RemotePlanTask> = emptyList(),
    initialTaskId: String? = null,
    requestedTool: HubDestination? = null,
    onToolOpened: () -> Unit = {},
    soundscapePlaying: Boolean = false,
    onOpenSanctuary: (() -> Unit)? = null,
    onOpenSoundscape: (() -> Unit)? = null,
    onOpenRoom3D: (() -> Unit)? = null,
    onOpenMoodRestart: (() -> Unit)? = null,
    onPlanRefresh: (RemotePlanSnapshot) -> Unit = {},
    onSessionChanged: () -> Unit = {},
    scrollState: androidx.compose.foundation.ScrollState = rememberScrollState(),
) {
    val context = LocalContext.current
    val host = LocalFgHost.current
    val scope = rememberCoroutineScope()
    val haptic = LocalHapticFeedback.current
    fun tr(en: String, vi: String): String = if (isVi) vi else en

    val signedIn = AgentPreferences.getAccessToken(context) != null
    var overview by remember { mutableStateOf<JSONObject?>(null) }
    var energyLevel by rememberSaveable { mutableStateOf("medium") }
    var todayCoins by rememberSaveable { mutableStateOf(0) }
    var rewardApplied by rememberSaveable { mutableStateOf(false) }

    var selectedMinutes by rememberSaveable { mutableIntStateOf(25) }
    var selectedTaskId by rememberSaveable(initialTaskId) { mutableStateOf(initialTaskId) }
    var busy by remember { mutableStateOf(false) }
    var feedback by remember { mutableStateOf<String?>(null) }

    var activeRunning by remember { mutableStateOf(AgentPreferences.isActiveFocusRunning(context)) }
    var endsAtMs by remember { mutableLongStateOf(AgentPreferences.getActiveFocusEndsAt(context)) }
    var plannedMin by remember { mutableIntStateOf(AgentPreferences.getActiveFocusPlannedMinutes(context).coerceAtLeast(1)) }
    var activeTitle by remember { mutableStateOf(AgentPreferences.getActiveFocusTitle(context)) }
    var sessionId by remember { mutableStateOf(AgentPreferences.getActiveFocusSessionId(context)) }
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }

    LaunchedEffect(Unit, host.dataVersion) {
        if (!signedIn) return@LaunchedEffect
        runCatching { overview = AgentRepository.focusOverview(context, 30) }
        runCatching {
            val ener = AgentRepository.energy(context, 7)
            if (ener.has("level")) energyLevel = ener.getString("level")
            todayCoins = ener.optInt("coinsEarnedToday", 0)
            rewardApplied = ener.optBoolean("rewardApplied", false)
        }
    }

    var startedAtMs by remember { mutableLongStateOf(AgentPreferences.getActiveFocusStartedAt(context)) }
    var needsSync by rememberSaveable { mutableStateOf(false) }
    var savedTaskId by rememberSaveable { mutableStateOf<String?>(null) }
    var showRecap by rememberSaveable { mutableStateOf(false) }
    var breakUntil by rememberSaveable { mutableLongStateOf(0L) }

    fun readTimer() {
        activeRunning = AgentPreferences.isActiveFocusRunning(context)
        if (activeRunning || breakUntil > 0L) nowMs = System.currentTimeMillis()
        endsAtMs = AgentPreferences.getActiveFocusEndsAt(context)
        startedAtMs = AgentPreferences.getActiveFocusStartedAt(context)
        plannedMin = AgentPreferences.getActiveFocusPlannedMinutes(context).coerceAtLeast(1)
        activeTitle = AgentPreferences.getActiveFocusTitle(context)
        sessionId = AgentPreferences.getActiveFocusSessionId(context)
    }

    LaunchedEffect(Unit) {
        while (true) {
            readTimer()
            if (activeRunning || sessionId != null || breakUntil <= nowMs) breakUntil = 0L
            delay(1000L)
        }
    }

    var studio by rememberSaveable { mutableStateOf(false) }
    var roadmap by rememberSaveable { mutableStateOf(false) }
    var roadmapChoice by remember { mutableStateOf<RemotePlanTask?>(null) }
    LaunchedEffect(requestedTool) {
        if (requestedTool != null) {
            studio = requestedTool == HubDestination.STUDIO
            roadmap = requestedTool == HubDestination.ROADMAP
            onToolOpened()
        }
    }
    val openTasks = remember(plannedTasks, roadmapChoice) {
        (plannedTasks + listOfNotNull(roadmapChoice)).distinctBy { it.taskId }
            .filter { it.status != "completed" && it.status != "cancelled" }
    }
    val selectedTask = openTasks.firstOrNull { it.taskId == selectedTaskId || it.planTaskId == selectedTaskId }
    val suggested = selectedTask?.takeUnless { needsSync }?.let(::focusRelayMinutes)
    LaunchedEffect(selectedTask, suggested) {
        selectedMinutes = suggested ?: selectedMinutes.takeIf { minutes ->
            FOCUS_PRESETS.any { it.minutes == minutes }
        } ?: 25
    }

    fun submit(action: String, minutes: Int = selectedMinutes, stopwatch: Boolean = false) {
        if (busy) return
        busy = true
        feedback = null
        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
        val task = selectedTask
        val id = sessionId
        if (action == "complete") savedTaskId = PlanSyncManager.activeTaskId(context)
        if (action == "start") {
            showRecap = false
            savedTaskId = null
        }
        scope.launch {
            try {
                if (!signedIn) {
                    val start = action == "start"
                    val now = System.currentTimeMillis()
                    val title = task?.title ?: tr("Free focus", "Tập trung tự do")
                    AgentPreferences.setActiveFocusRunning(context, start)
                    AgentPreferences.setActiveFocusStartedAt(context, if (start) now else 0L)
                    AgentPreferences.setActiveFocusEndsAt(context, if (start && !stopwatch) now + minutes * 60_000L else 0L)
                    if (start) {
                        AgentPreferences.setActiveFocusMode(context, if (stopwatch) "open_ended" else "custom")
                        AgentPreferences.setActiveFocusPlannedMinutes(context, minutes)
                        AgentPreferences.setActiveFocusTitle(context, title)
                        Notifications.showLiveFocusNotification(context, title, AgentPreferences.getActiveFocusEndsAt(context), false)
                    } else {
                        Notifications.cancelLiveFocusNotification(context)
                        studio = false
                    }
                    feedback = tr("Local timer only. Progress is not synced.", "Đồng hồ trên máy. Tiến độ chưa đồng bộ.")
                    return@launch
                }
                withContext(Dispatchers.IO) {
                    when (action) {
                        "start" -> PlanSyncManager.startRemoteFocusSession(context, minutes, taskId = task?.taskId, stopwatch = stopwatch)
                        "sync" -> PlanSyncManager.reconcileFocusSession(context)
                        else -> if (id != null) PlanSyncManager.updateRemoteFocusSession(context, action, id)
                            else PlanSyncManager.updateActiveRemoteFocusSession(context, action)
                    }
                }
                needsSync = false
                if (action == "complete" || action == "sync") {
                    if (action == "complete") {
                        showRecap = true
                        studio = false
                    }
                    val plan = try {
                        withContext(Dispatchers.IO) { PlanSyncManager.fetchFocusProgress(context) }
                    } catch (error: kotlinx.coroutines.CancellationException) {
                        throw error
                    } catch (_: Exception) {
                        null
                    }
                    if (plan != null) onPlanRefresh(plan)
                    val saved = plan?.plan?.tasks?.find { it.taskId == savedTaskId }
                    if (saved != null) selectedTaskId = saved.taskId
                    needsSync = plan == null || (savedTaskId != null && saved?.focusConfirmed != true)
                    feedback = when {
                        needsSync -> tr("Progress unconfirmed. Sync again.", "Chưa xác nhận tiến độ. Hãy đồng bộ lại.")
                        action == "sync" -> tr("Session status refreshed.", "Đã cập nhật trạng thái phiên.")
                        else -> tr("Session saved.", "Đã lưu phiên.")
                    }
                }
            } catch (error: kotlinx.coroutines.CancellationException) {
                throw error
            } catch (error: Exception) {
                needsSync = true
                feedback = if (error is FocusUnconfirmedException || action == "sync") {
                    tr("Session unconfirmed. Check before retrying.", "Chưa xác nhận phiên. Hãy kiểm tra trước khi thử lại.")
                } else tr("Request failed. Check the session.", "Gửi yêu cầu thất bại. Hãy kiểm tra phiên.")
            } finally {
                readTimer()
                busy = false
                FocusGateWidgetProvider.updateAll(context)
                onSessionChanged()
            }
        }
    }

    val alarm by FocusAlarm.state.collectAsState()
    LaunchedEffect(alarm.breakEnd) { breakUntil = alarm.breakEnd }
    val paused = !activeRunning && (sessionId != null || alarm.target != null)
    val inSession = activeRunning || paused
    val duration = (if (inSession) plannedMin else selectedMinutes).coerceAtLeast(1) * 60_000L
    val openEnded = inSession && AgentPreferences.getActiveFocusMode(context) == "open_ended"
    val seconds = when {
        alarm.target != null -> 0L
        inSession -> focusDisplaySeconds(nowMs, startedAtMs, endsAtMs, duration,
            if (paused) PlanSyncManager.pausedElapsedMs(context) else null, openEnded)
        breakUntil > 0L -> ((breakUntil - nowMs).coerceAtLeast(0L) + 999L) / 1000L
        else -> duration / 1000L
    }
    val progress = when {
        openEnded -> (seconds % 60L) / 60f
        breakUntil > 0L -> seconds / 300f
        else -> seconds * 1000f / duration
    }.coerceIn(0f, 1f)
    val timeText = "%02d:%02d".format(Locale.US, seconds / 60, seconds % 60)
    val minimum = selectedTask?.minValidMinutes ?: 1
    val tooShort = selectedTask != null && selectedMinutes < minimum
    val ready = alarm.target == null && breakUntil == 0L
    LaunchedEffect(ready) {
        if (!ready) {
            studio = false
            roadmap = false
        }
    }
    if (studio && ready) StudioDialog(
        vi = isVi, tasks = openTasks, selected = selectedTask, suggested = suggested,
        active = inSession, paused = paused, canPause = signedIn && sessionId != null,
        title = activeTitle, clock = timeText, progress = progress, busy = busy, needsSync = needsSync,
        message = feedback, onTask = { selectedTaskId = it?.taskId },
        onStart = { minutes, stopwatch -> submit("start", minutes, stopwatch) },
        onGateBot = { studio = false; onGateBot() },
        onAction = { submit(it) }, onRoadmap = { roadmap = true },
        onSound = onOpenSoundscape, onMood = onOpenMoodRestart?.let { open -> { studio = false; open() } },
        close = { studio = false },
    )
    if (roadmap) RoadmapScreen(
        vi = isVi, planned = plannedTasks, canStart = ready && !inSession && !busy && !needsSync,
        onFocus = {
            roadmapChoice = it
            selectedTaskId = it.taskId
            roadmap = false
            studio = true
        },
        close = { roadmap = false },
    )

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(scrollState)
            .padding(horizontal = FgSpace.screenH, vertical = FgSpace.sm),
        verticalArrangement = Arrangement.spacedBy(FgSpace.md),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(tr("Focus", "Tập trung"), Modifier.weight(1f),
                style = MaterialTheme.typography.headlineLarge, fontWeight = FontWeight.Bold)
            TextButton(onClick = onGateBot) { Text("GateBot") }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            Button(enabled = ready, onClick = { studio = true }, modifier = Modifier.weight(1f)) { Text("Studio") }
            OutlinedButton(onClick = { roadmap = true }, modifier = Modifier.weight(1f)) { Text("Roadmap") }
        }
        MissionCard {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                val phase = when {
                    alarm.target != null -> tr("Goal reached", "Đã đạt mục tiêu")
                    breakUntil > 0L -> tr("Break", "Đang nghỉ")
                    paused -> tr("Paused", "Tạm dừng")
                    openEnded -> tr("Time focused", "Đã tập trung")
                    activeRunning -> tr("Remaining", "Còn lại")
                    else -> tr("Ready", "Sẵn sàng")
                }
                Text(phase.uppercase(), color = MaterialTheme.colorScheme.onSurfaceVariant,
                    style = MaterialTheme.typography.labelMedium, letterSpacing = 1.sp, fontWeight = FontWeight.Bold)
                BoxWithConstraints(Modifier.widthIn(max = 220.dp).fillMaxWidth().aspectRatio(1f),
                    contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxSize(),
                        color = if (paused) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.secondary,
                        strokeWidth = 6.dp, trackColor = MaterialTheme.colorScheme.secondary.copy(.13f))
                    val density = LocalDensity.current
                    val digits = with(density) { (maxWidth * (if (timeText.length > 5) .20f else .24f)).toSp() }
                    Text(timeText, style = MaterialTheme.typography.displayLarge.copy(
                        fontFeatureSettings = "tnum", fontSize = digits, lineHeight = digits * 1.15f,
                        letterSpacing = (-1).sp, fontWeight = FontWeight.SemiBold
                    ), maxLines = 1, softWrap = false)
                }
                if (breakUntil == 0L) Text(
                    text = (if (inSession) activeTitle else selectedTask?.title)
                        ?: tr("Free focus", "Tập trung tự do"),
                    style = MaterialTheme.typography.titleMedium,
                    textAlign = TextAlign.Center,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )

                if (!FocusAlarm.audioAvailable(context) && alarm.target == null)
                    Text(tr("Alarm sound off. Check the alarm volume and alert mode.", "Chuông đang tắt. Kiểm tra âm lượng báo thức và chế độ báo."))
                if (alarm.target != null) {
                    Button(onClick = onGateBot) { Text(tr("Goal reached", "Đã đạt mục tiêu")) }
                } else if (needsSync) {
                    Button(enabled = !busy, onClick = { submit("sync") }) {
                        Text(tr("Check session", "Đồng bộ lại"))
                    }
                } else if (breakUntil > 0L) {
                    OutlinedButton(onClick = { FocusAlarm.resetBreak(context); breakUntil = 0L }) {
                        Text(tr("End break", "Kết thúc nghỉ"))
                    }
                } else if (!inSession) {
                    if (selectedTask != null && selectedTask.requiredFocusMinutes > 0 && selectedTask.focusConfirmed) {
                        val done = selectedTask.focusDone
                        val goal = selectedTask.requiredFocusMinutes
                        Text(tr("$done/$goal min credited", "Đã ghi nhận $done/$goal phút"))
                        if (suggested != null && (goal - done < suggested || suggested > 25) && !tooShort) {
                            Text(tr("Minimum session: $suggested min", "Phiên hợp lệ cần ít nhất $suggested phút"))
                        }
                    }
                    val reached = selectedTask != null && selectedTask.focusConfirmed &&
                        selectedTask.requiredFocusMinutes > 0 && selectedTask.focusDone >= selectedTask.requiredFocusMinutes
                    if (tooShort && !reached) Text(
                        tr("Minimum session: $minimum min", "Phiên tối thiểu $minimum phút"),
                        color = MaterialTheme.colorScheme.error)
                    SessionButton(
                        label = when {
                            reached -> tr("Review task", "Xem lại việc")
                            busy -> tr("Starting…", "Đang bắt đầu…")
                            else -> tr("Focus $selectedMinutes min", "Tập trung $selectedMinutes phút")
                        },
                        enabled = !busy && (reached || !tooShort),
                        onClick = { if (reached) nav.selectTab(AppTab.PLAN) else submit("start") },
                        play = !reached
                    )
                    if (showRecap) {
                        OutlinedButton(onClick = { FocusAlarm.startBreak(context, System.currentTimeMillis() + 300_000L, savedTaskId) }) {
                            Text(tr("Take a 5 min break", "Nghỉ 5 phút"))
                        }
                        openTasks.firstOrNull { it.taskId != savedTaskId }?.let { next ->
                            OutlinedButton(onClick = { selectedTaskId = next.taskId; savedTaskId = null; showRecap = false }) {
                                Text(tr("Next · ", "Việc tiếp theo · ") + next.title)
                            }
                        }
                    }
                    if (!showRecap && onOpenMoodRestart != null) {
                        OutlinedButton(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp),
                            contentPadding = PaddingValues(horizontal = 12.dp, vertical = 9.dp),
                            onClick = onOpenMoodRestart,
                        ) {
                            Text(
                                text = tr("🎲 Low mood? Spin 2m Restart Mood", "🎲 Mất hứng? Quay Restart Mood 2p"),
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.SemiBold,
                            )
                        }
                    }
                } else {
                    if (signedIn && sessionId != null) {
                        SessionButton(if (paused) tr("Resume", "Tiếp tục phiên") else tr("Pause", "Tạm dừng"),
                            enabled = !busy, onClick = { submit(if (paused) "resume" else "pause") }, play = paused)
                        if (PermissionChecks.hasOverlayAccess(context)) {
                            OutlinedButton(
                                modifier = Modifier.fillMaxWidth(),
                                enabled = !busy && activeRunning,
                                onClick = {
                                    context.startService(
                                        Intent(context, AppUsageMonitorService::class.java)
                                            .setAction(AppUsageMonitorService.ACTION_SHOW_FOCUS_CLOCK),
                                    )
                                },
                            ) {
                                Text(tr("Show floating focus clock", "Hiện đồng hồ tập trung nổi"))
                            }
                        } else {
                            OutlinedButton(
                                modifier = Modifier.fillMaxWidth(),
                                onClick = { PermissionChecks.openOverlaySettings(context) },
                            ) { Text(tr("Enable overlay for floating clock", "Cấp quyền nổi cho đồng hồ")) }
                        }
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        OutlinedButton(
                            modifier = Modifier.weight(1f),
                            enabled = !busy,
                            shape = RoundedCornerShape(14.dp),
                            onClick = { submit("complete") },
                        ) {
                            Text(tr("Save session", "Lưu phiên"))
                        }
                        OutlinedButton(
                            modifier = Modifier.weight(1f),
                            enabled = !busy,
                            shape = RoundedCornerShape(14.dp),
                            onClick = { submit("cancel") },
                        ) {
                            Text(tr("Cancel", "Hủy"))
                        }
                    }
                    if (!paused && onOpenSanctuary != null) {
                        OutlinedButton(
                            modifier = Modifier.fillMaxWidth(),
                            shape = RoundedCornerShape(14.dp),
                            onClick = onOpenSanctuary,
                        ) {
                            Text(tr("⛶ Open Fullscreen Sanctuary", "⛶ Mở chế độ Toàn màn hình"))
                        }
                    }
                }
            }
        }

        if (!feedback.isNullOrBlank()) {
            FgNotice(text = feedback.orEmpty(), tone = FgNoticeTone.INFO)
        }

        // Mode & Duration Presets (when idle)
        if (!activeRunning && !paused && !busy && !needsSync && breakUntil == 0L) {
            FgSectionHeader(
                title = tr("Session Mode", "Chế độ tập trung"),
                subtitle = tr("Pick a rhythm before starting", "Chọn nhịp độ phù hợp lúc này"),
            )
            val compact = LocalDensity.current.fontScale > 1.25f
            FOCUS_PRESETS.chunked(if (compact) 1 else 2).forEach { row ->
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    row.forEach { preset ->
                        val isSel = selectedMinutes == preset.minutes
                        Surface(
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(16.dp),
                            color = if (isSel) {
                                MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.72f)
                            } else {
                                MaterialTheme.colorScheme.surfaceContainerLow
                            },
                            border = BorderStroke(
                                width = if (isSel) 1.5.dp else 1.dp,
                                color = if (isSel) {
                                    MaterialTheme.colorScheme.primary
                                } else {
                                    MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.65f)
                                },
                            ),
                            onClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                selectedMinutes = preset.minutes
                            },
                        ) {
                            Column(
                                modifier = Modifier.padding(12.dp),
                                verticalArrangement = Arrangement.spacedBy(2.dp),
                            ) {
                                Text(
                                    text = tr(preset.titleEn, preset.titleVi),
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = FontWeight.Bold,
                                )
                                Text(
                                    text = tr(preset.subEn, preset.subVi),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                }
            }

            if (openTasks.isNotEmpty()) {
                FgSectionHeader(
                    title = tr("Attach Task", "Gắn nhiệm vụ"),
                    subtitle = tr("Earn domain XP & focus progress", "Tích lũy phút & XP đúng lĩnh vực"),
                )
                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    item {
                        FilterChip(
                            selected = selectedTaskId == null,
                            onClick = { selectedTaskId = null },
                            label = { Text(tr("Free focus", "Tự do")) },
                        )
                    }
                    items(openTasks) { task ->
                        val isSel = selectedTaskId == task.taskId || selectedTaskId == task.planTaskId
                        FilterChip(
                            selected = isSel,
                            onClick = { selectedTaskId = task.taskId },
                            label = {
                                Text(
                                    text = task.title,
                                    modifier = Modifier.widthIn(max = 220.dp),
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            },
                        )
                    }
                }
            }
        }

        OutlinedButton(onClick = { com.focusgate.app.service.MediaIslandService.configure(context, isVi) },
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
            Text(tr("Dynamic Island · Music & focus", "Dynamic Island · Nhạc và tập trung"))
        }

        // Atmosphere, Mood Restart & Energy Card
        FgCard {
            Column(
                modifier = Modifier.fillMaxWidth(),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Text(
                    text = tr("Energy & Atmosphere", "Năng lượng & Không gian"),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                )
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    FgPill(
                        text = tr("🔋 High", "🔋 Cao"),
                        selected = energyLevel == "high",
                        onClick = { energyLevel = "high" },
                        modifier = Modifier.weight(1f),
                    )
                    FgPill(
                        text = tr("⚡ Med", "⚡ Vừa"),
                        selected = energyLevel == "medium",
                        onClick = { energyLevel = "medium" },
                        modifier = Modifier.weight(1f),
                    )
                    FgPill(
                        text = tr("🪫 Low", "🪫 Thấp"),
                        selected = energyLevel == "low",
                        onClick = { energyLevel = "low" },
                        modifier = Modifier.weight(1f),
                    )
                }
                if (rewardApplied && todayCoins > 0) {
                    Text(
                        text = tr("✓ Checked in today (+$todayCoins 🪙)", "✓ Đã điểm danh năng lượng (+$todayCoins 🪙)"),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    if (onOpenSoundscape != null) {
                        OutlinedButton(
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                            onClick = onOpenSoundscape,
                        ) {
                            Text(
                                text = if (soundscapePlaying) tr("🎧 Audio ON", "🎧 Âm thanh BẬT") else tr("🎧 Soundscape", "🎧 Âm thanh"),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                    if (onOpenRoom3D != null) {
                        OutlinedButton(
                            modifier = Modifier.weight(1f),
                            shape = RoundedCornerShape(12.dp),
                            contentPadding = PaddingValues(horizontal = 10.dp, vertical = 8.dp),
                            onClick = onOpenRoom3D,
                        ) {
                            Text(
                                text = tr("🏠 3D Room", "🏠 Phòng 3D"),
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                    }
                }
                if (onOpenMoodRestart != null) {
                    Surface(
                        modifier = Modifier.fillMaxWidth(),
                        shape = RoundedCornerShape(14.dp),
                        color = if (energyLevel == "low") {
                            MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.7f)
                        } else {
                            MaterialTheme.colorScheme.surfaceContainerHigh
                        },
                        border = BorderStroke(
                            1.dp,
                            if (energyLevel == "low") MaterialTheme.colorScheme.primary.copy(alpha = 0.45f)
                            else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f),
                        ),
                        onClick = onOpenMoodRestart,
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
                                    text = tr("Restart Mood · Anti-Inertia", "Restart Mood · Phá sức ỳ"),
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = FontWeight.Bold,
                                )
                                Text(
                                    text = tr(
                                        "Spin a 2–3 min challenge to get back in flow",
                                        "Quay thử thách 2–3 phút để vào nhịp ngay",
                                    ),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Text("›", style = MaterialTheme.typography.titleLarge)
                        }
                    }
                }
            }
        }

        // Focus Stats Snapshot
        val totalMins = overview?.optInt("totalCreditedMinutes", 0) ?: 0
        val totalSessions = overview?.optInt("validSessions", 0) ?: 0
        if (signedIn && (totalMins > 0 || totalSessions > 0)) {
            FgCard {
                Column(
                    modifier = Modifier.fillMaxWidth(),
                    verticalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        text = tr("30-Day Focus Summary", "Tổng kết 30 ngày"),
                        style = MaterialTheme.typography.titleSmall,
                        fontWeight = FontWeight.SemiBold,
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(16.dp),
                    ) {
                        FgStat(
                            value = "${totalMins}m",
                            label = tr("Credited Focus", "Phút hợp lệ"),
                            modifier = Modifier.weight(1f),
                        )
                        FgStat(
                            value = "$totalSessions",
                            label = tr("Valid Sessions", "Phiên đạt chuẩn"),
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }

        Spacer(Modifier.height(16.dp))
    }
}
