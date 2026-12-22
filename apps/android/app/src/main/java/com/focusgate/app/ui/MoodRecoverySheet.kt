package com.focusgate.app.ui

import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.util.MoodRecoveryLinkedFeature
import com.focusgate.app.util.RandomRestartCategory
import com.focusgate.app.util.RandomRestartChallenge
import com.focusgate.app.util.RandomRestartEngine
import com.focusgate.app.util.RandomRestartStage
import com.focusgate.app.util.RandomRestartStore
import com.focusgate.app.util.RestartContinuationTask
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.ceil

private const val DASHBOARD_TASK_ID = "__dashboard__"

private fun categoryColor(category: RandomRestartCategory): Color = when (category) {
    RandomRestartCategory.ENVIRONMENT -> Color(0xFF22D3EE)
    RandomRestartCategory.ENERGY -> Color(0xFFF59E0B)
    RandomRestartCategory.BRAIN -> Color(0xFF8B5CF6)
    RandomRestartCategory.ACTION -> Color(0xFF10B981)
    RandomRestartCategory.MIND -> Color(0xFFD946EF)
}

private fun formatClock(totalSeconds: Int): String {
    val safe = totalSeconds.coerceAtLeast(0)
    return String.format("%02d:%02d", safe / 60, safe % 60)
}

private fun durationLabel(seconds: Int, isVi: Boolean): String {
    val mins = Math.round(seconds / 60f)
    return if (isVi) "$mins phút" else "$mins min"
}

private fun linkedFeatureLabel(feature: MoodRecoveryLinkedFeature, isVi: Boolean): String =
    when (feature) {
        MoodRecoveryLinkedFeature.BREATH -> if (isVi) "Bài tập thở trong Trạm xả hơi" else "Breathing in Chill Lounge"
        MoodRecoveryLinkedFeature.VIBE -> if (isVi) "Âm thanh không gian + nhạc nền" else "Soundscape + soundtrack"
        MoodRecoveryLinkedFeature.TWO_MINUTE -> if (isVi) "Đồng hồ mồi 2 phút" else "2-minute momentum timer"
        MoodRecoveryLinkedFeature.MINI_WIN -> if (isVi) "Focus Mini-Win 10 phút" else "10-minute Mini-Win"
        MoodRecoveryLinkedFeature.CLUTCH_BUFF -> if (isVi) "Buff Nước Rút" else "Water Sprint buff"
    }

/**
 * Native Android Random Restart / Mood Recovery flow.
 *
 * Mirrors the web Mood Recovery experience: spin a weighted challenge, preview it,
 * start the optional countdown, skip or mark complete, then choose a task and start
 * a 1-minute or 5-minute focus block. XP shown here is preview only and never awarded.
 */
@Composable
fun MoodRecoverySheetContent(
    isVi: Boolean,
    tasks: List<RestartContinuationTask>,
    onStartFocus: (minutes: Int, taskId: String?, title: String?) -> Unit,
    onOpenChill: () -> Unit,
    onOpenSoundscape: () -> Unit,
    onDismiss: () -> Unit,
) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val todayKey = remember { RandomRestartEngine.dateKey() }

    var session by remember {
        mutableStateOf(
            RandomRestartStore.load(context, todayKey)
                ?: RandomRestartEngine.createEmptySession(todayKey),
        )
    }
    var spinning by remember { mutableStateOf(false) }
    var previewId by remember { mutableStateOf<String?>(null) }
    var selectedTaskId by remember { mutableStateOf("") }
    var nowMs by remember { mutableLongStateOf(System.currentTimeMillis()) }

    fun commit(next: com.focusgate.app.util.RandomRestartSession) {
        session = next
        RandomRestartStore.save(context, next)
    }

    val challenge = RandomRestartEngine.findChallenge(session.challengeId)
    val previewChallenge = RandomRestartEngine.findChallenge(previewId)
    val preferredTask = remember(tasks) {
        RandomRestartEngine.pickPreferredContinuationTask(tasks)
    }
    val selectedTask = tasks.firstOrNull { it.id == selectedTaskId }

    LaunchedEffect(session.stage, preferredTask?.id, tasks.size) {
        if (session.stage == RandomRestartStage.COMPLETE) {
            selectedTaskId = preferredTask?.id ?: DASHBOARD_TASK_ID
        }
    }

    LaunchedEffect(session.stage, session.challengeStartedAtMs) {
        if (session.stage != RandomRestartStage.CHALLENGE || session.challengeStartedAtMs == null) return@LaunchedEffect
        while (true) {
            nowMs = System.currentTimeMillis()
            delay(1_000L)
        }
    }

    fun spinChallenge() {
        if (spinning || session.stage != RandomRestartStage.IDLE) return
        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        spinning = true
        previewId = null
        scope.launch {
            val pool = RandomRestartEngine.CHALLENGES
            var index = (Math.random() * pool.size).toInt().coerceIn(0, pool.lastIndex)
            repeat(9) {
                index = (index + 1) % pool.size
                previewId = pool[index].id
                delay(75L)
            }
            val result = RandomRestartEngine.rollNext(session = session, dateKey = todayKey)
            spinning = false
            previewId = null
            if (result.challenge != null) {
                commit(result.session)
                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
            }
        }
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 8.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column(modifier = Modifier.fillMaxWidth()) {
            Text(
                text = tr("Random Restart · Mood Recovery", "Random Restart · Phục hồi tâm trạng"),
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            Text(
                text = tr(
                    "A small 2–3 minute reset. Stop or return to work at any time.",
                    "Một thử thách 2–3 phút để bắt đầu lại. Dừng hoặc quay lại việc bất cứ lúc nào.",
                ),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        when {
            session.stage == RandomRestartStage.IDLE -> {
                IdleSpinCard(
                    isVi = isVi,
                    spinning = spinning,
                    previewTitle = previewChallenge?.let { if (isVi) it.titleVi else it.title },
                    completedToday = session.completedToday,
                    onSpin = { spinChallenge() },
                )
            }

            challenge == null -> {
                Surface(
                    shape = RoundedCornerShape(18.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(
                        modifier = Modifier.padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                    ) {
                        Text(
                            tr(
                                "The saved challenge is no longer available.",
                                "Thử thách đã lưu không còn khả dụng.",
                            ),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Spacer(Modifier.height(8.dp))
                        Button(
                            onClick = {
                                commit(RandomRestartEngine.createEmptySession(todayKey))
                            },
                            shape = RoundedCornerShape(14.dp),
                        ) {
                            Text(tr("Try again", "Thử lại"))
                        }
                    }
                }
            }

            session.stage == RandomRestartStage.CHALLENGE -> {
                ChallengeCard(
                    isVi = isVi,
                    challenge = challenge,
                    startedAtMs = session.challengeStartedAtMs,
                    nowMs = nowMs,
                    preferredTask = preferredTask,
                    onStartFocus = onStartFocus,
                    onOpenChill = onOpenChill,
                    onOpenSoundscape = onOpenSoundscape,
                    onReady = {
                        val next = RandomRestartEngine.markReady(session, System.currentTimeMillis())
                        if (next.challengeStartedAtMs != null) {
                            commit(next)
                            nowMs = System.currentTimeMillis()
                            haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        }
                    },
                    onComplete = {
                        commit(RandomRestartEngine.completeChallenge(session, todayKey))
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                    },
                    onSkip = {
                        val result = RandomRestartEngine.rollNext(session = session, dateKey = todayKey)
                        if (result.challenge != null) {
                            commit(result.session)
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        }
                    },
                    onExit = onDismiss,
                )
            }

            else -> {
                CompletionCard(
                    isVi = isVi,
                    challenge = challenge,
                    tasks = tasks,
                    selectedTaskId = selectedTaskId,
                    selectedTask = selectedTask,
                    onSelectTask = { selectedTaskId = it },
                    onStartFocus = { minutes ->
                        val target = selectedTask ?: preferredTask
                        onStartFocus(minutes, target?.id, target?.title)
                    },
                    onFinishRecovery = {
                        commit(RandomRestartEngine.returnToIdle(session, todayKey))
                        onDismiss()
                    },
                )
            }
        }

        OutlinedButton(
            onClick = onDismiss,
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(14.dp),
        ) {
            Text(tr("Back to Focus", "Quay lại tập trung"))
        }
        Spacer(Modifier.height(12.dp))
    }
}

@Composable
private fun IdleSpinCard(
    isVi: Boolean,
    spinning: Boolean,
    previewTitle: String?,
    completedToday: Int,
    onSpin: () -> Unit,
) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val primary = MaterialTheme.colorScheme.primary
    val infinite = rememberInfiniteTransition(label = "restartWheel")
    val wheelRotation by infinite.animateFloat(
        initialValue = 0f,
        targetValue = 360f,
        animationSpec = infiniteRepeatable(tween(900, easing = LinearEasing), RepeatMode.Restart),
        label = "restartWheelRotation",
    )
    val totalChallenges = RandomRestartEngine.CHALLENGES.count { it.enabled }

    Box(
        modifier = Modifier
            .fillMaxWidth()
            .clip(RoundedCornerShape(20.dp))
            .background(
                Brush.linearGradient(
                    listOf(
                        MaterialTheme.colorScheme.primary.copy(alpha = 0.24f),
                        MaterialTheme.colorScheme.surfaceContainerHigh,
                        MaterialTheme.colorScheme.tertiary.copy(alpha = 0.12f),
                    ),
                ),
            )
            .border(
                1.dp,
                MaterialTheme.colorScheme.primary.copy(alpha = 0.35f),
                RoundedCornerShape(20.dp),
            )
            .padding(18.dp),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth(),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Box(
                modifier = Modifier
                    .size(112.dp)
                    .graphicsLayer { rotationZ = if (spinning) wheelRotation else 0f },
                contentAlignment = Alignment.Center,
            ) {
                Canvas(modifier = Modifier.size(112.dp)) {
                    val stroke = 10f
                    val arcSize = Size(size.width - stroke, size.height - stroke)
                    val topLeft = Offset(stroke / 2f, stroke / 2f)
                    RandomRestartCategory.entries.forEachIndexed { idx, category ->
                        drawArc(
                            color = categoryColor(category),
                            startAngle = idx * 72f - 90f,
                            sweepAngle = 72f,
                            useCenter = false,
                            topLeft = topLeft,
                            size = arcSize,
                            style = Stroke(width = stroke),
                        )
                    }
                    drawCircle(
                        color = Color(0xFF120F20),
                        radius = size.minDimension * 0.33f,
                    )
                    drawCircle(
                        color = primary.copy(alpha = 0.55f),
                        radius = size.minDimension * 0.33f,
                        style = Stroke(width = 2f),
                    )
                }
                Text(
                    text = if (spinning) "✦" else "🎲",
                    style = MaterialTheme.typography.headlineSmall,
                )
            }

            Spacer(Modifier.height(10.dp))
            Text(
                text = "RANDOM RESTART · SPIN YOUR MOTIVATION",
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.primary,
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = if (spinning) {
                    tr("FocusGate is picking for you…", "FocusGate đang chọn cho bạn…")
                } else {
                    tr(
                        "Let FocusGate choose a way back into your work rhythm.",
                        "Để FocusGate chọn một cách đưa bạn lại nhịp làm việc.",
                    )
                },
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = if (spinning) {
                    previewTitle?.let { "$it…" } ?: tr("Spinning…", "Đang quay…")
                } else {
                    tr(
                        "Up to 5 minutes. Stop or return to work at any time.",
                        "Tối đa 5 phút. Có thể dừng hoặc quay lại việc bất cứ lúc nào.",
                    )
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(14.dp))
            Button(
                onClick = onSpin,
                enabled = !spinning,
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = if (spinning) {
                        tr("SPINNING…", "ĐANG QUAY…")
                    } else {
                        "SPIN & RESTART"
                    },
                    fontWeight = FontWeight.ExtraBold,
                )
            }
            Spacer(Modifier.height(8.dp))
            Text(
                text = if (isVi) {
                    "$totalChallenges thử thách · 5 nhóm · đã hoàn thành $completedToday lượt hôm nay"
                } else {
                    "$totalChallenges challenges · 5 categories · $completedToday completed today"
                },
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Text(
                text = tr(
                    "No XP or coins are added just for spinning.",
                    "Chỉ quay thử thách thì chưa cộng XP hay xu nào.",
                ),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.75f),
            )
        }
    }
}

@Composable
private fun ChallengeCard(
    isVi: Boolean,
    challenge: RandomRestartChallenge,
    startedAtMs: Long?,
    nowMs: Long,
    preferredTask: RestartContinuationTask?,
    onStartFocus: (minutes: Int, taskId: String?, title: String?) -> Unit,
    onOpenChill: () -> Unit,
    onOpenSoundscape: () -> Unit,
    onReady: () -> Unit,
    onComplete: () -> Unit,
    onSkip: () -> Unit,
    onExit: () -> Unit,
) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val accent = categoryColor(challenge.category)
    val isReady = startedAtMs != null
    val remainingSec = if (isReady && startedAtMs != null) {
        (ceil((startedAtMs + challenge.durationSeconds * 1000L - nowMs) / 1000.0).toInt()).coerceAtLeast(0)
    } else {
        null
    }
    val progress = if (isReady && remainingSec != null) {
        ((challenge.durationSeconds - remainingSec).toFloat() / challenge.durationSeconds.coerceAtLeast(1))
            .coerceIn(0f, 1f)
    } else {
        0f
    }

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            border = BorderStroke(1.dp, accent.copy(alpha = 0.45f)),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier
                    .background(
                        Brush.linearGradient(
                            listOf(
                                accent.copy(alpha = 0.18f),
                                MaterialTheme.colorScheme.surfaceContainerHigh,
                            ),
                        ),
                    )
                    .padding(16.dp),
            ) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.SpaceBetween,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = accent.copy(alpha = 0.18f),
                        border = BorderStroke(1.dp, accent.copy(alpha = 0.45f)),
                    ) {
                        Text(
                            text = if (isVi) challenge.category.labelVi else challenge.category.labelEn,
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.Bold,
                            color = accent,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.6f),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    ) {
                        Text(
                            text = "⏱ ${durationLabel(challenge.durationSeconds, isVi)}",
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                }
                Spacer(Modifier.height(10.dp))
                Text(
                    text = if (isVi) challenge.category.shortVi else challenge.category.shortEn,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    text = if (isVi) challenge.titleVi else challenge.title,
                    style = MaterialTheme.typography.headlineSmall,
                    fontWeight = FontWeight.ExtraBold,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = if (isVi) challenge.descriptionVi else challenge.description,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(10.dp))
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.primary.copy(alpha = 0.14f),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                    ) {
                        Text(
                            text = if (isVi) {
                                "✨ +${challenge.rewardXp} XP (xem trước)"
                            } else {
                                "✨ +${challenge.rewardXp} XP preview"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = FontWeight.SemiBold,
                            color = MaterialTheme.colorScheme.primary,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.6f),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    ) {
                        Text(
                            text = if (challenge.difficulty == "light") {
                                tr("Light", "Nhẹ nhàng")
                            } else {
                                tr("Focus", "Tập trung")
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                }

                if (isReady && remainingSec != null) {
                    Spacer(Modifier.height(12.dp))
                    Surface(
                        shape = RoundedCornerShape(14.dp),
                        color = MaterialTheme.colorScheme.surface.copy(alpha = 0.5f),
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(modifier = Modifier.padding(12.dp)) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.SpaceBetween,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    text = if (remainingSec > 0) {
                                        tr("Suggested time left", "Thời gian gợi ý còn lại")
                                    } else {
                                        tr("Suggested time is up — finish when ready", "Hết giờ gợi ý — cứ hoàn thành khi bạn sẵn sàng")
                                    },
                                    style = MaterialTheme.typography.labelSmall,
                                    fontWeight = FontWeight.SemiBold,
                                    modifier = Modifier.weight(1f),
                                )
                                Text(
                                    text = formatClock(remainingSec),
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.Bold,
                                    color = accent,
                                )
                            }
                            Spacer(Modifier.height(6.dp))
                            LinearProgressIndicator(
                                progress = { progress },
                                modifier = Modifier
                                    .fillMaxWidth()
                                    .height(5.dp)
                                    .clip(RoundedCornerShape(999.dp)),
                                color = accent,
                            )
                            Spacer(Modifier.height(6.dp))
                            Text(
                                text = tr(
                                    "No pressure: finish early, skip, or exit at any time.",
                                    "Không áp lực: hoàn thành sớm, bỏ qua hoặc thoát bất cứ lúc nào.",
                                ),
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }

        Surface(
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.7f)),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(14.dp)) {
                Text(
                    text = tr("HOW TO DO IT", "HƯỚNG DẪN"),
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(8.dp))
                val steps = if (isVi) challenge.instructionsVi else challenge.instructions
                steps.forEachIndexed { index, step ->
                    Row(
                        modifier = Modifier.padding(vertical = 4.dp),
                        verticalAlignment = Alignment.Top,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(22.dp)
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.16f)),
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(
                                text = "${index + 1}",
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Bold,
                                color = MaterialTheme.colorScheme.primary,
                            )
                        }
                        Spacer(Modifier.size(8.dp))
                        Text(
                            text = step,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }

        val linked = challenge.linkedFeature
        if (linked != null && linked != MoodRecoveryLinkedFeature.CLUTCH_BUFF) {
            Surface(
                shape = RoundedCornerShape(18.dp),
                color = MaterialTheme.colorScheme.tertiary.copy(alpha = 0.08f),
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.tertiary.copy(alpha = 0.25f)),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(14.dp)) {
                    Text(
                        text = "${tr("Use a Mood Boost tool", "Dùng công cụ Bơm Mood có sẵn")}: ${linkedFeatureLabel(linked, isVi)}",
                        style = MaterialTheme.typography.labelMedium,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.tertiary,
                    )
                    Spacer(Modifier.height(8.dp))
                    when (linked) {
                        MoodRecoveryLinkedFeature.BREATH -> {
                            Button(
                                onClick = onOpenChill,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(tr("Open Chill Lounge breathing", "Mở bài tập thở ở Trạm xả hơi"))
                            }
                        }
                        MoodRecoveryLinkedFeature.VIBE -> {
                            Button(
                                onClick = onOpenSoundscape,
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(tr("Open soundscape mixer", "Mở trộn âm thanh"))
                            }
                        }
                        MoodRecoveryLinkedFeature.TWO_MINUTE -> {
                            Button(
                                onClick = {
                                    onStartFocus(2, preferredTask?.id, preferredTask?.title)
                                },
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(tr("Start tracked 2-minute timer", "Bật đồng hồ mồi 2 phút"))
                            }
                        }
                        MoodRecoveryLinkedFeature.MINI_WIN -> {
                            Button(
                                onClick = {
                                    onStartFocus(10, preferredTask?.id, preferredTask?.title)
                                },
                                shape = RoundedCornerShape(12.dp),
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Text(tr("Start 10-minute Mini-Win", "Bắt đầu Mini-Win 10 phút"))
                            }
                        }
                        MoodRecoveryLinkedFeature.CLUTCH_BUFF -> Unit
                    }
                }
            }
        }

        Button(
            onClick = { if (isReady) onComplete() else onReady() },
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                text = if (!isReady) "I'M READY" else tr("MARK COMPLETE", "ĐÁNH DẤU HOÀN THÀNH"),
                fontWeight = FontWeight.ExtraBold,
            )
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedButton(
                onClick = onSkip,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.weight(1f),
            ) {
                Text(tr("Skip challenge", "Bỏ qua thử thách"))
            }
            OutlinedButton(
                onClick = onExit,
                shape = RoundedCornerShape(14.dp),
                modifier = Modifier.weight(1f),
            ) {
                Text(tr("Exit for now", "Thoát tạm"))
            }
        }
        Text(
            text = tr(
                "Progress is kept if you exit for now. No XP or coins are awarded just for spinning.",
                "Tiến độ được giữ lại nếu bạn thoát tạm. Chỉ quay thử thách thì chưa cộng XP hay xu nào.",
            ),
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun CompletionCard(
    isVi: Boolean,
    challenge: RandomRestartChallenge,
    tasks: List<RestartContinuationTask>,
    selectedTaskId: String,
    selectedTask: RestartContinuationTask?,
    onSelectTask: (String) -> Unit,
    onStartFocus: (minutes: Int) -> Unit,
    onFinishRecovery: () -> Unit,
) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val accent = categoryColor(challenge.category)

    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Surface(
            shape = RoundedCornerShape(20.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            border = BorderStroke(1.dp, Color(0xFF10B981).copy(alpha = 0.35f)),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(
                modifier = Modifier
                    .background(
                        Brush.linearGradient(
                            listOf(
                                Color(0xFF10B981).copy(alpha = 0.16f),
                                MaterialTheme.colorScheme.surfaceContainerHigh,
                            ),
                        ),
                    )
                    .padding(18.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Box(
                    modifier = Modifier
                        .size(52.dp)
                        .clip(CircleShape)
                        .background(Color(0xFF10B981).copy(alpha = 0.2f)),
                    contentAlignment = Alignment.Center,
                ) {
                    Text("✓", style = MaterialTheme.typography.headlineSmall, color = Color(0xFF34D399))
                }
                Spacer(Modifier.height(8.dp))
                Text(
                    text = tr("MISSION COMPLETED", "HOÀN THÀNH THỬ THÁCH"),
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    color = Color(0xFF34D399),
                )
                Text(
                    text = tr("You just broke the inertia.", "Bạn vừa phá vỡ quán tính."),
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.ExtraBold,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = "${if (isVi) challenge.titleVi else challenge.title} · ${if (isVi) challenge.category.labelVi else challenge.category.labelEn}",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(6.dp))
                Text(
                    text = tr(
                        "Do not wait to feel motivated. Pick the next task and take the first small step.",
                        "Không cần chờ có hứng mới quay lại. Chọn việc tiếp theo và làm bước nhỏ đầu tiên.",
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(10.dp))
                Surface(
                    shape = RoundedCornerShape(999.dp),
                    color = MaterialTheme.colorScheme.primary.copy(alpha = 0.12f),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.3f)),
                ) {
                    Text(
                        text = if (isVi) {
                            "✨ +${challenge.rewardXp} XP xem trước · chưa cộng XP"
                        } else {
                            "✨ +${challenge.rewardXp} XP preview · not added yet"
                        },
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                    )
                }
                Spacer(Modifier.height(4.dp))
                Text(
                    text = tr(
                        "XP is a preview only. The server has not verified or granted XP in this phase.",
                        "XP chỉ là xem trước. Máy chủ chưa xác thực và chưa cộng XP ở giai đoạn này.",
                    ),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.8f),
                )
            }
        }

        Surface(
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.7f)),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(14.dp)) {
                Text(
                    text = tr("Which task will you return to?", "Quay lại việc nào?"),
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Text(
                    text = tr(
                        "Your active task comes first. You can choose another task or go back to the Dashboard.",
                        "Task đang làm được ưu tiên. Bạn có thể chọn việc khác hoặc về trang chính.",
                    ),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(8.dp))
                if (tasks.isEmpty()) {
                    Text(
                        text = tr(
                            "No open task was found. You can still start a free focus block.",
                            "Không có task đang mở. Bạn vẫn có thể bắt đầu một phiên ngắn tự do.",
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    tasks.forEach { task ->
                        val checked = selectedTaskId == task.id
                        Surface(
                            shape = RoundedCornerShape(12.dp),
                            color = if (checked) {
                                MaterialTheme.colorScheme.primary.copy(alpha = 0.16f)
                            } else {
                                MaterialTheme.colorScheme.surface.copy(alpha = 0.5f)
                            },
                            border = BorderStroke(
                                1.dp,
                                if (checked) {
                                    MaterialTheme.colorScheme.primary.copy(alpha = 0.5f)
                                } else {
                                    MaterialTheme.colorScheme.outlineVariant
                                },
                            ),
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(vertical = 3.dp),
                            onClick = { onSelectTask(task.id) },
                        ) {
                            Row(
                                modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Box(
                                    modifier = Modifier
                                        .size(16.dp)
                                        .clip(CircleShape)
                                        .border(
                                            2.dp,
                                            if (checked) accent else MaterialTheme.colorScheme.outline,
                                            CircleShape,
                                        )
                                        .background(
                                            if (checked) accent else Color.Transparent,
                                        ),
                                )
                                Spacer(Modifier.size(10.dp))
                                Text(
                                    text = task.title,
                                    style = MaterialTheme.typography.bodySmall,
                                    fontWeight = if (checked) FontWeight.Bold else FontWeight.Normal,
                                    modifier = Modifier.weight(1f),
                                )
                                val badge = when {
                                    task.status == "in_progress" -> tr("Active", "Đang làm")
                                    task.inTodayPlan -> tr("Today", "Hôm nay")
                                    else -> null
                                }
                                if (badge != null) {
                                    Text(
                                        text = badge,
                                        style = MaterialTheme.typography.labelSmall,
                                        fontWeight = FontWeight.Bold,
                                        color = accent,
                                    )
                                }
                            }
                        }
                    }
                }
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = if (selectedTaskId == DASHBOARD_TASK_ID) {
                        MaterialTheme.colorScheme.primary.copy(alpha = 0.16f)
                    } else {
                        MaterialTheme.colorScheme.surface.copy(alpha = 0.5f)
                    },
                    border = BorderStroke(
                        1.dp,
                        if (selectedTaskId == DASHBOARD_TASK_ID) {
                            MaterialTheme.colorScheme.primary.copy(alpha = 0.5f)
                        } else {
                            MaterialTheme.colorScheme.outlineVariant
                        },
                    ),
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(top = 3.dp),
                    onClick = { onSelectTask(DASHBOARD_TASK_ID) },
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Box(
                            modifier = Modifier
                                .size(16.dp)
                                .clip(CircleShape)
                                .border(
                                    2.dp,
                                    if (selectedTaskId == DASHBOARD_TASK_ID) accent else MaterialTheme.colorScheme.outline,
                                    CircleShape,
                                )
                                .background(
                                    if (selectedTaskId == DASHBOARD_TASK_ID) accent else Color.Transparent,
                                ),
                        )
                        Spacer(Modifier.size(10.dp))
                        Text(
                            text = tr("Back to the Dashboard", "Về trang chính"),
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.weight(1f),
                        )
                    }
                }
            }
        }

        Surface(
            shape = RoundedCornerShape(18.dp),
            color = MaterialTheme.colorScheme.tertiary.copy(alpha = 0.08f),
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.tertiary.copy(alpha = 0.28f)),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(14.dp)) {
                Text(
                    text = tr("Ready to return to work?", "Sẵn sàng quay lại làm việc?"),
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.tertiary,
                )
                Text(
                    text = tr(
                        "Pick a small start. No session starts until you confirm.",
                        "Chọn một cách bắt đầu nhỏ. Không có phiên nào tự chạy cho đến khi bạn xác nhận.",
                    ),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                Spacer(Modifier.height(10.dp))
                Button(
                    onClick = { onStartFocus(1) },
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = tr("Start 1-Minute Launch · Just 1 minute!", "Bắt đầu 1 phút · Chỉ 1 phút thôi!"),
                        fontWeight = FontWeight.ExtraBold,
                    )
                }
                Spacer(Modifier.height(8.dp))
                OutlinedButton(
                    onClick = { onStartFocus(5) },
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = tr("Start 5-Minute Momentum", "Bắt đầu 5 phút tiếp đà"),
                        fontWeight = FontWeight.Bold,
                    )
                }
                Spacer(Modifier.height(8.dp))
                OutlinedButton(
                    onClick = onFinishRecovery,
                    shape = RoundedCornerShape(14.dp),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(tr("Finish Recovery", "Kết thúc phục hồi"))
                }
                Spacer(Modifier.height(6.dp))
                Text(
                    text = if (selectedTask != null) {
                        tr("Task kept: ${selectedTask.title}.", "Việc được giữ: ${selectedTask.title}.")
                    } else {
                        tr(
                            "No task selected — you can still start a free 1-minute focus.",
                            "Chưa chọn việc — bạn vẫn có thể bắt đầu 1 phút tự do.",
                        )
                    },
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}
