package com.focusgate.app.ui.v2.progress

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.ui.v2.FgSheet
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.design.FgCard
import com.focusgate.app.ui.v2.design.FgHeroCard
import com.focusgate.app.ui.v2.design.FgLoading
import com.focusgate.app.ui.v2.design.FgNotice
import com.focusgate.app.ui.v2.design.FgNoticeTone
import com.focusgate.app.ui.v2.design.FgPrimaryButton
import com.focusgate.app.ui.v2.design.FgScreenContent
import com.focusgate.app.ui.v2.design.FgSectionHeader
import com.focusgate.app.ui.v2.design.FgStat
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.CoinWalletClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/** Wallet — synced server coin balance, unlock minutes, Reward Shop & Lucky Dice. */
@Composable
fun WalletScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val host = LocalFgHost.current
    val scope = rememberCoroutineScope()

    var coinBalance by remember { mutableIntStateOf(AgentPreferences.getSanctuaryCoins(context)) }
    var earnedMinutes by remember { mutableIntStateOf(AgentPreferences.getEarnedMinutesBalance(context)) }
    var syncing by remember { mutableStateOf(false) }
    var syncedServer by remember { mutableStateOf(false) }

    suspend fun refreshWallet() {
        syncing = true
        val wallet = withContext(Dispatchers.IO) { CoinWalletClient.syncWallet(context) }
        coinBalance = wallet?.balance ?: AgentPreferences.getSanctuaryCoins(context)
        earnedMinutes = AgentPreferences.getEarnedMinutesBalance(context)
        syncedServer = wallet != null
        syncing = false
    }

    LaunchedEffect(host.dataVersion) {
        refreshWallet()
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 32.dp),
    ) {
        FgScreenContent {
            FgHeroCard(contentPadding = 20.dp) {
                Row(
                    modifier = Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(16.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    FgStat(
                        value = "$coinBalance",
                        label = if (isVi) "🪙 Xu Kỷ Luật" else "🪙 Coins",
                        accent = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.weight(1f),
                    )
                    FgStat(
                        value = "${earnedMinutes}m",
                        label = if (isVi) "🔓 Phút mở khóa" else "🔓 Unlock min",
                        accent = MaterialTheme.colorScheme.secondary,
                        modifier = Modifier.weight(1f),
                    )
                }
                if (syncing) {
                    FgLoading(label = if (isVi) "Đang đồng bộ ví..." else "Syncing wallet...")
                } else {
                    FgNotice(
                        text = if (syncedServer) {
                            if (isVi) "☁️ Đã đồng bộ ví Server dùng chung với Web" else "☁️ Synced with shared Web wallet"
                        } else {
                            if (isVi) "Đang hiển thị số dư cục bộ trên máy" else "Showing local device balance"
                        },
                        tone = FgNoticeTone.INFO,
                    )
                }
            }

            FgSectionHeader(
                title = if (isVi) "Sử dụng Xu" else "Spend & Play",
                subtitle = if (isVi) "Đổi thưởng ngoài đời hoặc thử vận may" else "Redeem treats or play Lucky Dice",
            )
            FgCard(contentPadding = 14.dp) {
                FgPrimaryButton(
                    text = if (isVi) "🎁 Mở Cửa hàng Đổi thưởng" else "🎁 Open Reward Shop",
                    onClick = { host.sheet = FgSheet.REWARD_SHOP },
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedButton(
                    onClick = { host.sheet = FgSheet.DICE },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = if (isVi) "🎲 Chơi Tài Xỉu 3D (×2 xu)" else "🎲 Play Lucky Dice 3D (×2)",
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                OutlinedButton(
                    onClick = { scope.launch { refreshWallet() } },
                    enabled = !syncing,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(if (isVi) "🔄 Đồng bộ lại số dư" else "🔄 Refresh balance")
                }
            }

            Spacer(Modifier.height(8.dp))
        }
    }
}
