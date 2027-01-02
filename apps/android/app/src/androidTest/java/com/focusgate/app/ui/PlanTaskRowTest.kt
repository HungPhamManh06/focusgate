package com.focusgate.app.ui

import androidx.compose.foundation.layout.Column
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import com.focusgate.app.policy.*
import com.focusgate.app.ui.theme.FocusGateTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class PlanTaskRowTest {
    @get:Rule val compose = createComposeRule()

    private val task = mutableStateOf(RemotePlanTask("plan-a", "a", "Read", "must_do", "pending", 10, 4))
    private val running = mutableStateOf(false)
    private val busy = mutableStateOf(false)
    private val pinned = mutableStateOf<String?>(null)
    private val events = mutableListOf<String>()

    private fun showRow() {
        compose.setContent {
            FocusGateTheme(preset = "wellness") {
                PlanTaskRow(
                    task = task.value, isVi = false, pinned = pinned.value == task.value.taskId,
                    pinEnabled = true, onPin = { pinned.value = it },
                    busy = busy.value, session = running.value,
                    onFocus = { events.add("focus $it") }, onFinish = { events.add("finish $it") },
                    modifier = Modifier.testTag("row"),
                )
            }
        }
    }

    @Test fun finishRequiresConfirmedCreditAndUsesPlanRowId() {
        showRow()
        val check = compose.onNodeWithContentDescription("Mark done · Read")
        check.assertIsOff().assertIsNotEnabled().assertWidthIsEqualTo(48.dp).assertHeightIsEqualTo(48.dp)
        compose.onNodeWithText("Must-do · 4/10 min").assertIsDisplayed()
        compose.onNodeWithText("Focus").assertDoesNotExist()
        compose.onNodeWithText("Mark done").assertDoesNotExist()

        compose.runOnIdle { task.value = task.value.copy(focusDone = 10, focusConfirmed = false) }
        check.assertIsNotEnabled()
        compose.runOnIdle { task.value = task.value.copy(focusConfirmed = true) }
        check.assertIsEnabled().performClick()
        compose.runOnIdle {
            assertEquals(listOf("finish plan-a"), events)
            task.value = task.value.copy(status = "completed")
        }
        compose.onNodeWithContentDescription("Read").assertIsOn().assertIsNotEnabled()
        compose.onNodeWithContentDescription("Focus · Read").assertDoesNotExist()
        compose.onNodeWithContentDescription("Options · Read").assertDoesNotExist()
    }

    @Test fun runningBlocksPlayAndPausedAllowsAnotherTaskRequest() {
        running.value = true
        showRow()
        val play = compose.onNodeWithContentDescription("Focus · Read")
        play.assertIsNotEnabled()
        // Both swipe directions are disabled for this running session and incomplete task.
        compose.onNodeWithTag("row").performTouchInput { swipeLeft() }
        compose.onNodeWithTag("row").performTouchInput { swipeRight() }
        compose.onNodeWithText("Focus").assertDoesNotExist()
        compose.onNodeWithText("Mark done").assertDoesNotExist()
        compose.runOnIdle {
            assertEquals(emptyList<String>(), events)
            running.value = false
        }
        play.assertIsEnabled().performClick()
        compose.runOnIdle {
            assertEquals(listOf("focus a"), events)
            task.value = task.value.copy(focusDone = 10)
            busy.value = true
        }
        // The goal was reached. Only the completion action is offered once sync is done.
        compose.onNodeWithContentDescription("Focus · Read").assertDoesNotExist()
        compose.onNodeWithContentDescription("Mark done · Read").assertIsNotEnabled()
        compose.onNodeWithContentDescription("Options · Read").assertIsNotEnabled()
    }

    @Test fun overflowPinsAndUnpinsWithoutStartingFocus() {
        showRow()
        val options = compose.onNodeWithContentDescription("Options · Read")
        compose.onNodeWithText("Pin task").assertDoesNotExist()
        options.performClick()
        compose.onNodeWithText("Pin task").performClick()
        compose.onNodeWithText("Pinned · Must-do · 4/10 min").assertIsDisplayed()
        options.performClick()
        compose.onNodeWithText("Unpin").performClick()
        compose.onNodeWithText("Must-do · 4/10 min").assertIsDisplayed()
        compose.runOnIdle { assertEquals(emptyList<String>(), events) }
    }

    @Test fun filtersAndProgressIncludePriorityExactlyOnce() {
        val tasks = List(16) { i ->
            task.value.copy(planTaskId = "plan$i", taskId = "t$i", status = if (i < 3) "completed" else "pending")
        }
        val snapshot = RemotePlanSnapshot(
            plan = RemoteDailyPlan("1", "2026-12-23", "active", 16, 3, false,
                tasks + tasks[4] + task.value.copy(status = "canceled")),
            activeGrantMinutes = 0, unlocked = false, priority = TaskPriority("t4", 1L),
            openTasks = listOf(RemoteOpenTask("waiting", "Later", "bonus", "pending", 10)),
        )
        val today = todayTasks(snapshot, session = false, activeId = null)
        val filter = mutableStateOf(PlanFilter.ALL)
        compose.setContent {
            FocusGateTheme {
                Column {
                    PlanProgress(today, isVi = false)
                    TaskFilters(today, false, filter.value, { filter.value = it })
                }
            }
        }
        compose.onNodeWithText("3/16 done · 13 remaining").assertIsDisplayed()
        compose.onNode(hasProgressBarRangeInfo(ProgressBarRangeInfo(3f / 16f, 0f..1f))).assertExists()
        compose.onNodeWithText("All · 16").assertIsSelected()
        compose.onNode(hasScrollToIndexAction()).performScrollToIndex(PlanFilter.MUST_DO.ordinal)
        compose.onNodeWithText("Must-do · 13").assertExists()
        compose.onNode(hasScrollToIndexAction()).performScrollToIndex(PlanFilter.DONE.ordinal)
        compose.onNodeWithText("Done · 3").performClick().assertIsSelected()
        compose.onNodeWithText("3/16 done · 13 remaining").assertIsDisplayed()
    }

    @Test fun playAndSwipeSendSameTaskAndRespectMinimum() {
        task.value = task.value.copy(requiredFocusMinutes = 45, focusDone = 42, minValidMinutes = 10)
        showRow()
        compose.onNodeWithText("10m").assertIsDisplayed()
        compose.onNodeWithContentDescription("Focus · Read").assertHeightIsAtLeast(48.dp).performClick()
        compose.onNodeWithTag("row").performTouchInput { swipeLeft() }
        compose.waitForIdle()
        compose.runOnIdle { assertEquals(listOf("focus a", "focus a"), events) }
    }
}
