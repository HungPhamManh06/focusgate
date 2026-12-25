package com.focusgate.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp

enum class HubDestination {
    RANK,
    WALLET,
    STATISTICS,
    REWARD_SHOP,
    LUCKY_DICE,
    ROOM_3D,
    CHILL,
    SOUNDSCAPE,
    MOOD_RECOVERY,
    AI_ASSISTANT,
    DISCOVER_REPLAY,
    DISCOVER_LETTERS,
    DISCOVER_JAR,
    SCRATCHPAD,
    DEVICES,
    THEME_PICKER,
    SETTINGS_SETUP,
    WEB_HOME,
    WEB_TASKS,
    WEB_PLANNER,
    WEB_DISCOVER,
    WEB_RELAX,
}

private data class HubFeatureItem(
    val destination: HubDestination,
    val icon: String,
    val titleEn: String,
    val titleVi: String,
    val subtitleEn: String,
    val subtitleVi: String,
    val badgeEn: String? = null,
    val badgeVi: String? = null,
)

private data class HubGroup(
    val titleEn: String,
    val titleVi: String,
    val items: List<HubFeatureItem>,
)

@Composable
fun FloatingExploreHubSheetContent(
    isVi: Boolean,
    coinBalance: Int,
    onSelect: (HubDestination) -> Unit,
) {
    val haptic = LocalHapticFeedback.current
    var query by remember { mutableStateOf("") }
    fun tr(en: String, vi: String): String = if (isVi) vi else en

    val groups = remember(coinBalance) {
        listOf(
            HubGroup(
                titleEn = "Progress & Rewards",
                titleVi = "Tiến độ & Phần thưởng",
                items = listOf(
                    HubFeatureItem(
                        destination = HubDestination.RANK,
                        icon = "🏆",
                        titleEn = "Life Rank",
                        titleVi = "Xếp hạng",
                        subtitleEn = "6,000 XP ladder & quests",
                        subtitleVi = "Thang 6,000 XP & nhiệm vụ",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.WALLET,
                        icon = "🪙",
                        titleEn = "Reward Wallet",
                        titleVi = "Ví thưởng",
                        subtitleEn = "$coinBalance coins synced",
                        subtitleVi = "$coinBalance xu đã đồng bộ",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.STATISTICS,
                        icon = "📊",
                        titleEn = "Statistics",
                        titleVi = "Thống kê",
                        subtitleEn = "Focus hours & health logs",
                        subtitleVi = "Giờ tập trung & sức khỏe",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.REWARD_SHOP,
                        icon = "🎁",
                        titleEn = "Reward Shop",
                        titleVi = "Đổi thưởng",
                        subtitleEn = "Redeem real-life treats",
                        subtitleVi = "Đổi xu lấy quà ngoài đời",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.LUCKY_DICE,
                        icon = "🎲",
                        titleEn = "Lucky Dice",
                        titleVi = "Tài Xỉu ×2",
                        subtitleEn = "3D bowl mini-game",
                        subtitleVi = "Lắc bát 3D nhân đôi xu",
                    ),
                ),
            ),
            HubGroup(
                titleEn = "Space & Recovery",
                titleVi = "Không gian & Xả hơi",
                items = listOf(
                    HubFeatureItem(
                        destination = HubDestination.ROOM_3D,
                        icon = "🏠",
                        titleEn = "3D Room & Music",
                        titleVi = "Phòng 3D & Nhạc",
                        subtitleEn = "GateBuddy + YouTube DJ",
                        subtitleVi = "Phòng GateBuddy & loa YouTube",
                        badgeEn = "Web",
                        badgeVi = "Web",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.CHILL,
                        icon = "🌬️",
                        titleEn = "Chill Lounge",
                        titleVi = "Trạm xả hơi",
                        subtitleEn = "2048 Zen, Memory, Breath",
                        subtitleVi = "2048 Zen, Lật thẻ, Thở sâu",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.SOUNDSCAPE,
                        icon = "🎧",
                        titleEn = "Soundscapes",
                        titleVi = "Âm thanh nền",
                        subtitleEn = "Rain, brown noise, cafe",
                        subtitleVi = "Mưa rơi, ồn nâu, quán cà phê",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.MOOD_RECOVERY,
                        icon = "🔥",
                        titleEn = "Evening Clutch",
                        titleVi = "Lấy lại mood tối",
                        subtitleEn = "Roulette & 3 micro-steps",
                        subtitleVi = "Vòng quay & 3 bước siêu nhỏ",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.AI_ASSISTANT,
                        icon = "🤖",
                        titleEn = "GateBot AI",
                        titleVi = "Trợ lý GateBot",
                        subtitleEn = "Plan, breakdown & coach",
                        subtitleVi = "Chia nhỏ việc & nhắc tập trung",
                    ),
                ),
            ),
            HubGroup(
                titleEn = "Discover & System",
                titleVi = "Khám phá & Hệ thống",
                items = listOf(
                    HubFeatureItem(
                        destination = HubDestination.DISCOVER_REPLAY,
                        icon = "✨",
                        titleEn = "Daily Replay",
                        titleVi = "Tóm tắt ngày",
                        subtitleEn = "Review wins & streaks",
                        subtitleVi = "Nhìn lại chuỗi & thành quả",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.DISCOVER_LETTERS,
                        icon = "💌",
                        titleEn = "Time Capsules",
                        titleVi = "Thư tương lai",
                        subtitleEn = "Letters to unlock later",
                        subtitleVi = "Gửi thư mở khóa sau",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.DISCOVER_JAR,
                        icon = "🏺",
                        titleEn = "Victory Jar",
                        titleVi = "Hũ chiến thắng",
                        subtitleEn = "Save & draw small wins",
                        subtitleVi = "Lưu & rút ghi chú thắng lợi",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.SCRATCHPAD,
                        icon = "📝",
                        titleEn = "Brain Dump",
                        titleVi = "Sổ nháp nhanh",
                        subtitleEn = "Capture ideas mid-focus",
                        subtitleVi = "Ghi nhanh ý tưởng khi đang làm",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.DEVICES,
                        icon = "💻",
                        titleEn = "Devices",
                        titleVi = "Thiết bị",
                        subtitleEn = "Sync Windows & Android",
                        subtitleVi = "Quản lý máy tính & điện thoại",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.THEME_PICKER,
                        icon = "🎨",
                        titleEn = "Themes",
                        titleVi = "Giao diện",
                        subtitleEn = "9 presets & OLED night",
                        subtitleVi = "9 bộ màu & tối ưu OLED",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.SETTINGS_SETUP,
                        icon = "⚙️",
                        titleEn = "Setup & Permissions",
                        titleVi = "Cài đặt hệ thống",
                        subtitleEn = "Onboarding & app access",
                        subtitleVi = "Quyền chặn app & thiết lập",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.WEB_HOME,
                        icon = "🌐",
                        titleEn = "Full Web App",
                        titleVi = "Trình duyệt Web",
                        subtitleEn = "Open full FocusGate web",
                        subtitleVi = "Mở đầy đủ bản web FocusGate",
                        badgeEn = "Web",
                        badgeVi = "Web",
                    ),
                ),
            ),
        )
    }

    val quickWebShortcuts = listOf(
        Triple(HubDestination.WEB_HOME, "🌐", tr("Web Home", "Web Tổng quan")),
        Triple(HubDestination.WEB_TASKS, "📋", tr("Web Tasks", "Web Nhiệm vụ")),
        Triple(HubDestination.WEB_PLANNER, "📅", tr("Web Planner", "Web Kế hoạch")),
        Triple(HubDestination.ROOM_3D, "🏠", tr("3D Room", "Phòng 3D")),
        Triple(HubDestination.WEB_DISCOVER, "🧭", tr("Web Discover", "Web Khám phá")),
        Triple(HubDestination.WEB_RELAX, "🌿", tr("Web Chill", "Web Xả hơi")),
    )

    val q = query.trim().lowercase()

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = 640.dp)
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.SpaceBetween,
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(modifier = Modifier.weight(1f)) {
                Text(
                    text = tr("Explore FocusGate", "Khám phá FocusGate"),
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = tr(
                        "All web & mobile tools in one thumb-friendly hub",
                        "Tất cả tính năng Web & Mobile gom gọn trong tầm tay",
                    ),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.65f),
            ) {
                Text(
                    text = "🪙 $coinBalance",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                )
            }
        }

        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            singleLine = true,
            placeholder = {
                Text(tr("Search feature (rank, 3D room, tasks...)", "Tìm nhanh tính năng (rank, phòng 3D, thư...)"))
            },
            shape = RoundedCornerShape(16.dp),
            modifier = Modifier.fillMaxWidth(),
        )

        if (q.isBlank()) {
            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                contentPadding = PaddingValues(vertical = 2.dp),
            ) {
                items(quickWebShortcuts) { (dest, icon, label) ->
                    Surface(
                        shape = RoundedCornerShape(999.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onSelect(dest)
                        },
                    ) {
                        Text(
                            text = "$icon $label",
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Medium,
                            modifier = Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
                        )
                    }
                }
            }
        }

        groups.forEach { group ->
            val filtered = if (q.isBlank()) {
                group.items
            } else {
                group.items.filter { item ->
                    item.titleEn.lowercase().contains(q) ||
                        item.titleVi.lowercase().contains(q) ||
                        item.subtitleEn.lowercase().contains(q) ||
                        item.subtitleVi.lowercase().contains(q)
                }
            }
            if (filtered.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = tr(group.titleEn, group.titleVi),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary,
                    )
                    filtered.chunked(2).forEach { rowItems ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            rowItems.forEach { item ->
                                Surface(
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(18.dp),
                                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                                    border = BorderStroke(
                                        1.dp,
                                        MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.7f),
                                    ),
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        onSelect(item.destination)
                                    },
                                ) {
                                    Column(
                                        modifier = Modifier.padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(4.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Text(
                                                text = item.icon,
                                                style = MaterialTheme.typography.titleMedium,
                                            )
                                            val badge = if (isVi) item.badgeVi else item.badgeEn
                                            if (badge != null) {
                                                Surface(
                                                    shape = RoundedCornerShape(999.dp),
                                                    color = MaterialTheme.colorScheme.secondaryContainer,
                                                ) {
                                                    Text(
                                                        text = badge,
                                                        style = MaterialTheme.typography.labelSmall,
                                                        color = MaterialTheme.colorScheme.onSecondaryContainer,
                                                        modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                                                    )
                                                }
                                            }
                                        }
                                        Text(
                                            text = tr(item.titleEn, item.titleVi),
                                            style = MaterialTheme.typography.labelLarge,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            text = tr(item.subtitleEn, item.subtitleVi),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                            if (rowItems.size == 1) {
                                Spacer(modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))
    }
}
