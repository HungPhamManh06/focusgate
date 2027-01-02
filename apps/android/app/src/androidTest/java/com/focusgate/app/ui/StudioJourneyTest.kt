package com.focusgate.app.ui

import android.content.Context
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.ui.theme.FocusGateTheme
import com.focusgate.app.ui.v2.FgHostState
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.focus.FocusScreen
import com.focusgate.app.ui.v2.nav.rememberAppNavigator
import com.focusgate.app.util.AgentPreferences
import org.junit.Assert.*
import org.junit.Assume.assumeTrue
import org.junit.Rule
import org.junit.Test
import java.time.LocalDate
import java.time.ZoneId
import java.util.UUID

@OptIn(androidx.compose.material3.ExperimentalMaterial3Api::class)
class StudioJourneyTest {
    @get:Rule val compose = createComposeRule()
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val today = LocalDate.now()
    private val id = UUID.randomUUID().toString()

    @Test fun taskOnlyOncePerDayAndPreserveOtherFields() {
        val initial = RoadmapBoard(null, 0, RoadmapBoard.empty().put("custom", "keep"), ZoneId.systemDefault(), emptyList())
        var board = initial.copy(content = initial.add(today, 0, task = id))
        board = board.copy(content = board.add(today, 1, draft = "write"))
        board = board.copy(content = board.add(today, 1, task = id))
        board = board.copy(content = board.add(today.plusDays(1), 0, task = id))
        assertEquals(2, board.forDate(today).size)
        assertEquals(1, board.forDate(today).last().getInt("slot"))
        board = board.copy(content = board.reorder(board.forDate(today).last(), -1))
        assertEquals(id, board.forDate(today).first().getString("task"))
        board = board.copy(content = board.remove(board.forDate(today).first()))
        assertTrue(board.forDate(today).single().has("draft"))
        assertEquals(id, board.forDate(today.plusDays(1)).single().getString("task"))
        assertEquals("keep", board.content.getString("custom"))
        assertEquals(0, initial.items.size)
    }

    @Test fun passExpiresWithoutRemovingExistingEntitlements() {
        assumeTrue(AgentPreferences.getAccessToken(context) == null)
        val old = AgentPreferences.earnedPassUntil(context)
        val before = AgentPreferences.isPlanUnlocked(context)
        assumeTrue(old == 0L)
        try {
            AgentPreferences.setPlanUnlocked(context, false)
            AgentPreferences.setEarnedPassUntil(context, System.currentTimeMillis() + 60000)
            assertTrue(AgentPreferences.isPlanUnlocked(context))
            AgentPreferences.setEarnedPassUntil(context, System.currentTimeMillis() - 1)
            assertFalse(AgentPreferences.isPlanUnlocked(context))
            AgentPreferences.setPlanUnlocked(context, true)
            assertTrue(AgentPreferences.isPlanUnlocked(context))
        } finally {
            AgentPreferences.setPlanUnlocked(context, before)
            AgentPreferences.setEarnedPassUntil(context, old)
        }
    }

    @Test fun customPassAndOverdraft() {
        var spent = 0
        compose.setContent {
            FocusGateTheme(preset = "smarthome") {
                UtilitySheet(onDismissRequest = {},
                    sheetState = androidx.compose.material3.rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
                    LeisurePicker(true, 32, false, false, {}, { spent = it })
                }
            }
        }
        val field = compose.onNode(hasSetTextAction())
        field.performTextReplacement("33")
        compose.onNodeWithText("Chọn thời lượng").assertIsNotEnabled()
        field.performTextReplacement("17")
        compose.onNodeWithText("Sau khi dùng còn 15 phút").assertExists()
        val action = compose.onNodeWithText("Mở khóa 17 phút")
        action.performScrollTo()
        compose.captureGlass("leisure")
        action.performClick()
        compose.runOnIdle { assertEquals(17, spent) }
    }

    @Test fun roadmapToStudioWithNoAutoStart() {
        assumeTrue(AgentPreferences.getAccessToken(context) == null && !AgentPreferences.isActiveFocusRunning(context))
        val prefs = context.getSharedPreferences("guest_roadmap", Context.MODE_PRIVATE)
        val old = prefs.getString("board", null)
        val task = RemotePlanTask("p", id, "Luyện nghe IELTS", "must", "todo", 30, 0)
        var board = RoadmapBoard(null, 0, RoadmapBoard.empty(), ZoneId.systemDefault(), listOf(task))
        board = board.copy(content = board.add(today, 0, task = id))
        board = board.copy(content = board.add(today, 1, draft = "Phác thảo kế hoạch tuần"))
        prefs.edit().putString("board", board.content.toString()).commit()
        try {
            compose.setContent {
                FocusGateTheme(preset = "smarthome") {
                    CompositionLocalProvider(LocalFgHost provides remember { FgHostState() }) {
                        FocusScreen(nav = rememberAppNavigator(), isVi = true, plannedTasks = listOf(task),
                            onOpenMoodRestart = {}, onOpenSoundscape = {})
                    }
                }
            }
            compose.onNodeWithText("Roadmap").performClick()
            compose.waitUntil(8000) { compose.onAllNodesWithText("Studio ›").fetchSemanticsNodes().isNotEmpty() }
            compose.onAllNodesWithText("+ Thêm").onFirst().performClick()
            compose.onNode(hasSetTextAction()).performTextInput("Đọc 10 trang sách")
            compose.onNodeWithText("Thêm nháp").performScrollTo().performClick()
            compose.waitUntil(8000) {
                compose.onAllNodesWithText("Thêm nháp").fetchSemanticsNodes().isEmpty()
            }
            compose.onNodeWithText("Đọc 10 trang sách").assertExists()
            compose.captureGlass("roadmap")
            compose.onNodeWithText("Studio ›").performClick()
            compose.onNodeWithText("Focus Studio").assertExists()
            compose.onNodeWithText("Luyện nghe IELTS  ▾").assertExists()
            assertFalse(AgentPreferences.isActiveFocusRunning(context))
            compose.onNodeWithText("Đổi nền").assertIsDisplayed()
            compose.captureGlass("studio")
            compose.onNodeWithText("Tùy chỉnh").performScrollTo().performClick()
            compose.onNode(hasSetTextAction()).performTextReplacement("19")
            compose.onNodeWithText("19:00").assertExists()
            compose.onNodeWithText("Bắt đầu tập trung").performScrollTo().performClick()
            compose.waitUntil(5000) { AgentPreferences.isActiveFocusRunning(context) }
            assertEquals(19, AgentPreferences.getActiveFocusPlannedMinutes(context))
            compose.onNodeWithText("Đóng").performClick()
            assertTrue(AgentPreferences.isActiveFocusRunning(context))
            compose.onNodeWithText("Studio").performClick()
            compose.onNodeWithText("Âm thanh").assertIsDisplayed()
            compose.captureGlass("studio-active")
            compose.onNodeWithText("Kết thúc").performScrollTo().performClick()
            compose.waitUntil(5000) { !AgentPreferences.isActiveFocusRunning(context) }
        } finally {
            prefs.edit().putString("board", old).commit()
            if (AgentPreferences.isActiveFocusRunning(context)) {
                AgentPreferences.setActiveFocusRunning(context, false)
                AgentPreferences.setActiveFocusEndsAt(context, 0)
                com.focusgate.app.util.Notifications.cancelLiveFocusNotification(context)
            }
        }
    }
}
