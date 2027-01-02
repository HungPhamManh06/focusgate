package com.focusgate.app.ui

import android.content.Context
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.focusgate.app.R
import com.focusgate.app.policy.RemotePlanTask
import java.util.Locale

private val scenes = listOf(R.drawable.studio_dusk, R.drawable.studio_forest, R.drawable.studio_lofi, R.drawable.studio_pastel)
private val ice = Color(0xfface9ff)
private val ink = Color(0xff0d1a30)

@Composable
private fun StudioButton(
    label: String, modifier: Modifier = Modifier, enabled: Boolean = true,
    highlight: Boolean = false, onClick: () -> Unit,
) {
    Surface(
        onClick = onClick, enabled = enabled, modifier = modifier.heightIn(min = 48.dp),
        shape = RoundedCornerShape(24.dp), border = BorderStroke(1.dp, Color.White.copy(.22f)),
        color = if (highlight && enabled) ice else ink.copy(.59f),
        contentColor = if (!enabled) Color.White.copy(.56f) else if (highlight) ink else Color.White,
    ) {
        Box(Modifier.padding(horizontal = 9.dp, vertical = 10.dp), contentAlignment = Alignment.Center) {
            Text(label, fontWeight = FontWeight.SemiBold, style = MaterialTheme.typography.labelLarge,
                textAlign = TextAlign.Center, maxLines = 2, overflow = TextOverflow.Ellipsis)
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun StudioDialog(
    vi: Boolean, tasks: List<RemotePlanTask>, selected: RemotePlanTask?, suggested: Int?,
    active: Boolean, paused: Boolean, canPause: Boolean, title: String?, clock: String, progress: Float,
    busy: Boolean, needsSync: Boolean, message: String?,
    onTask: (RemotePlanTask?) -> Unit, onStart: (Int, Boolean) -> Unit, onAction: (String) -> Unit,
    onGateBot: () -> Unit, onRoadmap: () -> Unit, onSound: (() -> Unit)?, onMood: (() -> Unit)?, close: () -> Unit,
) {
    fun t(en: String, vn: String) = if (vi) vn else en
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("focus_studio", Context.MODE_PRIVATE) }
    var scene by remember { mutableIntStateOf(prefs.getInt("scene", 1).coerceIn(scenes.indices)) }
    var picking by rememberSaveable { mutableStateOf(false) }
    var cancel by rememberSaveable { mutableStateOf(false) }
    val initial = suggested ?: 25
    var preset by rememberSaveable(selected?.taskId) { mutableIntStateOf(if (initial in listOf(25, 50)) initial else -1) }
    var custom by rememberSaveable(selected?.taskId) { mutableStateOf(initial.toString()) }
    val stopwatch = preset == 0
    val minutes = when (preset) {
        -1 -> custom.toIntOrNull() ?: 0
        0 -> 25 // Standard duration hint only. Open-ended sessions have no deadline.
        else -> preset
    }
    val minimum = selected?.minValidMinutes?.coerceAtLeast(1) ?: 5
    val valid = stopwatch || minutes in minimum..180
    val display = when {
        active -> clock
        stopwatch -> "00:00"
        else -> "%02d:00".format(Locale.US, minutes)
    }
    FocusToolDialog(onBack = close) {
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            Image(painterResource(scenes[scene]), null, Modifier.matchParentSize(), contentScale = ContentScale.Crop)
            Box(Modifier.matchParentSize().background(Brush.verticalGradient(listOf(
                ink.copy(.66f), ink.copy(.35f), ink.copy(.85f)))))
            Column(Modifier.safeDrawingPadding().imePadding().widthIn(max = 520.dp).fillMaxSize()
                .verticalScroll(rememberScrollState()).padding(16.dp),
                horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(14.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("Focus Studio", Modifier.weight(1f), color = Color.White,
                        style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    StudioButton(t("Close", "Đóng")) { close() }
                }
                Spacer(Modifier.weight(1f))
                val free = t("Free focus", "Tập trung tự do")
                if (active) Text(title ?: free, color = Color.White, style = MaterialTheme.typography.titleLarge,
                    textAlign = TextAlign.Center, maxLines = 3, overflow = TextOverflow.Ellipsis)
                else StudioButton((selected?.title ?: free) + "  ▾", Modifier.fillMaxWidth(), !busy) { picking = true }
                BoxWithConstraints(Modifier.widthIn(max = if (active) 308.dp else 220.dp)
                    .fillMaxWidth().aspectRatio(1f).background(ink.copy(.26f), CircleShape),
                    contentAlignment = Alignment.Center) {
                    CircularProgressIndicator(progress = { if (active) progress else 1f },
                        modifier = Modifier.fillMaxSize(), color = ice, strokeWidth = 4.dp, trackColor = Color.White.copy(.21f))
                    val size = with(LocalDensity.current) { (maxWidth * if (display.length > 5) .21f else .255f).toSp() }
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Text(when {
                            paused -> t("Paused", "Tạm dừng")
                            active -> t("Focusing", "Đang tập trung")
                            stopwatch -> t("Stopwatch", "Bấm giờ")
                            else -> t("Ready", "Sẵn sàng")
                        }, color = Color.White, style = MaterialTheme.typography.labelLarge)
                        Text(display, color = Color.White, fontSize = size, lineHeight = size * 1.15f,
                            fontWeight = FontWeight.Medium, style = MaterialTheme.typography.displayLarge.copy(
                                fontFeatureSettings = "tnum", letterSpacing = (-1).sp))
                    }
                }
                if (needsSync) {
                    StudioButton(t("Check session", "Đồng bộ lại"), Modifier.fillMaxWidth(), !busy, true) { onAction("sync") }
                } else if (!active) {
                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                        listOf(25 to t("25m", "25p"), 50 to t("50m", "50p"), 0 to t("Stopwatch", "Bấm giờ"), -1 to t("Custom", "Tùy chỉnh"))
                            .forEach { (value, label) ->
                                StudioButton(label, Modifier.weight(1f), !busy, preset == value) { preset = value }
                            }
                    }
                    if (preset == -1) OutlinedTextField(custom, { if (it.length <= 3 && it.all(Char::isDigit)) custom = it },
                        modifier = Modifier.fillMaxWidth().background(ink.copy(.62f), RoundedCornerShape(6.dp)),
                        singleLine = true, label = { Text(t("Minutes", "Số phút"), color = Color.White) },
                        colors = OutlinedTextFieldDefaults.colors(focusedTextColor = Color.White, unfocusedTextColor = Color.White,
                            cursorColor = ice, focusedBorderColor = ice, unfocusedBorderColor = Color.White.copy(.6f)),
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number))
                    if (!valid) Text(t("Choose $minimum–180 minutes", "Chọn từ $minimum đến 180 phút"), color = Color.White)
                    StudioButton(t("Start focus", "Bắt đầu tập trung"), Modifier.fillMaxWidth(), valid && !busy, true) {
                        onStart(minutes, stopwatch)
                    }
                    if (onMood != null) StudioButton(t("Mood recovery", "Hồi Mood"), enabled = !busy, onClick = onMood)
                } else {
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        if (canPause) StudioButton(if (paused) t("Resume", "Tiếp tục") else t("Pause", "Tạm dừng"),
                            Modifier.weight(1f), !busy) { onAction(if (paused) "resume" else "pause") }
                        StudioButton(if (canPause) t("Save session", "Lưu phiên") else t("Finish", "Kết thúc"),
                            Modifier.weight(1f), !busy, true) { onAction("complete") }
                        StudioButton(t("Cancel", "Hủy"), enabled = !busy) { cancel = true }
                    }
                }
                if (message != null) Text(message, color = Color.White, textAlign = TextAlign.Center)
                Spacer(Modifier.weight(1f))
                if (com.focusgate.app.util.GateBot.settings(context).enabled("studio"))
                    StudioButton("GateBot", enabled = !busy, onClick = onGateBot)
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    StudioButton(t("Scene", "Đổi nền"), Modifier.weight(1f)) {
                        scene = (scene + 1) % scenes.size
                        prefs.edit().putInt("scene", scene).apply()
                    }
                    if (onSound != null) StudioButton(t("Sounds", "Âm thanh"), Modifier.weight(1f), onClick = onSound)
                    StudioButton("Roadmap", Modifier.weight(1f), !busy, onClick = onRoadmap)
                }
            }
        }
        if (picking && !active) UtilitySheet(onDismissRequest = { picking = false }) {
            LazyColumn(Modifier.fillMaxWidth().padding(horizontal = 16.dp).navigationBarsPadding()) {
                item { TextButton(onClick = { onTask(null); picking = false }) { Text(t("Free focus", "Tập trung tự do")) } }
                items(tasks, key = { it.taskId }) { task ->
                    TextButton(modifier = Modifier.fillMaxWidth(), onClick = { onTask(task); picking = false }) {
                        Text(task.title, Modifier.fillMaxWidth())
                    }
                }
            }
        }
        if (cancel && active) AlertDialog(onDismissRequest = { cancel = false },
            title = { Text(t("Cancel this session?", "Hủy phiên này?")) },
            confirmButton = { TextButton(onClick = { cancel = false; onAction("cancel") }) { Text(t("Cancel session", "Hủy phiên")) } },
            dismissButton = { TextButton(onClick = { cancel = false }) { Text(t("Keep focusing", "Giữ phiên")) } })
    }
}
