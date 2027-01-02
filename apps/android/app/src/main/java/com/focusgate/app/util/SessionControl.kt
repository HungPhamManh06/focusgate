package com.focusgate.app.util

internal data class SessionSnapshot(val id: String?, val task: String?, val running: Boolean)

/** A lost completion response is never permission to start or retry a write. */
internal fun controlFocus(
    expectedId: String,
    wasPaused: Boolean,
    nextTask: String?,
    read: () -> SessionSnapshot,
    update: (String) -> Unit,
    start: (String) -> Unit,
): Boolean {
    if (expectedId.isBlank() || nextTask != null && (!wasPaused || nextTask.isBlank())) return false
    val before = read()
    if (before.id != expectedId || before.running == wasPaused || nextTask != null && nextTask == before.task) {
        return false
    }
    var starting = false
    try {
        if (nextTask == null) {
            update(if (wasPaused) "resume" else "pause")
        } else {
            update("complete")
            starting = true
            start(nextTask)
        }
        return true
    } catch (_: Exception) {
        val actual = read()
        return if (nextTask == null) {
            actual.id == expectedId && actual.running == wasPaused
        } else {
            starting && actual.running && !actual.id.isNullOrBlank() &&
                actual.id != expectedId && actual.task == nextTask
        }
    }
}

internal fun focusElapsedMs(now: Long, started: Long, end: Long, duration: Long, frozen: Long?): Long {
    val origin = if (started > 0L) started else end - duration
    val elapsed = (frozen ?: if (origin > 0L) now - origin else 0L).coerceAtLeast(0L)
    return if (end > 0L && duration > 0L) elapsed.coerceAtMost(duration) else elapsed
}

/** Count down a timed session, but keep the stopwatch for open-ended focus. */
internal fun focusDisplaySeconds(
    now: Long, started: Long, end: Long, duration: Long, frozen: Long?, openEnded: Boolean,
): Long {
    if (openEnded) return focusElapsedMs(now, started, end, duration, frozen) / 1000L
    val left = when {
        frozen != null -> duration - frozen
        end > 0 -> end - now
        else -> duration - focusElapsedMs(now, started, end, duration, null)
    }
    return (left.coerceIn(0L, duration.coerceAtLeast(0L)) + 999L) / 1000L
}
