package com.focusgate.app.ui

import android.graphics.Bitmap
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.test.platform.app.InstrumentationRegistry
import com.focusgate.app.policy.*
import com.focusgate.app.ui.theme.FocusGateTheme
import com.focusgate.app.ui.v2.focus.FocusScreen
import com.focusgate.app.ui.v2.nav.rememberAppNavigator
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.FocusAlarm
import com.focusgate.app.util.Notifications
import com.focusgate.app.util.AlarmTarget
import com.focusgate.app.util.AlarmUi
import com.focusgate.app.util.focusRelayMinutes
import org.junit.Assert.assertEquals
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test

/** Render the real screens with an isolated plan. No account, network or reward actions. */
class GlassJourneyTest {
    @get:Rule val compose = createComposeRule()
    private val inst = InstrumentationRegistry.getInstrumentation()
    private val context = inst.targetContext
    private val capture = InstrumentationRegistry.getArguments().getString("glassCapture")

    private fun shot(name: String) {
        if (capture !in listOf("light", "dark")) return
        compose.waitForIdle()
        Thread.sleep(if (name == "today") 4500 else 1800)
        val bitmap = inst.uiAutomation.takeScreenshot()
        context.cacheDir.resolve("$name-$capture.png").outputStream().use {
            bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)
        }
        bitmap.recycle()
        Thread.sleep(650)
    }

    @Test fun navigateToTaskAndShowSessionChoices() {
        val tasks = listOf(
            RemotePlanTask("p1", "listen", "Luyện nghe IELTS", "must_do", "pending", 45, 20),
            RemotePlanTask("p2", "read", "Đọc 20 trang sách", "must_do", "pending", 30, 15),
            RemotePlanTask("p3", "review", "Ôn lại từ vựng của bài học hôm qua", "should_do", "pending", 45, 42, 10),
            RemotePlanTask("p4", "walk", "Đi bộ", "should_do", "completed", 0, 0),
            RemotePlanTask("p5", "plan", "Lập kế hoạch", "must_do", "completed", 0, 0),
        )
        val snapshot = RemotePlanSnapshot(
            plan = RemoteDailyPlan("day", "2027-01-02", "active", 5, 2, false, tasks),
            activeGrantMinutes = 0, unlocked = false, priority = TaskPriority("listen", 1L)
        )
        val today = todayTasks(snapshot, false, null)
        val tab = mutableStateOf(HomeBottomTab.TODAY)
        val alarm = mutableStateOf<AlarmUi?>(null)
        var selection: Pair<String, Int?>? = null
        val preview = capture != null && context.packageName == "com.focusgate.app.preview"
        assumeTrue(!AgentPreferences.isActiveFocusRunning(context) &&
            AgentPreferences.getActiveFocusSessionId(context) == null &&
            AgentPreferences.getAccessToken(context) == null)
        val oldMode = AgentPreferences.getActiveFocusMode(context)
        val oldTitle = AgentPreferences.getActiveFocusTitle(context)
        val oldStart = AgentPreferences.getActiveFocusStartedAt(context)
        val oldEnd = AgentPreferences.getActiveFocusEndsAt(context)
        val oldPlan = AgentPreferences.getActiveFocusPlannedMinutes(context)
        fun start(id: String, minutes: Int?) {
            selection = id to minutes
            if (preview && minutes != null) {
                val now = System.currentTimeMillis()
                AgentPreferences.setActiveFocusMode(context, "pomodoro_25_5")
                AgentPreferences.setActiveFocusTitle(context, tasks.first { it.taskId == id }.title)
                AgentPreferences.setActiveFocusPlannedMinutes(context, minutes)
                AgentPreferences.setActiveFocusStartedAt(context, now)
                AgentPreferences.setActiveFocusEndsAt(context, now + minutes * 60_000L)
                AgentPreferences.setActiveFocusRunning(context, true)
            }
            tab.value = HomeBottomTab.FOCUS
        }
        try {
            compose.setContent {
                FocusGateTheme {
                    SystemBarsAppearance()
                    Surface(Modifier.fillMaxSize().pearlBackdrop(), color = Color.Transparent,
                        contentColor = MaterialTheme.colorScheme.onBackground) {
                        Column(Modifier.fillMaxSize().navigationBarsPadding()) {
                            GlassTopBar(true, if (tab.value == HomeBottomTab.TODAY) ProtectionLevel.PROTECTED else null,
                                {}, {}, {}, {}, {})

                            Box(Modifier.weight(1f)) {
                                when (tab.value) {
                                    HomeBottomTab.TODAY -> LazyColumn {
                                        item {
                                            TodayMission(today, true, false, false, false, false, null, 0, false,
                                                {}, {}, true, {}, { task, minutes -> start(task.taskId, minutes) },
                                                {}, { tab.value = HomeBottomTab.PLAN }, {}, {}, {}, {})
                                        }
                                        todayList(today, true, PlanFilter.ALL, {}, true, {}, false, false,
                                            false, {}, {}, {}, { tab.value = HomeBottomTab.PLAN })
                                    }
                                    HomeBottomTab.PLAN -> LazyColumn {
                                        planWorkspaceContent(PlanFilter.ALL, {}, {}, true, false, true,
                                            snapshot, false, true, false, null, {}, {}, {},
                                            { id -> start(id, focusRelayMinutes(tasks.first { it.taskId == id })) },
                                            {}, {}, {}, {})
                                    }
                                    else -> FocusScreen(nav = rememberAppNavigator(), isVi = true,
                                        plannedTasks = today.focusChoices, initialTaskId = selection?.first)
                                }
                            }
                            GlassNavigation(tab.value, true, 3, 0, preview && selection != null, 0,
                                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp)) { tab.value = it }
                        }
                    }
                    val current = if (preview) FocusAlarm.state.collectAsState().value else alarm.value
                    current?.takeIf { it.target != null }?.let {
                        GateBotPanel(true, it, today, false, { alarm.value = null }, {}, {}, {})
                    }
                }
            }
            compose.onNodeWithText("Tập trung 25 phút").assertIsDisplayed()
            compose.onNodeWithText("Đổi thời lượng").assertIsDisplayed()
            shot("today")
            compose.onNode(hasText("Việc") or hasContentDescription("Việc")).performClick()
            compose.onNodeWithText("Nhiệm vụ").assertIsDisplayed()
            shot("tasks")
            compose.onNodeWithContentDescription("Tập trung · Luyện nghe IELTS").performScrollTo().performClick()
            compose.runOnIdle { assertEquals("listen" to 25, selection) }
            compose.onAllNodesWithText("Luyện nghe IELTS").onFirst().assertIsDisplayed()
            if (preview) compose.mainClock.advanceTimeBy(2000L)
            shot("focus")
            if (preview) {
                // Fast forward only the review package's local clock. Exercise the actual alarm and silence action.
                val end = System.currentTimeMillis()
                AgentPreferences.setActiveFocusStartedAt(context, end - 25 * 60_000L)
                AgentPreferences.setActiveFocusEndsAt(context, end)
                check(FocusAlarm.checkDue(context))
                compose.waitUntil(5000) { compose.onAllNodesWithText("Tắt chuông").fetchSemanticsNodes().isNotEmpty() }
                shot("alarm")
                compose.onNodeWithText("Tắt chuông").performClick()
                compose.onNodeWithText("Nghỉ 5 phút").assertIsDisplayed()
                check(!FocusAlarm.state.value.playing)
            } else {
                val target = AlarmTarget(null, "example", 25, System.currentTimeMillis())
                compose.runOnIdle { alarm.value = AlarmUi(target = target, playing = true) }
                compose.onNodeWithText("Tắt chuông").assertIsDisplayed()
                compose.runOnIdle { alarm.value = AlarmUi(target = target, muted = true) }
                compose.onNodeWithText("Lưu phiên và nghỉ 5 phút").assertIsDisplayed()
            }
            compose.onNodeWithText("+10").assertIsDisplayed()
            compose.onNodeWithText("Phiên mới").assertExists()
            shot("gatebot")
        } finally {
            if (preview && selection != null) {
                FocusAlarm.clearSession(context)
                Notifications.cancelLiveFocusNotification(context)
                AgentPreferences.setActiveFocusMode(context, oldMode)
                AgentPreferences.setActiveFocusRunning(context, false)
                AgentPreferences.setActiveFocusTitle(context, oldTitle)
                AgentPreferences.setActiveFocusStartedAt(context, oldStart)
                AgentPreferences.setActiveFocusEndsAt(context, oldEnd)
                AgentPreferences.setActiveFocusPlannedMinutes(context, oldPlan)
            }
        }
    }
}
