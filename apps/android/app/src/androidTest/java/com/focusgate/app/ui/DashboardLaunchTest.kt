package com.focusgate.app.ui

import android.content.ComponentName
import android.content.Intent
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onNodeWithContentDescription
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.test.core.app.ActivityScenario
import androidx.test.platform.app.InstrumentationRegistry
import com.focusgate.app.util.AgentPreferences
import org.junit.Rule
import org.junit.Test

class DashboardLaunchTest {
    @get:Rule val compose = createEmptyComposeRule()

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
