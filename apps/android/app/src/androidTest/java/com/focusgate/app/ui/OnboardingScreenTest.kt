package com.focusgate.app.ui

import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.assertIsEnabled
import androidx.compose.ui.test.assertIsNotEnabled
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithTag
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.platform.app.InstrumentationRegistry
import com.focusgate.app.ui.theme.FocusGateTheme
import com.focusgate.app.util.AgentPreferences
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test

class OnboardingScreenTest {

    @get:Rule
    val compose = createComposeRule()

    private val context: android.content.Context
        get() = InstrumentationRegistry.getInstrumentation().targetContext

    @Before
    fun useEnglishDefault() {
        AgentPreferences.setLanguage(context, "en")
    }

    @After
    fun restoreEnglishDefault() {
        AgentPreferences.setLanguage(context, "en")
    }

    @Test
    fun introShowsDisclosureAndStartsSetup() {
        AgentPreferences.setPrivacyConsent(context, false)

        compose.setContent {
            FocusGateTheme {
                OnboardingScreen(onFinished = {})
            }
        }

        compose.onNodeWithText("A gate for the apps you choose.").assertIsDisplayed()
        compose.onNodeWithText("Get started").performScrollTo().assertIsNotEnabled()
        compose.onNodeWithTag("privacy_consent").performScrollTo().performClick()
        compose.onNodeWithText("Get started").performScrollTo().assertIsEnabled().performClick()
        compose.onNodeWithText("1. Allow Usage Access").performScrollTo().assertIsDisplayed()
    }

    @Test
    fun emergencyAccessIsDisclosedDuringSetup() {
        compose.setContent {
            FocusGateTheme {
                OnboardingScreen(onFinished = {})
            }
        }

        compose.onNodeWithText("Emergency access is available", substring = true)
            .performScrollTo()
            .assertIsDisplayed()
    }

    @Test
    fun languageToggleSwitchesToVietnamese() {
        compose.setContent {
            FocusGateTheme {
                OnboardingScreen(onFinished = {})
            }
        }

        compose.onNodeWithText("A gate for the apps you choose.").assertIsDisplayed()
        compose.onNodeWithText("VI").performClick()

        compose.onNodeWithText("Một cánh cổng cho những ứng dụng bạn chọn.").assertIsDisplayed()
        compose.onNodeWithText("Thiết lập FocusGate").assertIsDisplayed()
        compose.onNodeWithText("Bắt đầu").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("EN").assertIsDisplayed()
    }
}
