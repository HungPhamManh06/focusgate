package com.focusgate.app.ui.v2.explore

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import com.focusgate.app.ui.v2.FgSheet
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.design.*
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.ui.v2.nav.AppRoute
import com.focusgate.app.util.AgentPreferences

@Composable
fun ExploreHubScreen(nav: AppNavigator, isVi: Boolean, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val host = LocalFgHost.current
    val coins = remember(host.dataVersion) { AgentPreferences.getSanctuaryCoins(context) }
    val minutes = remember(host.dataVersion) { AgentPreferences.getEarnedMinutesBalance(context) }
    fun tr(en: String, vi: String) = if (isVi) vi else en
    FgScreenContent(modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 32.dp)) {
        FgHeroCard(onClick = { nav.push(AppRoute.WALLET) }) {
            FgStat(value = coins.toString(), label = tr("Coins", "Xu"))
            Text(tr("$minutes unlock minutes", "$minutes phút mở khóa"), style = MaterialTheme.typography.bodyMedium)
        }
        ExploreSection(tr("Progress", "Tiến độ")) {
            ExploreAction(tr("Life Rank", "Xếp hạng")) { nav.push(AppRoute.RANK) }
            ExploreAction(tr("Wallet", "Ví thưởng")) { nav.push(AppRoute.WALLET) }
            ExploreAction(tr("Statistics", "Thống kê")) { nav.push(AppRoute.STATISTICS) }
        }
        ExploreSection(tr("Reflection", "Nhìn lại")) {
            ExploreAction(tr("7-day replay", "Thước phim 7 ngày")) { nav.push(AppRoute.DISCOVER_REPLAY) }
            ExploreAction(tr("Letters to the future", "Thư gửi tương lai")) { nav.push(AppRoute.DISCOVER_LETTERS) }
            ExploreAction(tr("Victory jar", "Hũ chiến thắng")) { nav.push(AppRoute.DISCOVER_JAR) }
        }
        ExploreSection(tr("Tools and rewards", "Tiện ích và phần thưởng")) {
            ExploreAction(tr("AI coach", "Trợ lý AI")) { host.sheet = FgSheet.AI }
            ExploreAction(tr("Scratchpad", "Ghi chú nhanh")) { host.sheet = FgSheet.SCRATCHPAD }
            ExploreAction(tr("Mood recovery", "Cải thiện tâm trạng")) { host.sheet = FgSheet.MOOD }
            ExploreAction(tr("Soundscape", "Âm thanh")) { host.sheet = FgSheet.SOUNDSCAPE }
            ExploreAction(tr("Chill lounge", "Trạm thư giãn")) { nav.push(AppRoute.CHILL) }
            ExploreAction(tr("Reward shop", "Cửa hàng thưởng")) { host.sheet = FgSheet.REWARD_SHOP }
            ExploreAction(tr("Lucky dice", "Xúc xắc may mắn")) { host.sheet = FgSheet.DICE }
        }
        ExploreSection(tr("Device and account", "Thiết bị và tài khoản")) {
            ExploreAction(tr("Settings", "Cài đặt")) { nav.push(AppRoute.SETTINGS) }
            ExploreAction(tr("Devices", "Thiết bị")) { nav.push(AppRoute.DEVICES) }
            ExploreAction("FocusGate Web") { nav.push(AppRoute.WEB_FALLBACK) }
        }
    }
}

@Composable
private fun ExploreSection(title: String, content: @Composable () -> Unit) {
    FgSectionHeader(title = title)
    FgCard(contentPadding = 8.dp, content = content)
}

@Composable
private fun ExploreAction(label: String, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().heightIn(min = 48.dp).clickable(role = Role.Button, onClick = onClick).padding(horizontal = 12.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, Modifier.weight(1f), style = MaterialTheme.typography.titleSmall)
        Text("›", color = MaterialTheme.colorScheme.primary, style = MaterialTheme.typography.titleLarge)
    }
}
