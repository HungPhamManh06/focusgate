package com.focusgate.app.ui.v2

import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.util.RestartContinuationTask
import com.focusgate.app.ui.v2.design.FgScreenContent
import com.focusgate.app.ui.v2.FgSheet
import com.focusgate.app.ui.v2.data.AgentMobileApi
import com.focusgate.app.util.PlanSyncManager
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.rememberCoroutineScope
import org.json.JSONObject
import androidx.compose.material.icons.Icons
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.ui.text.style.TextAlign
import com.focusgate.app.ui.v2.design.FgPill
import com.focusgate.app.ui.v2.design.FgEmptyState
import androidx.compose.ui.Alignment
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip

enum class FgSheet {
    AI,
    SCRATCHPAD,
    MOOD,
    SOUNDSCAPE,
    REWARD_SHOP,
    DICE,
    THEME,
}

data class PendingFocusStart(
    val minutes: Int,
    val taskId: String?,
    val title: String?,
    val nonce: Long = System.nanoTime(),
)

/**
 * Shared UI-host state: which global sheet is open, cross-screen hand-offs
 * (start a focus block, create a task from Brain Dump) and a data version
 * counter screens observe to refresh after a global mutation (coins, AI task
 * changes, reward redemption...).
 */
class FgHostState {
    var sheet by mutableStateOf<FgSheet?>(null)
    var dataVersion by mutableIntStateOf(0)
        private set
    var pendingFocusStart by mutableStateOf<PendingFocusStart?>(null)
    var pendingNewTask by mutableStateOf(false)
    var pendingTaskTitle by mutableStateOf<String?>(null)
    var moodTasks by mutableStateOf<List<RestartContinuationTask>>(emptyList())

    fun bumpData() {
        dataVersion += 1
    }

    fun requestFocus(minutes: Int, taskId: String? = null, title: String? = null) {
        pendingFocusStart = PendingFocusStart(minutes = minutes, taskId = taskId, title = title)
    }

    fun consumeFocusStart(): PendingFocusStart? {
        val pending = pendingFocusStart
        pendingFocusStart = null
        return pending
    }

    fun requestNewTask(prefillTitle: String? = null) {
        pendingTaskTitle = prefillTitle
        pendingNewTask = true
    }

    fun consumeNewTask(): Pair<Boolean, String?> {
        val shouldOpen = pendingNewTask
        val title = pendingTaskTitle
        pendingNewTask = false
        pendingTaskTitle = null
        return shouldOpen to title
    }

    fun updatePlanTasks(snapshot: RemotePlanSnapshot?) {
        val tasks = snapshot?.plan?.tasks.orEmpty().map { task ->
            RestartContinuationTask(
                id = task.taskId,
                title = task.title,
                status = task.status,
                inTodayPlan = true,
            )
        }
        moodTasks = tasks
    }
}

val LocalFgHost = compositionLocalOf { FgHostState() }
