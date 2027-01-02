package com.focusgate.app.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectDragGestures
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import com.focusgate.app.util.*
import kotlinx.coroutines.delay

private enum class Mood { READY, FOCUS, ALARM, REST, HAPPY }

/** The planet stays inside its own row, away from timer controls and the keyboard. */
@Composable
private fun Planet(mood: Mood, onTap: () -> Unit) {
    val prefs = LocalContext.current.getSharedPreferences("gatebot_position", 0)
    var position by remember { mutableFloatStateOf(prefs.getFloat("position", .5f).coerceIn(0f, 1f)) }
    var gaze by remember { mutableFloatStateOf(0f) }
    var pet by remember { mutableStateOf(false) }
    LaunchedEffect(pet) { if (pet) { delay(1200); pet = false } }
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        val travel = (constraints.maxWidth - with(androidx.compose.ui.platform.LocalDensity.current) { 72.dp.toPx() }).coerceAtLeast(1f)
        Canvas(Modifier.offset(x = (maxWidth - 72.dp) * position).size(72.dp)
            .semantics { contentDescription = "GateBot" }
            .pointerInput(travel) {
                detectDragGestures(onDragEnd = {
                    prefs.edit().putFloat("position", position).apply()
                    gaze = 0f
                }, onDragCancel = { gaze = 0f }) { change, amount ->
                    change.consume()
                    gaze = amount.x.coerceIn(-4f, 4f)
                    position = (position + amount.x / travel).coerceIn(0f, 1f)
                }
            }.clickable(role = Role.Button) { pet = true; onTap() }) {
            drawPlanet(mood, gaze, pet)
        }
    }
}

@Composable
internal fun GateBotEmblem(modifier: Modifier) {
    Canvas(modifier) { drawPlanet(Mood.READY, 0f, false) }
}

private fun androidx.compose.ui.graphics.drawscope.DrawScope.drawPlanet(mood: Mood, gaze: Float, pet: Boolean) {
    val u = size.width / 100f
    val ink = Color(0xff163666)
    val ring = if (mood == Mood.ALARM) Color(0xffffb755) else Color(0xff98dafa)
    rotate(-14f) { drawOval(ring, Offset(u * 2, u * 40), Size(u * 96, u * 23), style = Stroke(u * 3)) }
    drawCircle(Brush.radialGradient(listOf(Color(0xffeffbff), Color(0xff94c8f6), Color(0xff5385c2)),
        center - Offset(8*u, 9*u), radius = 46*u), 34*u)
    rotate(-14f) { drawArc(ring, 0f, 180f, false, Offset(u * 2, u * 40), Size(u * 96, u * 23), style = Stroke(u * 3)) }
    for (x in listOf(38, 62)) {
        val eye = Offset(x*u + gaze, 41*u)
        when {
            pet || mood == Mood.HAPPY -> drawArc(ink, 180f, 180f, false, eye - Offset(5*u, 3*u), Size(10*u, 9*u), style = Stroke(3*u))
            mood == Mood.REST -> drawArc(ink, 0f, 180f, false, eye - Offset(5*u, 3*u), Size(10*u, 7*u), style = Stroke(3*u))
            mood == Mood.FOCUS -> drawLine(ink, eye - Offset(4*u, 0f), eye + Offset(4*u, 0f), 4*u)
            else -> drawCircle(ink, if (mood == Mood.ALARM) 5*u else 4*u, eye)
        }
    }
    if (mood == Mood.ALARM && !pet) drawCircle(ink, 4*u, center)
    else drawArc(ink, 15f, 150f, false, Offset(44*u, 46*u), Size(12*u, 8*u), style = Stroke(2.6f*u))
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun GateBotPanel(
    vi: Boolean, alarm: AlarmUi, today: TodayTasks, running: Boolean, dismiss: () -> Unit,
    focus: (String?) -> Unit, finish: (String) -> Unit, ai: () -> Unit,
) {
    val context = LocalContext.current
    fun t(en: String, vn: String) = if (vi) vn else en
    val target = alarm.target
    val mood = when {
        target != null -> if (alarm.muted) Mood.HAPPY else Mood.ALARM
        alarm.breakEnd != 0L -> Mood.REST
        alarm.rested -> Mood.HAPPY
        running -> Mood.FOCUS
        else -> Mood.READY
    }
    var greeting by remember(mood) { mutableStateOf(false) }
    ModalBottomSheet(
        onDismissRequest = dismiss,
        sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        shape = RoundedCornerShape(topStart = 30.dp, topEnd = 30.dp),
        containerColor = MaterialTheme.colorScheme.surface.copy(alpha = .985f),
        contentColor = MaterialTheme.colorScheme.onSurface,
    ) {
        Column(Modifier.fillMaxWidth().imePadding().verticalScroll(rememberScrollState())
            .padding(start = 22.dp, end = 22.dp, bottom = 22.dp),
            verticalArrangement = Arrangement.spacedBy(10.dp), horizontalAlignment = Alignment.CenterHorizontally) {
            Planet(mood) { greeting = !greeting }
            if (greeting) Text(t("I'm with you! 💙", "Mình ở đây cùng bạn! 💙"))
            if (target != null) {
                Text("GateBot · " + target.minutes + t(" min", " phút"),
                    color = MaterialTheme.colorScheme.onSurfaceVariant, style = MaterialTheme.typography.labelLarge)
                Text(if (alarm.muted) t("What's next?", "Bạn muốn làm gì tiếp?")
                    else t("Session complete", "Đã hoàn thành phiên"),
                    style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
                AgentPreferences.getActiveFocusTitle(context)?.takeIf { it.isNotBlank() }?.let {
                    Text(it, style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center)
                }
                if (alarm.pending) Text(t("Waiting for sync. Retry when connected.", "Đang chờ đồng bộ. Thử lại khi có mạng."))
                if (!alarm.muted) {
                    if (!alarm.playing) Text(t("Checking playback across devices", "Đang kiểm tra thiết bị phát chuông"))
                    SessionButton(t("Silence", "Tắt chuông"), enabled = true,
                        onClick = { FocusAlarm.silence(context, target.key) }, play = false)
                } else {
                    SessionButton(
                        if (target.id == null) t("Take a 5 minute break", "Nghỉ 5 phút")
                        else t("Save and take a 5 minute break", "Lưu phiên và nghỉ 5 phút"),
                        enabled = !alarm.busy, onClick = { FocusAlarm.choose(context, target, "break") },
                        play = false
                    )
                    if (target.minutes < 600) {
                        Text(t("Extend this session", "Gia hạn phiên này"))
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            for (n in listOf(5, 10, 15)) OutlinedButton(
                                { FocusAlarm.choose(context, target, "extend", n) },
                                Modifier.weight(1f).heightIn(min = 48.dp), enabled = !alarm.busy && target.canExtend(n),
                                contentPadding = PaddingValues(4.dp)
                            ) { Text("+$n") }
                        }
                        var input by rememberSaveable(target.key) { mutableStateOf("") }
                        OutlinedTextField(input, { input = it.filter(Char::isDigit).take(3) }, Modifier.fillMaxWidth(),
                            singleLine = true, label = { Text(t("Minutes", "Số phút") + " (1–" + (600 - target.minutes) + ")") },
                            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                            trailingIcon = {
                                TextButton({ FocusAlarm.choose(context, target, "extend", input.toIntOrNull()) },
                                    enabled = !alarm.busy && target.canExtend(input.toIntOrNull() ?: 0)) {
                                    Text(t("Add", "Thêm"))
                                }
                            })
                    }
                    OutlinedButton({ FocusAlarm.choose(context, target, "new") }, Modifier.fillMaxWidth(), enabled = !alarm.busy) {
                        Text(t("Start a new session", "Phiên mới"))
                    }
                }
            } else {
                today.planned.firstOrNull { it.taskId == alarm.completedTask && it.canFinish }?.let { task ->
                    Button({ finish(task.planTaskId); dismiss() }) { Text(t("Mark done · ", "Xác nhận hoàn thành · ") + task.title) }
                }
                if (alarm.breakEnd > 0) BreakCoach(alarm.breakEnd, vi)
                else {
                    val task = today.priority?.takeUnless { it.taskId == alarm.completedTask && it.canFinish }
                    Text(when {
                        running -> t("One step at a time.", "Cứ làm từng bước nhé.")
                        alarm.rested -> t("Break over. What's next?", "Hết giờ nghỉ. Mình làm gì tiếp?")
                        else -> t("Your next focus", "Việc nên làm tiếp")
                    }, style = MaterialTheme.typography.titleLarge)
                    if (!running && task != null && task.canFinish) {
                        Button({ finish(task.planTaskId); dismiss() }) { Text(t("Mark done · ", "Xác nhận hoàn thành · ") + task.title) }
                    } else Button({ focus(task?.taskId); dismiss() }) {
                        Text(if (running) t("Back to focus", "Quay lại đồng hồ") else task?.let {
                            val minutes = focusRelayMinutes(it)
                            it.title + if (minutes == null) "" else t(" · $minutes min", " · $minutes phút")
                        } ?: t("Free focus", "Tập trung tự do"))
                    }
                    if (!running) today.remaining.filter { it != task && it.taskId != alarm.completedTask }.forEach { item ->
                        val length = focusRelayMinutes(item)
                        val ready = item.canFinish && item.requiredFocusMinutes > 0
                        TextButton({
                            if (ready) finish(item.planTaskId) else focus(item.taskId)
                            dismiss()
                        }) {
                            val hint = when {
                                ready -> t(" · Mark done", " · Xác nhận hoàn thành")
                                length != null -> t(" · $length min", " · $length phút")
                                else -> t(" · Choose duration", " · Chọn thời lượng")
                            }
                            Text(item.title + hint)
                        }
                    }
                    TextButton({ dismiss(); ai() }) { Text(t("Chat with AI", "Trò chuyện với AI")) }
                }
            }
        }
    }
}

@Composable
private fun BreakCoach(end: Long, vi: Boolean) {
    fun t(en: String, vn: String) = if (vi) vn else en
    var seated by rememberSaveable(end) { mutableStateOf(false) }
    var skipped by rememberSaveable(end) { mutableStateOf(false) }
    var index by rememberSaveable(end) { mutableIntStateOf(0) }
    val seconds by produceState(0L, end) {
        do { value = ((end - System.currentTimeMillis() + 999) / 1000).coerceAtLeast(0); delay(1000) } while (value > 0)
    }
    Text("%02d:%02d".format(seconds / 60, seconds % 60), style = MaterialTheme.typography.headlineMedium)
    val choices = breakActivities(seconds, seated)
    if (skipped || choices.isEmpty()) {
        Text(t("Enjoy the rest of your break.", "Cứ thư giãn hết giờ nghỉ nhé."))
        return
    }
    Text(when (choices[index % choices.size]) {
        45 -> t("🚰 Stand up and drink water", "🚰 Đứng dậy uống nước")
        30 -> t("🌱 Walk a few steps", "🌱 Đi vài bước nhẹ nhàng")
        20 -> t("🪑 Relax your shoulders", "🪑 Ngồi thả lỏng vai")
        else -> t("🌤 Look into the distance", "🌤 Nhìn ra xa")
    })
    Button({ skipped = true }) { Text(t("Done", "Đã làm")) }
    TextButton({ index++ }, enabled = choices.size > 1) { Text(t("Another idea", "Đổi gợi ý")) }
    TextButton({ seated = !seated; index = 0 }) {
        Text(if (seated) t("All activities", "Mọi hoạt động") else t("Stay seated", "Ngồi tại chỗ"))
    }
    TextButton({ skipped = true }) { Text(t("Skip", "Bỏ qua")) }
}
