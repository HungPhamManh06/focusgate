package com.focusgate.app.ui.v2.progress

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.data.AgentRepository
import com.focusgate.app.ui.v2.design.*
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.ui.v2.nav.AppTab
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONObject

@Composable
fun StatisticsScreen(nav: AppNavigator, isVi: Boolean, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    var range by rememberSaveable { mutableIntStateOf(7) }
    var retry by remember { mutableIntStateOf(0) }
    var data by remember(range) { mutableStateOf<JSONObject?>(null) }
    var failed by remember(range) { mutableStateOf(false) }

    LaunchedEffect(range, retry, LocalFgHost.current.dataVersion) {
        failed = false
        data = null
        try {
            data = withContext(Dispatchers.IO) {
                AgentRepository.statistics(context, range).also {
                    it.getInt("focusMinutes")
                    it.getJSONArray("days")
                }
            }
        } catch (cancelled: CancellationException) {
            throw cancelled
        } catch (_: Exception) {
            failed = true
        }
    }

    FgScreenContent(modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 32.dp)) {
        FgSegmentedTabs(
            tabs = listOf(7, 30, 90).map { it.toString() to if (isVi) "$it ngày" else "$it days" },
            selectedId = range.toString(),
            onSelect = { range = it.toInt() },
        )
        val stats = data
        when {
            failed -> FgErrorState(
                message = if (isVi) "Chưa tải được thống kê. Hãy kiểm tra kết nối và tài khoản." else "Could not load statistics. Check your connection and sign-in.",
                retryLabel = if (isVi) "Thử lại" else "Retry",
                onRetry = { retry++ },
            )
            stats == null -> FgLoading(label = if (isVi) "Đang tải thống kê…" else "Loading statistics…")
            stats.optInt("sessionCount") == 0 && stats.optInt("focusMinutes") == 0 && stats.optInt("tasksCompleted") == 0 ->
                FgEmptyState(
                    title = if (isVi) "Chưa ghi nhận hoạt động" else "No activity in this period",
                    message = if (isVi) "Hoàn thành một phiên để xem tiến độ tại đây." else "Complete a focus session to see your progress here.",
                    actionLabel = if (isVi) "Tập trung" else "Focus",
                    onAction = { nav.selectTab(AppTab.FOCUS) },
                )
            else -> {
                FgHeroCard {
                    FgStat(
                        value = stats.getInt("focusMinutes").toString(),
                        label = if (isVi) "Phút tập trung trong $range ngày" else "Focus minutes over $range days",
                        accent = MaterialTheme.colorScheme.primary,
                    )
                    FgDivider()
                    listOf(
                        "sessionCount" to if (isVi) "Phiên tập trung" else "Focus sessions",
                        "activeDays" to if (isVi) "Ngày tập trung" else "Active days",
                        "tasksCompleted" to if (isVi) "Việc hoàn thành" else "Tasks completed",
                        "currentStreak" to if (isVi) "Chuỗi ngày hiện tại" else "Current streak (days)",
                    ).forEach { (key, label) ->
                        if (!stats.isNull(key)) {
                            Row(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) {
                                Text(label, Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                                Text(stats.optInt(key).toString(), style = MaterialTheme.typography.titleMedium)
                            }
                        }
                    }
                }
                val days = stats.getJSONArray("days")
                val recent = (maxOf(0, days.length() - 7) until days.length()).mapNotNull { days.optJSONObject(it) }
                val peak = recent.maxOfOrNull { it.optInt("focusMinutes") }?.coerceAtLeast(1) ?: 1
                if (recent.isNotEmpty()) {
                    FgSectionHeader(title = if (isVi) "7 ngày gần nhất" else "Last 7 days")
                    FgCard {
                        recent.forEach { day ->
                            val minutes = day.optInt("focusMinutes")
                            Column(Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}) {
                                Row(Modifier.fillMaxWidth()) {
                                    Text(day.optString("date"), Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                                    Text(if (isVi) "$minutes phút" else "$minutes min", style = MaterialTheme.typography.labelLarge)
                                }
                                Spacer(Modifier.height(4.dp))
                                LinearProgressIndicator(progress = { minutes.toFloat() / peak }, modifier = Modifier.fillMaxWidth())
                            }
                        }
                    }
                }
            }
        }
    }
}
