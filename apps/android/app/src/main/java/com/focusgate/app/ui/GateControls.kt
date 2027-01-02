package com.focusgate.app.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.GateBot
import kotlinx.coroutines.*
import org.json.JSONArray
import org.json.JSONObject

@Composable
internal fun GateControls(
    section: String, vi: Boolean, data: JSONObject, thread: String?, enabled: Boolean,
    open: (String) -> Unit, update: (JSONObject) -> Unit,
) {
    fun t(a: String,b: String) = if (vi) a else b
    val c = LocalContext.current
    val prefs = data.getJSONObject("prefs")
    val disabled = prefs.getJSONArray("disabled").let { list -> List(list.length()) { list.getString(it) } }
    val history = section == "HISTORY"
    var query by remember(section) { mutableStateOf("") }
    var edit by remember(section,data) { mutableStateOf<JSONObject?>(null) }
    var text by remember(section) { mutableStateOf("") }
    var remove by remember(section,data) { mutableStateOf<JSONObject?>(null) }
    var linked by remember(remove) { mutableStateOf(false) }
    var matches by remember(section, data, query) { mutableStateOf<List<JSONObject>?>(null) }
    val op = if (history) "thread" else "memory"
    fun save(key:String,value:Any) = update(JSONObject().put("op","prefs").put("prefs",JSONObject().put(key,value)))
    LaunchedEffect(query, data, section) {
        if (history && query.isNotBlank()) {
            delay(300)
            val owner = AgentPreferences.getUserId(c) ?: return@LaunchedEffect
            matches = try {
                withContext(Dispatchers.IO) {
                    GateBot.call(c,JSONObject().put("op","search").put("epoch",data.getInt("epoch"))
                        .put("query",query.trim()),owner).getJSONArray("threads").objects()
                }
            } catch (e: CancellationException) { throw e }
            catch (_: Exception) { emptyList() }
        }
    }
    LazyColumn(Modifier.fillMaxWidth().navigationBarsPadding(),verticalArrangement=Arrangement.spacedBy(8.dp)) {
        if (section == "SETTINGS") {
            item { Text(t("Quyền riêng tư","Privacy"),style=MaterialTheme.typography.titleMedium) }
            items(listOf("sync" to t("Đồng bộ hội thoại","Sync chats"),
                "cloud" to t("Dùng AI đám mây","Cloud AI"),
                "learning" to t("Học từ hoạt động","Learn from activity"),
                "showTask" to t("Hiện tên việc khi máy khóa","Task names on lock screen"))) { (key,label) ->
                Row(verticalAlignment=Alignment.CenterVertically) {
                    Text(label,Modifier.weight(1f))
                    Switch(prefs.optBoolean(key), { on ->
                        if (key=="sync" && !on) remove=JSONObject().put("op","prefs").put("prefs",JSONObject().put("sync",false))
                        else save(key,on)
                    },enabled=enabled)
                }
                if (key=="cloud") Text(t("Cho phép gửi câu hỏi và tổng số việc tới Gemini hoặc OpenAI khi cần.",
                    "Allow questions and task totals to be sent to Gemini or OpenAI when needed."),style=MaterialTheme.typography.bodySmall)
            }
            item {
                Text(t("Giờ yên tĩnh · Hai mốc bằng nhau để tắt","Quiet hours · Equal hours turn this off"))
                Row {
                    for (key in listOf("quietStart","quietEnd")) {
                        val hour = prefs.getInt(key)
                        var picking by remember { mutableStateOf(false) }
                        Box(Modifier.weight(1f)) {
                            OutlinedButton({picking=true},enabled=enabled) {
                                Text((if(key=="quietStart") t("Từ","From") else t("Đến","To"))+" "+hour+":00")
                            }
                            DropdownMenu(picking,{picking=false}) {
                                for (h in 0..23) DropdownMenuItem({Text("$h:00")},{ picking=false; save(key,h) })
                            }
                        }
                    }
                }
                Text(t("Vị trí đồng hành","Companion surfaces"),style=MaterialTheme.typography.titleMedium)
            }
            items(listOf("mascot" to t("Linh vật","Mascot"),"island" to "Dynamic Island","studio" to "Studio",
                "widget" to "Widget","lock" to t("Màn hình khóa","Lock screen"),"block" to t("Chặn ứng dụng","App block"),
                "notification" to t("Thông báo","Notifications"))) { (key,label) ->
                Row(verticalAlignment=Alignment.CenterVertically) {
                    Text(label,Modifier.weight(1f))
                    Switch(key !in disabled,{ on -> save("disabled",JSONArray(if(on) disabled-key else disabled+key)) },enabled=enabled)
                }
            }
            item {
                TextButton({remove=JSONObject().put("op","prefs").put("prefs",JSONObject()).put("deleteHistory",true)},enabled=enabled) {
                    Text(t("Xóa toàn bộ lịch sử","Clear all history"))
                }
                TextButton({remove=JSONObject().put("op","prefs").put("prefs",JSONObject()).put("deleteMemories",true)},enabled=enabled) {
                    Text(t("Xóa toàn bộ trí nhớ","Forget everything"))
                }
            }
        } else {
            val entries = data.getJSONArray(if(history) "threads" else "memories").objects()
            item {
                if (history && !prefs.getBoolean("sync")) Text(t("Bật đồng bộ trong Cài đặt để lưu hội thoại.","Enable sync in Settings to save chats."))
                else if (history) OutlinedTextField(query,{query=it.take(160)},Modifier.fillMaxWidth(),placeholder={Text(t("Tìm hội thoại","Search chats"))})
                else Button({text=""; edit=JSONObject()},enabled=enabled) {Text(t("Thêm ghi nhớ","Remember something"))}
            }
            items(matches ?: entries.filter { it.optString("title").contains(query,true) }) { row ->
                val id = row.getString("id")
                val title = row.getString(if(history)"title" else "text")
                Surface(Modifier.fillMaxWidth(),shape=MaterialTheme.shapes.large,tonalElevation=3.dp) {
                    Column(Modifier.padding(12.dp)) {
                        if(history) TextButton({open(id)},enabled=enabled) { Text(title) } else Text(title)
                        Row {
                            if (history) TextButton({update(JSONObject().put("op",op).put("id",id).put("pinned",!row.optBoolean("pinned")))},enabled=enabled) {
                                Text(if(row.optBoolean("pinned")) t("Bỏ ghim","Unpin") else t("Ghim","Pin"))
                            }
                            TextButton({text=title;edit=row},enabled=enabled) {Text(t("Sửa","Edit"))}
                            TextButton({remove=JSONObject().put("op",op).put("id",id).put("remove",true)},enabled=enabled) {Text(t("Xóa","Delete"))}
                        }
                    }
                }
            }
        }
    }
    edit?.let { row ->
        AlertDialog(onDismissRequest={edit=null},title={Text(if(history)t("Đổi tên","Rename") else t("Cho phép GateBot ghi nhớ","Allow GateBot to remember"))},
            text={ OutlinedTextField(text,{text=it.take(if(history)160 else 600)}) },
            dismissButton={TextButton({edit=null}){Text(t("Hủy","Cancel"))}},
            confirmButton={Button({
                val body=JSONObject().put("op",op).put(if(history)"title" else "text",text.trim())
                if(row.has("id")) body.put("id",row.getString("id")) else body.put("threadId",thread)
                update(body);edit=null
            },enabled=enabled&&text.isNotBlank()){Text(t("Lưu","Save"))}})
    }
    remove?.let { cmd ->
        val syncOff=cmd.optJSONObject("prefs")?.has("sync")==true
        val chat=syncOff || cmd.optBoolean("deleteHistory") || cmd.getString("op")=="thread"
        AlertDialog(onDismissRequest={remove=null}, title={Text(if(syncOff)t("Tắt đồng bộ","Disable sync") else t("Xác nhận xóa","Confirm deletion"))},
            text={Column{
                Text(t("Dữ liệu đã xóa không thể khôi phục.","Deletion cannot be undone."))
                if(chat) Row(verticalAlignment=Alignment.CenterVertically) {
                    Checkbox(linked,{linked=it}); Text(t("Xóa cả ghi nhớ liên quan","Also delete linked memories"))
                }
                if(syncOff) TextButton({update(cmd);remove=null}) {Text(t("Tắt và giữ lịch sử","Disable and keep history"))}
            }},
            dismissButton={TextButton({remove=null}){Text(t("Hủy","Cancel"))}},
            confirmButton={TextButton({
                if(syncOff) cmd.put("deleteHistory",true)
                if(chat) cmd.put("deleteMemories",linked)
                update(cmd);remove=null
            }){Text(if(syncOff)t("Tắt và xóa","Disable and delete") else t("Xóa","Delete"))}})
    }
}
