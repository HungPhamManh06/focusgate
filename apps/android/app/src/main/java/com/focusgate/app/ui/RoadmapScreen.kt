package com.focusgate.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.util.AgentPreferences
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.json.JSONObject
import java.time.LocalDate
import java.time.ZonedDateTime
import java.time.format.DateTimeFormatter
import java.util.Locale

@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun RoadmapScreen(
    vi: Boolean, planned: List<RemotePlanTask>, canStart: Boolean,
    onFocus: (RemotePlanTask) -> Unit, close: () -> Unit,
) {
    val context = LocalContext.current
    val owner = AgentPreferences.getUserId(context)
    val scope = rememberCoroutineScope()
    fun t(en: String, vn: String) = if (vi) vn else en
    val slots = if (vi) listOf("Sáng", "Chiều", "Tối") else listOf("Morning", "Afternoon", "Evening")
    val colors = MaterialTheme.colorScheme
    var board by remember(owner) { mutableStateOf<RoadmapBoard?>(null) }
    var busy by remember { mutableStateOf(false) }
    var warning by remember { mutableStateOf<String?>(null) }
    var chosenDate by rememberSaveable { mutableStateOf<String?>(null) }
    var filter by rememberSaveable { mutableIntStateOf(-1) }
    var editing by rememberSaveable { mutableStateOf<String?>(null) }
    var adding by rememberSaveable { mutableIntStateOf(-1) }
    var input by rememberSaveable { mutableStateOf("") }
    val list = rememberLazyListState()
    fun dismissSheet() { editing = null; adding = -1; input = "" }

    fun update(change: JSONObject? = null) {
        if (busy) return
        val before = board
        busy = true
        warning = null
        scope.launch {
            try {
                board = withContext(Dispatchers.IO) {
                    if (change == null) RoadmapStore.load(context)
                    else RoadmapStore.save(context, checkNotNull(before), change)
                }
                if (change != null) dismissSheet()
            } catch (e: CancellationException) {
                throw e
            } catch (e: Exception) {
                warning = if (e is RoadmapConflict)
                    t("Changed on another device. Refresh before editing.", "Roadmap đã đổi trên máy khác. Hãy tải lại trước khi sửa.")
                else t("Could not confirm data. Refresh to check.", "Chưa xác nhận được dữ liệu. Hãy tải lại để kiểm tra.")
            } finally { busy = false }
        }
    }
    LaunchedEffect(owner) { update() }
    val b = board
    var clock by remember(b?.zone) { mutableStateOf(ZonedDateTime.now(b?.zone ?: java.time.ZoneId.systemDefault())) }
    LaunchedEffect(b?.zone) {
        while (true) {
            clock = ZonedDateTime.now(clock.zone)
            kotlinx.coroutines.delay(60_000L - clock.second * 1000L)
        }
    }
    val today = clock.toLocalDate()
    val date = chosenDate?.let { LocalDate.parse(it) } ?: today
    LaunchedEffect(date, filter) { list.scrollToItem(0) }
    val rows = b?.forDate(date).orEmpty()
    val tasks = remember(b, planned) {
        val todayTasks = planned.associateBy { it.taskId }
        todayTasks + b?.tasks.orEmpty().associate { task ->
            task.taskId to (todayTasks[task.taskId]?.copy(title = task.title, status = task.status) ?: task)
        }
    }
    val choices = remember(planned, b, date) {
        val assigned = rows.mapTo(hashSetOf()) { it.optString("task") }
        (planned + b?.tasks.orEmpty()).distinctBy { it.taskId }.filter {
            it.taskId !in assigned && !it.cancelled && it.status != "completed" &&
                !tasks.getValue(it.taskId).cancelled && tasks.getValue(it.taskId).status != "completed"
        }
    }
    fun label(item: JSONObject) = item.optJSONObject("draft")?.getString("text")
        ?: tasks[item.optString("task")]?.title ?: t("Unavailable task", "Việc không còn khả dụng")
    fun done(item: JSONObject) = item.optJSONObject("draft")?.getBoolean("done")
        ?: (tasks[item.optString("task")]?.status == "completed")
    val active = if (date == today) b?.slot(clock.format(DateTimeFormatter.ofPattern("HH:mm", Locale.ROOT))) else null
    val goal = b?.content?.optJSONObject("goals")?.optString(date.toString())
    FocusToolDialog(onBack = { if (!busy) close() }, lightBackground = colors.surfaceContainerLow.luminance() > .5f) {
        Surface(color = colors.surfaceContainerLow.copy(alpha = 1f), contentColor = colors.onSurface, modifier = Modifier.fillMaxSize()) {
            Column(Modifier.safeDrawingPadding().widthIn(max = 620.dp).padding(horizontal = 16.dp)) {
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    Text("Roadmap", Modifier.weight(1f), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                    TextButton(enabled = !busy, onClick = { update() }) { Text(t("Refresh", "Tải lại")) }
                    TextButton(onClick = close, enabled = !busy) { Text(t("Close", "Đóng")) }
                }
                if (busy) LinearProgressIndicator(Modifier.fillMaxWidth())
                warning?.let { Text(it, color = colors.error) }
                if (b == null) return@Column
                if (b.owner == null) Text(t("Guest drafts stay on this device.", "Nháp của khách chỉ lưu trên máy này."),
                    style = MaterialTheme.typography.bodySmall)
                Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                    TextButton({ chosenDate = date.minusDays(1).toString() }, Modifier.semantics {
                        contentDescription = t("Previous day", "Ngày trước")
                    }) { Text("‹", style = MaterialTheme.typography.headlineMedium) }
                    TextButton({ chosenDate = null }, Modifier.weight(1f)) {
                        Text((if (date == today) t("Today · ", "Hôm nay · ") else "") +
                            date.format(DateTimeFormatter.ofPattern("dd/MM/yyyy")))
                    }
                    TextButton({ chosenDate = date.plusDays(1).toString() }, Modifier.semantics {
                        contentDescription = t("Next day", "Ngày sau")
                    }) { Text("›", style = MaterialTheme.typography.headlineMedium) }
                }
                Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    for (i in -1..2) {
                        FilterChip(selected = filter == i, onClick = { filter = i },
                            label = { Text(if (i < 0) t("All day", "Cả ngày") else slots[i]) })
                    }
                }
                val timed = rows.filter { it.has("task") }
                val complete = timed.count(::done)
                Text("$complete/${timed.size} " + t("tasks done", "việc đã xong") +
                    "  ·  ${rows.size - timed.size} " + t("drafts", "nháp"),
                    Modifier.padding(vertical = 8.dp), style = MaterialTheme.typography.bodyMedium)
                LinearProgressIndicator(progress = { complete.toFloat() / timed.size.coerceAtLeast(1) },
                    modifier = Modifier.fillMaxWidth())
                LazyColumn(state = list, contentPadding = PaddingValues(bottom = 28.dp)) {
                    for (slot in 0..2) {
                        if (filter >= 0 && filter != slot) continue
                        val group = rows.filter { it.getInt("slot") == slot }
                        val start = listOf("00:00", b.content.getString("noon"), b.content.getString("evening"))[slot]
                        item("header-$slot") {
                            Row(Modifier.padding(top = 12.dp).fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                                Text(slots[slot], style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
                                Text("  $start" + (if (slot == active) t(" · Now", " · Hiện tại") else ""),
                                    Modifier.weight(1f), color = if (slot == active) colors.primary else colors.onSurfaceVariant,
                                    style = MaterialTheme.typography.labelMedium)
                                TextButton({ adding = slot }, enabled = !busy) { Text(t("+ Add", "+ Thêm")) }
                            }
                            if (group.isEmpty()) Text(t("Nothing scheduled", "Chưa xếp việc"),
                                style = MaterialTheme.typography.bodyMedium, color = colors.onSurfaceVariant)
                        }
                        itemsIndexed(group, key = { _, item -> item.getString("id") }) { index, item ->
                            val finished = done(item)
                            val task = tasks[item.optString("task")]
                            val notes = item.getJSONArray("steps").objects()
                            val draft = item.has("draft")
                            val tag = when {
                                finished -> t("Done", "Đã xong")
                                draft -> t("Draft", "Nháp")
                                task?.cancelled == true -> t("Canceled", "Đã hủy")
                                task?.taskId != null && goal == task.taskId -> t("Goal", "Đích đến")
                                else -> t("Pending", "Chưa xong")
                            }
                            val line = colors.outlineVariant
                            Row(Modifier.fillMaxWidth().drawBehind {
                                val x = 16.dp.toPx()
                                drawLine(line, Offset(x, if (index == 0) size.height / 2 else 0f),
                                    Offset(x, if (index == group.lastIndex) size.height / 2 else size.height), 2.dp.toPx())
                            }.padding(vertical = 5.dp), verticalAlignment = Alignment.CenterVertically) {
                                Box(Modifier.size(32.dp).background(if (finished) colors.primary else colors.surfaceContainerHighest,
                                    CircleShape), contentAlignment = Alignment.Center) {
                                    Text(if (finished) "✓" else (index + 1).toString(),
                                        color = if (finished) colors.onPrimary else colors.onSurface)
                                }
                                Spacer(Modifier.width(10.dp))
                                Surface(Modifier.weight(1f), shape = RoundedCornerShape(20.dp), color = colors.surfaceContainerHigh) {
                                    Row(Modifier.clickable(enabled = !busy) { editing = item.getString("id") }.padding(14.dp),
                                        verticalAlignment = Alignment.CenterVertically) {
                                        Column(Modifier.weight(1f)) {
                                            Text(label(item), fontWeight = FontWeight.SemiBold)
                                            Text(tag + if (notes.isEmpty()) "" else "  ·  ${notes.count { it.getBoolean("done") }}/${notes.size} " +
                                                t("steps", "bước"), style = MaterialTheme.typography.bodySmall, color = colors.onSurfaceVariant)
                                        }
                                        if (task != null && !task.cancelled && !finished && canStart && date == today) {
                                            TextButton({ onFocus(task) }, enabled = !busy) { Text("Studio ›") }
                                        } else Text("  ›")
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        val selected = rows.find { it.getString("id") == editing }
        if (b != null && (selected != null || adding >= 0)) {
            UtilitySheet(onDismissRequest = { if (!busy) dismissSheet() },
                sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
                Column(Modifier.fillMaxWidth().imePadding().verticalScroll(rememberScrollState()).padding(20.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(if (selected == null) slots[adding] else label(selected),
                        style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
                    warning?.let {
                        Text(it, color = colors.error)
                        TextButton({ update() }, enabled = !busy) { Text(t("Refresh", "Tải lại")) }
                    }
                    if (selected != null) {
                        val slot = selected.getInt("slot")
                        val group = rows.filter { it.getInt("slot") == slot }
                        if (selected.has("task") && !done(selected)) {
                            val taskId = selected.getString("task")
                            TextButton({
                                val next = JSONObject(b.content.toString())
                                val goals = next.optJSONObject("goals") ?: JSONObject()
                                if (goal == taskId) goals.remove(date.toString()) else goals.put(date.toString(), taskId)
                                update(next.put("goals", goals))
                            }, enabled = !busy && tasks[taskId]?.cancelled == false) {
                                Text(if (goal == taskId) t("Clear goal", "Bỏ đích đến") else t("Set as goal", "Chọn làm đích đến"))
                            }
                        }
                        if (selected.has("draft")) {
                            TextButton({ update(b.edit(selected) { it.getJSONObject("draft").put("done", !done(selected)) }) },
                                enabled = !busy) { Text(if (done(selected)) t("Reopen", "Mở lại") else t("Mark done", "Đánh dấu xong")) }
                        }
                        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            slots.forEachIndexed { i, name ->
                                FilterChip(selected = slot == i, enabled = !busy,
                                    onClick = { if (slot != i) update(b.move(selected, i)) }, label = { Text(name) })
                            }
                        }
                        Row {
                            TextButton({ update(b.reorder(selected, -1)) }, enabled = !busy && group.indexOf(selected) > 0) {
                                Text(t("↑ Earlier", "↑ Lên trước"))
                            }
                            TextButton({ update(b.reorder(selected, 1)) }, enabled = !busy && group.indexOf(selected) in 0 until group.lastIndex) {
                                Text(t("↓ Later", "↓ Xuống sau"))
                            }
                        }
                        selected.getJSONArray("steps").objects().forEachIndexed { index, note ->
                            Row(verticalAlignment = Alignment.CenterVertically) {
                                Checkbox(note.getBoolean("done"), enabled = !busy, onCheckedChange = { checked ->
                                    update(b.edit(selected) { it.getJSONArray("steps").getJSONObject(index).put("done", checked) })
                                })
                                Text(note.getString("text"), Modifier.weight(1f))
                                TextButton({ update(b.edit(selected) { it.getJSONArray("steps").remove(index) }) }, enabled = !busy) {
                                    Text(t("Remove", "Bỏ"))
                                }
                            }
                        }
                    }
                    if (selected == null || selected.has("task")) {
                        OutlinedTextField(input, { if (it.length <= 160) input = it }, Modifier.fillMaxWidth(),
                            label = { Text(if (selected == null) t("Quick draft", "Ghi nháp") else t("Small step", "Bước nhỏ")) })
                        Button({
                            update(if (selected == null) b.add(date, adding, draft = input)
                                else b.edit(selected) { it.getJSONArray("steps").put(RoadmapBoard.note(input)) })
                        }, Modifier.fillMaxWidth(), enabled = !busy && input.isNotBlank()) {
                            Text(if (selected == null) t("Add draft", "Thêm nháp") else t("Add step", "Thêm bước"))
                        }
                    }
                    if (selected == null) {
                        Text(t("Unscheduled tasks", "Việc chưa xếp"), style = MaterialTheme.typography.titleMedium)
                        if (choices.isEmpty()) Text(t("No open tasks", "Không còn việc chưa xếp"))
                        else LazyColumn(Modifier.heightIn(max = 280.dp)) {
                            itemsIndexed(choices) { _, task ->
                                TextButton({ update(b.add(date, adding, task = task.taskId)) },
                                    Modifier.fillMaxWidth(), enabled = !busy) { Text(task.title) }
                            }
                        }
                    } else {
                        TextButton({ update(b.remove(selected)) }, enabled = !busy) {
                            Text(t("Remove from Roadmap", "Gỡ khỏi Roadmap"), color = colors.error)
                        }
                    }
                }
            }
        }
    }
}
