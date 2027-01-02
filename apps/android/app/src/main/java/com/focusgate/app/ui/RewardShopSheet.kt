package com.focusgate.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.RewardClaim
import com.focusgate.app.util.RewardClaimStatus
import com.focusgate.app.util.RewardShopClient
import com.focusgate.app.util.RewardShopEngine
import com.focusgate.app.util.RewardShopItem
import com.focusgate.app.util.RewardShopSnapshot
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.util.UUID

/**
 * Real-Life Reward Shop (đổi xu lấy món ngoài đời) inside the GateBuddy room.
 *
 * Mirrors the web panel: the stake - here the whole price - leaves the coin
 * wallet the moment a receipt is created, and cancelling before "Đã mua" refunds
 * it in full. The server owns the balance; the sheet only mirrors it and pushes
 * the new number into the local wallet so the room badge stays in sync.
 */
@OptIn(androidx.compose.foundation.layout.ExperimentalLayoutApi::class)
@Composable
fun RewardShopSheetContent(
    isVi: Boolean,
    onCoinsChanged: (Int) -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var snapshot by remember { mutableStateOf<RewardShopSnapshot?>(null) }
    var loading by remember { mutableStateOf(true) }
    var busyKey by remember { mutableStateOf<String?>(null) }
    var message by remember { mutableStateOf<String?>(null) }
    var flash by remember { mutableStateOf<Int?>(null) }
    var newTitle by rememberSaveable { mutableStateOf("") }
    var newPrice by rememberSaveable { mutableStateOf("5000") }

    fun applySnapshot(next: RewardShopSnapshot?) {
        if (next == null) {
            message = if (isVi) {
                "Không tải được cửa hàng thưởng (cần đăng nhập / mạng)."
            } else {
                "Could not load the reward shop (sign in / network)."
            }
            return
        }
        snapshot = next
        AgentPreferences.setSanctuaryCoinsFromNative(context, next.balance)
        onCoinsChanged(next.balance)
    }

    var retry by remember { mutableStateOf(0) }
    LaunchedEffect(retry) {
        loading = true
        message = null
        val loaded = withContext(Dispatchers.IO) { RewardShopClient.fetchShop(context) }
        applySnapshot(loaded)
        loading = false
    }

    fun run(
        block: suspend () -> RewardShopSnapshot?,
        flashAmount: Int? = null,
        onSuccess: () -> Unit = {},
    ) {
        if (busyKey != null) return
        busyKey = "busy"
        scope.launch {
            message = null
            val next = withContext(Dispatchers.IO) { block() }
            busyKey = null
            if (next != null) {
                applySnapshot(next)
                flash = flashAmount ?: flash
                onSuccess()
            } else {
                message = RewardShopClient.lastSyncError?.let { if (isVi) "Lỗi: $it" else "Error: $it" }
                    ?: (if (isVi) "Không thực hiện được." else "That did not work.")
            }
        }
    }

    fun redeem(item: RewardShopItem) {
        val key = "reward-${item.id}-${UUID.randomUUID()}"
        if (busyKey != null) return
        busyKey = item.id
        scope.launch {
            message = null
            val result = withContext(Dispatchers.IO) { RewardShopClient.redeem(context, item.id, key) }
            busyKey = null
            if (result != null && result.snapshot != null) {
                applySnapshot(result.snapshot)
                flash = -result.coinsCharged
                message = if (isVi) {
                    "Đã đổi ${RewardShopEngine.formatCoins(result.coinsCharged)} xu — nhớ mua thật nhé!"
                } else {
                    "Redeemed ${RewardShopEngine.formatCoins(result.coinsCharged)} coins — go buy it!"
                }
            } else {
                message = RewardShopClient.lastSyncError?.let { if (isVi) "Lỗi: $it" else "Error: $it" }
                    ?: (if (isVi) "Không đủ xu hoặc món không còn." else "Not enough coins, or the item is gone.")
            }
        }
    }

    var pending by remember { mutableStateOf<RewardShopItem?>(null) }
    pending?.let { item ->
        val cost = RewardShopEngine.formatCoins(item.coins)
        androidx.compose.material3.AlertDialog(
            onDismissRequest = { pending = null },
            title = { Text(if (isVi) "Đổi phần thưởng?" else "Redeem reward?") },
            text = { Text(item.title + " · " + if (isVi) "$cost xu" else "$cost coins") },
            confirmButton = {
                Button(enabled = busyKey == null, onClick = {
                    if (pending?.id == item.id && busyKey == null) {
                        pending = null
                        redeem(item)
                    }
                }) { Text(if (isVi) "Xác nhận" else "Confirm") }
            },
            dismissButton = {
                androidx.compose.material3.TextButton(onClick = { pending = null }) {
                    Text(if (isVi) "Hủy" else "Cancel")
                }
            },
        )
    }

    val shop = snapshot
    val balance = shop?.balance ?: AgentPreferences.getSanctuaryCoins(context)

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .imePadding()
            .padding(horizontal = 18.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        MissionCard {
            Column {
                Text(
                    text = if (isVi) "🛍️ Đổi xu lấy món ngoài đời" else "🛍️ Real-life rewards",
                    style = MaterialTheme.typography.titleMedium,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = if (isVi) "Xu mất ngay khi đổi · huỷ trước khi mua thì hoàn đủ"
                    else "Coins leave on redeem · cancel before buying for a full refund",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    lineHeight = 14.sp,
                )
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(
                    text = "🪙 ${RewardShopEngine.formatCoins(balance)}",
                    fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace,
                    fontSize = 13.sp,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.primary,
                )
                flash?.let { amount ->
                    Text(
                        text = if (amount > 0) "+${RewardShopEngine.formatCoins(amount)}" else "−${RewardShopEngine.formatCoins(-amount)}",
                        fontFamily = androidx.compose.ui.text.font.FontFamily.Monospace,
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Black,
                        color = if (amount > 0) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                    )
                }
            }
        }

        if (loading) {
            Text(
                text = if (isVi) "Đang tải cửa hàng thưởng…" else "Loading the reward shop…",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        message?.let { text ->
            Surface(
                shape = MaterialTheme.shapes.large,
                color = MaterialTheme.colorScheme.secondaryContainer,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = text,
                    style = MaterialTheme.typography.labelMedium,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                )
            }
        }

        if (shop == null) {
            if (!loading) {
                Button(onClick = { retry++ }, modifier = Modifier.fillMaxWidth()) {
                    Text(if (isVi) "Thử lại" else "Try again")
                }
            }
            return@Column
        }

        Text(if (isVi) "Tỷ lệ quy đổi" else "Exchange rate", style = MaterialTheme.typography.titleSmall)
        FlowRow(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(1, 2, 5).forEach { option ->
                val selected = shop.coinsPerVnd == option
                Button(
                    onClick = {
                        run(block = { RewardShopClient.setRatio(context, option) })
                    },
                    shape = MaterialTheme.shapes.large,
                    enabled = busyKey == null,
                ) {
                    Text(
                        text = (if (selected) "✓ " else "") + (if (isVi) "1 xu" else "1 coin") + " = $option ₫",
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = if (selected) FontWeight.Black else FontWeight.Normal,
                    )
                }
            }
        }

        // Catalog
        val items = shop.items
        if (items.isEmpty() && !loading) {
            Text(
                text = if (isVi) "Chưa có món nào — thêm bên dưới (gợi ý: 🍿 snack 5.000đ)."
                else "No items yet — add one below (idea: 🍿 5.000₫ snack).",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        items.forEach { item ->
            val affordability = RewardShopEngine.affordability(balance, item.coins)
            Surface(
                shape = MaterialTheme.shapes.medium,
                color = MaterialTheme.colorScheme.surfaceVariant,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Column {
                        Text(
                            text = "${item.emoji} ${item.title}",
                            style = MaterialTheme.typography.bodyMedium,
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            text = "${RewardShopEngine.formatVnd(item.priceVnd)} · ${RewardShopEngine.formatCoins(item.coins)} xu",
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Text(
                            text = if (affordability.affordable) {
                                if (isVi) "Đổi được ngay" else "Ready to redeem"
                            } else if (isVi) {
                                "Thiếu ${RewardShopEngine.formatCoins(affordability.shortfall)} xu (≈ ${RewardShopEngine.formatCoins(RewardShopEngine.focusMinutesFor(affordability.shortfall))} phút focus)"
                            } else {
                                "${RewardShopEngine.formatCoins(affordability.shortfall)} short (≈ ${RewardShopEngine.formatCoins(RewardShopEngine.focusMinutesFor(affordability.shortfall))} focus min)"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = if (affordability.affordable) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = { pending = item },
                            shape = MaterialTheme.shapes.large,
                            enabled = affordability.affordable && busyKey == null,
                        ) {
                            Text(text = if (isVi) "Đổi" else "Redeem", style = MaterialTheme.typography.labelLarge)
                        }
                        Button(
                            onClick = {
                                run(block = { RewardShopClient.archiveItem(context, item.id) })
                            },
                            shape = MaterialTheme.shapes.large,
                            enabled = busyKey == null,
                        ) {
                            Text(text = if (isVi) "Ẩn" else "Hide", style = MaterialTheme.typography.labelLarge)
                        }
                    }
                }
            }
        }

        // Add item
        OutlinedTextField(
            value = newTitle,
            onValueChange = { newTitle = it.take(80) },
            label = { Text(if (isVi) "Tên món" else "Item name") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            OutlinedTextField(
                value = newPrice,
                onValueChange = { typed -> newPrice = typed.filter { it.isDigit() }.take(8) },
                label = { Text(if (isVi) "Giá (đ)" else "Price (VND)") },
                singleLine = true,
                modifier = Modifier.weight(1f),
            )
            Button(
                onClick = {
                    val price = newPrice.toIntOrNull() ?: 0
                    if (!RewardShopEngine.isValidTitle(newTitle) || !RewardShopEngine.isValidPrice(price)) {
                        message = if (isVi) "Tên 1–80 ký tự, giá 1–20.000.000đ." else "Name 1–80 chars, price 1–20,000,000₫."
                        return@Button
                    }
                    val submitted = newTitle
                    run(block = {
                        RewardShopClient.upsertItem(
                            context = context,
                            id = null,
                            title = submitted.trim(),
                            emoji = "🎁",
                            category = "other",
                            priceVnd = price,
                        )
                    }, onSuccess = { if (newTitle == submitted) newTitle = "" })
                },
                shape = MaterialTheme.shapes.large,
                enabled = busyKey == null,
            ) {
                Text(text = if (isVi) "Thêm món" else "Add item", style = MaterialTheme.typography.labelLarge)
            }
        }

        // Open receipts
        val openClaims: List<RewardClaim> = shop.openClaims
        if (openClaims.isNotEmpty()) {
            Text(
                text = if (isVi) "Phiếu chờ mua (${openClaims.size})" else "To buy (${openClaims.size})",
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.Bold,
            )
            openClaims.forEach { claim ->
                Surface(
                    shape = MaterialTheme.shapes.medium,
                    color = MaterialTheme.colorScheme.tertiaryContainer,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Column {
                            Text(
                                text = "${claim.emoji} ${claim.title}",
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = FontWeight.SemiBold,
                            )
                            Text(
                                text = "${RewardShopEngine.formatVnd(claim.priceVnd)} · −${RewardShopEngine.formatCoins(claim.coinsCharged)} 🪙",
                                style = MaterialTheme.typography.labelSmall,
                            )
                        }
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = {
                                    run(block = { RewardShopClient.markBought(context, claim.id) })
                                },
                                shape = MaterialTheme.shapes.large,
                                enabled = busyKey == null && RewardShopEngine.canMarkBought(claim.status),
                            ) {
                                Text(text = if (isVi) "Đã mua" else "Bought", style = MaterialTheme.typography.labelLarge)
                            }
                            Button(
                                onClick = {
                                    run(
                                        block = {
                                            RewardShopClient.cancel(
                                                context = context,
                                                redemptionId = claim.id,
                                                reason = if (isVi) "thôi, không mua nữa" else "changed my mind",
                                            )
                                        },
                                        flashAmount = claim.coinsCharged,
                                    )
                                },
                                shape = MaterialTheme.shapes.large,
                                enabled = busyKey == null && RewardShopEngine.canCancel(claim.status),
                            ) {
                                Text(text = if (isVi) "Huỷ & hoàn xu" else "Cancel & refund", style = MaterialTheme.typography.labelLarge)
                            }
                        }
                    }
                }
            }
        }

        // History + stats
        shop.let { current ->
            Text(
                text = if (isVi) {
                    "Tháng này đã đổi ${RewardShopEngine.formatCoins(current.coinsThisMonth)} xu · đã mua ${current.boughtCount} món · huỷ ${current.cancelledCount}"
                } else {
                    "${RewardShopEngine.formatCoins(current.coinsThisMonth)} coins redeemed this month · ${current.boughtCount} bought · ${current.cancelledCount} cancelled"
                },
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            val recent = current.recentClaims.take(3)
            if (recent.isNotEmpty()) {
                Text(
                    text = recent.joinToString("  ") { claim ->
                        val mark = if (claim.status == RewardClaimStatus.BOUGHT) "✓" else "↺"
                        "${claim.emoji}$mark"
                    },
                    style = MaterialTheme.typography.labelMedium,
                )
            }
        }

        Spacer(Modifier.height(4.dp))
        Button(
            onClick = onDismiss,
            shape = MaterialTheme.shapes.medium,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(text = if (isVi) "Đóng" else "Close", fontWeight = FontWeight.SemiBold)
        }
        Spacer(Modifier.height(10.dp))
    }
}
