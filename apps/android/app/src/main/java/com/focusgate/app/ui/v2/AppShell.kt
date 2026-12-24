@file:OptIn(ExperimentalMaterial3Api::class)

package com.focusgate.app.ui.v2

import androidx.activity.compose.BackHandler
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.NavigationBar
import androidx.compose.material3.NavigationBarItem
import androidx.compose.material3.NavigationBarItemDefaults
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.material3.TopAppBarDefaults
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.focusgate.app.ui.AiAssistantSheetContent
import com.focusgate.app.ui.LuckyDiceSheetContent
import com.focusgate.app.ui.MoodRecoverySheetContent
import com.focusgate.app.ui.RewardShopSheetContent
import com.focusgate.app.ui.ScratchpadSheetContent
import com.focusgate.app.ui.SoundscapeMixerSheetContent
import com.focusgate.app.ui.ThemePickerSheetContent
import com.focusgate.app.ui.WebDashboardScreen
import com.focusgate.app.ui.v2.discover.DiscoverJarScreen
import com.focusgate.app.ui.v2.discover.DiscoverLettersScreen
import com.focusgate.app.ui.v2.discover.DiscoverReplayScreen
import com.focusgate.app.ui.v2.explore.ExploreHubScreen
import com.focusgate.app.ui.v2.focus.FocusScreen
import com.focusgate.app.ui.v2.guard.GuardScreen
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.ui.v2.nav.AppRoute
import com.focusgate.app.ui.v2.nav.AppTab
import com.focusgate.app.ui.v2.nav.rememberAppNavigator
import com.focusgate.app.ui.v2.plan.PlanScreen
import com.focusgate.app.ui.v2.progress.RankScreen
import com.focusgate.app.ui.v2.progress.StatisticsScreen
import com.focusgate.app.ui.v2.progress.WalletScreen
import com.focusgate.app.ui.v2.relax.ChillScreen
import com.focusgate.app.ui.v2.settings.DevicesScreen
import com.focusgate.app.ui.v2.settings.SettingsScreen
import com.focusgate.app.ui.v2.settings.ThemesScreen
import com.focusgate.app.ui.v2.today.TodayScreen
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.FocusSoundscapePlayer
import com.focusgate.app.ui.v2.design.FgScreenContent
import com.focusgate.app.ui.v2.FgSheet
import com.focusgate.app.ui.v2.data.AgentMobileApi
import com.focusgate.app.util.PlanSyncManager
import androidx.compose.foundation.layout.width
import androidx.compose.runtime.rememberCoroutineScope
import org.json.JSONObject
import androidx.compose.ui.text.style.TextAlign
import com.focusgate.app.ui.v2.design.FgPill
import com.focusgate.app.ui.v2.design.FgEmptyState
import androidx.compose.ui.draw.clip

/**
 * Root of the rebuilt native Android app.
 *
 * Five top-level tabs (Today, Plan, Focus, Explore, Guard) replace the old
 * Today/Web/Guard bar. The WebView is no longer a tab; it survives only as an
 * explicit fallback inside Settings -> Web fallback while feature parity is
 * completed. Global sheets (AI, Brain Dump, Mood Recovery, Soundscape, Reward
 * Shop, Dice, Theme) are hosted once here and reachable from every screen.
 */
@Composable
fun FocusGateAppShell(
    onOpenSetup: () -> Unit,
    openAddTaskOnLaunch: Boolean = false,
    startQuickFocusOnLaunch: Boolean = false,
    openScratchpadOnLaunch: Boolean = false,
    themePreset: String = "auto",
    onThemePresetChange: (String) -> Unit = {},
) {
    val context = LocalContext.current
    val nav = rememberAppNavigator()
    val host = remember { FgHostState() }

    val isVi = remember(host.dataVersion) { AgentPreferences.getLanguage(context) == "vi" }

    // Global intent hand-offs (launcher shortcuts, widgets, notification actions).
    LaunchedEffect(openAddTaskOnLaunch) {
        if (openAddTaskOnLaunch) {
            nav.selectTab(AppTab.PLAN)
            host.requestNewTask()
        }
    }
    LaunchedEffect(startQuickFocusOnLaunch) {
        if (startQuickFocusOnLaunch) {
            nav.selectTab(AppTab.FOCUS)
            host.requestFocus(
                minutes = 25,
                title = if (AgentPreferences.getLanguage(context) == "vi") "Tập trung nhanh (25p)" else "Quick Focus (25m)",
            )
        }
    }
    LaunchedEffect(openScratchpadOnLaunch) {
        if (openScratchpadOnLaunch) host.sheet = FgSheet.SCRATCHPAD
    }

    BackHandler(enabled = nav.canGoBack) { nav.pop() }

    CompositionLocalProvider(LocalFgHost provides host) {
        Scaffold(
            containerColor = MaterialTheme.colorScheme.background,
            topBar = {
                FgShellTopBar(
                    nav = nav,
                    isVi = isVi,
                    onOpenAi = { host.sheet = FgSheet.AI },
                    onOpenScratchpad = { host.sheet = FgSheet.SCRATCHPAD },
                    onOpenSettings = { nav.push(AppRoute.SETTINGS) },
                )
            },
            bottomBar = {
                FgShellBottomBar(
                    nav = nav,
                    isVi = isVi,
                )
            },
        ) { innerPadding ->
            Box(
                modifier = Modifier
                    .fillMaxSize()
                    .padding(innerPadding),
            ) {
                when (nav.current) {
                    AppRoute.TODAY -> TodayScreen(nav = nav, isVi = isVi)
                    AppRoute.PLAN -> PlanScreen(nav = nav, isVi = isVi)
                    AppRoute.FOCUS -> FocusScreen(nav = nav, isVi = isVi)
                    AppRoute.EXPLORE -> ExploreHubScreen(nav = nav, isVi = isVi)
                    AppRoute.GUARD -> GuardScreen(nav = nav, isVi = isVi)
                    AppRoute.RANK -> RankScreen(nav = nav, isVi = isVi)
                    AppRoute.WALLET -> WalletScreen(nav = nav, isVi = isVi)
                    AppRoute.STATISTICS -> StatisticsScreen(nav = nav, isVi = isVi)
                    AppRoute.DISCOVER_REPLAY -> DiscoverReplayScreen(nav = nav, isVi = isVi)
                    AppRoute.DISCOVER_LETTERS -> DiscoverLettersScreen(nav = nav, isVi = isVi)
                    AppRoute.DISCOVER_JAR -> DiscoverJarScreen(nav = nav, isVi = isVi)
                    AppRoute.CHILL -> ChillScreen(nav = nav, isVi = isVi)
                    AppRoute.SETTINGS -> SettingsScreen(
                        nav = nav,
                        isVi = isVi,
                        onOpenSetup = onOpenSetup,
                        onOpenThemePicker = { host.sheet = FgSheet.THEME },
                        currentPreset = themePreset,
                        onThemePresetChange = onThemePresetChange,
                    )
                    AppRoute.DEVICES -> DevicesScreen(nav = nav, isVi = isVi)
                    AppRoute.THEMES -> ThemesScreen(
                        nav = nav,
                        isVi = isVi,
                        currentPreset = themePreset,
                        onThemePresetChange = onThemePresetChange,
                    )
                    AppRoute.WEB_FALLBACK -> WebDashboardScreen(
                        isVi = isVi,
                        onSyncToNative = { host.bumpData() },
                        modifier = Modifier.fillMaxSize(),
                    )
                }
            }
        }

        GlobalSheetHost(
            host = host,
            nav = nav,
            isVi = isVi,
            themePreset = themePreset,
            onThemePresetChange = onThemePresetChange,
        )
    }
}

@Composable
private fun FgShellTopBar(
    nav: AppNavigator,
    isVi: Boolean,
    onOpenAi: () -> Unit,
    onOpenScratchpad: () -> Unit,
    onOpenSettings: () -> Unit,
) {
    val title = routeTitle(nav.current, isVi)
    TopAppBar(
        title = {
            Text(
                text = title,
                style = MaterialTheme.typography.titleLarge,
                fontWeight = FontWeight.SemiBold,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        },
        navigationIcon = {
            if (nav.canGoBack) {
                IconButton(
                    onClick = { nav.pop() },
                    modifier = Modifier.semantics {
                        contentDescription = if (isVi) "Quay lại" else "Back"
                    },
                ) {
                    Icon(Icons.Filled.ArrowBack, contentDescription = null)
                }
            } else if (nav.current == AppRoute.TODAY) {
                Box(
                    modifier = Modifier
                        .padding(start = 12.dp)
                        .size(36.dp)
                        .background(MaterialTheme.colorScheme.primary, CircleShape),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(
                        text = "F",
                        color = MaterialTheme.colorScheme.onPrimary,
                        style = MaterialTheme.typography.titleMedium,
                        fontWeight = FontWeight.Bold,
                    )
                }
            }
        },
        actions = {
            TextButton(onClick = onOpenAi) {
                Text(if (isVi) "AI" else "AI", fontWeight = FontWeight.SemiBold)
            }
            IconButton(
                onClick = onOpenScratchpad,
                modifier = Modifier.semantics {
                    contentDescription = if (isVi) "Ghi chú nhanh" else "Brain dump"
                },
            ) {
                Icon(Icons.Filled.Edit, contentDescription = null)
            }
            IconButton(
                onClick = onOpenSettings,
                modifier = Modifier.semantics {
                    contentDescription = if (isVi) "Cài đặt" else "Settings"
                },
            ) {
                Icon(Icons.Filled.Settings, contentDescription = null)
            }
        },
        colors = TopAppBarDefaults.topAppBarColors(
            containerColor = MaterialTheme.colorScheme.background,
            titleContentColor = MaterialTheme.colorScheme.onBackground,
            actionIconContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
            navigationIconContentColor = MaterialTheme.colorScheme.onSurfaceVariant,
        ),
    )
}

@Composable
private fun FgShellBottomBar(
    nav: AppNavigator,
    isVi: Boolean,
) {
    val activeTab = AppTab.tabFor(nav.current)
    Surface(
        color = MaterialTheme.colorScheme.surface,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
        tonalElevation = 0.dp,
    ) {
        NavigationBar(
            containerColor = Color.Transparent,
            tonalElevation = 0.dp,
        ) {
            AppTab.ordered.forEach { tab ->
                val selected = activeTab == tab
                val label = if (isVi) tab.labelVi else tab.labelEn
                NavigationBarItem(
                    selected = selected,
                    onClick = { nav.selectTab(tab) },
                    icon = {
                        if (tab == AppTab.FOCUS) {
                            Box(
                                modifier = Modifier
                                    .size(40.dp)
                                    .background(
                                        color = if (selected) {
                                            MaterialTheme.colorScheme.primary
                                        } else {
                                            MaterialTheme.colorScheme.primaryContainer
                                        },
                                        shape = RoundedCornerShape(14.dp),
                                    ),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = tab.icon,
                                    contentDescription = null,
                                    tint = if (selected) {
                                        MaterialTheme.colorScheme.onPrimary
                                    } else {
                                        MaterialTheme.colorScheme.onPrimaryContainer
                                    },
                                )
                            }
                        } else {
                            Icon(imageVector = tab.icon, contentDescription = null)
                        }
                    },
                    label = {
                        Text(
                            text = label,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                            style = MaterialTheme.typography.labelSmall,
                            fontWeight = if (selected) FontWeight.SemiBold else FontWeight.Medium,
                        )
                    },
                    colors = NavigationBarItemDefaults.colors(
                        selectedIconColor = MaterialTheme.colorScheme.primary,
                        selectedTextColor = MaterialTheme.colorScheme.primary,
                        indicatorColor = if (tab == AppTab.FOCUS) {
                            Color.Transparent
                        } else {
                            MaterialTheme.colorScheme.primaryContainer
                        },
                        unselectedIconColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        unselectedTextColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    ),
                )
            }
        }
    }
}

@Composable
private fun GlobalSheetHost(
    host: FgHostState,
    nav: AppNavigator,
    isVi: Boolean,
    themePreset: String,
    onThemePresetChange: (String) -> Unit,
) {
    val context = LocalContext.current
    val sheet = host.sheet ?: return
    var soundscapePlaying by remember { mutableStateOf(FocusSoundscapePlayer.isPlaying()) }
    var soundscapeMode by remember { mutableStateOf(FocusSoundscapePlayer.getMode()) }

    ModalBottomSheet(
        onDismissRequest = { host.sheet = null },
        containerColor = MaterialTheme.colorScheme.surface,
    ) {
        when (sheet) {
            FgSheet.AI -> AiAssistantSheetContent(
                isVi = isVi,
                onActionMutated = { host.bumpData() },
                onOpenSanctuary = {
                    host.sheet = null
                    nav.push(AppRoute.CHILL)
                },
            )

            FgSheet.SCRATCHPAD -> ScratchpadSheetContent(
                initialText = AgentPreferences.getQuickScratchpad(context),
                isVi = isVi,
                onSave = { text ->
                    AgentPreferences.setQuickScratchpad(context, text)
                    host.sheet = null
                },
                onDismiss = { host.sheet = null },
                onPromoteToTask = { text ->
                    AgentPreferences.setQuickScratchpad(context, text)
                    host.sheet = null
                    nav.selectTab(AppTab.PLAN)
                    host.requestNewTask(prefillTitle = text.lineSequence().firstOrNull { it.isNotBlank() }?.trim())
                },
            )

            FgSheet.MOOD -> MoodRecoverySheetContent(
                isVi = isVi,
                tasks = host.moodTasks,
                onStartFocus = { minutes, taskId, title ->
                    host.sheet = null
                    host.requestFocus(minutes = minutes, taskId = taskId, title = title)
                    nav.selectTab(AppTab.FOCUS)
                },
                onOpenChill = {
                    host.sheet = null
                    nav.push(AppRoute.CHILL)
                },
                onOpenSoundscape = {
                    host.sheet = FgSheet.SOUNDSCAPE
                },
                onDismiss = { host.sheet = null },
            )

            FgSheet.SOUNDSCAPE -> SoundscapeMixerSheetContent(
                isPlaying = soundscapePlaying,
                activeMode = soundscapeMode,
                isVi = isVi,
                onSelectMode = { mode ->
                    soundscapeMode = mode
                    FocusSoundscapePlayer.setMode(mode)
                    soundscapePlaying = FocusSoundscapePlayer.isPlaying()
                },
                onTogglePlay = {
                    soundscapePlaying = FocusSoundscapePlayer.toggle(soundscapeMode)
                },
            )

            FgSheet.REWARD_SHOP -> RewardShopSheetContent(
                isVi = isVi,
                onCoinsChanged = { host.bumpData() },
                onDismiss = { host.sheet = null },
            )

            FgSheet.DICE -> LuckyDiceSheetContent(
                isVi = isVi,
                onCoinsChanged = { host.bumpData() },
                onDismiss = { host.sheet = null },
            )

            FgSheet.THEME -> ThemePickerSheetContent(
                currentPreset = themePreset,
                isVi = isVi,
                onSelect = { preset -> onThemePresetChange(preset) },
                onOpenLockScreenThemes = null,
            )
        }
        Spacer(Modifier.height(12.dp))
    }
}

private fun routeTitle(route: AppRoute, isVi: Boolean): String = when (route) {
    AppRoute.TODAY -> "FocusGate"
    AppRoute.PLAN -> if (isVi) "Kế hoạch" else "Plan"
    AppRoute.FOCUS -> if (isVi) "Tập trung" else "Focus"
    AppRoute.EXPLORE -> if (isVi) "Khám phá" else "Explore"
    AppRoute.GUARD -> if (isVi) "Bảo vệ" else "Guard"
    AppRoute.RANK -> if (isVi) "Xếp hạng" else "Rank"
    AppRoute.WALLET -> if (isVi) "Ví thưởng" else "Wallet"
    AppRoute.STATISTICS -> if (isVi) "Thống kê" else "Statistics"
    AppRoute.DISCOVER_REPLAY -> if (isVi) "Thước phim 7 ngày" else "7-Day Replay"
    AppRoute.DISCOVER_LETTERS -> if (isVi) "Lá thư tương lai" else "Letters to the Future"
    AppRoute.DISCOVER_JAR -> if (isVi) "Hũ Chiến Thắng" else "Victory Jar"
    AppRoute.CHILL -> if (isVi) "Trạm xả hơi" else "Chill Lounge"
    AppRoute.SETTINGS -> if (isVi) "Cài đặt" else "Settings"
    AppRoute.DEVICES -> if (isVi) "Thiết bị" else "Devices"
    AppRoute.THEMES -> if (isVi) "Giao diện" else "Theme"
    AppRoute.WEB_FALLBACK -> if (isVi) "Bản web (dự phòng)" else "Web fallback"
}
