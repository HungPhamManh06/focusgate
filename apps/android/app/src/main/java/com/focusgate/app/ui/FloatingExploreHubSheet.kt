package com.focusgate.app.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.LinearProgressIndicator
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Search
import androidx.compose.material.icons.filled.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.material3.TextButton
import androidx.compose.foundation.layout.imePadding
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.ui.rank.RankCrest
import com.focusgate.app.ui.rank.RankLabels

enum class HubDestination {
    STUDIO,
    ROADMAP,
    RANK,
    WALLET,
    STATISTICS,
    REWARD_SHOP,
    LUCKY_DICE,
    ROOM_3D,
    CHILL,
    SOUNDSCAPE,
    MOTIVATION,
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
    val accent: Color,
    val items: List<HubFeatureItem>,
)

@Composable
fun FloatingExploreHubSheetContent(
    isVi: Boolean,
    coinBalance: Int,
    rankTier: String? = null,
    rankXp: Int? = null,
    rankProgressPct: Int = 0,
    onDismiss: (() -> Unit)? = null,
    onSelect: (HubDestination) -> Unit,
) {
    val haptic = LocalHapticFeedback.current
    var query by rememberSaveable { mutableStateOf("") }
    var editingSearch by remember { mutableStateOf(false) }
    fun tr(en: String, vi: String): String = if (isVi) vi else en

    val groups = remember(coinBalance) {
        listOf(
            HubGroup(
                titleEn = "Progress & Rewards",
                titleVi = "Tiến độ & Phần thưởng",
                accent = Color(0xFFF59E0B),
                items = listOf(
                    HubFeatureItem(
                        destination = HubDestination.RANK,
                        icon = "🏆",
                        titleEn = "Life Rank",
                        titleVi = "Xếp hạng",
                        subtitleEn = "XP and achievements",
                        subtitleVi = "XP và thành tựu",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.WALLET,
                        icon = "🪙",
                        titleEn = "Reward Wallet",
                        titleVi = "Ví thưởng",
                        subtitleEn = "$coinBalance coins",
                        subtitleVi = "$coinBalance xu",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.STATISTICS,
                        icon = "📊",
                        titleEn = "Statistics",
                        titleVi = "Thống kê",
                        subtitleEn = "Focus & health logs",
                        subtitleVi = "Phút tập trung",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.REWARD_SHOP,
                        icon = "🎁",
                        titleEn = "Reward Shop",
                        titleVi = "Đổi thưởng",
                        subtitleEn = "Redeem treats",
                        subtitleVi = "Đổi quà ngoài đời",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.LUCKY_DICE,
                        icon = "🎲",
                        titleEn = "Lucky Dice",
                        titleVi = "Tài Xỉu ×2",
                        subtitleEn = "3D bowl game",
                        subtitleVi = "Lắc bát 3D",
                    ),
                ),
            ),
            HubGroup(
                titleEn = "Space & Recovery",
                titleVi = "Không gian & Xả hơi",
                accent = Color(0xFF10B981),
                items = listOf(
                    HubFeatureItem(HubDestination.STUDIO, "◉", "Focus Studio", "Buồng lái Studio", "Timer & sound", "Đồng hồ và âm thanh"),
                    HubFeatureItem(HubDestination.ROADMAP, "⚑", "Roadmap", "Roadmap", "Plan your day", "Lộ trình trong ngày"),
                    HubFeatureItem(
                        destination = HubDestination.ROOM_3D,
                        icon = "🏠",
                        titleEn = "3D Room & Music",
                        titleVi = "Phòng 3D & Nhạc",
                        subtitleEn = "GateBuddy + DJ",
                        subtitleVi = "GateBuddy & YouTube",
                        badgeEn = "Web",
                        badgeVi = "Web",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.CHILL,
                        icon = "🌬️",
                        titleEn = "Chill Lounge",
                        titleVi = "Trạm xả hơi",
                        subtitleEn = "2048, Memory, Breath",
                        subtitleVi = "2048, Thẻ nhớ, Thở",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.SOUNDSCAPE,
                        icon = "🎧",
                        titleEn = "Soundscapes",
                        titleVi = "Âm thanh nền",
                        subtitleEn = "Rain & brown noise",
                        subtitleVi = "Mưa rơi, ồn nâu",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.MOTIVATION,
                        icon = "⚡",
                        titleEn = "Motivation station",
                        titleVi = "Trạm động lực",
                        subtitleEn = "Videos, images & reminders",
                        subtitleVi = "Video, ảnh và lời nhắc",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.MOOD_RECOVERY,
                        icon = "🔥",
                        titleEn = "Evening Clutch",
                        titleVi = "Lấy lại mood tối",
                        subtitleEn = "Roulette & 3 steps",
                        subtitleVi = "3 bước siêu nhỏ",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.AI_ASSISTANT,
                        icon = "🤖",
                        titleEn = "GateBot AI",
                        titleVi = "Trợ lý GateBot",
                        subtitleEn = "Break down tasks",
                        subtitleVi = "Chia nhỏ nhiệm vụ",
                    ),
                ),
            ),
            HubGroup(
                titleEn = "Discover & System",
                titleVi = "Khám phá & Hệ thống",
                accent = Color(0xFF8B5CF6),
                items = listOf(
                    HubFeatureItem(
                        destination = HubDestination.DISCOVER_REPLAY,
                        icon = "✨",
                        titleEn = "Daily Replay",
                        titleVi = "Tóm tắt ngày",
                        subtitleEn = "Review wins",
                        subtitleVi = "Nhìn lại thành quả",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.DISCOVER_LETTERS,
                        icon = "💌",
                        titleEn = "Time Capsules",
                        titleVi = "Thư tương lai",
                        subtitleEn = "Unlock later",
                        subtitleVi = "Mở khóa sau",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.DISCOVER_JAR,
                        icon = "🏺",
                        titleEn = "Victory Jar",
                        titleVi = "Hũ chiến thắng",
                        subtitleEn = "Save small wins",
                        subtitleVi = "Lưu chiến thắng",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.SCRATCHPAD,
                        icon = "📝",
                        titleEn = "Brain Dump",
                        titleVi = "Sổ nháp nhanh",
                        subtitleEn = "Capture ideas",
                        subtitleVi = "Ghi nhanh ý tưởng",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.DEVICES,
                        icon = "💻",
                        titleEn = "Devices",
                        titleVi = "Thiết bị",
                        subtitleEn = "Windows & Android",
                        subtitleVi = "Quản lý thiết bị",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.THEME_PICKER,
                        icon = "🎨",
                        titleEn = "Themes",
                        titleVi = "Giao diện",
                        subtitleEn = "Color and style",
                        subtitleVi = "Màu sắc và phong cách",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.SETTINGS_SETUP,
                        icon = "⚙️",
                        titleEn = "Settings",
                        titleVi = "Cài đặt",
                        subtitleEn = "Account and permissions",
                        subtitleVi = "Tài khoản và quyền",
                    ),
                    HubFeatureItem(
                        destination = HubDestination.WEB_HOME,
                        icon = "🌐",
                        titleEn = "Full Web App",
                        titleVi = "Trình duyệt Web",
                        subtitleEn = "Open FocusGate Web",
                        subtitleVi = "Mở toàn bộ Web",
                        badgeEn = "Web",
                        badgeVi = "Web",
                    ),
                ),
            ),
        )
    }

    val spotlightCards = listOf(
        Triple(HubDestination.MOTIVATION, "⚡", tr("Motivation", "Trạm động lực")) to Color(0xFFF97316),
        Triple(HubDestination.ROOM_3D, "🏠", tr("3D Room", "Phòng 3D")) to Color(0xFF10B981),
        Triple(HubDestination.LUCKY_DICE, "🎲", tr("Lucky Dice", "Tài Xỉu ×2")) to Color(0xFFF59E0B),
        Triple(HubDestination.MOOD_RECOVERY, "🔥", tr("Mood Reset", "Hồi Mood")) to Color(0xFFEC4899),
    )

    val config = LocalConfiguration.current
    val columns = when {
        config.screenWidthDp < 360 || LocalDensity.current.fontScale > 1.2f -> 1
        else -> 2
    }
    fun searchable(value: String) = java.text.Normalizer.normalize(value.lowercase(), java.text.Normalizer.Form.NFD)
        .replace(Regex("\\p{M}+"), "").replace('đ', 'd')
    val q = searchable(query.trim())
    val results = if (q.isBlank()) groups else groups.mapNotNull { group ->
        val matching = group.items.filter { item ->
            listOf(item.titleVi, item.titleEn, item.subtitleVi, item.subtitleEn).any { searchable(it).contains(q) }
        }
        if (matching.isEmpty()) null else group.copy(items = matching)
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(max = 720.dp)
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp, vertical = 6.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(
                tr("More", "Thêm"), modifier = Modifier.weight(1f),
                style = MaterialTheme.typography.headlineSmall,
                fontWeight = FontWeight.SemiBold,
            )
            if (onDismiss != null) {
                IconButton(onClick = onDismiss) {
                    Icon(
                        Icons.Default.Close,
                        contentDescription = tr("Close menu", "Đóng bảng Thêm"),
                    )
                }
            }
        }
        // On older Android versions a sheet can autofocus its first text field and cover the shortcuts.
        val searchLabel = tr("Search features", "Tìm tính năng")
        if (editingSearch || query.isNotEmpty()) {
            val focus = remember { FocusRequester() }
            OutlinedTextField(
                value = query,
                onValueChange = { query = it },
                singleLine = true,
                label = { Text(searchLabel) },
                leadingIcon = { Icon(Icons.Default.Search, contentDescription = null) },
                trailingIcon = {
                    if (query.isNotEmpty()) TextButton(onClick = { query = "" }) { Text(tr("Clear", "Xóa")) }
                },
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth().focusRequester(focus),
            )
            LaunchedEffect(editingSearch) {
                if (editingSearch) focus.requestFocus()
            }
        } else {
            Surface(
                onClick = { editingSearch = true },
                shape = RoundedCornerShape(16.dp),
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
            ) {
                Row(
                    Modifier.fillMaxWidth().heightIn(min = 56.dp).padding(horizontal = 14.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Default.Search, contentDescription = null)
                    Text(searchLabel)
                }
            }
        }

        if (q.isBlank()) {
            Surface(
                modifier = Modifier.fillMaxWidth(),
                shape = MaterialTheme.shapes.large,
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.onSurface.copy(.08f)),
                onClick = {
                    haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                    onSelect(HubDestination.RANK)
                },
            ) {
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .padding(14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    if (rankTier != null && columns > 1) RankCrest(
                        tier = rankTier,
                        modifier = Modifier.size(44.dp),
                    )
                    Column(
                        modifier = Modifier.weight(1f),
                        verticalArrangement = Arrangement.spacedBy(4.dp),
                    ) {
                        Column {
                            Text(
                                text = rankTier?.let { RankLabels.tierWithDivision(it, rankProgressPct, isVi) } ?: tr("Life Rank", "Xếp hạng"),
                                style = MaterialTheme.typography.titleSmall,
                                fontWeight = FontWeight.Bold,
                            )
                            Text(
                                text = rankXp?.let { "$it XP" } ?: tr("View details", "Xem chi tiết"),
                                style = MaterialTheme.typography.labelMedium,
                                color = MaterialTheme.colorScheme.primary,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                        if (rankTier != null) LinearProgressIndicator(
                            progress = { (rankProgressPct / 100f).coerceIn(0f, 1f) },
                            modifier = Modifier
                                .fillMaxWidth()
                                .height(6.dp)
                                .clip(RoundedCornerShape(999.dp)),
                        )
                    }
                    Surface(
                        modifier = Modifier.widthIn(max = 116.dp),
                        shape = RoundedCornerShape(18.dp),
                        color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.75f),
                    ) {
                        Text(
                            text = if (android.os.Build.VERSION.SDK_INT >= 31) "🪙 $coinBalance" else tr("$coinBalance coins", "$coinBalance xu"),
                            style = MaterialTheme.typography.labelMedium,
                            fontWeight = FontWeight.Bold,
                            color = MaterialTheme.colorScheme.onPrimaryContainer,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                        )
                    }
                }
            }

            LazyRow(
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(vertical = 2.dp),
            ) {
                items(spotlightCards) { (entry, accent) ->
                    val (dest, icon, label) = entry
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = accent.copy(alpha = 0.14f),
                        border = BorderStroke(1.dp, accent.copy(alpha = 0.35f)),
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onSelect(dest)
                        },
                    ) {
                        Row(
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(icon, style = MaterialTheme.typography.titleSmall)
                            Text(
                                text = label,
                                style = MaterialTheme.typography.labelLarge,
                                fontWeight = FontWeight.Bold,
                            )
                        }
                    }
                }
            }
        }

        if (results.isEmpty()) {
            Text(tr("No matches. Try another keyword.", "Không tìm thấy tính năng. Hãy thử từ khóa khác."), style = MaterialTheme.typography.bodyMedium)
        }
        results.forEach { group ->
            val filtered = group.items
            if (filtered.isNotEmpty()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        text = tr(group.titleEn, group.titleVi),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.semantics { heading() },
                    )
                    filtered.chunked(columns).forEach { rowItems ->
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            rowItems.forEach { item ->
                                Surface(
                                    modifier = Modifier.weight(1f),
                                    shape = RoundedCornerShape(20.dp),
                                    color = MaterialTheme.colorScheme.surface,
                                    border = BorderStroke(
                                        1.dp,
                                        MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.65f),
                                    ),
                                    onClick = {
                                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                        onSelect(item.destination)
                                    },
                                ) {
                                    Column(
                                        modifier = Modifier.padding(12.dp),
                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Row(
                                            modifier = Modifier.fillMaxWidth(),
                                            horizontalArrangement = Arrangement.SpaceBetween,
                                            verticalAlignment = Alignment.CenterVertically,
                                        ) {
                                            Box(
                                                modifier = Modifier
                                                    .size(34.dp)
                                                    .clip(CircleShape)
                                                    .background(group.accent.copy(alpha = 0.14f)),
                                                contentAlignment = Alignment.Center,
                                            ) {
                                                Text(
                                                    text = item.icon,
                                                    style = MaterialTheme.typography.titleSmall,
                                                )
                                            }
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
                                            style = MaterialTheme.typography.titleSmall,
                                            fontWeight = FontWeight.SemiBold,
                                        )
                                        Text(
                                            text = tr(item.subtitleEn, item.subtitleVi),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                            if (rowItems.size < columns) {
                                Spacer(modifier = Modifier.weight(1f))
                            }
                        }
                    }
                }
            }
        }

        Spacer(Modifier.height(26.dp))
    }
}
