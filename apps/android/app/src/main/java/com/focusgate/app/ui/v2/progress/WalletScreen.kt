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
import androidx.compose.runtime.saveable.rememberSaveable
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
import kotlinx.coroutines.withContext

/** Wallet — synced server coin balance, unlock minutes, Reward Shop & Lucky Dice. */
@Composable
fun WalletScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
    passBalance: Int? = null,
    onSpendTime: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val host = LocalFgHost.current
    var refresh by rememberSaveable { mutableIntStateOf(0) }

    var coinBalance by remember { mutableIntStateOf(AgentPreferences.getSanctuaryCoins(context)) }
    var earnedMinutes by remember { mutableIntStateOf(AgentPreferences.getEarnedMinutesBalance(context)) }
    var syncing by remember { mutableStateOf(false) }
    var syncedServer by remember { mutableStateOf(false) }

    LaunchedEffect(host.dataVersion, refresh) {
        syncing = true
        val wallet = withContext(Dispatchers.IO) { runCatching { CoinWalletClient.syncWallet(context) }.getOrNull() }
        coinBalance = wallet?.balance ?: AgentPreferences.getSanctuaryCoins(context)
        earnedMinutes = AgentPreferences.getEarnedMinutesBalance(context)
        syncedServer = wallet != null
        syncing = false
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
                        label = if (isVi) "Xu tích lũy" else "Coins",
                        accent = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.weight(1f),
                    )
                    FgStat(
                        value = "${passBalance ?: earnedMinutes}" + if (isVi) "p" else "m",
                        label = if (isVi) "Phút mở khóa" else "Unlock minutes",
                        accent = MaterialTheme.colorScheme.secondary,
                        modifier = Modifier.weight(1f),
                    )
                }
                if (onSpendTime != null) {
                    androidx.compose.material3.Button(onClick = onSpendTime, modifier = Modifier.fillMaxWidth()) {
                        Text(if (isVi) "Chọn thời gian giải trí" else "Choose leisure time")
                    }
                }
                if (syncing) {
                    FgLoading(label = if (isVi) "Đang đồng bộ ví..." else "Syncing wallet...")
                } else {
                    FgNotice(
                        text = if (syncedServer) {
                            if (isVi) "Đã đồng bộ với ví trên web" else "Synced with the web wallet"
                        } else {
                            if (isVi) "Đang hiển thị số dư cục bộ trên máy" else "Showing local device balance"
                        },
                        tone = FgNoticeTone.INFO,
                    )
                }
            }

            FgSectionHeader(
                title = if (isVi) "Sử dụng xu" else "Spend & Play",
                subtitle = if (isVi) "Đổi thưởng ngoài đời hoặc thử vận may" else "Redeem treats or play Lucky Dice",
            )
            FgCard(contentPadding = 14.dp) {
                FgPrimaryButton(
                    text = if (isVi) "Cửa hàng thưởng" else "Reward shop",
                    onClick = { host.sheet = FgSheet.REWARD_SHOP },
                    modifier = Modifier.fillMaxWidth(),
                )
                OutlinedButton(
                    onClick = { host.sheet = FgSheet.DICE },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(
                        text = if (isVi) "Xúc xắc may mắn" else "Lucky dice",
                        fontWeight = FontWeight.SemiBold,
                    )
                }
                OutlinedButton(
                    onClick = { refresh++ },
                    enabled = !syncing,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(if (isVi) "Làm mới số dư" else "Refresh balance")
                }
            }

            Spacer(Modifier.height(8.dp))
        }
    }
}
