package com.focusgate.app.ui

import android.app.Activity
import android.content.Intent
import android.speech.RecognizerIntent
import android.speech.tts.TextToSpeech
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.ui.v2.data.AgentMobileApi
import com.focusgate.app.ui.v2.data.AgentApiException
import com.focusgate.app.util.*
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale
import java.util.UUID

private data class Turn(val user: Boolean, val text: String, val at: Long = System.currentTimeMillis())
private enum class Section { CHAT, HISTORY, MEMORY, SETTINGS }
private enum class Consent { SPEECH, CLOUD, READ }

internal fun gateDestination(path: String?, action: String?, executed: Boolean): String? = when {
    executed && action == "start_focus" -> "studio"
    path == "/focus?studio=1" -> "studio"
    path == "/focus?mood=1" -> "mood"
    path == "/roadmap" || path == "/focus?roadmap=1" -> "roadmap"
    else -> null
}

@Composable
fun AiAssistantSheetContent(
    isVi: Boolean,
    onActionMutated: () -> Unit,
    onOpenSanctuary: () -> Unit = {},
    autoLaunchVoice: Boolean = false,
    tasks: List<RemotePlanTask> = emptyList(),
    selectedId: String? = null,
    initialText: String = "",
    onNavigate: (String) -> Unit = {},
) {
    val c = LocalContext.current
    val owner = AgentPreferences.getUserId(c)
    fun t(en: String, vn: String) = if (isVi) vn else en
    if (owner == null) {
        Text(t("Sign in to chat with GateBot.", "Đăng nhập để trò chuyện cùng GateBot."), Modifier.padding(24.dp))
        return
    }
    key(owner) {
        val scope = rememberCoroutineScope()
        var state by remember { mutableStateOf<JSONObject?>(null) }
        var busy by remember { mutableStateOf(false) }
        var section by remember { mutableStateOf(Section.CHAT) }
        var shareContext by remember { mutableStateOf(false) }
        var askContext by remember { mutableStateOf(false) }
        var privateMode by remember { mutableStateOf(false) }
        var taskId by remember { mutableStateOf(selectedId) }
        var thread by remember { mutableStateOf<String?>(null) }
        val turns = remember { mutableStateListOf<Turn>() }
        val list = rememberLazyListState()
        var input by remember { mutableStateOf(initialText) }
        var consent by remember { mutableStateOf(if (autoLaunchVoice) Consent.SPEECH else null) }
        var pending by remember { mutableStateOf<JSONObject?>(null) }
        var retry by remember { mutableStateOf<JSONObject?>(null) }
        var more by remember { mutableStateOf(false) }
        var error by remember { mutableStateOf<String?>(null) }
        var listening by remember { mutableStateOf(false) }
        var read by remember { mutableStateOf(false) }
        var tts by remember { mutableStateOf<TextToSpeech?>(null) }
        var voice by remember { mutableStateOf(if (isVi) "vi-VN" else "en-US") }
        var happy by remember { mutableStateOf(false) }
        val prefs = state?.optJSONObject("prefs")
        val synced = prefs?.optBoolean("sync") == true && !privateMode
        val locale = if (isVi) "vi" else "en"
        val settings = GateBot.settings(c)

        DisposableEffect(Unit) {
            GateBot.chatting = true
            onDispose { GateBot.chatting = false; tts?.stop(); tts?.shutdown() }
        }
        LifecycleEventEffect(Lifecycle.Event.ON_PAUSE) { tts?.stop() }
        LaunchedEffect(happy) { if (happy) { delay(1800); happy = false } }
        val speech = rememberLauncherForActivityResult(ActivityResultContracts.StartActivityForResult()) { result ->
            listening = false
            if (result.resultCode == Activity.RESULT_OK) {
                result.data?.getStringArrayListExtra(RecognizerIntent.EXTRA_RESULTS)?.firstOrNull()?.let {
                    input = it.take(800)
                }
            }
        }
        fun reset() {
            shareContext = false
            turns.clear()
            thread = null
            pending = null
            retry = null
            more = false
            input = ""
            error = null
            tts?.stop()
        }
        fun run(block: suspend () -> Unit) {
            if (busy) return
            busy = true
            error = null
            scope.launch {
                try { block() }
                catch (e: CancellationException) { throw e }
                catch (e: Exception) {
                    if (e is AgentApiException && e.status == 409) {
                        state = null
                        reset()
                    }
                    error = when {
                        e is AgentApiException && e.status == 404 ->
                            t("GateBot is not available on this server yet.", "Máy chủ chưa hỗ trợ phiên bản GateBot này.")
                        e is AgentApiException -> e.message
                        else -> t("Connection interrupted. Check before retrying.", "Mất kết nối. Kiểm tra trước khi thử lại.")
                    }
                } finally { busy = false }
            }
        }
        fun update(body: JSONObject = JSONObject().put("op", "state")) = run {
            if (body.getString("op") != "state") body.put("epoch", state!!.getLong("epoch"))
            val data = withContext(Dispatchers.IO) { GateBot.call(c, body, owner) }
            if (body.optBoolean("deleteHistory") || (body.optBoolean("remove") && body.optString("id") == thread) ||
                (state != null && state?.getLong("epoch") != data.getLong("epoch"))) reset()
            state = data
        }
        LaunchedEffect(Unit) { update() }
        fun history(id: String, older: Boolean) = run {
            val body = JSONObject().put("op", "messages").put("id", id).put("epoch", state!!.getLong("epoch"))
            if (older) body.put("before", turns.first().at)
            val rows = withContext(Dispatchers.IO) { GateBot.call(c, body, owner).getJSONArray("messages").objects() }
            if (!older) reset()
            turns.addAll(0, rows.map { Turn(it.getString("role") == "user", it.getString("text"), it.getLong("at")) })
            more = rows.size == 50
            section = Section.CHAT
            thread = id
            if (turns.isNotEmpty()) list.scrollToItem(if (older) rows.size else turns.lastIndex)
        }

        fun submit(body: JSONObject, retried: Boolean = false) = run {
            check(state != null && !FocusAlarm.waiting())
            val confirming = body.has("confirmationId")
            if (!confirming && !retried) turns.add(Turn(true, body.getString("message")))
            pending = null
            retry = body
            input = ""
            val data = withContext(Dispatchers.IO) {
                check(owner == AgentPreferences.getUserId(c))
                val result = AgentMobileApi.post(c, "/api/agent/ai", body)
                check(owner == AgentPreferences.getUserId(c))
                if (result.optBoolean("shouldRefresh") || result.optJSONObject("action")?.optBoolean("executed") == true)
                    PlanSyncManager.syncRemoteFocusSession(c)
                result
            }
            retry = null
            val action = data.optJSONObject("action")
            val done = action?.optBoolean("executed") == true
            val type = action?.optString("type")
            val saved = data.optBoolean("historySaved")
            if (synced && saved && !data.isNull("conversationId")) thread = data.getString("conversationId")
            val reply = data.getString("reply")
            turns.add(Turn(false, buildString {
                append(reply)
                append("\n").append(when {
                    !data.isNull("cloudIssue") -> t("Local · Cloud error ", "Nội bộ · Lỗi AI đám mây ") + data.optString("cloudIssue")
                    data.optString("provider") == "gemini" -> "Gemini"
                    data.optString("provider") == "openai" -> "OpenAI"
                    else -> t("Local GateBot", "GateBot nội bộ")
                })
                if (done) append("\n✓ ").append(action.optString("label"))
                if (synced && !saved) append(t("\nHistory not saved.", "\nChưa lưu lịch sử."))
            }))
            if (!data.isNull("confirmationId")) {
                pending = JSONObject(body.toString()).put("confirmationId", data.getString("confirmationId"))
                    .put("proposal", data.optJSONObject("proposal"))
                    .put("conversationId", thread.takeIf { synced })
                    .put("requestId", UUID.randomUUID().toString())
            }
            happy = done
            if (read && GateBot.foreground) tts?.let {
                if (it.setLanguage(Locale.forLanguageTag(voice)) >= 0)
                    it.speak(reply.take(3500), TextToSpeech.QUEUE_FLUSH, null, "gatebot")
                else error = t("Voice unavailable", "Không có giọng đọc phù hợp")
            }
            if (done || data.optBoolean("shouldRefresh")) onActionMutated()
            if (pending == null) {
                data.optJSONObject("deviceCommand")?.let {
                    val result = AndroidCommandExecutor.execute(c, it.toString(), onOpenSanctuary)
                    if (!result.ok) error = result.message
                }
                val path = data.optJSONArray("clientCommands")?.objects()?.firstOrNull {
                    it.optString("type") == "navigate"
                }?.optString("path")
                gateDestination(path, type, done)?.let(onNavigate)
            }
        }
        fun send(text: String, cloud: Boolean = false) {
            if (text.isBlank() || busy || state == null) return
            val history = JSONArray()
            turns.takeLast(8).forEach { turn ->
                history.put(JSONObject().put("role", if (turn.user) "user" else "assistant")
                    .put("text", turn.text.take(800)))
            }
            submit(JSONObject().put("shareContext", shareContext && !privateMode).put("history", history).put("message", text.trim()).put("requestId", UUID.randomUUID().toString())
                .put("sourcePlatform", "android").put("locale", locale).put("clientId", FocusAlarm.clientId(c))
                .put("epoch", state!!.getLong("epoch")).put("privateMode", privateMode)
                .put("cloudOnce", privateMode && cloud).put("selectedTaskId", taskId)
                .put("conversationId", thread.takeIf { synced }))
        }
        LaunchedEffect(turns.lastOrNull(), pending) {
            if (turns.isNotEmpty()) list.scrollToItem(turns.size - 1 + (if (more) 1 else 0) + (if (pending != null) 1 else 0))
        }
        if (askContext) AlertDialog(
            onDismissRequest = { askContext = false },
            title = { Text(t("AI context", "Ngữ cảnh AI")) },
            text = { Text(t("Share up to 8 recent messages, 40 tasks, schedule, rewards and focus stats with cloud AI in this chat?",
                "Cho phép AI đám mây đọc 8 tin gần nhất, tối đa 40 việc, lịch, quỹ thưởng và thống kê tập trung trong cuộc trò chuyện này?")) },
            confirmButton = { TextButton({ shareContext = true; askContext = false }) { Text(t("Allow", "Cho phép")) } },
            dismissButton = { TextButton({ askContext = false }) { Text(t("Cancel", "Hủy")) } })
        val canSend = !busy && state != null && !FocusAlarm.waiting()
        Column(Modifier.fillMaxWidth().fillMaxHeight(.94f).imePadding().padding(horizontal = 16.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                if (settings.enabled("mascot")) AiRobotAvatar(38.dp, mood = when {
                    listening -> RobotMood.LISTENING
                    busy -> RobotMood.THINKING
                    happy -> RobotMood.SUCCESS
                    else -> RobotMood.IDLE
                })
                Column(Modifier.weight(1f).padding(horizontal = 8.dp)) {
                    Text("GateBot", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    Text(when {
                        privateMode -> t("Private · no history or memory", "Riêng tư · không lưu chat hay trí nhớ")
                        synced -> t("Synced history", "Đồng bộ hội thoại")
                        else -> t("History off", "Không lưu hội thoại")
                    }, style = MaterialTheme.typography.labelSmall)
                }
                TextButton(enabled = !busy, onClick = {
                    reset()
                    privateMode = !privateMode
                    read = false
                    section = Section.CHAT
                    taskId = null
                }) { Text(if (privateMode) t("Exit private", "Thoát riêng tư") else t("Private", "Riêng tư")) }
            }
            if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
            error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
            if (state == null && !busy) Button({ update() }) { Text(t("Reconnect", "Kết nối lại")) }
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                if (!privateMode) Section.entries.forEach { page ->
                    FilterChip(selected = page == section, enabled = !busy && state != null, onClick = {
                        section = page
                        if (page != Section.CHAT) update()
                    }, label = { Text(when (page) {
                        Section.CHAT -> "Chat"
                        Section.HISTORY -> t("History", "Lịch sử")
                        Section.MEMORY -> t("Memory", "Trí nhớ")
                        Section.SETTINGS -> t("Settings", "Cài đặt")
                    }) })
                }
                TextButton({ reset(); taskId = null; section = Section.CHAT }, enabled = !busy) { Text(t("+ New", "+ Mới")) }
                TextButton({ voice = if (voice == "vi-VN") "en-US" else "vi-VN" }) { Text(voice) }
                TextButton({
                    if (read) { read = false; tts?.stop() } else consent = Consent.READ
                }) { Text(if (read) t("Mute", "Tắt đọc") else t("Read aloud", "Đọc to")) }
            }
            if (section != Section.CHAT) {
                state?.let { GateControls(section.name, isVi, it, thread, !busy, { history(it, false) }, { update(it) }) }
            } else {
                LazyColumn(Modifier.weight(1f).fillMaxWidth(), state = list,
                    verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (more && turns.isNotEmpty()) item {
                        TextButton({ thread?.let { history(it, true) } }, enabled = !busy) { Text(t("Older", "Tin cũ hơn")) }
                    }
                    if (turns.isEmpty()) item {
                        Text(if (privateMode) t("Only this session. Actions still change your plan.",
                            "Chat chỉ tồn tại trong phiên này. Thao tác vẫn thay đổi kế hoạch.")
                            else t("What would help you right now?", "Lúc này mình có thể giúp gì cho bạn?"),
                            style = MaterialTheme.typography.titleMedium)
                    }
                    items(turns) { turn ->
                        Box(Modifier.fillMaxWidth(), contentAlignment = if (turn.user) Alignment.TopEnd else Alignment.TopStart) {
                            Surface(shape = RoundedCornerShape(20.dp), modifier = Modifier.fillMaxWidth(.94f),
                                color = if (turn.user) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh) {
                                Text(turn.text, Modifier.padding(14.dp), style = MaterialTheme.typography.bodyMedium)
                            }
                        }
                    }
                    pending?.let { request -> item {
                        Row {
                            Button({ submit(request) }, enabled = canSend) { Text(t("Confirm", "Xác nhận")) }
                            TextButton({ pending = null }) { Text(t("Cancel", "Hủy")) }
                        }
                    } }
                    retry?.let { request -> if (!busy) item {
                        TextButton({ submit(request, true) }, enabled = canSend) { Text(t("Retry", "Thử lại")) }
                    } }
                }
                if (tasks.isNotEmpty()) Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    FilterChip(taskId == null, { taskId = null }, { Text(t("Auto · Roadmap", "Tự chọn theo Roadmap")) }, enabled = !busy && pending == null)
                    tasks.forEach { task ->
                        FilterChip(taskId == task.taskId, { taskId = task.taskId }, { Text(task.title.take(44)) }, enabled = !busy && pending == null)
                    }
                }
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    if (!privateMode && prefs?.optBoolean("cloud") == true) FilterChip(
                        selected = shareContext, enabled = canSend,
                        onClick = { if (shareContext) shareContext = false else askContext = true },
                        label = { Text(t("AI context", "Ngữ cảnh AI")) })
                    if (privateMode) OutlinedButton({ consent = Consent.CLOUD }, enabled = canSend && input.isNotBlank()) {
                        Text(t("Cloud once", "AI đám mây một lần"))
                    }
                    gatePrompts(isVi).forEach { prompt ->
                        FilledTonalButton({ if (prompt.endsWith(" ")) input = prompt else send(prompt) }, enabled = canSend) {
                            Text(prompt.trim(), style = MaterialTheme.typography.labelMedium)
                        }
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically, modifier = Modifier.padding(bottom = 8.dp)) {
                    TextButton({ consent = Consent.SPEECH }, enabled = !busy) { Text(t("Talk", "Nói")) }
                    OutlinedTextField(input, { input = it.take(800) }, Modifier.weight(1f), enabled = !busy,
                        maxLines = 3, shape = RoundedCornerShape(22.dp),
                        placeholder = { Text(t("Message", "Nhắn tin")) })
                    TextButton({ send(input) }, enabled = canSend && input.isNotBlank()) { Text(t("Send", "Gửi")) }
                }
            }
        }
        consent?.let { choice ->
            AlertDialog(onDismissRequest = { consent = null }, title = { Text("GateBot") },
                text = { Text(when (choice) {
                    Consent.SPEECH -> t("The system speech service may send audio online. Review the transcript before sending.",
                        "Dịch vụ nhận giọng nói có thể gửi âm thanh lên mạng. Bạn xem lại văn bản trước khi gửi.")
                    Consent.READ -> t("The system speech engine may process replies online and play them aloud for this chat.",
                        "Dịch vụ giọng đọc có thể xử lý phản hồi qua mạng và đọc to trong cuộc trò chuyện này.")
                    Consent.CLOUD -> t("Allow an external AI provider to process this message once?",
                        "Cho phép nhà cung cấp AI bên ngoài xử lý riêng tin nhắn này một lần?")
                }) }, dismissButton = { TextButton({ consent = null }) { Text(t("Cancel", "Hủy")) } },
                confirmButton = { Button({
                    consent = null
                    when (choice) {
                        Consent.CLOUD -> send(input, true)
                        Consent.READ -> {
                            tts?.shutdown()
                            tts = TextToSpeech(c.applicationContext) { status ->
                                read = status == TextToSpeech.SUCCESS
                                if (!read) error = t("Voice unavailable", "Không có giọng đọc")
                            }
                        }
                        Consent.SPEECH -> {
                            listening = true
                            runCatching { speech.launch(Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH)
                                .putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
                                .putExtra(RecognizerIntent.EXTRA_LANGUAGE, voice)
                                .putExtra(RecognizerIntent.EXTRA_PREFER_OFFLINE, true)) }
                                .onFailure { listening = false; error = t("Speech service unavailable", "Không có dịch vụ nhận giọng nói") }
                        }
                    }
                }) { Text(t("Allow", "Cho phép")) } })
        }
    }
}

internal fun gatePrompts(vi: Boolean) = if (vi) listOf("Chào buổi sáng", "Lập kế hoạch hôm nay", "Lập kế hoạch nhẹ hơn",
    "Làm gì tiếp", "Mình mệt", "Mở Mood", "Bắt đầu 25 phút", "Mở Studio", "Chia nhỏ việc này", "Nháp ",
    "Tổng kết tối", "Chuyển ", "Tổng kết tuần", "Thói quen", "Tạm dừng", "Tiếp tục", "Kết thúc phiên", "Xong việc này",
    "Thêm việc ngày mai: ", "Mở khóa 10 phút giải trí")
else listOf("Good morning", "Plan my day", "Plan a lighter day", "What next", "I am tired", "Open Mood", "Start 25m",
    "Open Studio", "Break this task down", "Draft ", "Evening review", "Carry ", "Weekly review", "Habits", "Pause",
    "Resume", "Finish session", "Complete this task", "Add task tomorrow: ", "Unlock 10 minutes")
