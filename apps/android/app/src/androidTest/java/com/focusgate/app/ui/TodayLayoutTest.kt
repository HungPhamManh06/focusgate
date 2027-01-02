package com.focusgate.app.ui

import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.material3.Surface
import androidx.compose.material3.MaterialTheme
import androidx.compose.foundation.layout.*
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.dp
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.focusgate.app.policy.*
import com.focusgate.app.ui.theme.FocusGateTheme
import org.junit.Rule
import org.junit.Test

class TodayLayoutTest {
    @get:Rule val compose = createComposeRule()

    @Test fun priorityAndCompletedRowsAreReachable() {
        val args = InstrumentationRegistry.getArguments()
        val themes = listOf("smarthome", "crimson", "obsidian", "matcha", "nordic", "espresso", "velvet", "wellness", "auto")
        val variant = mutableStateOf(0)
        val tasks = List(16) { i ->
            val title = when (i) {
                3 -> "Học từ vựng tiếng Anh"
                4 -> "Đọc sách hoặc nghe podcast 30 phút"
                5 -> "Thiền 10 phút"
                else -> "Nhiệm vụ ${i + 1}"
            }
            RemotePlanTask("plan$i", "task$i", title, "must_do",
                if (i < 3) "completed" else "pending", if (i == 3) 45 else 0, if (i == 3) 42 else 0)
        }
        val today = todayTasks(RemotePlanSnapshot(
            plan = RemoteDailyPlan("1", "2026-12-23", "active", 16, 3, false, tasks),
            activeGrantMinutes = 0, unlocked = false, priority = TaskPriority("task3", 1L)
        ), false, null)
        val expanded = mutableStateOf(false)
        compose.setContent {
            val index = variant.value
            val vi = index % 2 == 0
            FocusGateTheme(preset = themes[index]) {
                Surface(color = MaterialTheme.colorScheme.background.copy(alpha = 1f),
                    contentColor = MaterialTheme.colorScheme.onBackground) {
                    BoxWithConstraints(Modifier.fillMaxSize().safeDrawingPadding()) {
                        val width = listOf(360, 412, 320)[index % 3]
                        val scale = listOf(1f, 1.3f, 2f)[(index % 3 + index / 3) % 3]
                        CompositionLocalProvider(LocalDensity provides Density(constraints.maxWidth.toFloat() / width, scale)) {
                            LazyColumn(Modifier.testTag("list")) {
                                item {
                                    TodayMission(today, vi, false, false, false, false, null, 0, false,
                                        {}, {}, true, {}, { _, _ -> }, {}, {}, {}, {}, {}, {})
                                }
                                todayList(today, vi, PlanFilter.ALL, {}, true, {}, false, false,
                                    expanded.value, { expanded.value = !expanded.value }, {}, {}, {})
                            }
                        }
                    }
                }
            }
        }
        for (i in themes.indices) {
            compose.runOnIdle { variant.value = i }
            val vi = i % 2 == 0
            compose.onNodeWithText(if (vi) "3/16 đã xong · Còn 13 việc" else "3/16 done · 13 remaining").assertIsDisplayed()
            compose.onNodeWithText(tasks[3].title).assertIsDisplayed()
            if (args.getString("capture") == "true") {
                compose.waitForIdle()
                val inst = InstrumentationRegistry.getInstrumentation()
                val bitmap = inst.uiAutomation.takeScreenshot()
                inst.targetContext.cacheDir.resolve("today-${themes[i]}.png").outputStream().use {
                    bitmap.compress(android.graphics.Bitmap.CompressFormat.PNG, 100, it)
                }
                bitmap.recycle()
            }
        }
        compose.runOnIdle { variant.value = 0 }
        val list = compose.onNodeWithTag("list")
        list.performScrollToNode(hasText(tasks[4].title))
        compose.onNodeWithText(tasks[4].title).assertIsDisplayed()
        compose.onNodeWithText("Tập trung").assertDoesNotExist()
        val toggle = "Đã xong · 3 · Hiện"
        list.performScrollToNode(hasText(toggle))
        compose.onNodeWithText(toggle).performClick()
        list.performScrollToNode(hasText(tasks[2].title))
        compose.onNodeWithText(tasks[2].title).assertIsDisplayed()
    }

    @Test fun singleTapUsesConfirmedMinutesAndChangeDurationIsSeparate() {
        val first = RemotePlanTask("row", "id", "Luyện nghe IELTS", "must_do", "pending", 45, 42, 10)
        val snapshot = RemotePlanSnapshot(
            plan = RemoteDailyPlan("day", "2027-01-02", "active", 1, 0, false, listOf(first)),
            activeGrantMinutes = 0, unlocked = false
        )
        val today = todayTasks(snapshot, false, null)
        val requests = mutableListOf<Pair<String, Int?>>()
        val starting = mutableStateOf(false)
        compose.setContent {
            FocusGateTheme {
                TodayMission(today, true, false, false, false, false, null, 0, starting.value,
                    {}, {}, true, {}, { task, minutes ->
                        requests += task.taskId to minutes
                        starting.value = minutes != null
                    }, {}, {}, {}, {}, {}, {})
            }
        }
        compose.onNodeWithText("Đổi thời lượng").performClick()
        compose.onNodeWithText("Tập trung 10 phút").assertHeightIsAtLeast(48.dp).performClick()
        compose.onNodeWithText("Đang xử lý…").assertIsNotEnabled()
        compose.runOnIdle {
            org.junit.Assert.assertEquals(listOf("id" to null, "id" to 10), requests)
        }
    }

    @Test fun previewRequiresConfirmationAndCanBeCancelled() {
        var saved = "auto"
        compose.setContent { FocusGateTheme { ThemePickerSheetContent("auto", true, { saved = it }) } }
        compose.onNodeWithText("Giấy Ấm & Đỏ Thẫm").performClick()
        compose.onNodeWithText("Hủy").performClick()
        compose.runOnIdle { org.junit.Assert.assertEquals("auto", saved) }
        compose.onNodeWithText("Giấy Ấm & Đỏ Thẫm").performClick()
        compose.onNodeWithText("Áp dụng").performClick()
        compose.runOnIdle { org.junit.Assert.assertEquals("crimson", saved) }
    }

    @Test fun durationEditorRejectsShortSessions() {
        val task = RemotePlanTask("row", "id", "Luyện nghe IELTS", "must_do", "pending", 45, 42, 10)
        var requested = 0
        compose.setContent { FocusGateTheme { TaskDurationSheet(task, true, false, {}, { requested = it }) } }
        compose.onNode(hasSetTextAction()).performTextReplacement("3")
        compose.onNodeWithText("Bắt đầu tập trung").assertIsNotEnabled()
        compose.onNode(hasSetTextAction()).performTextReplacement("15")
        compose.onNodeWithText("Bắt đầu tập trung").assertIsEnabled().performClick()
        compose.runOnIdle { org.junit.Assert.assertEquals(15, requested) }
    }
}
