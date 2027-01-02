package com.focusgate.app.ui

import android.graphics.Bitmap
import android.provider.Settings
import androidx.compose.foundation.layout.safeDrawingPadding
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import com.focusgate.app.service.BlockOverlayController
import org.junit.Assert.assertTrue
import org.junit.Assume.assumeTrue
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.testTag
import androidx.compose.material3.Surface
import com.focusgate.app.policy.RemoteDailyPlan
import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.policy.TaskPriority
import androidx.compose.runtime.mutableStateOf
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.ComposeTestRule
import androidx.compose.ui.test.junit4.StateRestorationTester
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.test.platform.app.InstrumentationRegistry
import com.focusgate.app.ui.theme.FocusGateTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

/** Captures are opt-in and stay in the private cache of the emulator's test application. */
internal fun ComposeTestRule.captureGlass(name: String) {
    val capture = InstrumentationRegistry.getArguments().getString("glassCapture")
    if (capture !in listOf("light", "dark")) return
    val inst = InstrumentationRegistry.getInstrumentation()
    waitForIdle()
    Thread.sleep(if (name in listOf("today", "gate", "overlay", "fallback")) 4500 else 2000)
    val bitmap = inst.uiAutomation.takeScreenshot()
    inst.targetContext.cacheDir.resolve("$name-$capture.png").outputStream().use {
        bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)
    }
    bitmap.recycle()
    Thread.sleep(650)
}

class GlassSurfacesTest {
    @get:Rule val compose = createComposeRule()

    @Test fun gateKeepsEmergencyChecksAndBothExits() {
        val allowed = mutableStateOf(false)
        var emergency = 0
        var home = 0
        var focus = 0
        compose.setContent {
            FocusGateTheme(preset = "smarthome") {
                BlockOverlayContent(
                    appLabel = "Video", allowEmergency = allowed.value, strictFrictionMode = true,
                    onBackHome = { home++ }, onOpenFocusGate = { focus++ }, onEmergency = { emergency++ },
                )
            }
        }
        val button = compose.onNodeWithText("Emergency access (10 min)")
        button.assertDoesNotExist()
        compose.captureGlass("gate")
        compose.onNodeWithText("Back to home").performScrollTo().performClick()
        compose.onNodeWithText("Open FocusGate & finish tasks").performScrollTo().performClick()
        compose.runOnIdle { allowed.value = true }
        button.performScrollTo().performClick()
        compose.onNodeWithText("Wait ", substring = true).assertIsNotEnabled()
        compose.onNodeWithText("Cancel").performScrollTo().performClick()
        button.assertExists()
        compose.runOnIdle {
            assertEquals(1, home)
            assertEquals(1, focus)
            assertEquals(0, emergency)
        }
    }

    @Test fun notesAndHubQuerySurviveRecreation() {
        val restore = StateRestorationTester(compose)
        val hub = mutableStateOf(true)
        restore.setContent {
            FocusGateTheme {
                Surface {
                    if (hub.value) FloatingExploreHubSheetContent(isVi = true, coinBalance = 1234, onSelect = {})
                    else ScratchpadSheetContent("", true, {}, {})
                }
            }
        }
        compose.onNodeWithText("Tìm tính năng").performClick()
        val input = compose.onNode(hasSetTextAction())
        input.performTextInput("tram dong luc")
        restore.emulateSavedInstanceStateRestore()
        input.assertTextContains("tram dong luc")
        compose.runOnIdle { hub.value = false }
        input.performTextInput("Đọc bài 12")
        restore.emulateSavedInstanceStateRestore()
        input.assertTextContains("Đọc bài 12")
    }

    @Test fun statisticsUseReportedValues() {
        compose.setContent {
            FocusGateTheme {
                SystemBarsAppearance()
                Surface(Modifier.safeDrawingPadding()) {
                    QuickStatsSheetContent(7, 12, 15, {}, isVi = true)
                }
            }
        }
        compose.onNodeWithText("7/12").assertExists()
        compose.onNodeWithText("58%").assertExists()
        compose.captureGlass("stats")
    }

    @Test fun allPalettesKeepStatisticsReadable() {
        val preset = mutableStateOf("auto")
        compose.setContent {
            FocusGateTheme(preset.value) {
                Surface { QuickStatsSheetContent(7, 12, 15, {}, isVi = false) }
            }
        }
        listOf("crimson", "espresso", "matcha", "nordic", "obsidian", "wellness", "velvet", "smarthome")
            .forEach { theme ->
                compose.runOnIdle { preset.value = theme }
                compose.onNodeWithText("7/12").performScrollTo().assertIsDisplayed()
                compose.onNodeWithText("58%").performScrollTo().assertIsDisplayed()
            }
    }

    @Test fun oneHundredTasksCanScrollToTheLastItem() {
        val tasks = (1..100).map { n ->
            RemotePlanTask("p$n", "task$n", "Bài luyện nghe $n", "must_do", "pending", 25, 0)
        }
        val snapshot = RemotePlanSnapshot(
            plan = RemoteDailyPlan("day", "2027-01-02", "active", 100, 0, false, tasks),
            activeGrantMinutes = 0, unlocked = false, priority = TaskPriority("task1", 1L),
        )
        val today = todayTasks(snapshot, false, null)
        compose.setContent {
            FocusGateTheme {
                Surface {
                    LazyColumn(Modifier.testTag("long-list")) {
                        todayList(today, true, PlanFilter.ALL, {}, true, {}, false, false,
                            false, {}, {}, {}, {})
                    }
                }
            }
        }
        val list = compose.onNodeWithTag("long-list")
        list.performScrollToNode(hasText("Bài luyện nghe 100"))
        compose.onNodeWithText("Bài luyện nghe 100").assertExists()
    }
}

class BlockingSurfacesTest {
    @get:Rule val compose = createEmptyComposeRule()

    @Test fun fallbackShowsGate() {
        val context = InstrumentationRegistry.getInstrumentation().targetContext
        ActivityScenario.launch<LockActivity>(LockActivity.createIntent(context, "Video")).use {
            compose.onNode(hasText("App locked") or hasText("Đang khóa ứng dụng") or
                hasText("Time for rest") or hasText("Đến giờ nghỉ"))
                .performScrollTo().assertIsDisplayed()
            compose.captureGlass("fallback")
        }
    }

    @Test fun overlayAttachesAndDetachesWhenPermissionGranted() {
        val inst = InstrumentationRegistry.getInstrumentation()
        val context = inst.targetContext
        assumeTrue(Settings.canDrawOverlays(context))
        val controller = BlockOverlayController(context)
        val pkg = "test.video"
        try {
            inst.runOnMainSync {
                assertTrue(controller.show(pkg, "Video", onBackHome = {}, onOpenFocusGate = {}, onEmergency = {}))
                assertTrue(controller.isShowingFor(pkg))
            }
            compose.captureGlass("overlay")
        } finally {
            inst.runOnMainSync {
                controller.hide()
                assertTrue(!controller.isShowingFor(pkg))
            }
        }
    }
}
