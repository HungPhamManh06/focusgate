package com.focusgate.app.util

import com.focusgate.app.policy.RemotePlanTask

class FocusUnconfirmedException(cause: Throwable? = null) :
    IllegalStateException("Focus session not confirmed", cause)

fun focusRelayMinutes(task: RemotePlanTask): Int? {
    if (task.status in listOf("completed", "cancelled", "canceled") || task.taskId.isBlank() ||
        task.planTaskId.isBlank() || task.minValidMinutes !in 1..180 || task.requiredFocusMinutes < 0
    ) return null
    if (task.requiredFocusMinutes == 0) return maxOf(25, task.minValidMinutes)
    if (!task.focusConfirmed || task.focusDone < 0) return null
    val remaining = task.requiredFocusMinutes - task.focusDone
    if (remaining <= 0) return null
    return minOf(25, remaining).coerceAtLeast(task.minValidMinutes)
}

internal fun focusActionConfirmed(action: String, requestedId: String?, activeId: String?, status: String?): Boolean =
    when (action) {
        "start" -> !activeId.isNullOrBlank() && status == "running"
        "complete", "cancel" -> activeId == null && !requestedId.isNullOrBlank()
        "pause" -> activeId == requestedId && status == "paused"
        "resume" -> activeId == requestedId && status == "running"
        else -> false
    }
