package com.focusgate.app.ui

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.ContextWrapper
import android.graphics.Bitmap
import android.widget.FrameLayout
import android.widget.RemoteViews
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.Surface
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.test.*
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.test.platform.app.InstrumentationRegistry
import com.focusgate.app.R
import com.focusgate.app.ui.theme.FocusGateTheme
import com.focusgate.app.util.AgentPreferences
import java.time.LocalDate
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test

class OutsideSurfacesTest {
    @get:Rule val compose = createComposeRule()
    private val context = InstrumentationRegistry.getInstrumentation().targetContext
    private val sample = LockScreenDashboardData(LocalDate.of(2027, 1, 2), listOf(
        "Học IELTS theo ChatGPT", "Thiền 10 phút", "Đọc tài liệu dự án", "Đi bộ 15 phút",
        "Học từ vựng tiếng Anh và ôn lại những từ mới của tuần trước", "Đọc sách", "Ôn Java", "Tập thể dục",
    ), 3, true)

    @Test fun wallpaperAndThemePicker() {
        val capture = InstrumentationRegistry.getArguments().getString("glassCapture")
        LockScreenTheme.entries.forEach { theme ->
            val bitmap = LockScreenWallpaperRenderer.renderBitmap(sample, theme)
            assertEquals(2400, bitmap.height)
            if (capture != null) {
                context.cacheDir.resolve("wallpaper-${theme.id}.png").outputStream().use {
                    bitmap.compress(Bitmap.CompressFormat.PNG, 100, it)
                }
            }
            bitmap.recycle()
        }
        compose.setContent {
            FocusGateTheme { Surface { Box(Modifier.safeDrawingPadding()) { LockScreenThemeSheetContent(sample, true) {} } } }
        }
        compose.onNodeWithText("Trà Đạo Kyoto").performScrollTo().performClick().assertIsSelected()
        compose.captureGlass("themes")
        compose.onNodeWithText("Đặt cho màn hình khóa").performScrollTo().assertIsEnabled()
    }

    @Test fun gateWithTaskAndBreathing() {
        compose.setContent {
            FocusGateTheme {
                BlockOverlayContent("Facebook", onBackHome = {}, onOpenFocusGate = {}, onEmergency = {},
                    isVi = true, topPriorityTask = sample.pending.first(), planSummary = "Đang khóa (3/11 xong)")
            }
        }
        compose.captureGlass("lock")
        compose.onNodeWithText("Thở cùng GateBot · 30 giây").performScrollTo().performClick()
        compose.onNodeWithText("Hít vào", substring = true).assertExists()
        compose.onNodeWithText("Truy cập khẩn cấp (10 phút)").performScrollTo().performClick()
        compose.onNode(hasText("Chờ ", substring = true) and hasClickAction()).performScrollTo().assertIsNotEnabled()
    }

    @Test fun widgetsInflateAtMinimumSize() {
        val testContext = object : ContextWrapper(context) {
            override fun getSharedPreferences(name: String?, mode: Int) =
                context.getSharedPreferences("widget_fixture", mode)
        }
        AgentPreferences.setLanguage(testContext, "vi")
        AgentPreferences.setWidgetTasks(testContext, LocalDate.now(), 3, 11, sample.pending.first())
        compose.setContent {
            Column(Modifier.fillMaxSize().background(Color(0xff667893)), Arrangement.spacedBy(20.dp, Alignment.CenterVertically),
                horizontalAlignment = Alignment.CenterHorizontally) {
                listOf(180, 240, 110).forEach { width ->
                    val small = width == 110
                    val height = if (width == 240) 160 else 120
                    AndroidView(modifier = Modifier.size(width.dp, height.dp),
                        factory = {
                            val layout = if (small) R.layout.widget_focusgate_streak else R.layout.widget_focusgate
                            val rv = RemoteViews(context.packageName, layout)
                            val options = android.os.Bundle().apply {
                                putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, width)
                                putInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, height)
                            }
                            rv.bindDashboard(testContext, options, small)
                            rv.apply(it, FrameLayout(it)).also { root ->
                                val id = if (small) R.id.streak_widget_summary else R.id.widget_tasks_preview
                                val title = root.findViewById<android.widget.TextView>(id)
                                assertEquals(sample.pending.first(), title.text.toString())
                                assertEquals(if (height == 160) 2 else 1, title.maxLines)
                            }
                        })
                }
            }
        }
        compose.waitForIdle()
        compose.captureGlass("widgets")
    }
}
