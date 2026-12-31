package com.focusgate.app.ui.v2.progress

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import com.focusgate.app.ui.MotivationStationSheetContent
import com.focusgate.app.ui.rank.RankSummaryCard
import com.focusgate.app.ui.rank.rememberRankSummaryState
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.design.*
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.ui.v2.nav.AppRoute
import kotlinx.coroutines.launch

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun RankScreen(nav: AppNavigator, isVi: Boolean, modifier: Modifier = Modifier) {
    val state = rememberRankSummaryState(LocalContext.current)
    val scope = rememberCoroutineScope()
    var stationOpen by remember { mutableStateOf(false) }
    LaunchedEffect(LocalFgHost.current.dataVersion) {
        state.clear()
        state.primeFromCache()
        state.refresh()
    }

    FgScreenContent(modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 32.dp)) {
        RankSummaryCard(
            snapshot = state.snapshot,
            isVi = isVi,
            loading = state.loading,
            stale = state.stale,
            errorMessage = state.error,
            lastSyncLabel = state.lastSyncLabel(),
            statusKind = state.statusKind,
            onRefresh = { scope.launch { state.refresh() } },
            onOpenWeb = { nav.push(AppRoute.WEB_FALLBACK) },
        )
        FgHeroCard {
            FgSectionHeader(
                title = if (isVi) "Trạm động lực" else "Motivation station",
                subtitle = if (isVi) "Lưu ảnh, video và lời nhắn để xem lại khi cần." else "Keep photos, videos and notes for a moment when you need them.",
            )
            FgPrimaryButton(
                text = if (isVi) "Mở trạm động lực" else "Open motivation station",
                onClick = { stationOpen = true },
                modifier = Modifier.fillMaxWidth(),
            )
        }
        state.snapshot?.let { rank ->
            if (rank.challenges.active.isNotEmpty()) {
                FgSectionHeader(title = if (isVi) "Thử thách đang diễn ra" else "Active challenges")
                FgCard {
                    rank.challenges.active.forEach { quest ->
                        Text(if (isVi) quest.titleVi ?: quest.title else quest.title, style = MaterialTheme.typography.titleSmall)
                        Text("${quest.progress} / ${quest.target}", style = MaterialTheme.typography.labelLarge)
                        LinearProgressIndicator(
                            progress = { (quest.progress.toFloat() / quest.target.coerceAtLeast(1)).coerceIn(0f, 1f) },
                            modifier = Modifier.fillMaxWidth(),
                        )
                    }
                }
            }
            if (rank.recentAchievements.isNotEmpty()) {
                FgSectionHeader(title = if (isVi) "Thành tựu gần đây" else "Recent achievements")
                FgCard {
                    rank.recentAchievements.forEachIndexed { index, item ->
                        if (index > 0) FgDivider()
                        Text(if (isVi) item.achievementTitleVi ?: item.achievementTitle else item.achievementTitle, style = MaterialTheme.typography.titleMedium)
                        Text("${item.unlockedAt.take(10)} · +${item.xpGranted} XP", color = MaterialTheme.colorScheme.primary)
                    }
                }
            }
        }
    }
    if (stationOpen) {
        ModalBottomSheet(
            onDismissRequest = { stationOpen = false },
            sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true),
        ) {
            MotivationStationSheetContent(isVi, onDismiss = { stationOpen = false })
        }
    }
}
