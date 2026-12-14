package com.focusgate.app.ui

import android.content.Intent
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

    override fun onNewIntent(intent: Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        if (intent.getBooleanExtra(EXTRA_OPEN_ADD_TASK, false)) {
            openAddTaskState.value = true
        }
        if (intent.getBooleanExtra(EXTRA_START_QUICK_FOCUS, false)) {
            startQuickFocusState.value = true
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        openAddTaskState.value = intent?.getBooleanExtra(EXTRA_OPEN_ADD_TASK, false) == true
        startQuickFocusState.value = intent?.getBooleanExtra(EXTRA_START_QUICK_FOCUS, false) == true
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

    companion object {
        const val EXTRA_OPEN_ADD_TASK = "open_add_task"
        const val EXTRA_START_QUICK_FOCUS = "start_quick_focus"
    }
}

@Composable
private fun FocusGateRoot(
    openAddTaskOnLaunch: Boolean = false,
    startQuickFocusOnLaunch: Boolean = false,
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
