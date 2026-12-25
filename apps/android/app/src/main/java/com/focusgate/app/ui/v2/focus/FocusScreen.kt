package com.focusgate.app.ui.v2.focus

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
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
import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.policy.RemotePlanTask
import com.focusgate.app.ui.v2.FgHostState
import com.focusgate.app.ui.v2.FgSheet
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.design.FgCard
import com.focusgate.app.ui.v2.design.FgNotice
import com.focusgate.app.ui.v2.design.FgPill
import com.focusgate.app.ui.v2.design.FgSectionHeader
import com.focusgate.app.ui.v2.design.FgStat
import com.focusgate.app.ui.v2.design.FgSecondaryButton
import com.focusgate.app.ui.v2.design.FgSpace
import com.focusgate.app.ui.v2.design.FgLoading
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.ui.v2.nav.AppRoute
import com.focusgate.app.ui.v2.nav.AppTab
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.PlanSyncManager
import com.focusgate.app.ui.v2.data.AgentRepository
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

@Composable
fun FocusScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val host = LocalFgHost.current

    // ---------- Account guard ----------
    val signedIn = AgentPreferences.getAccessToken(context) != null
    if (!signedIn) {
        Surface(modifier = Modifier.fillMaxSize()) {
            Text(
                text = if (isVi) "Chưa đăng nhập" else "Not signed in",
                style = MaterialTheme.typography.titleLarge,
                color = MaterialTheme.colorScheme.onBackground
            )
        }
        return
    }

    // ---------- State ----------
    var overview by remember { mutableStateOf<JSONObject?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error: String? = null

    var active by remember { mutableStateOf(false) }
    var elapsed by rememberSaveable { mutableStateOf(0) }
    var planned by rememberSaveable { mutableStateOf(25) }
    var mode by rememberSaveable { mutableStateOf("pomodoro_25_5") }
    var energyLevel by rememberSaveable { mutableStateOf("medium") }
    var todayCoins by rememberSaveable { mutableStateOf(0) }
    var energyHistory by rememberSaveable { mutableStateOf<List<String>>(emptyList()) }
    var rewardApplied by rememberSaveable { mutableStateOf(false) }

    // ---------- Load overview + energy once ----------
    LaunchedEffect(Unit) {
        try {
            overview = AgentRepository.focusOverview(context, 30)
            loading = false
        } catch (e: Exception) {
            error = e.message ?: "Error"
            overview = null
            loading = false
        }
    }

    LaunchedEffect(host.dataVersion) {
        if (loading) return@LaunchedEffect
        loading = true
        error = null
        try {
            overview = AgentRepository.focusOverview(context, 30)
        } catch (e: Exception) {
            error = e.message ?: "Error"
        }
        loading = false
    }

    LaunchedEffect(overview) {
        if (overview == null) return@LaunchedEffect
        error = null
        try {
            val ener = AgentRepository.energy(context, 7)
            energyLevel = if (ener.has("level")) ener.getString("level") else "medium"
            todayCoins = if (ener.has("coinsEarnedToday")) ener.getInt("coinsEarnedToday") else 0
            val hist = ener.optJSONArray("history")
            if (hist != null) {
                val list = mutableListOf<String>()
                for (i in 0 until hist.length()) {
                    val obj = hist.getJSONObject(i)
                    val d = if (obj.has("localDate")) obj.getString("localDate") else ""
                    val l = if (obj.has("energyLevel")) obj.getString("energyLevel") else ""
                    if (d.isNotBlank() && l.isNotBlank()) list.add(d.substring(d.length - 8) + " " + l)
                }
                energyHistory = list
            }
            rewardApplied = ener.getBoolean("rewardApplied")
        } catch (_: Exception) {
            // ignore
        }
    }

    // ---------- Timer derived state ----------
    val totalSec = if (active && planned > 0) planned * 60 else 0
    val remaining = if (active) totalSec - elapsed else 0
    val mins = remaining / 60
    val secs = remaining % 60

    // ---------- UI ----------
    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 32.dp),
    ) {
        Surface(modifier = Modifier.fillMaxSize()) {
            if (active) {
                Column(
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = if (isVi) "Tập trung đang chạy" else "Focus in progress",
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onBackground,
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(
                        text = "%02d:%02d".format(Locale.US, mins, secs),
                        style = MaterialTheme.typography.displayLarge,
                        color = MaterialTheme.colorScheme.onBackground,
                        fontWeight = FontWeight.SemiBold
                    )
                    Text(
                        text = "Chế độ: $mode",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant
                    )
                }
            } else {
                Column(
                    verticalArrangement = Arrangement.Center,
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = if (isVi) "Chọn thời lượng & tác vụ" else "Choose duration & task",
                        style = MaterialTheme.typography.titleMedium,
                        color = MaterialTheme.colorScheme.onBackground,
                        fontWeight = FontWeight.SemiBold
                    )
                    Row(horizontalArrangement = Arrangement.SpaceBetween) {
                        listOf("quick_15", "pomodoro_25_5", "deep_50_10", "custom").forEach { mv ->
                            val sel = mode == mv
                            FgPill(
                                text = if (isVi) when(mv) {
                                    "quick_15" -> "Nhanh 15p"
                                    "pomodoro_25_5" -> "Pomodoro 25/5"
                                    "deep_50_10" -> "Sâu 50/10"
                                    "custom" -> "Tùy chỉnh"
                                    else -> mv
                                } else when(mv) {
                                    "quick_15" -> "Quick 15m"
                                    "pomodoro_25_5" -> "Pomodoro 25/5"
                                    "deep_50_10" -> "Deep 50/10"
                                    "custom" -> "Custom"
                                    else -> mv
                                },
                                selected = sel,
                                onClick = { mode = mv }
                            )
                        }
                    }
                    Row(horizontalArrangement = Arrangement.SpaceBetween) {
                        FgPill(
                            text = if (isVi) "CAO" else "High",
                            selected = energyLevel == "high",
                            onClick = { energyLevel = "high" }
                        )
                        FgPill(
                            text = if (isVi) "TRUNG" else "Medium",
                            selected = energyLevel == "medium",
                            onClick = { energyLevel = "medium" }
                        )
                        FgPill(
                            text = if (isVi) "ThẤP" else "Low",
                            selected = energyLevel == "low",
                            onClick = { energyLevel = "low" }
                        )
                    }
                    if (rewardApplied) {
                        FgNotice(
                            text = if (isVi) "Đã nhận +$todayCoins xu" else "Earned +$todayCoins coins",
                            tone = com.focusgate.app.ui.v2.design.FgNoticeTone.INFO,
                        )
                    }
                    TextButton(
                        onClick = {
                            active = true
                            elapsed = 0
                            mode = "pomodoro_25_5"
                        }
                    ) {
                        Text(
                            text = if (isVi) "Bắt đầu" else "Start"
                        )
                    }
                }
            }
        }
    }
}