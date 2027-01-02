package com.focusgate.app.ui

import android.content.ComponentName
import android.content.Intent
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import com.focusgate.app.util.AgentPreferences
import org.junit.Rule
import org.junit.Test

class DashboardLaunchTest {
    @get:Rule val compose = createEmptyComposeRule()

    @Test fun nativeTabsAndMoreReturnToTheSelectedTab() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val onboarded = AgentPreferences.isOnboardingComplete(context)
        val vi = AgentPreferences.getLanguage(context) == "vi"
        fun tab(en: String, vn: String): SemanticsNodeInteraction {
            val label = if (vi) vn else en
            return compose.onNode((hasText(label) or hasContentDescription(label)) and isSelectable())
        }
        AgentPreferences.setOnboardingComplete(context, true)
        try {
            ActivityScenario.launch<MainActivity>(Intent.makeMainActivity(ComponentName(context, MainActivity::class.java))).use {
                tab("Today", "Hôm nay").assertIsSelected()
                tab("Tasks", "Việc").performClick().assertIsSelected()
                tab("Focus", "Tập trung").performClick().assertIsSelected()
                compose.onNodeWithText("Studio").performClick()
                compose.onNodeWithText("Focus Studio").assertIsDisplayed()
                compose.onNodeWithText(if (vi) "Đóng" else "Close").performClick()
                compose.onNodeWithText("Roadmap").assertIsDisplayed()
                tab("Guard", "Bảo vệ").performClick().assertIsSelected()
                compose.captureGlass("guard")
                tab("More", "Thêm").performClick()
                val search = if (vi) "Tìm tính năng" else "Search features"
                compose.onNodeWithText(search).assertIsDisplayed()
                compose.onNodeWithContentDescription(if (vi) "Đóng bảng Thêm" else "Close menu").assertIsDisplayed()
                compose.captureGlass("more")
                instrumentation.sendKeyDownUpSync(android.view.KeyEvent.KEYCODE_BACK)
                compose.waitUntil(5000) { compose.onAllNodesWithText(search).fetchSemanticsNodes().isEmpty() }
                tab("Guard", "Bảo vệ").assertIsSelected()
                tab("Today", "Hôm nay").performClick().assertIsSelected()
            }
        } finally {
            AgentPreferences.setOnboardingComplete(context, onboarded)
        }
    }

    @Test fun webDashboardRequiresExplicitSelectionOnEveryLauncherOpen() {
        val instrumentation = InstrumentationRegistry.getInstrumentation()
        val context = instrumentation.targetContext
        val onboarded = AgentPreferences.isOnboardingComplete(context)
        val vi = AgentPreferences.getLanguage(context) == "vi"
        val menu = if (vi) "Tùy chọn khác" else "More options"
        val web = if (vi) "Giao diện web di động" else "Mobile dashboard"
        val launcher = Intent.makeMainActivity(ComponentName(context, MainActivity::class.java))
            .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_RESET_TASK_IF_NEEDED)

        fun openWeb() {
            compose.onNodeWithContentDescription(menu).assertIsDisplayed().performClick()
            compose.onNodeWithText(web).performClick()
            compose.onNodeWithText("Android").assertIsDisplayed()
        }

        AgentPreferences.setOnboardingComplete(context, true)
        try {
            ActivityScenario.launch<MainActivity>(launcher).use { scenario ->
                openWeb()
                compose.onNodeWithText("Android").performClick()
                openWeb()
                scenario.onActivity { it.startActivity(Intent(launcher)) }
                instrumentation.waitForIdleSync()
                compose.onNodeWithContentDescription(menu).assertIsDisplayed()
                compose.onNodeWithText("Android").assertDoesNotExist()
            }
        } finally {
            AgentPreferences.setOnboardingComplete(context, onboarded)
        }
    }
}
