package com.focusgate.app.ui.v2.explore

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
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
import com.focusgate.app.ui.v2.nav.AppTab
import com.focusgate.app.util.AgentPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import androidx.compose.runtime.setValue
import com.focusgate.app.ui.v2.design.FgScreenContent
import com.focusgate.app.ui.v2.FgSheet
import com.focusgate.app.ui.v2.data.AgentMobileApi
import com.focusgate.app.util.PlanSyncManager
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.rememberCoroutineScope
import org.json.JSONObject
import androidx.compose.foundation.background
import androidx.compose.ui.text.style.TextAlign
import com.focusgate.app.ui.v2.design.FgPill
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip

/** Explore hub - hub khám phá với 2 nhóm: Tiến trình (Rank/Wallet/Stats) và Thư giãn/Khám phá. */
@Composable
fun ExploreHubScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val host = LocalFgHost.current

    // Load snapshot cho stats ráp
    var snapshot by remember { mutableStateOf<RemotePlanSnapshot?>(null) }
    var loading by remember { mutableStateOf(true) }

    LaunchedEffect(Unit) {
        try {
            val fresh = withContext(Dispatchers.IO) { PlanSyncManager.syncNow(context) }
            snapshot = fresh
            host.updatePlanTasks(fresh)
        } catch (e: Exception) {
            // non-critical
        } finally {
            loading = false
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 32.dp),
    ) {
        FgScreenContent {

            // --- Header: quick stats summary ---
            FgHeroCard(contentPadding = 20.dp) {
                Column(verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                    // Coins
                    val coins = AgentPreferences.getSanctuaryCoins(context)
                    FgStat(
                        value = "${coins}",
                        label = if (isVi) "Xu" else "Coins",
                        accent = MaterialTheme.colorScheme.tertiary,
                    )
                    // Earned minutes
                    val earned = AgentPreferences.getEarnedMinutesBalance(context)
                    Spacer(Modifier.height(4.dp))
                    FgStat(
                        value = "${ earned }′",
                        label = if (isVi) "Phút được mở" else "Unlock minutes",
                        accent = MaterialTheme.colorScheme.secondary,
                    )
                }
            }

            // --- Section: Tiến trình (Progress) ---
            FgSectionHeader(
                title = if (isVi) "Tiến trình" else "Progress",
            )
            FgCard(contentPadding = 12.dp) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    // Rank card - push to Rank screen
                    FgPrimaryButton(
                        text = if (isVi) "Xem Hạng" else "View Rank",
                        onClick = { nav.push(AppRoute.RANK) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    // Wallet card
                    FgPrimaryButton(
                        text = if (isVi) "Xem Ví" else "View Wallet",
                        onClick = { nav.push(AppRoute.WALLET) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    // Statistics card
                    FgPrimaryButton(
                        text = if (isVi) "Thống kê" else "View Stats",
                        onClick = { nav.push(AppRoute.STATISTICS) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            // --- Section: Khám phá (Discover) ---
            FgSectionHeader(
                title = if (isVi) "Khám phá" else "Discover",
            )
            FgCard(contentPadding = 12.dp) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    // Replay
                    FgPrimaryButton(
                        text = if (isVi) "Thước phim 7 ngày" else "7-Day Replay",
                        onClick = { nav.push(AppRoute.DISCOVER_REPLAY) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    // Letters
                    FgPrimaryButton(
                        text = if (isVi) "Lá thư tương lai" else "Letters to the Future",
                        onClick = { nav.push(AppRoute.DISCOVER_LETTERS) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    // Victory Jar
                    FgPrimaryButton(
                        text = if (isVi) "Hũ Chiến Thắng" else "Victory Jar",
                        onClick = { nav.push(AppRoute.DISCOVER_JAR) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            // --- Section: Thư giãn & Thưởng (Relax & Rewards) ---
            FgSectionHeader(
                title = if (isVi) "Thư giãn & Thưởng" else "Relax & Rewards",
            )
            FgCard(contentPadding = 12.dp) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    // Chill Lounge
                    FgPrimaryButton(
                        text = if (isVi) "Trạm xả hơi" else "Chill Lounge",
                        onClick = { nav.push(AppRoute.CHILL) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    // Reward Shop
                    FgPrimaryButton(
                        text = if (isVi) "Cửa hàng thưởng" else "Reward Shop",
                        onClick = { host.sheet = FgSheet.REWARD_SHOP; host.bumpData() },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    // Lucky Dice
                    FgPrimaryButton(
                        text = if (isVi) "Xúc xắc may mắn" else "Lucky Dice",
                        onClick = { host.sheet = FgSheet.DICE; host.bumpData() },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    // Soundscape
                    FgPrimaryButton(
                        text = if (isVi) "Âm thanh" else "Soundscape",
                        onClick = { host.sheet = FgSheet.SOUNDSCAPE },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    // Mood Recovery
                    FgPrimaryButton(
                        text = if (isVi) "Tâm trạng" else "Mood Recovery",
                        onClick = { host.sheet = FgSheet.MOOD },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    // AI Coach
                    FgPrimaryButton(
                        text = if (isVi) "Trợ lý AI" else "AI Coach",
                        onClick = { host.sheet = FgSheet.AI },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    // Brain Dump
                    FgPrimaryButton(
                        text = if (isVi) "Ghi chú" else "Brain dump",
                        onClick = { host.sheet = FgSheet.SCRATCHPAD },
                        modifier = Modifier.fillMaxWidth(),
                    )
                }
            }

            // --- Section: Thiết bị & Cài đặt ---
            FgSectionHeader(
                title = if (isVi) "Thiết bị & Cài đặt" else "Devices & Settings",
            )
            FgCard(contentPadding = 12.dp) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    FgPrimaryButton(
                        text = if (isVi) "Cài đặt" else "Settings",
                        onClick = { nav.push(AppRoute.SETTINGS) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    FgPrimaryButton(
                        text = if (isVi) "Thiết bị" else "Devices",
                        onClick = { nav.push(AppRoute.DEVICES) },
                        modifier = Modifier.fillMaxWidth(),
                    )
                    // Web fallback note
                    FgNotice(
                        text = if (isVi) "Bản web (dự phòng tạm thời)" else "Web fallback (temporary)",
                        tone = com.focusgate.app.ui.v2.design.FgNoticeTone.WARN,
                    )
                }
            }
        }
    }
}