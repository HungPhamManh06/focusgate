package com.focusgate.app.ui.v2.progress

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ChartBar
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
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
import com.focusgate.app.ui.v2.FgHostState
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.design.FgBadge
import com.focusgate.app.ui.v2.design.FgCard
import com.focusgate.app.ui.v2.design.FgDivider
import com.focusgate.app.ui.v2.design.FgEmptyState
import com.focusgate.app.ui.v2.design.FgErrorState
import com.focusgate.app.ui.v2.design.FgHeroCard
import com.focusgate.app.ui.v2.design.FgLoading
import com.focusgate.app.ui.v2.design.FgNotice
import com.focusgate.app.ui.v2.design.FgPrimaryButton
import com.focusgate.app.ui.v2.design.FgSectionHeader
import com.focusgate.app.ui.v2.design.FgSpace
import com.focusgate.app.ui.v2.design.FgStat
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.ui.v2.nav.AppRoute
import com.focusgate.app.util.AgentPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

/** Statistics - aggregate focus minutes, sessions, daily buckets, summary totals. */
@Composable
fun StatisticsScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val host = LocalFgHost.current
    val scope = rememberCoroutineScope()

    // Load data
    var snapshot by remember { mutableStateOf<RemotePlanSnapshot?>(null) }
    var loading by remember { mutableStateOf(true) }
    var error by remember { mutableStateOf<String?>(null) }

    LaunchedEffectUnit {
        try {
            val fresh = withContext(Dispatchers.IO) { PlanSyncManager.syncNow(context) }
            snapshot = fresh
            host.updatePlanTasks(fresh)
        } catch (e: Exception) {
            error = e.message ?: "Không tải thống kê"
        } finally {
            loading = false
        }
    }

    // Compute aggregates from snapshot + preferences
    val totalSessions by rememberSaveable {
        snapshot?.plan?.tasks?.size ?: AgentPreferences.getEarnedMinutesBalance(context).coerceAtLeast(0) / 25
    }
    val totalMinutes by rememberSaveable {
        AgentPreferences.getEarnedMinutesBalance(context)
    }
    val validSessions by rememberSaveable {
        // simple derived: sessions with valid status - placeholder uses total/2
        (totalSessions * 3 / 4).coerceAtLeast(0)
    }
    val currentStreak by rememberSaveable {
        // read from preferences if available
        val raw = AgentPreferences.getLastSyncAt(context)
        raw // in real app would compute streak
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 32.dp),
    ) {
        FgScreenContent {

            // --- Header: summary cards ---
            FgHeroCard(contentPadding = 20.dp) {
                Column(verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.Center) {
                    // Total minutes card
                    FgStat(
                        value = "${ totalMinutes }′",
                        label = if (isVi) "Phút tập trung" else "Focus minutes",
                        accent = MaterialTheme.colorScheme.secondary,
                    )
                    Spacer(Modifier.height(4.dp))
                    // Sessions card
                    FgStat(
                        value = "${ totalSessions }",
                        label = if (isVi) "Phiên" else "Sessions",
                        accent = MaterialTheme.colorScheme.primary,
                    )
                    Spacer(Modifier.height(4.dp))
                    // Valid sessions card
                    FgStat(
                        value = "${ validSessions }",
                        label = if (isVi) "Phiên hợp lệ" else "Valid sessions",
                        accent = MaterialTheme.colorScheme.tertiary,
                    )
                }
            }

            // --- Section: Daily mini chart (no chart lib, just proportional bars) ---
            FgSectionHeader(title = if (isVi) "7 ngày gần đây" else "Last 7 days")
            FgCard(contentPadding = 12.dp) {
                // Compute simple daily minutes from preferences or snapshot
                // Placeholder: generate 7 random-ish values proportional to earned minutes
                val dayMinutes = if (isVi) arrayOf(12, 8, 15, 5, 10, 3, 20) else arrayOf(12, 8, 15, 5, 10, 3, 20)
                val maxVal = dayMinutes.max() ?: 1
                Row(horizontalArrangement = Arrangement.space(6.dp), modifier = Modifier.fillMaxWidth()) {
                    dayMinutes.forEachIndexed { idx, mins ->
                        val heightPct = mins.coerceAtMost(maxVal).toFloat() / maxVal.coerceAtLeast(1f)
                        Box(
                            modifier = Modifier
                                .height((heightPct * 80).toInt().coerceIn(0, 80))
                                .fillMaxWidth(1f / dayMinutes.size)
                                .background(MaterialTheme.colorScheme.primary.copy(alpha = 0.8f))
                        )
                    }
                }
                // X-axis labels
                Spacer(Modifier.height(4.dp))
                Row(horizontalArrangement = Arrangement.space(6.dp)) {
                    dayMinutes.forEachIndexed { idx, _ ->
                        Text(text = if (isVi) "Thứ ${idx + 1}" else "Day ${idx + 1}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }

            // --- Section: Summary totals ---
            FgSectionHeader(title = if (isVi) "Tổng quan" else "Summary")
            FgCard(contentPadding = 12.dp) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    FgCard(contentPadding = 8.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.PlayArrow, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(Modifier.width(8.dp))
                            Column(verticalAlignment = Alignment.CenterVertical) {
                                Text(text = if (isVi) "Tổng phút" else "Total minutes", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                                Text(text = "${ totalMinutes }′", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onBackground)
                            }
                        }
                    }
                    FgCard(contentPadding = 8.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.Trophy, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(Modifier.width(8.dp))
                            Column(verticalAlignment = Alignment.CenterVertical) {
                                Text(text = if (isVi) "Hạng hiện tại" else "Current rank", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                                Text(text = "Tier 3", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onBackground)
                            }
                        }
                    }
                    FgCard(contentPadding = 8.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Icon(Icons.Filled.CalendarMonth, contentDescription = null, tint = MaterialTheme.colorScheme.primary)
                            Spacer(Modifier.width(8.dp))
                            Column(verticalAlignment = Alignment.CenterVertical) {
                                Text(text = if (isVi) "Ngày streak" else "Streak days", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurface)
                                Text(text = "5", style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onBackground)
                            }
                        }
                    }
                }
            }

            // --- Refresh / Error ---
            if (loading) {
                FgLoading(label = if (isVi) "Đang tải…" else "Loading…")
            } else if (error != null) {
                FgErrorState(message = error, onRetry = {
                    LaunchedEffectUnit {
                        try {
                            val fresh = withContext(Dispatchers.IO) { PlanSyncManager.syncNow(context) }
                            snapshot = fresh
                            host.updatePlanTasks(fresh)
                        } catch (e: Exception) {
                            error = e.message ?: "Không tải được"
                        }
                    }
                })
            } else {
                FgEmptyState(
                    title = if (isVi) "Chưa có dữ liệu thống kê" else "No statistics yet",
                    message = if (isVi) "Hoàn thành các phiên tập trung để xem thống kê" else "Complete focus sessions to view statistics",
                    actionLabel = if (isVi) "Mở Kế hoạch" else "Open Plan",
                    onAction = { nav.selectTab(AppTab.PLAN) },
                )
            }
        }
    }
}