package com.focusgate.app.ui.v2.nav

import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Home
import androidx.compose.material.icons.filled.List
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.filled.PlayArrow
import androidx.compose.material.icons.filled.Star
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.listSaver
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.graphics.vector.ImageVector
import com.focusgate.app.ui.v2.design.FgScreenContent
import com.focusgate.app.ui.v2.FgSheet
import com.focusgate.app.ui.v2.data.AgentMobileApi
import com.focusgate.app.util.PlanSyncManager
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.rememberCoroutineScope
import org.json.JSONObject
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.ui.text.style.TextAlign
import com.focusgate.app.ui.v2.design.FgPill
import com.focusgate.app.ui.v2.design.FgEmptyState
import androidx.compose.ui.Alignment
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip

/**
 * All top-level and detail destinations of the rebuilt FocusGate Android app.
 *
 * Every web route has a native destination here (or a detail screen reachable
 * from Explore/Settings). Route keys are stable and used by the saveable
 * navigator and by deep links/shortcuts.
 */
enum class AppRoute(val key: String) {
    TODAY("today"),
    PLAN("plan"),
    FOCUS("focus"),
    EXPLORE("explore"),
    GUARD("guard"),

    RANK("rank"),
    WALLET("wallet"),
    STATISTICS("statistics"),
    DISCOVER_REPLAY("discover/replay"),
    DISCOVER_LETTERS("discover/letters"),
    DISCOVER_JAR("discover/jar"),
    CHILL("relax"),

    SETTINGS("settings"),
    DEVICES("devices"),
    THEMES("themes"),
    WEB_FALLBACK("web");

    companion object {
        fun fromKey(key: String): AppRoute = entries.firstOrNull { it.key == key } ?: TODAY
    }
}

enum class AppTab(
    val route: AppRoute,
    val labelEn: String,
    val labelVi: String,
    val icon: ImageVector,
) {
    TODAY(AppRoute.TODAY, "Today", "Hôm nay", Icons.Filled.Home),
    PLAN(AppRoute.PLAN, "Plan", "Kế hoạch", Icons.Filled.List),
    FOCUS(AppRoute.FOCUS, "Focus", "Tập trung", Icons.Filled.PlayArrow),
    EXPLORE(AppRoute.EXPLORE, "Explore", "Khám phá", Icons.Filled.Star),
    GUARD(AppRoute.GUARD, "Guard", "Bảo vệ", Icons.Filled.Star);

    companion object {
        val ordered: List<AppTab> = listOf(TODAY, PLAN, FOCUS, EXPLORE, GUARD)

        fun tabFor(route: AppRoute): AppTab? = when (route) {
            AppRoute.TODAY -> TODAY
            AppRoute.PLAN -> PLAN
            AppRoute.FOCUS -> FOCUS
            AppRoute.GUARD -> GUARD
            AppRoute.EXPLORE,
            AppRoute.RANK,
            AppRoute.WALLET,
            AppRoute.STATISTICS,
            AppRoute.DISCOVER_REPLAY,
            AppRoute.DISCOVER_LETTERS,
            AppRoute.DISCOVER_JAR,
            AppRoute.CHILL,
            AppRoute.SETTINGS,
            AppRoute.DEVICES,
            AppRoute.THEMES,
            AppRoute.WEB_FALLBACK,
            -> EXPLORE
        }
    }
}

/**
 * Lightweight saveable back stack. We deliberately avoid adding
 * navigation-compose as a dependency; the app only needs linear push/pop and
 * five top-level tabs.
 */
class AppNavigator(initialRoute: AppRoute = AppRoute.TODAY) {
    var current by mutableStateOf(initialRoute)
        private set

    private val backStack = mutableStateListOf<AppRoute>()

    val canGoBack: Boolean get() = backStack.isNotEmpty()

    fun selectTab(tab: AppTab) {
        backStack.clear()
        current = tab.route
    }

    fun push(route: AppRoute) {
        if (route == current) return
        backStack.add(current)
        current = route
    }

    /** Replaces the current destination without growing the back stack. */
    fun replace(route: AppRoute) {
        current = route
    }

    fun pop(): Boolean {
        if (backStack.isEmpty()) return false
        current = backStack.removeAt(backStack.lastIndex)
        return true
    }

    fun popToRoot() {
        backStack.clear()
    }

    fun snapshot(): List<String> = buildList {
        add(current.key)
        backStack.forEach { add(it.key) }
    }

    companion object {
        fun restore(keys: List<String>): AppNavigator {
            val navigator = AppNavigator(AppRoute.fromKey(keys.firstOrNull() ?: AppRoute.TODAY.key))
            keys.drop(1).forEach { navigator.backStack.add(AppRoute.fromKey(it)) }
            return navigator
        }
    }
}

@Composable
fun rememberAppNavigator(initialRoute: AppRoute = AppRoute.TODAY): AppNavigator {
    val saver = listSaver<AppNavigator, String>(
        save = { it.snapshot() },
        restore = { AppNavigator.restore(it) },
    )
    return rememberSaveable(saver = saver) { AppNavigator(initialRoute) }
}
