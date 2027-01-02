package com.focusgate.app.ui

import android.content.Context
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.policy.UnauthorizedApiException
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.PlanSyncManager
import org.json.JSONArray
import org.json.JSONObject
import java.io.IOException
import java.net.HttpURLConnection
import java.net.URL
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

internal fun JSONArray.objects() = List(length()) { getJSONObject(it) }

internal data class RoadmapBoard(
    val owner: String?,
    val version: Int,
    val content: JSONObject,
    val zone: ZoneId,
    val tasks: List<RemotePlanTask>,
) {
    val items = content.getJSONArray("items").objects()

    fun forDate(date: LocalDate) = items.filter { it.getString("date") == date.toString() }
        .sortedBy { it.getInt("slot") }

    fun slot(time: String) = when {
        time < content.getString("noon") -> 0
        time < content.getString("evening") -> 1
        else -> 2
    }

    // Preserve metadata, other dates and future web fields on every edit.
    private fun replace(rows: List<JSONObject>) =
        JSONObject(content.toString()).put("items", JSONArray(rows))

    fun add(date: LocalDate, slot: Int, task: String? = null, draft: String? = null): JSONObject {
        require(slot in 0..2 && (task == null) != (draft == null))
        val existing = if (task != null) forDate(date).find { it.optString("task") == task } else null
        if (existing != null) return move(existing, slot)
        val item = JSONObject().put("id", UUID.randomUUID().toString()).put("date", date.toString())
            .put("slot", slot).put("steps", JSONArray())
        if (task != null) item.put("task", UUID.fromString(task).toString())
        else item.put("draft", note(checkNotNull(draft)))
        return replace(items + item)
    }

    fun edit(item: JSONObject, change: (JSONObject) -> Unit): JSONObject = replace(items.map {
        if (it.getString("id") == item.getString("id")) JSONObject(it.toString()).also(change) else it
    })

    fun move(item: JSONObject, slot: Int): JSONObject {
        require(slot in 0..2)
        return replace(items.filterNot { it === item } + JSONObject(item.toString()).put("slot", slot))
    }

    fun reorder(item: JSONObject, offset: Int): JSONObject {
        val group = items.filter { it.getString("date") == item.getString("date") && it.getInt("slot") == item.getInt("slot") }
        val other = group[group.indexOf(item) + offset]
        val rows = items.toMutableList()
        java.util.Collections.swap(rows, rows.indexOf(item), rows.indexOf(other))
        return replace(rows)
    }

    fun remove(item: JSONObject): JSONObject {
        val next = replace(items.filterNot { it === item })
        val date = item.getString("date")
        val goals = next.optJSONObject("goals")
        if (item.has("task") && goals?.optString(date) == item.getString("task")) goals.remove(date)
        return next
    }

    companion object {
        fun note(text: String): JSONObject {
            require(text.trim().length in 1..160)
            return JSONObject().put("id", UUID.randomUUID().toString()).put("text", text.trim()).put("done", false)
        }
        fun empty() = JSONObject("""{"items":[],"noon":"12:00","evening":"18:00","seen":[]}""")
    }
}

internal class RoadmapConflict : IOException()

/** Same owner-scoped table and compare-and-swap RPC as the web board (migration 0059). */
internal object RoadmapStore {
    private fun request(token: String, path: String, body: JSONObject? = null): String {
        val url = URL("${AgentPreferences.DEFAULT_SUPABASE_URL}/rest/v1/$path")
        val conn = url.openConnection() as HttpURLConnection
        try {
            conn.instanceFollowRedirects = false
            conn.connectTimeout = 10_000
            conn.readTimeout = 15_000
            conn.useCaches = false
            conn.setRequestProperty("apikey", AgentPreferences.DEFAULT_SUPABASE_ANON_KEY)
            conn.setRequestProperty("Authorization", "Bearer $token")
            if (body != null) {
                conn.requestMethod = "POST"
                conn.doOutput = true
                conn.setRequestProperty("Content-Type", "application/json")
                conn.outputStream.use { it.write(body.toString().toByteArray()) }
            }
            if (conn.responseCode == 401) throw UnauthorizedApiException()
            if (conn.responseCode !in 200..299) throw IOException("Roadmap HTTP ${conn.responseCode}")
            return conn.inputStream.bufferedReader().use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private fun guest(context: Context) = context.getSharedPreferences("guest_roadmap", Context.MODE_PRIVATE)

    fun load(context: Context): RoadmapBoard {
        if (AgentPreferences.getAccessToken(context) == null) {
            val text = guest(context).getString("board", null)
            return RoadmapBoard(null, 0, text?.let(::JSONObject) ?: RoadmapBoard.empty(), ZoneId.systemDefault(), emptyList())
        }
        return PlanSyncManager.withValidToken(context) { token ->
            val owner = UUID.fromString(AgentPreferences.getUserId(context)).toString()
            val profile = JSONArray(request(token, "profiles?id=eq.$owner&select=timezone")).getJSONObject(0)
            val zone = ZoneId.of(profile.getString("timezone"))
            val row = JSONArray(request(token, "roadmaps?user_id=eq.$owner&select=version,content")).optJSONObject(0)
            val version = row?.getInt("version") ?: 0
            val board = if (version == 0) RoadmapBoard.empty() else checkNotNull(row).getJSONObject("content")
            val fields = "id,title,kind,status,required_focus_minutes"
            val open = JSONArray(request(token,
                "tasks?user_id=eq.$owner&status=in.(todo,in_progress)&select=$fields&order=title,id&limit=500")).objects()
            val ids = open.mapTo(mutableSetOf()) { it.getString("id") }
            val missing = board.getJSONArray("items").objects().mapNotNull {
                if (it.has("task")) UUID.fromString(it.getString("task")).toString() else null
            }.distinct().filterNot(ids::contains)
            val linked = missing.chunked(80).flatMap { group ->
                JSONArray(request(token, "tasks?user_id=eq.$owner&id=in.(${group.joinToString(",")})&select=$fields")).objects()
            }
            val tasks = (open + linked).map {
                RemotePlanTask("", it.getString("id"), it.getString("title"), it.getString("kind"),
                    it.getString("status"), it.optInt("required_focus_minutes"), 0, focusConfirmed = false)
            }
            check(owner == AgentPreferences.getUserId(context))
            // As on the web, drop orphaned links only after all lookup requests succeeded.
            // The save RPC rejects even a single deleted task on a different day.
            val known = tasks.mapTo(hashSetOf()) { it.taskId }
            val rows = board.getJSONArray("items").objects().filter { !it.has("task") || it.getString("task") in known }
            RoadmapBoard(owner, version, board.put("items", JSONArray(rows)), zone, tasks)
        }
    }

    fun save(context: Context, board: RoadmapBoard, content: JSONObject): RoadmapBoard {
        if (board.owner == null) {
            check(AgentPreferences.getAccessToken(context) == null)
            check(guest(context).edit().putString("board", content.toString()).commit())
            return board.copy(content = content)
        }
        val body = JSONObject().put("p_version", board.version).put("p_content", content)
            .put("p_create", JSONObject.NULL).put("p_title", JSONObject.NULL)
        val version = PlanSyncManager.withValidToken(context) { token ->
            check(board.owner == AgentPreferences.getUserId(context))
            request(token, "rpc/save_roadmap", body).trim().toInt()
        }
        if (version == -1) throw RoadmapConflict()
        check(version > board.version && board.owner == AgentPreferences.getUserId(context))
        return board.copy(version = version, content = content)
    }
}
