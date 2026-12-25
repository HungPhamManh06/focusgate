package com.focusgate.app.ui.v2.focus

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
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
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.ui.FocusGateWidgetProvider
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.data.AgentRepository
import com.focusgate.app.ui.v2.design.FgCard
import com.focusgate.app.ui.v2.design.FgHeroCard
import com.focusgate.app.ui.v2.design.FgNotice
import com.focusgate.app.ui.v2.design.FgNoticeTone
import com.focusgate.app.ui.v2.design.FgPill
import com.focusgate.app.ui.v2.design.FgSectionHeader
import com.focusgate.app.ui.v2.design.FgSpace
import com.focusgate.app.ui.v2.design.FgStat
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.util.AgentPreferences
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
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
    plannedTasks: List<RemotePlanTask> = emptyList(),
    initialTaskId: String? = null,
    soundscapePlaying: Boolean = false,
    onOpenSanctuary: (() -> Unit)? = null,
    onOpenSoundscape: (() -> Unit)? = null,
    onOpenRoom3D: (() -> Unit)? = null,
    onOpenMoodRestart: (() -> Unit)? = null,
    onSessionChanged: () -> Unit = {},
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
    var selectedTaskId by remember(initialTaskId) { mutableStateOf(initialTaskId) }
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

    LaunchedEffect(activeRunning, endsAtMs) {
        while (activeRunning) {
            nowMs = System.currentTimeMillis()
            activeRunning = AgentPreferences.isActiveFocusRunning(context)
            endsAtMs = AgentPreferences.getActiveFocusEndsAt(context)
            plannedMin = AgentPreferences.getActiveFocusPlannedMinutes(context).coerceAtLeast(1)
            activeTitle = AgentPreferences.getActiveFocusTitle(context)
            sessionId = AgentPreferences.getActiveFocusSessionId(context)
            delay(1000L)
        }
    }

    val openTasks = remember(plannedTasks) {
        plannedTasks.filter { it.status != "completed" }
    }
    val selectedTask = remember(openTasks, selectedTaskId) {
        openTasks.firstOrNull { it.taskId == selectedTaskId || it.planTaskId == selectedTaskId }
    }

    val totalDurationMs = (if (activeRunning) plannedMin else selectedMinutes).coerceAtLeast(1) * 60_000L
    val remainingMs = if (activeRunning && endsAtMs > 0L) (endsAtMs - nowMs).coerceAtLeast(0L) else totalDurationMs
    val progress = if (activeRunning && totalDurationMs > 0L) {
        ((totalDurationMs - remainingMs).toFloat() / totalDurationMs.toFloat()).coerceIn(0f, 1f)
    } else {
        0f
    }
    val mins = (remainingMs / 1000L) / 60L
    val secs = (remainingMs / 1000L) % 60L
    val timeText = "%02d:%02d".format(Locale.US, mins, secs)

    val primaryColor = MaterialTheme.colorScheme.primary
    val trackColor = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f)

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = FgSpace.screenH, vertical = FgSpace.sm),
        verticalArrangement = Arrangement.spacedBy(FgSpace.md),
    ) {
        // Hero Timer Studio Card
        FgHeroCard(contentPadding = 16.dp) {
            Column(
                modifier = Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = if (activeRunning) {
                        Color(0xFF10B981).copy(alpha = 0.16f)
                    } else {
                        MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.6f)
                    },
                ) {
                    Text(
                        text = if (activeRunning) {
                            tr("● FOCUS ACTIVE", "● ĐANG TẬP TRUNG")
                        } else {
                            tr("FOCUS STUDIO", "PHÒNG TẬP TRUNG")
                        },
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = if (activeRunning) Color(0xFF10B981) else MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 5.dp),
                    )
                }

                Box(
                    modifier = Modifier.size(176.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Canvas(modifier = Modifier.fillMaxSize()) {
                        val strokePx = 11.dp.toPx()
                        val arcSize = Size(size.width - strokePx, size.height - strokePx)
                        val topLeft = Offset(strokePx / 2f, strokePx / 2f)
                        drawArc(
                            color = trackColor,
                            startAngle = -90f,
                            sweepAngle = 360f,
                            useCenter = false,
                            topLeft = topLeft,
                            size = arcSize,
                            style = Stroke(width = strokePx, cap = StrokeCap.Round),
                        )
                        val sweep = if (activeRunning) (progress * 360f).coerceAtLeast(6f) else 360f
                        drawArc(
                            color = if (activeRunning) primaryColor else primaryColor.copy(alpha = 0.28f),
                            startAngle = -90f,
                            sweepAngle = sweep,
                            useCenter = false,
                            topLeft = topLeft,
                            size = arcSize,
                            style = Stroke(width = strokePx, cap = StrokeCap.Round),
                        )
                    }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            text = timeText,
                            fontFamily = FontFamily.Monospace,
                            fontSize = 38.sp,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onSurface,
                        )
                        Text(
                            text = if (activeRunning) {
                                activeTitle ?: tr("Deep Focus", "Tập trung sâu")
                            } else {
                                selectedTask?.title ?: tr("Free Focus Sprint", "Phiên tập trung tự do")
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            modifier = Modifier.padding(horizontal = 24.dp),
                        )
                    }
                }

                if (!activeRunning) {
                    Button(
                        modifier = Modifier
                            .fillMaxWidth()
                            .height(48.dp),
                        enabled = !busy,
                        shape = RoundedCornerShape(16.dp),
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                            busy = true
                            feedback = null
                            val taskTitle = selectedTask?.title
                                ?: tr("Focus (${selectedMinutes}m)", "Tập trung (${selectedMinutes}p)")
                            val newEndsAt = System.currentTimeMillis() + selectedMinutes * 60_000L
                            AgentPreferences.setActiveFocusRunning(context, true)
                            AgentPreferences.setActiveFocusEndsAt(context, newEndsAt)
                            AgentPreferences.setActiveFocusPlannedMinutes(context, selectedMinutes)
                            AgentPreferences.setActiveFocusTitle(context, taskTitle)
                            Notifications.showLiveFocusNotification(
                                context = context,
                                taskTitle = taskTitle,
                                endsAtEpochMs = newEndsAt,
                                isPaused = false,
                            )
                            FocusGateWidgetProvider.updateAll(context)
                            activeRunning = true
                            endsAtMs = newEndsAt
                            plannedMin = selectedMinutes
                            activeTitle = taskTitle
                            scope.launch {
                                try {
                                    if (signedIn) {
                                        withContext(Dispatchers.IO) {
                                            PlanSyncManager.startRemoteFocusSession(
                                                context = context,
                                                plannedMinutes = selectedMinutes,
                                                taskId = selectedTask?.taskId,
                                            )
                                            PlanSyncManager.syncRemoteFocusSession(context)
                                        }
                                        sessionId = AgentPreferences.getActiveFocusSessionId(context)
                                    }
                                    onSessionChanged()
                                } finally {
                                    busy = false
                                }
                            }
                        },
                    ) {
                        Text(
                            text = if (busy) {
                                tr("Starting...", "Đang bắt đầu...")
                            } else {
                                tr("▶ Start ${selectedMinutes}m Focus", "▶ Bắt đầu Tập trung ${selectedMinutes}p")
                            },
                            fontWeight = FontWeight.Bold,
                        )
                    }
                    if (onOpenMoodRestart != null) {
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
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Button(
                            modifier = Modifier.weight(1f),
                            enabled = !busy,
                            shape = RoundedCornerShape(14.dp),
                            onClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                                busy = true
                                scope.launch {
                                    try {
                                        val earned = if (signedIn) {
                                            withContext(Dispatchers.IO) {
                                                val sid = sessionId
                                                if (!sid.isNullOrBlank()) {
                                                    PlanSyncManager.updateRemoteFocusSession(context, "complete", sid)
                                                } else {
                                                    PlanSyncManager.updateActiveRemoteFocusSession(context, "complete")
                                                }
                                            }
                                        } else 0
                                        AgentPreferences.setActiveFocusRunning(context, false)
                                        AgentPreferences.setActiveFocusEndsAt(context, 0L)
                                        Notifications.cancelLiveFocusNotification(context)
                                        FocusGateWidgetProvider.updateAll(context)
                                        activeRunning = false
                                        feedback = if (earned > 0) {
                                            tr("Session complete! +$earned 🪙", "Hoàn thành phiên! +$earned 🪙")
                                        } else {
                                            tr("Session completed!", "Đã hoàn thành phiên tập trung!")
                                        }
                                        onSessionChanged()
                                    } finally {
                                        busy = false
                                    }
                                }
                            },
                        ) {
                            Text(tr("✓ Complete", "✓ Hoàn thành"), maxLines = 1)
                        }
                        OutlinedButton(
                            modifier = Modifier.weight(1f),
                            enabled = !busy,
                            shape = RoundedCornerShape(14.dp),
                            onClick = {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                busy = true
                                scope.launch {
                                    try {
                                        if (signedIn) {
                                            withContext(Dispatchers.IO) {
                                                val sid = sessionId
                                                if (!sid.isNullOrBlank()) {
                                                    PlanSyncManager.updateRemoteFocusSession(context, "cancel", sid)
                                                } else {
                                                    PlanSyncManager.updateActiveRemoteFocusSession(context, "cancel")
                                                }
                                            }
                                        }
                                        AgentPreferences.setActiveFocusRunning(context, false)
                                        AgentPreferences.setActiveFocusEndsAt(context, 0L)
                                        Notifications.cancelLiveFocusNotification(context)
                                        FocusGateWidgetProvider.updateAll(context)
                                        activeRunning = false
                                        onSessionChanged()
                                    } finally {
                                        busy = false
                                    }
                                }
                            },
                        ) {
                            Text(tr("Cancel", "Hủy"), maxLines = 1)
                        }
                    }
                    if (onOpenSanctuary != null) {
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
        if (!activeRunning) {
            FgSectionHeader(
                title = tr("Session Mode", "Chế độ tập trung"),
                subtitle = tr("Pick a rhythm before starting", "Chọn nhịp độ phù hợp lúc này"),
            )
            FOCUS_PRESETS.chunked(2).forEach { row ->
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
                                    text = "${preset.icon} ${tr(preset.titleEn, preset.titleVi)}",
                                    style = MaterialTheme.typography.labelLarge,
                                    fontWeight = FontWeight.Bold,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text(
                                    text = tr(preset.subEn, preset.subVi),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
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
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            },
                        )
                    }
                }
            }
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
                        color = Color(0xFF10B981),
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
