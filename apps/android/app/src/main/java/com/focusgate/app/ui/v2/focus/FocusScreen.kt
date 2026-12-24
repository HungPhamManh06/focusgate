package com.focusgate.app.ui.v2.focus

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Close
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.ui.v2.FgHostState
import com.focusgate.app.ui.v2.FgSheet
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.design.FgBadge
import com.focusgate.app.ui.v2.design.FgCard
import com.focusgate.app.ui.v2.design.FgDivider
import com.focusgate.app.ui.v2.design.FgErrorState
import com.focusgate.app.ui.v2.design.FgHeroCard
import com.focusgate.app.ui.v2.design.FgLoading
import com.focusgate.app.ui.v2.design.FgNotice
import com.focusgate.app.ui.v2.design.FgPrimaryButton
import com.focusgate.app.ui.v2.design.FgSectionHeader
import com.focusgate.app.ui.v2.design.FgStat
import com.focusgate.app.ui.v2.design.FgSecondaryButton
import com.focusgate.app.ui.v2.design.FgSpace
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.ui.v2.nav.AppRoute
import com.focusgate.app.ui.v2.nav.AppTab
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.PlanSyncManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.async
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.concurrent.locks.ReentrantLock
import com.focusgate.app.ui.v2.design.FgScreenContent
import com.focusgate.app.ui.v2.data.AgentMobileApi
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.rememberCoroutineScope
import org.json.JSONObject
import androidx.compose.foundation.background
import androidx.compose.ui.text.style.TextAlign
import com.focusgate.app.ui.v2.design.FgPill
import com.focusgate.app.ui.v2.design.FgEmptyState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip

/** Focus màn - màn tập trung đầy đủ (timer + task + insights + energy). */
@Composable
fun FocusScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val host = LocalFgHost.current
    val scope = rememberCoroutineScope()
    val lock = remember { ReentrantLock() }

    // State timer & fokus
    var activeSession by remember { mutableStateOf(false) }
    var elapsedSec by rememberSaveable { mutableStateOf(0) }
    var plannedMinutes by rememberSaveable { mutableStateOf(25) }
    var sessionMode by rememberSaveable { mutableStateOf("pomodoro_25_5") }
    var taskId by rememberSaveable { mutableStateOf<String?>(null) }
    var sessionTitle by rememberSaveable { mutableStateOf("") }
    var isPaused by rememberSaveable { mutableStateOf(false) }
    var showBreakTimer by rememberSaveable { mutableStateOf(false) }
    var breakSecLeft by rememberSaveable { mutableStateOf(0) }

    // Loading / error
    var snapshot by remember { mutableStateOf<RemotePlanSnapshot?>(null) }
    var loadingInsights by remember { mutableStateOf(true) }
    var errorMessage by remember { mutableStateOf<String?>(null) }
    var energyLevel by rememberSaveable { mutableStateOf(5) }
    var todayCoinsEarned by rememberSaveable { mutableStateOf(0) }

    // ------------ Load plan & open tasks ------------
    LaunchedEffect(activeSession) {
        if (activeSession) {
            // load plan + energy + insights lazily khi đang focus
            scope.launch {
                try {
                    val fresh = withContext(Dispatchers.IO) { PlanSyncManager.syncNow(context) }
                    snapshot = fresh
                    host.updatePlanTasks(fresh)
                    // energy check-in
                    val en = withContext(Dispatchers.IO) {
                        AgentMobileApi.get(context, "energy")
                    }
                    energyLevel = en.optInt("level", 5)
                    todayCoinsEarned = en.optInt("coinsEarned", 0)
                } catch (e: Exception) {
                    errorMessage = e.message ?: "Không tải được dữ liệu"
                } finally {
                    loadingInsights = false
                }
            }
        }
    }

    // ------------ Timer logic ------------
    val totalSec = plannedMinutes * 60
    val remainingSec = if (showBreakTimer) breakSecLeft else totalSec - elapsedSec
    val minutesRem = remainingSec.coerceAtLeast(0) / 60
    val secondsRem = remainingSec.coerceAtLeast(0) % 60

    // Start timer from consumeFocusStart
    LaunchedEffect(host.consumeFocusStart()?.minutes ?: plannedMinutes) {
        val pending = host.consumeFocusStart()
        if (pending != null && pending.minutes > 0) {
            plannedMinutes = pending.minutes
            taskId = pending.taskId
            sessionTitle = pending.title ?: if (isVi) "Tập trung tự do" else "Free focus"
            activeSession = true
            elapsedSec = 0
            isPaused = false
            sessionMode = "pomodoro_25_5"
        }
    }

    // Timer tick coroutine (runs while active & not paused)
    var timerJob by remember { mutableStateOf<kotlinx.coroutines.Job?>(null) }
    LaunchedEffect(activeSession, isPaused) {
        if (activeSession && !isPaused) {
            timerJob = kotlinx.coroutines.withContext(Dispatchers.Main) {
                async {
                    while (activeSession && !isPaused && elapsedSec < totalSec) {
                        kotlinx.coroutines.delay(1000L)
                        if (activeSession && !isPaused) {
                            elapsedSec += 1
                            // auto-pause when done
                            if (elapsedSec >= totalSec) {
                                activeSession = false
                                // complete flow
                                try {
                                    val fresh = withContext(Dispatchers.IO) {
                                        PlanSyncManager.completeTaskAndSync(context, taskId ?: "")
                                    }
                                    snapshot = fresh
                                    host.bumpData()
                                    // try energy check-in
                                    try {
                                        val now = java.time.LocalDate.now()
                                        val enBody = JSONObject().apply {
                                            put("level", energyLevel.coerceIn(1, 5))
                                            put("note", if (isVi) "Phiên tốt" else "Good session")
                                        }
                                        val enResp = AgentMobileApi.post(context, "energy", enBody)
                                        todayCoinsEarned = enResp.optInt("coinsEarned", 0)
                                    } catch (_: Exception) {
                                        // ignore energy failure, timer complete is main
                                    }
                                } catch (_: Exception) {
                                    // non-critical
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    // ------------ UI ------------
    // Mode selector row (quick presets)
    val modeLabels = if (isVi) listOf("Nhanh 15p", "Pomodoro 25/5", "Sâu 50/10", "Tùy chỉnh") else listOf("Quick 15m", "Pomodoro 25/5", "Deep 50/10", "Custom")
    val modeValues = if (isVi) listOf("quick_15", "pomodoro_25_5", "deep_50_10", "custom") else listOf("quick_15", "pomodoro_25_5", "deep_50_10", "custom")

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 32.dp),
    ) {
        FgScreenContent {

            // --- Header: active timer or start card ---
            if (activeSession) {
                FgHeroCard(contentPadding = 20.dp) {
                    Column(verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            text = if (isVi) "Tập trung đang chạy" else "Focus in progress",
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.onBackground,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = "$minutesRem:$secondsRem%02d",
                            style = MaterialTheme.typography.displayLarge,
                            color = MaterialTheme.colorScheme.primary,
                            fontWeight = FontWeight.Bold,
                        )
                        Spacer(Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.SpaceBetween, modifier = Modifier.fillMaxWidth()) {
                            FgPrimaryButton(
                                text = if (isVi) "Tạm dừng" else "Pause",
                                onClick = { isPaused = true },
                                modifier = Modifier.weight(1f),
                            )
                            FgSecondaryButton(
                                text = if (isVi) "Hủy bỏ" else "Cancel",
                                onClick = { activeSession = false; elapsedSec = 0; isPaused = false },
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            } else {
                // Start card
                FgHeroCard(contentPadding = 24.dp) {
                    Column(verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(
                            text = if (isVi) "Bắt đầu phiên tập trung" else "Start Focus Session",
                            style = MaterialTheme.typography.titleLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Spacer(Modifier.height(12.dp))
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            modeValues.forEachIndexed { idx, mode ->
                                val selected = sessionMode == mode
                                FgPill(
                                    text = modeLabels[idx],
                                    selected = selected,
                                    onClick = {
                                        sessionMode = mode
                                        // map mode to planned minutes
                                        plannedMinutes = when (mode) {
                                            "quick_15" -> 15
                                            "pomodoro_25_5" -> 25
                                            "deep_50_10" -> 50
                                            "custom" -> 25 // default, user can edit
                                            else -> 25
                                        }
                                        elapsedSec = 0
                                        activeSession = true
                                    },
                                    modifier = Modifier.weight(1f),
                                )
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                        FgPrimaryButton(
                            text = if (isVi) "Tự do 25p" else "Free 25m",
                            onClick = {
                                plannedMinutes = 25
                                taskId = null
                                sessionTitle = if (isVi) "Tập trung tự do" else "Free focus"
                                activeSession = true
                                elapsedSec = 0
                            },
                            modifier = Modifier.fillMaxWidth(),
                        )
                        if (taskId != null) {
                                val displayTaskId = taskId?.take(20) ?: ""
                                FgNotice(
                                    text = if (isVi) "Việc: $displayTaskId" else "Task: $displayTaskId",
                                    tone = com.focusgate.app.ui.v2.design.FgNoticeTone.INFO,
                                )
                            }
                    }
                }
            }

            // --- Quick actions row ---
            FgSectionHeader(
                title = if (isVi) "Thao tác nhanh" else "Quick actions",
            )
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                // AI Coach
                FgCard(modifier = Modifier.weight(1f), onClick = { host.sheet = FgSheet.AI }) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(text = "AI", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                        Text(text = if (isVi) "Trợ lý AI" else "AI Coach", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface)
                    }
                }
                // Soundscape
                FgCard(modifier = Modifier.weight(1f), onClick = { host.sheet = FgSheet.SOUNDSCAPE }) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(text = "♪", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                        Text(text = if (isVi) "Âm thanh" else "Soundscape", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface)
                    }
                }
                // Mood
                FgCard(modifier = Modifier.weight(1f), onClick = { host.sheet = FgSheet.MOOD }) {
                    Column(verticalArrangement = Arrangement.spacedBy(6.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(text = "↺", style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                        Text(text = if (isVi) "Tâm trạng" else "Mood reset", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurface)
                    }
                }
            }

            // --- Energy check-in ---
            if (snapshot != null) {
                FgSectionHeader(
                    title = if (isVi) "Năng lượng & Power-Ups" else "Energy & Power-Ups",
                )
                // Today's level
                if (todayCoinsEarned > 0) {
                    FgNotice(
                        text = if (isVi) "Đã đạt level $energyLevel, cộng $todayCoinsEarned xu" else "Level $energyLevel earned $todayCoinsEarned coins",
                        tone = com.focusgate.app.ui.v2.design.FgNoticeTone.INFO,
                    )
                }
                // Energy chips
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    (1..5).forEach { level ->
                        val selected = energyLevel == level
                        FgPill(
                            text = level.toString(),
                            selected = selected,
                            onClick = {
                                energyLevel = level
                                // POST energy check-in
                                try {
                                    val body = JSONObject().apply { put("level", level) }
                                    val resp = AgentMobileApi.post(context, "energy", body)
                                    todayCoinsEarned = resp.optInt("coinsEarned", 0)
                                    host.bumpData()
                                } catch (_: Exception) {
                                    // non-critical
                                }
                            },
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
                // Note field
                OutlinedTextField(
                    value = "",
                    onValueChange = {},
                    placeholder = { Text(if (isVi) "Ghi nhận cảm nhận" else "Add a note") },
                    modifier = Modifier.fillMaxWidth(),
                    minLines = 1,
                    maxLines = 1,
                    shape = RoundedCornerShape(8.dp),
                )
            }

            // --- History & Insights ---
            FgSectionHeader(
                title = if (isVi) "Lịch sử tập trung" else "Focus History",
            )
            if (loadingInsights) {
                FgLoading(label = if (isVi) "Đang tải…" else "Loading…")
            } else if (snapshot != null) {
                // simple row aggregate
                val totalSessions = snapshot!!.plan?.tasks?.size ?: 0
                val validMinutes = snapshot!!.plan?.tasks?.sumOf { it.requiredFocusMinutes } ?: 0
                val rowItems = if (isVi) "$totalSessions phiên, $validMinutes phút" else "$totalSessions sessions, $validMinutes minutes"
                FgCard(contentPadding = 12.dp) {
                    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(text = rowItems, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                        val plan = snapshot!!.plan
                        if (plan != null && plan.tasks.isNotEmpty()) {
                            plan.tasks.take(4).forEach { task ->
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text(text = task.title, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurface, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f))
                                    Text(text = "${task.requiredFocusMinutes}′", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            } else {
                FgEmptyState(
                    title = if (isVi) "Chưa có dữ liệu lịch sử" else "No focus history yet",
                    message = if (isVi) "Hoàn thành các phiên tập trung sẽ xuất hiện ở đây" else "Completed sessions will appear here",
                    actionLabel = if (isVi) "Mở Kế hoạch" else "Open Plan",
                    onAction = { nav.selectTab(AppTab.PLAN) },
                )
            }

            // --- Break timer (optional after focus) ---
            if (showBreakTimer && breakSecLeft > 0) {
                FgSectionHeader(title = if (isVi) "Nghỉ ngơi" else "Break")
                val brMin = breakSecLeft / 60
                val brSec = breakSecLeft % 60
                FgHeroCard(contentPadding = 16.dp) {
                    Column(verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(text = if (isVi) "Thời gian nghỉ" else "Break time", style = MaterialTheme.typography.titleLarge, color = MaterialTheme.colorScheme.onBackground)
                        Text(text = "$brMin:$brSec%02d", style = MaterialTheme.typography.displayLarge, color = MaterialTheme.colorScheme.primary, fontWeight = FontWeight.Bold)
                        Spacer(Modifier.height(8.dp))
                        Row(horizontalArrangement = Arrangement.SpaceBetween) {
                            FgPrimaryButton(text = if (isVi) "Tiếp tục" else "Resume", onClick = { showBreakTimer = false; breakSecLeft = 0 }, modifier = Modifier.weight(1f))
                            FgSecondaryButton(text = if (isVi) "Bỏ qua" else "Skip", onClick = { showBreakTimer = false; breakSecLeft = 0 }, modifier = Modifier.weight(1f))
                        }
                    }
                }
            }
        }
    }
}