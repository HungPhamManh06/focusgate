package com.focusgate.app.util

import com.focusgate.app.policy.RemotePlanTask

class FocusUnconfirmedException(cause: Throwable? = null) :
    IllegalStateException("Focus session not confirmed", cause)

fun focusRelayMinutes(task: RemotePlanTask): Int? {
    if (!task.focusConfirmed || task.status == "completed" || task.status == "cancelled" || task.taskId.isBlank()) return null
    val remaining = task.requiredFocusMinutes - task.focusDone
    if (remaining <= 0 || task.focusDone < 0 || task.minValidMinutes > 180) return null
    return maxOf(1, (task.minValidMinutes + 1) / 2, remaining).coerceAtMost(180)
}

internal fun focusActionConfirmed(action: String, requestedId: String?, activeId: String?, status: String?): Boolean =
    when (action) {
        "start" -> !activeId.isNullOrBlank() && status == "running"
        "complete", "cancel" -> activeId == null && !requestedId.isNullOrBlank()
        "pause" -> activeId == requestedId && status == "paused"
        "resume" -> activeId == requestedId && status == "running"
        else -> false
    }
