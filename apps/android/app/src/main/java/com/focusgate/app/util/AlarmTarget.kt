package com.focusgate.app.util

internal data class AlarmTarget(val user: String?, val id: String?, val minutes: Int, val due: Long) {
    val key get() = "${user}:${id ?: due}:$minutes"
    fun canExtend(extra: Int) = extra in 1..(600 - minutes)
    fun offlinePlayback(now: Long, primary: Boolean, acknowledged: Boolean) =
        !acknowledged && now >= due && (primary || now - due >= 30_000L)
}

internal data class AlarmUi(
    val target: AlarmTarget? = null,
    val muted: Boolean = false,
    val playing: Boolean = false,
    val busy: Boolean = false,
    val pending: Boolean = false,
    val breakEnd: Long = 0L,
    val completedTask: String? = null,
    val rested: Boolean = false,
)

internal fun reachedGoal(mode: String, running: Boolean, now: Long, due: Long) =
    running && mode != "open_ended" && due > 0 && now >= due

internal fun breakActivities(seconds: Long, seated: Boolean): List<Int> =
    listOf(45, 30, 20, 10).filter { it <= seconds && (!seated || it <= 20) }
