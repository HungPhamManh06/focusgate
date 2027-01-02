package com.focusgate.app.ui

import android.app.Activity
import android.content.Context
import android.content.ContextWrapper
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.Build
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.runtime.Composable
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.produceState
import kotlinx.coroutines.delay
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.core.view.WindowCompat
import com.focusgate.app.ui.theme.FocusGateTheme
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.GateBot

class MainActivity : ComponentActivity() {

    private val dashboardLaunch = mutableStateOf(0)
    private val openAddTaskState = mutableStateOf(false)
    private val startQuickFocusState = mutableStateOf(false)
    private val openScratchpadState = mutableStateOf(false)
    private val openDiscoverState = mutableStateOf<String?>(null)

    override fun onUserInteraction() {
        super.onUserInteraction()
        GateBot.lastInteraction = System.currentTimeMillis()
    }

    override fun onResume() {
        super.onResume()
        GateBot.foreground = true
    }

    override fun onPause() {
        GateBot.foreground = false
        super.onPause()
    }

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        readLaunchActions(intent)
        // Launchers, widgets and shortcuts enter Android. Resuming a picker sends no new intent.
        dashboardLaunch.value++
    }

    private fun readLaunchActions(intent: Intent) {
        openAddTaskState.value = intent.getBooleanExtra(EXTRA_OPEN_ADD_TASK, false)
        startQuickFocusState.value = intent.getBooleanExtra(EXTRA_START_QUICK_FOCUS, false)
        openScratchpadState.value = intent.getBooleanExtra(EXTRA_OPEN_SCRATCHPAD, false)
        openDiscoverState.value = intent.getStringExtra(EXTRA_OPEN_DISCOVER)
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        readLaunchActions(intent)
        installPersonalLauncherShortcuts()
        setContent {
            val context = LocalContext.current
            var themePreset by remember {
                mutableStateOf(AgentPreferences.getAppThemePreset(context))
            }
            var autoNightEnabled by remember {
                mutableStateOf(AgentPreferences.isAutoNightOledEnabled(context))
            }
            val effectivePreset by produceState(themePreset, themePreset, autoNightEnabled) {
                while (true) {
                    val now = java.util.Calendar.getInstance()
                    val hour = now.get(java.util.Calendar.HOUR_OF_DAY)
                    value = effectiveTheme(themePreset, autoNightEnabled, hour)
                    if (!autoNightEnabled) break
                    delay(60_000L - now.timeInMillis % 60_000L)
                }
            }
            FocusGateTheme(preset = effectivePreset) {
                SystemBarsAppearance()
                Box(modifier = Modifier.fillMaxSize()) {
                    if (effectivePreset == "smarthome") {
                        VisionParticleBackdrop(modifier = Modifier.fillMaxSize())
                    }
                    Surface(
                        modifier = Modifier.fillMaxSize(),
                        color = if (effectivePreset == "smarthome") {
                            Color.Transparent
                        } else {
                            androidx.compose.material3.MaterialTheme.colorScheme.background
                        },
                    ) {
                        FocusGateRoot(
                            dashboardLaunch = dashboardLaunch.value,
                            openAddTaskOnLaunch = openAddTaskState.value,
                            startQuickFocusOnLaunch = startQuickFocusState.value,
                            openScratchpadOnLaunch = openScratchpadState.value,
                            openDiscoverOnLaunch = openDiscoverState.value,
                            themePreset = themePreset,
                            autoNightOled = autoNightEnabled,
                            onNightChange = {
                                AgentPreferences.setAutoNightOledEnabled(context, it)
                                autoNightEnabled = it
                            },
                            onThemePresetChange = { next ->
                                // Explicit user theme pick overrides AutoNightOled immediately
                                if (autoNightEnabled) {
                                    AgentPreferences.setAutoNightOledEnabled(context, false)
                                    autoNightEnabled = false
                                }
                                AgentPreferences.setAppThemePreset(context, next)
                                themePreset = next
                            },
                        )
                    }
                }
            }
        }
    }

    private fun installPersonalLauncherShortcuts() {
        runCatching {
            val manager = getSystemService(ShortcutManager::class.java) ?: return
            val isVi = AgentPreferences.getLanguage(this) == "vi"

            val focusShortcut = ShortcutInfo.Builder(this, "quick_focus_25")
                .setShortLabel(if (isVi) "Focus 25p" else "Focus 25m")
                .setLongLabel(if (isVi) "⚡ Bắt đầu Focus 25 phút" else "⚡ Start 25m Focus Sprint")
                .setIcon(Icon.createWithResource(this, android.R.drawable.ic_media_play))
                .setIntent(
                    Intent(Intent.ACTION_VIEW, null, this, MainActivity::class.java).apply {
                        putExtra(EXTRA_START_QUICK_FOCUS, true)
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    },
                )
                .build()

            val addTaskShortcut = ShortcutInfo.Builder(this, "quick_add_task")
                .setShortLabel(if (isVi) "Thêm việc" else "Add task")
                .setLongLabel(if (isVi) "+ Thêm việc hôm nay" else "+ Quick-add today task")
                .setIcon(Icon.createWithResource(this, android.R.drawable.ic_input_add))
                .setIntent(
                    Intent(Intent.ACTION_VIEW, null, this, MainActivity::class.java).apply {
                        putExtra(EXTRA_OPEN_ADD_TASK, true)
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    },
                )
                .build()

            val scratchpadShortcut = ShortcutInfo.Builder(this, "quick_scratchpad")
                .setShortLabel(if (isVi) "Sổ nháp" else "Scratchpad")
                .setLongLabel(if (isVi) "📝 Mở sổ nháp nhanh" else "📝 Quick Focus Scratchpad")
                .setIcon(Icon.createWithResource(this, android.R.drawable.ic_menu_edit))
                .setIntent(
                    Intent(Intent.ACTION_VIEW, null, this, MainActivity::class.java).apply {
                        putExtra(EXTRA_OPEN_SCRATCHPAD, true)
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                    },
                )
                .build()

            manager.dynamicShortcuts = listOf(focusShortcut, addTaskShortcut, scratchpadShortcut)
        }
    }

    companion object {
        const val EXTRA_OPEN_ADD_TASK = "open_add_task"
        const val EXTRA_START_QUICK_FOCUS = "start_quick_focus"
        const val EXTRA_OPEN_SCRATCHPAD = "open_scratchpad"
        const val EXTRA_OPEN_DISCOVER = "open_discover"
    }
}

/**
 * Match status/navigation bar icon contrast to the active FocusGate preset.
 * Light presets keep dark icons; dark presets (espresso, obsidian, nordic,
 * wellness, velvet, smarthome) switch to light icons instead of dark-on-dark.
 */
@Composable
internal fun SystemBarsAppearance() {
    val view = LocalView.current
    if (view.isInEditMode) return
    val background = MaterialTheme.colorScheme.background
    val isDark = background.luminance() < 0.5f
    val barColor = if (background.alpha < 0.99f) Color(0xFF060A07) else background
    SideEffect {
        val window = view.context.findActivity()?.window ?: return@SideEffect
        WindowCompat.getInsetsController(window, view).apply {
            isAppearanceLightStatusBars = !isDark
            isAppearanceLightNavigationBars = !isDark
        }
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.VANILLA_ICE_CREAM) {
            @Suppress("DEPRECATION")
            run {
                window.statusBarColor = barColor.toArgb()
                window.navigationBarColor = barColor.toArgb()
            }
        }
    }
}

private tailrec fun Context.findActivity(): Activity? = when (this) {
    is Activity -> this
    is ContextWrapper -> baseContext.findActivity()
    else -> null
}

@Composable
private fun FocusGateRoot(
    dashboardLaunch: Int = 0,
    openAddTaskOnLaunch: Boolean = false,
    startQuickFocusOnLaunch: Boolean = false,
    openScratchpadOnLaunch: Boolean = false,
    openDiscoverOnLaunch: String? = null,
    themePreset: String = "auto",
    autoNightOled: Boolean,
    onNightChange: (Boolean) -> Unit,
    onThemePresetChange: (String) -> Unit = {},
) {
    val context = LocalContext.current
    var onboardingComplete by remember {
        mutableStateOf(AgentPreferences.isOnboardingComplete(context))
    }

    if (onboardingComplete) {
        HomeScreen(
            dashboardLaunch = dashboardLaunch,
            onOpenSetup = {
                AgentPreferences.setOnboardingComplete(context, false)
                onboardingComplete = false
            },
            openAddTaskOnLaunch = openAddTaskOnLaunch,
            startQuickFocusOnLaunch = startQuickFocusOnLaunch,
            openScratchpadOnLaunch = openScratchpadOnLaunch,
            openDiscoverOnLaunch = openDiscoverOnLaunch,
            themePreset = themePreset,
            autoNightOled = autoNightOled,
            onNightChange = onNightChange,
            onThemePresetChange = onThemePresetChange,
        )
    } else {
        OnboardingScreen(
            onFinished = {
                AgentPreferences.setOnboardingComplete(context, true)
                onboardingComplete = true
            },
        )
    }
}

internal fun effectiveTheme(preset: String, oled: Boolean, hour: Int): String =
    if (oled && (hour >= 22 || hour < 6)) "obsidian" else preset
