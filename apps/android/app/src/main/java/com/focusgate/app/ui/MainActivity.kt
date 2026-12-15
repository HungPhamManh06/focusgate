package com.focusgate.app.ui

import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.material3.Surface
import androidx.compose.ui.graphics.Color
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import com.focusgate.app.ui.theme.FocusGateTheme
import com.focusgate.app.util.AgentPreferences

class MainActivity : ComponentActivity() {

    private val openAddTaskState = mutableStateOf(false)
    private val startQuickFocusState = mutableStateOf(false)
    private val openScratchpadState = mutableStateOf(false)

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra(EXTRA_OPEN_ADD_TASK, false)) {
            openAddTaskState.value = true
        }
        if (intent.getBooleanExtra(EXTRA_START_QUICK_FOCUS, false)) {
            startQuickFocusState.value = true
        }
        if (intent.getBooleanExtra(EXTRA_OPEN_SCRATCHPAD, false)) {
            openScratchpadState.value = true
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        openAddTaskState.value = intent?.getBooleanExtra(EXTRA_OPEN_ADD_TASK, false) == true
        startQuickFocusState.value = intent?.getBooleanExtra(EXTRA_START_QUICK_FOCUS, false) == true
        openScratchpadState.value = intent?.getBooleanExtra(EXTRA_OPEN_SCRATCHPAD, false) == true
        installPersonalLauncherShortcuts()
        setContent {
            val context = LocalContext.current
            var themePreset by remember {
                mutableStateOf(AgentPreferences.getAppThemePreset(context))
            }
            var autoNightEnabled by remember {
                mutableStateOf(AgentPreferences.isAutoNightOledEnabled(context))
            }
            val effectivePreset = remember(themePreset, autoNightEnabled) {
                val hour = java.util.Calendar.getInstance().get(java.util.Calendar.HOUR_OF_DAY)
                if (autoNightEnabled && (hour >= 22 || hour < 6)) "obsidian" else themePreset
            }
            FocusGateTheme(preset = effectivePreset) {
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
                            openAddTaskOnLaunch = openAddTaskState.value,
                            startQuickFocusOnLaunch = startQuickFocusState.value,
                            openScratchpadOnLaunch = openScratchpadState.value,
                            themePreset = effectivePreset,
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
    }
}

@Composable
private fun FocusGateRoot(
    openAddTaskOnLaunch: Boolean = false,
    startQuickFocusOnLaunch: Boolean = false,
    openScratchpadOnLaunch: Boolean = false,
    themePreset: String = "auto",
    onThemePresetChange: (String) -> Unit = {},
) {
    val context = LocalContext.current
    var onboardingComplete by remember {
        mutableStateOf(AgentPreferences.isOnboardingComplete(context))
    }

    if (onboardingComplete) {
        HomeScreen(
            onOpenSetup = {
                AgentPreferences.setOnboardingComplete(context, false)
                onboardingComplete = false
            },
            openAddTaskOnLaunch = openAddTaskOnLaunch,
            startQuickFocusOnLaunch = startQuickFocusOnLaunch,
            openScratchpadOnLaunch = openScratchpadOnLaunch,
            themePreset = themePreset,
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
