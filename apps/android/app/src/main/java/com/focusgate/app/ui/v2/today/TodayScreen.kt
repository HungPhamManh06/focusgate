package com.focusgate.app.ui.v2.today

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Check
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
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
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
import com.focusgate.app.ui.v2.design.FgDisclosure
import androidx.compose.material3.LinearProgressIndicator
import com.focusgate.app.ui.v2.design.FgDivider
import com.focusgate.app.ui.v2.design.FgErrorState
import com.focusgate.app.ui.v2.design.FgHeroCard
import com.focusgate.app.ui.v2.design.FgLoading
import com.focusgate.app.ui.v2.design.FgNotice
import com.focusgate.app.ui.v2.design.FgPrimaryButton
import com.focusgate.app.ui.v2.design.FgScreenContent
import com.focusgate.app.ui.v2.design.FgSecondaryButton
import com.focusgate.app.ui.v2.design.FgSectionHeader
import com.focusgate.app.ui.v2.design.FgSpace
import com.focusgate.app.ui.v2.design.FgStat
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.ui.v2.nav.AppRoute
import com.focusgate.app.ui.v2.nav.AppTab
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.PlanSyncManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import com.focusgate.app.ui.v2.data.AgentMobileApi
import org.json.JSONObject
import androidx.compose.foundation.background
import androidx.compose.ui.text.style.TextAlign
import com.focusgate.app.ui.v2.design.FgPill
import com.focusgate.app.ui.v2.design.FgEmptyState
import androidx.compose.ui.draw.clip

/**
 * Today: the daily cockpit. One hero next-action card, the plan checklist with
 * one-tap completion, real progress (earned minutes, coins), quick actions and
 * a private evening note. Heavy secondary surfaces (rank, game loop, shop,
 * statistics) live in Explore so this screen stays task-first.
 */
@Composable
fun TodayScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val host = LocalFgHost.current
    val scope = rememberCoroutineScope()

    var snapshot by remember { mutableStateOf<RemotePlanSnapshot?>(null) }
    var loading by remember { mutableStateOf(true) }
    var syncing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var completingId by remember { mutableStateOf<String?>(null) }
    var infoMessage by remember { mutableStateOf<String?>(null) }
    var signedIn by remember { mutableStateOf(AgentPreferences.getAccessToken(context) != null) }

    var reflection by remember { mutableStateOf(AgentPreferences.getDailyReflection(context)) }
    var reflectionSaved by remember { mutableStateOf(false) }

    suspend fun load(showSpinner: Boolean) {
        signedIn = AgentPreferences.getAccessToken(context) != null
        if (!signedIn) {
            loading = false
            error = null
            return
        }
        if (showSpinner) loading = true else syncing = true
        try {
            val fresh = withContext(Dispatchers.IO) { PlanSyncManager.syncNow(context) }
            snapshot = fresh
            host.updatePlanTasks(fresh)
            error = null
        } catch (e: Exception) {
            error = e.message ?: if (isVi) "Không đồng bộ được kế hoạch" else "Could not sync your plan"
        } finally {
            loading = false
            syncing = false
        }
    }

    LaunchedEffect(host.dataVersion) { load(showSpinner = snapshot == null) }

    fun completeTask(task: RemotePlanTask) {
        if (completingId != null) return
        completingId = task.planTaskId
        infoMessage = null
        scope.launch {
            try {
                val fresh = withContext(Dispatchers.IO) {
                    PlanSyncManager.completeTaskAndSync(context, task.planTaskId)
                }
                snapshot = fresh
                host.updatePlanTasks(fresh)
                host.bumpData()
                infoMessage = if (isVi) "Đã hoàn thành: ${task.title}" else "Completed: ${task.title}"
            } catch (e: Exception) {
                infoMessage = e.message ?: if (isVi) "Không hoàn thành được việc" else "Could not complete task"
            } finally {
                completingId = null
            }
        }
    }

    val plan = snapshot?.plan
    val openTasks = plan?.tasks?.filter { !it.status.equals("completed", ignoreCase = true) }.orEmpty()
    val nextTask = openTasks.firstOrNull { it.kind.equals("must_do", ignoreCase = true) } ?: openTasks.firstOrNull()
    val completedCount = plan?.tasks?.count { it.status.equals("completed", ignoreCase = true) } ?: 0
    val totalCount = plan?.tasks?.size ?: 0
    val mustDoOpen = openTasks.count { it.kind.equals("must_do", ignoreCase = true) }

    val locale = if (isVi) Locale.forLanguageTag("vi-VN") else Locale.US
    val dateLabel = remember(isVi) { SimpleDateFormat("EEEE, d MMM", locale).format(Date()) }
    val greeting = remember(isVi) {
        val hour = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
        when {
            !isVi && hour < 12 -> "Good morning"
            !isVi && hour < 18 -> "Good afternoon"
            !isVi -> "Good evening"
            hour < 11 -> "Chào buổi sáng"
            hour < 14 -> "Chào buổi trưa"
            hour < 18 -> "Chào buổi chiều"
            else -> "Chào buổi tối"
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 28.dp),
    ) {
        FgScreenContent {
            // Hero: today at a glance + primary action.
            FgHeroCard {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Text(
                            text = dateLabel,
                            style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        if (snapshot?.unlocked == true) {
                            FgBadge(
                                text = if (isVi) "Đã mở khóa" else "Unlocked",
                                color = MaterialTheme.colorScheme.secondary,
                            )
                        }
                    }
                    Text(
                        text = greeting,
                        style = MaterialTheme.typography.headlineMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                    when {
                        loading -> Text(
                            text = if (isVi) "Đang tải kế hoạch hôm nay…" else "Loading today's plan…",
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )

                        !signedIn -> Text(
                            text = if (isVi) {
                                "Đăng nhập để đồng bộ kế hoạch, phiên tập trung và phần thưởng."
                            } else {
                                "Sign in to sync your plan, focus sessions and rewards."
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )

                        plan == null || totalCount == 0 -> Text(
                            text = if (isVi) {
                                "Hôm nay chưa có kế hoạch. Chọn 1–3 việc quan trọng để bắt đầu."
                            } else {
                                "No plan for today yet. Pick 1–3 important tasks to start."
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )

                        mustDoOpen == 0 && openTasks.isEmpty() -> Text(
                            text = if (isVi) {
                                "Tuyệt vời — mọi việc hôm nay đã xong. Tận hưởng thời gian kiếm được!"
                            } else {
                                "All done for today. Enjoy the time you earned!"
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )

                        else -> Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                text = if (isVi) "Việc tiếp theo" else "Next up",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            Text(
                                text = nextTask?.title ?: if (isVi) "Tập trung tự do" else "Free focus",
                                style = MaterialTheme.typography.titleLarge,
                                color = MaterialTheme.colorScheme.onBackground,
                                maxLines = 4,
                                overflow = TextOverflow.Ellipsis,
                            )
                            if (totalCount > 0) {
                                LinearProgressIndicator(
                                    progress = { completedCount.toFloat() / totalCount },
                                    modifier = Modifier.fillMaxWidth().padding(vertical = 6.dp),
                                    color = MaterialTheme.colorScheme.primary,
                                    trackColor = MaterialTheme.colorScheme.surfaceVariant,
                                )
                                Text(
                                    text = if (isVi) "$completedCount/$totalCount việc đã xong" else "$completedCount/$totalCount tasks done",
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (nextTask != null) {
                                Text(
                                    text = kindLabel(nextTask.kind, isVi) +
                                        if (mustDoOpen > 0) {
                                            if (isVi) " · còn $mustDoOpen việc bắt buộc" else " · $mustDoOpen must-do left"
                                        } else {
                                            ""
                                        },
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }

                    Spacer(Modifier.height(2.dp))
                    when {
                        !signedIn -> FgPrimaryButton(
                            text = if (isVi) "Đăng nhập trong Cài đặt" else "Sign in from Settings",
                            onClick = { nav.push(AppRoute.SETTINGS) },
                            modifier = Modifier.fillMaxWidth(),
                        )

                        plan == null || totalCount == 0 -> FgPrimaryButton(
                            text = if (isVi) "Lập kế hoạch hôm nay" else "Plan today",
                            onClick = { nav.selectTab(AppTab.PLAN) },
                            modifier = Modifier.fillMaxWidth(),
                        )

                        else -> {
                            Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                FgPrimaryButton(
                                    text = if (isVi) "Bắt đầu tập trung · 25 phút" else "Start focus · 25 min",
                                    onClick = {
                                        host.requestFocus(
                                            minutes = 25,
                                            taskId = nextTask?.taskId,
                                            title = nextTask?.title,
                                        )
                                        nav.selectTab(AppTab.FOCUS)
                                    },
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                TextButton(
                                    onClick = {
                                        nav.selectTab(AppTab.PLAN)
                                        host.requestNewTask()
                                    },
                                    modifier = Modifier.align(Alignment.CenterHorizontally),
                                ) {
                                    Text(if (isVi) "Thêm việc" else "Add task")
                                }
                            }
                            if (openTasks.isNotEmpty() && plan.status != "active") {
                                FgNotice(
                                    text = if (isVi) {
                                        "Kế hoạch đang ở trạng thái ${plan.status}. Mở tab Kế hoạch để xác nhận & kích hoạt."
                                    } else {
                                        "Plan status is ${plan.status}. Open Plan to confirm & activate."
                                    },
                                )
                            }
                        }
                    }
                }
            }

            if (error != null) {
                FgErrorState(
                    message = error ?: "",
                    onRetry = { scope.launch { load(showSpinner = true) } },
                    retryLabel = if (isVi) "Thử lại" else "Retry",
                )
            }
            if (infoMessage != null) {
                FgNotice(text = infoMessage ?: "", tone = com.focusgate.app.ui.v2.design.FgNoticeTone.INFO)
            }

            // Today's plan checklist.
            FgSectionHeader(
                title = if (isVi) "Kế hoạch hôm nay" else "Today's plan",
                subtitle = if (totalCount > 0) {
                    if (isVi) "$completedCount/$totalCount việc đã xong" else "$completedCount/$totalCount tasks done"
                } else {
                    if (isVi) "Chưa có việc nào trong kế hoạch" else "No tasks in today's plan yet"
                },
                actionLabel = if (isVi) "Mở Kế hoạch" else "Open Plan",
                onAction = { nav.selectTab(AppTab.PLAN) },
            )

            when {
                loading && snapshot == null -> FgLoading(label = if (isVi) "Đang tải…" else "Loading…")

                signedIn && plan?.tasks.isNullOrEmpty() -> FgCard {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(
                            text = if (isVi) {
                                "Thêm việc cần làm hôm nay hoặc tạo kế hoạch từ các việc đang mở."
                            } else {
                                "Add what matters today or build a plan from your open tasks."
                            },
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        FgPrimaryButton(
                            text = if (isVi) "Mở tab Kế hoạch" else "Open Plan tab",
                            onClick = { nav.selectTab(AppTab.PLAN) },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }

                else -> plan?.tasks?.let { tasks ->
                    FgCard(contentPadding = 6.dp) {
                        Column {
                            tasks.forEachIndexed { index, task ->
                                val done = task.status.equals("completed", ignoreCase = true)
                                val busy = completingId == task.planTaskId
                                TodayTaskRow(
                                    task = task,
                                    done = done,
                                    busy = busy,
                                    isVi = isVi,
                                    onToggle = { if (!done) completeTask(task) },
                                )
                                if (index != tasks.lastIndex) FgDivider()
                            }
                        }
                    }
                }
            }

            FgDisclosure(title = if (isVi) "Thống kê nhanh" else "Quick stats", isVi = isVi) {
            // Quick stats row (real local values only).
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                FgCard(modifier = Modifier.weight(1f), contentPadding = 14.dp) {
                    FgStat(
                        value = "$completedCount/$totalCount",
                        label = if (isVi) "Việc hôm nay" else "Tasks today",
                    )
                }
                FgCard(modifier = Modifier.weight(1f), contentPadding = 14.dp) {
                    FgStat(
                        value = "${AgentPreferences.getEarnedMinutesBalance(context)}′",
                        label = if (isVi) "Phút được mở" else "Unlock minutes",
                        accent = MaterialTheme.colorScheme.secondary,
                    )
                }
                FgCard(modifier = Modifier.weight(1f), contentPadding = 14.dp) {
                    FgStat(
                        value = "${AgentPreferences.getSanctuaryCoins(context)}",
                        label = if (isVi) "Xu" else "Coins",
                        accent = MaterialTheme.colorScheme.tertiary,
                    )
                }
            }

            }

            // Open tasks not yet in today's plan.
            val openNotPlanned = snapshot?.openTasks.orEmpty()
            if (openNotPlanned.isNotEmpty()) {
                FgSectionHeader(
                    title = if (isVi) "Việc đang mở" else "Open tasks",
                    subtitle = if (isVi) {
                        "${openNotPlanned.size} việc chưa có trong kế hoạch hôm nay"
                    } else {
                        "${openNotPlanned.size} tasks not in today's plan"
                    },
                    actionLabel = if (isVi) "Thêm vào hôm nay" else "Add to today",
                    onAction = {
                        nav.selectTab(AppTab.PLAN)
                    },
                )
                FgCard {
                    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        openNotPlanned.take(4).forEach { task ->
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = task.title,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                Spacer(Modifier.width(8.dp))
                                FgBadge(text = kindLabel(task.kind, isVi))
                            }
                        }
                        if (openNotPlanned.size > 4) {
                            Text(
                                text = if (isVi) {
                                    "+${openNotPlanned.size - 4} việc khác trong tab Kế hoạch"
                                } else {
                                    "+${openNotPlanned.size - 4} more in Plan"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }

            FgDisclosure(title = if (isVi) "Thao tác nhanh" else "Quick actions", isVi = isVi) {
            // Quick actions: every global tool one tap from Today.
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                QuickActionCard(
                    title = if (isVi) "Trợ lý AI" else "AI Coach",
                    emoji = "AI",
                    modifier = Modifier.weight(1f),
                    onClick = { host.sheet = FgSheet.AI },
                )
                QuickActionCard(
                    title = if (isVi) "Ghi chú" else "Brain dump",
                    emoji = "✎",
                    modifier = Modifier.weight(1f),
                    onClick = { host.sheet = FgSheet.SCRATCHPAD },
                )
                QuickActionCard(
                    title = if (isVi) "Âm thanh" else "Soundscape",
                    emoji = "♪",
                    modifier = Modifier.weight(1f),
                    onClick = { host.sheet = FgSheet.SOUNDSCAPE },
                )
            }
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                QuickActionCard(
                    title = if (isVi) "Xả hơi" else "Chill",
                    emoji = "☕",
                    modifier = Modifier.weight(1f),
                    onClick = { nav.push(AppRoute.CHILL) },
                )
                QuickActionCard(
                    title = if (isVi) "Tâm trạng" else "Mood reset",
                    emoji = "↺",
                    modifier = Modifier.weight(1f),
                    onClick = { host.sheet = FgSheet.MOOD },
                )
                QuickActionCard(
                    title = "LIFE RANK",
                    emoji = "★",
                    modifier = Modifier.weight(1f),
                    onClick = { nav.push(AppRoute.RANK) },
                )
            }

            }

            // Private evening reflection.
            FgSectionHeader(
                title = if (isVi) "Ghi chú cuối ngày" else "Evening note",
                subtitle = if (isVi) "Một điều tốt đẹp hoặc bài học hôm nay" else "One win or lesson from today",
            )
            FgCard {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    OutlinedTextField(
                        value = reflection,
                        onValueChange = {
                            reflection = it.take(280)
                            reflectionSaved = false
                        },
                        modifier = Modifier.fillMaxWidth(),
                        placeholder = {
                            Text(if (isVi) "Hôm nay mình đã…" else "Today I…")
                        },
                        minLines = 2,
                        maxLines = 4,
                        shape = RoundedCornerShape(14.dp),
                    )
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.SpaceBetween,
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        if (reflectionSaved) {
                            Text(
                                text = if (isVi) "Đã lưu" else "Saved",
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.secondary,
                            )
                        } else {
                            Spacer(Modifier.width(1.dp))
                        }
                        TextButton(
                            onClick = {
                                AgentPreferences.setDailyReflection(context, reflection.trim())
                                reflectionSaved = true
                            },
                        ) {
                            Text(if (isVi) "Lưu ghi chú" else "Save note")
                        }
                    }
                }
            }

            if (syncing) {
                FgLoading(label = if (isVi) "Đang đồng bộ…" else "Syncing…")
            }
        }
    }
}

@Composable
private fun TodayTaskRow(
    task: RemotePlanTask,
    done: Boolean,
    busy: Boolean,
    isVi: Boolean,
    onToggle: () -> Unit,
) {
    val scheme = MaterialTheme.colorScheme
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 10.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Surface(
            modifier = Modifier
                .size(48.dp)
                .then(
                    if (done || busy) Modifier else Modifier.semantics { Role.Checkbox },
                ),
            shape = CircleShape,
            color = if (done) scheme.secondaryContainer else Color.Transparent,
            onClick = onToggle,
            enabled = !done && !busy,
        ) {
            Box(contentAlignment = Alignment.Center) {
                if (done) {
                    Icon(
                        imageVector = Icons.Filled.Check,
                        contentDescription = if (isVi) "Đã hoàn thành" else "Completed",
                        tint = scheme.onSecondaryContainer,
                        modifier = Modifier.size(22.dp),
                    )
                } else {
                    Box(
                        modifier = Modifier
                            .size(22.dp)
                            .semantics {
                                contentDescription = if (isVi) "Hoàn thành ${task.title}" else "Complete ${task.title}"
                            },
                    )
                }
            }
        }
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = task.title,
                style = MaterialTheme.typography.bodyLarge,
                fontWeight = if (done) FontWeight.Normal else FontWeight.Medium,
                color = if (done) scheme.onSurfaceVariant else scheme.onSurface,
                textDecoration = if (done) TextDecoration.LineThrough else TextDecoration.None,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = kindLabel(task.kind, isVi),
                    style = MaterialTheme.typography.labelSmall,
                    color = if (task.kind.equals("must_do", true)) scheme.primary else scheme.onSurfaceVariant,
                )
                if (task.requiredFocusMinutes > 0) {
                    Text(
                        text = " · ${task.requiredFocusMinutes}′",
                        style = MaterialTheme.typography.labelSmall,
                        color = scheme.onSurfaceVariant,
                    )
                }
            }
        }
        if (busy) {
            Text(
                text = if (isVi) "Đang lưu…" else "Saving…",
                style = MaterialTheme.typography.labelSmall,
                color = scheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun QuickActionCard(
    title: String,
    emoji: String,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    FgCard(
        modifier = modifier,
        onClick = onClick,
        contentPadding = 12.dp,
    ) {
        Column(
            verticalArrangement = Arrangement.spacedBy(6.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                text = emoji,
                style = MaterialTheme.typography.titleMedium,
                color = MaterialTheme.colorScheme.primary,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = title,
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurface,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

private fun kindLabel(kind: String, isVi: Boolean): String = when (kind.lowercase()) {
    "must_do" -> if (isVi) "Bắt buộc" else "Must-do"
    "should_do" -> if (isVi) "Nên làm" else "Should-do"
    else -> if (isVi) "Thưởng" else "Bonus"
}
