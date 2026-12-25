package com.focusgate.app.ui.v2.data

import android.content.Context
import org.json.JSONObject
import java.net.URLEncoder

/**
 * Thin domain repository over the bearer-auth agent API endpoints used by
 * the rebuilt v2 screens. All calls are blocking (invoke from
 * `Dispatchers.IO`), authenticated through [AgentMobileApi] and cached in
 * [FgCache] so screens can paint last-known state before refreshing.
 *
 * Identity always comes from the bearer token; no user id is ever sent.
 * Mutations clear the response cache so subsequent reads refetch from the
 * server, which remains authoritative for XP, coins, unlocks and plan state.
 */
object AgentRepository {
    private const val BASE = "/api/agent"

    private fun enc(segment: String): String = URLEncoder.encode(segment, "UTF-8")

    private fun fetchGet(
        context: Context,
        path: String,
        query: Map<String, String?> = emptyMap(),
        cache: Boolean = true,
    ): JSONObject {
        val json = AgentMobileApi.get(context, path, query)
        if (cache) FgCache.write(context, FgCache.key(path, query), json)
        return json
    }

    private fun mutate(
        context: Context,
        block: () -> JSONObject,
    ): JSONObject {
        val result = block()
        FgCache.clear(context)
        return result
    }

    // ---- Cache access for instant first paint ----

    fun cached(context: Context, path: String, query: Map<String, String?> = emptyMap()): JSONObject? =
        FgCache.read(context, FgCache.key(path, query))

    fun cachedPlanner(context: Context): JSONObject? = cached(context, "$BASE/planner")

    fun invalidateAll(context: Context) = FgCache.clear(context)

    // ---- Planner + Tasks ----

    fun planner(context: Context): JSONObject = fetchGet(context, "$BASE/planner")

    fun tasks(
        context: Context,
        search: String? = null,
        view: String? = "open",
        kind: String? = null,
    ): JSONObject = fetchGet(
        context,
        "$BASE/tasks",
        buildMap {
            if (!search.isNullOrBlank()) put("q", search)
            if (!view.isNullOrBlank()) put("view", view)
            if (!kind.isNullOrBlank()) put("kind", kind)
        },
    )

    fun cachedTasks(context: Context, view: String? = "open"): JSONObject? =
        cached(context, "$BASE/tasks", buildMap { if (view != null) put("view", view) })

    fun createTask(context: Context, body: JSONObject): JSONObject =
        mutate(context) { AgentMobileApi.post(context, "$BASE/tasks", body) }

    fun updateTask(context: Context, taskId: String, body: JSONObject): JSONObject =
        mutate(context) { AgentMobileApi.patch(context, "$BASE/tasks/${enc(taskId)}", body) }

    fun deleteTask(context: Context, taskId: String): JSONObject =
        mutate(context) { AgentMobileApi.delete(context, "$BASE/tasks/${enc(taskId)}") }

    fun completeTask(context: Context, taskId: String): JSONObject =
        updateTask(context, taskId, JSONObject().put("action", "complete"))

    fun reopenTask(context: Context, taskId: String): JSONObject =
        updateTask(context, taskId, JSONObject().put("action", "reopen"))

    fun rescheduleTask(context: Context, taskId: String, dueDate: String?): JSONObject =
        updateTask(
            context,
            taskId,
            JSONObject().put("action", "reschedule").put("dueDate", dueDate ?: JSONObject.NULL),
        )

    /** action = "add" | "remove" | "amend" | "schedule". */
    fun planTaskAction(context: Context, body: JSONObject): JSONObject =
        mutate(context) { AgentMobileApi.post(context, "$BASE/plan/tasks", body) }

    fun addTaskToToday(context: Context, taskId: String, kind: String? = null): JSONObject =
        planTaskAction(
            context,
            JSONObject().apply {
                put("action", "add")
                put("taskId", taskId)
                if (!kind.isNullOrBlank()) put("kind", kind)
            },
        )

    fun removeTaskFromToday(context: Context, planTaskId: String): JSONObject =
        planTaskAction(
            context,
            JSONObject().put("action", "remove").put("planTaskId", planTaskId),
        )

    fun applyTemplate(context: Context, body: JSONObject): JSONObject =
        mutate(context) { AgentMobileApi.post(context, "$BASE/planner/apply-template", body) }

    // ---- Goals / Routines / Templates ----

    fun goals(context: Context): JSONObject = fetchGet(context, "$BASE/goals")

    fun createGoal(context: Context, body: JSONObject): JSONObject =
        mutate(context) { AgentMobileApi.post(context, "$BASE/goals", body) }

    fun updateGoal(context: Context, goalId: String, body: JSONObject): JSONObject =
        mutate(context) { AgentMobileApi.patch(context, "$BASE/goals/${enc(goalId)}", body) }

    fun deleteGoal(context: Context, goalId: String): JSONObject =
        mutate(context) { AgentMobileApi.delete(context, "$BASE/goals/${enc(goalId)}") }

    fun routines(context: Context): JSONObject = fetchGet(context, "$BASE/routines")

    fun createRoutine(context: Context, body: JSONObject): JSONObject =
        mutate(context) { AgentMobileApi.post(context, "$BASE/routines", body) }

    fun deleteRoutine(context: Context, routineId: String): JSONObject =
        mutate(context) { AgentMobileApi.delete(context, "$BASE/routines/${enc(routineId)}") }

    fun spawnRoutinesToday(context: Context): JSONObject =
        mutate(context) { AgentMobileApi.post(context, "$BASE/routines/spawn-today", JSONObject()) }

    fun templates(context: Context, locale: String): JSONObject =
        fetchGet(context, "$BASE/templates", mapOf("locale" to locale))

    // ---- Focus + Energy ----

    fun energy(context: Context, days: Int = 7): JSONObject =
        fetchGet(context, "$BASE/energy", mapOf("days" to days.coerceIn(1, 30).toString()))

    fun cachedEnergy(context: Context): JSONObject? =
        cached(context, "$BASE/energy", mapOf("days" to "7"))

    fun submitEnergy(context: Context, level: String, note: String? = null): JSONObject =
        mutate(context) {
            AgentMobileApi.post(
                context,
                "$BASE/energy",
                JSONObject().apply {
                    put("level", level)
                    if (!note.isNullOrBlank()) put("note", note)
                },
            )
        }

    fun focusOverview(context: Context, days: Int = 30): JSONObject =
        fetchGet(context, "$BASE/focus/overview", mapOf("days" to days.coerceIn(1, 90).toString()), cache = false)

    fun focusSession(context: Context, body: JSONObject): JSONObject =
        mutate(context) { AgentMobileApi.post(context, "$BASE/focus-session", body) }

    fun focusGhost(context: Context, locale: String): JSONObject =
        fetchGet(context, "$BASE/focus-ghost", mapOf("locale" to locale))

    // ---- Rank ----

    fun rank(context: Context): JSONObject = fetchGet(context, "$BASE/rank", cache = false)

    fun rankAchievements(context: Context): JSONObject =
        fetchGet(context, "$BASE/rank/achievements")

    fun rankHistory(context: Context, cursor: String? = null, limit: Int = 20): JSONObject =
        fetchGet(
            context,
            "$BASE/rank/history",
            buildMap {
                if (!cursor.isNullOrBlank()) put("cursor", cursor)
                put("limit", limit.coerceIn(1, 50).toString())
            },
        )

    fun equipRank(context: Context, slot: String, unlockId: String?): JSONObject =
        mutate(context) {
            AgentMobileApi.post(
                context,
                "$BASE/rank/equip",
                JSONObject().apply {
                    put("slot", slot)
                    put("unlockId", unlockId ?: JSONObject.NULL)
                },
            )
        }

    fun rankRecap(context: Context): JSONObject = fetchGet(context, "$BASE/rank/recap")

    // ---- Wallet ----

    fun wallet(context: Context, limit: Int = 10): JSONObject =
        fetchGet(context, "$BASE/wallet", mapOf("limit" to limit.coerceIn(1, 50).toString()))

    fun cachedWallet(context: Context, limit: Int = 10): JSONObject? =
        cached(context, "$BASE/wallet", mapOf("limit" to limit.coerceIn(1, 50).toString()))

    fun spendWallet(context: Context, minutes: Int, reason: String? = null, idempotencyKey: String? = null): JSONObject =
        mutate(context) {
            AgentMobileApi.post(
                context,
                "$BASE/wallet/spend",
                JSONObject().apply {
                    put("minutes", minutes.coerceIn(1, 600))
                    if (!reason.isNullOrBlank()) put("reason", reason)
                    if (!idempotencyKey.isNullOrBlank()) put("idempotencyKey", idempotencyKey)
                },
            )
        }

    // ---- Statistics + Health ----

    fun statistics(context: Context, rangeDays: Int = 30): JSONObject =
        fetchGet(context, "$BASE/statistics", mapOf("range" to rangeDays.toString()))

    fun health(context: Context, days: Int = 30): JSONObject =
        fetchGet(context, "$BASE/health", mapOf("days" to days.coerceIn(1, 90).toString()))

    // ---- Devices / Rules / Apps ----

    fun devices(context: Context): JSONObject = fetchGet(context, "$BASE/devices")

    fun renameDevice(context: Context, deviceId: String, name: String): JSONObject =
        mutate(context) {
            AgentMobileApi.patch(context, "$BASE/devices/${enc(deviceId)}", JSONObject().put("name", name))
        }

    fun revokeDevice(context: Context, deviceId: String): JSONObject =
        mutate(context) { AgentMobileApi.delete(context, "$BASE/devices/${enc(deviceId)}") }

    fun rules(context: Context): JSONObject = fetchGet(context, "$BASE/rules")

    fun updateRule(context: Context, ruleId: String, body: JSONObject): JSONObject =
        mutate(context) { AgentMobileApi.patch(context, "$BASE/rules/${enc(ruleId)}", body) }

    fun deleteRule(context: Context, ruleId: String): JSONObject =
        mutate(context) { AgentMobileApi.delete(context, "$BASE/rules/${enc(ruleId)}") }

    fun apps(context: Context): JSONObject = fetchGet(context, "$BASE/apps")

    // ---- Settings ----

    fun settings(context: Context): JSONObject = fetchGet(context, "$BASE/settings")

    fun cachedSettings(context: Context): JSONObject? = cached(context, "$BASE/settings")

    fun updateSettings(context: Context, body: JSONObject): JSONObject =
        mutate(context) { AgentMobileApi.patch(context, "$BASE/settings", body) }
}
