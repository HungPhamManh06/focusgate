package com.focusgate.app.ui

import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import com.focusgate.app.ui.theme.FocusGateTheme
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class MotivationHubTest {
    @get:Rule val compose = createComposeRule()

    @Test fun stationIsReachableByShortcutAndUnaccentedSearch() {
        val selected = mutableListOf<HubDestination>()
        compose.setContent {
            FocusGateTheme {
                FloatingExploreHubSheetContent(isVi = true, coinBalance = 0, onSelect = { selected.add(it) })
            }
        }
        compose.onAllNodesWithText("Trạm động lực").onFirst().assertIsDisplayed().performClick()
        compose.onNodeWithText("Tìm tính năng").performClick()
        compose.onNode(hasSetTextAction()).performTextInput("tram dong luc")
        compose.onNodeWithText("Trạm động lực").performScrollTo().performClick()
        compose.runOnIdle {
            assertEquals(listOf(HubDestination.MOTIVATION, HubDestination.MOTIVATION), selected)
        }
    }

    @Test fun stationExposesLinkFormAndWebUpload() {
        var opened = false
        compose.setContent {
            FocusGateTheme {
                MotivationStationSheetContent(isVi = true, onDismiss = {}, onWebLibrary = { opened = true })
            }
        }
        compose.onNodeWithText("+ Thêm video hoặc ảnh").performScrollTo().performClick()
        compose.onNodeWithText("Dán link video hoặc ảnh").performScrollTo().assertIsDisplayed()
        compose.onNodeWithText("Mở thư viện web để tải ảnh").performScrollTo().performClick()
        compose.runOnIdle { assertEquals(true, opened) }
    }
}
