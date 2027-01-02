package com.focusgate.app.ui

import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.foundation.layout.heightIn

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Card
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

internal enum class DiscoverTab { JAR, LETTERS, REPLAY }

private val DISCOVER_TABS = listOf(
    DiscoverTab.JAR to ("🏺 Hũ" to "🏺 Jar"),
    DiscoverTab.LETTERS to ("✉️ Thư" to "✉️ Letters"),
    DiscoverTab.REPLAY to ("🎬 Phim" to "🎬 Replay"),
)

/**
 * Discover entry card on the Today tab: Victory Jar, Time Capsules and 7-Day Replay.
 * All data comes from `/api/agent/discover*` (bearer token, no user id sent).
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
internal fun DiscoverCard(isVi: Boolean, initialTab: DiscoverTab? = null) {
    var tab by remember { mutableStateOf<DiscoverTab?>(initialTab) }
    LaunchedEffect(initialTab) {
        if (initialTab != null) tab = initialTab
    }

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp),
        shape = RoundedCornerShape(18.dp),
    ) {
        Column(modifier = Modifier.padding(horizontal = 14.dp, vertical = 12.dp)) {
            Text(
                text = if (isVi) "✨ Khám phá" else "✨ Discover",
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.Bold,
                color = MaterialTheme.colorScheme.primary,
            )
            Spacer(Modifier.height(4.dp))
            Text(
                text = if (isVi) {
                    "Hũ chiến thắng, lá thư tương lai và thước phim 7 ngày."
                } else {
                    "Victory Jar, future letters and your 7-day replay."
                },
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                DISCOVER_TABS.forEach { (item, labels) ->
                    DiscoverChip(
                        label = if (isVi) labels.first else labels.second,
                        selected = false,
                        modifier = Modifier.weight(1f),
                        onClick = { tab = item },
                    )
                }
            }
        }
    }

    val current = tab
    if (current != null) {
        ModalBottomSheet(onDismissRequest = { tab = null }) {
            when (current) {
                DiscoverTab.JAR -> VictoryJarSheetContent(isVi)
                DiscoverTab.LETTERS -> TimeCapsulesSheetContent(isVi)
                DiscoverTab.REPLAY -> ReplaySheetContent(isVi)
            }
        }
    }
}

@Composable
internal fun DiscoverChip(
    label: String,
    selected: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Surface(
        modifier = modifier.heightIn(min = 48.dp).semantics { this.selected = selected },
        shape = RoundedCornerShape(24.dp),
        color = if (selected) {
            MaterialTheme.colorScheme.primaryContainer
        } else {
            MaterialTheme.colorScheme.surfaceContainerHighest
        },
        onClick = onClick,
    ) {
        Text(
            text = label,
            modifier = Modifier.padding(horizontal = 8.dp, vertical = 12.dp),
            style = MaterialTheme.typography.labelLarge,
            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
            color = if (selected) {
                MaterialTheme.colorScheme.onPrimaryContainer
            } else {
                MaterialTheme.colorScheme.onSurface
            },
            maxLines = 1,
            softWrap = false,
        )
    }
}

/** One-line status row (success or error) with an optional retry button. */
@Composable
internal fun SheetNotice(
    text: String?,
    isError: Boolean = false,
    retryLabel: String? = null,
    onRetry: (() -> Unit)? = null,
) {
    if (text == null) return
    Spacer(Modifier.height(8.dp))
    Text(
        text = text,
        style = MaterialTheme.typography.labelSmall,
        color = if (isError) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary,
    )
    if (retryLabel != null && onRetry != null) {
        TextButton(onClick = onRetry) { Text(retryLabel) }
    }
}

/** Dim single-line hint, used for loading and empty states. */
@Composable
internal fun SheetHint(text: String) {
    Text(
        text = text,
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

/** Rounded card that wraps one list entry inside a Discover sheet. */
@Composable
internal fun DiscoverRow(content: @Composable ColumnScope.() -> Unit) {
    Surface(
        shape = MaterialTheme.shapes.medium,
        color = MaterialTheme.colorScheme.surface,
        border = androidx.compose.foundation.BorderStroke(1.dp, MaterialTheme.colorScheme.onSurface.copy(.09f)),
        modifier = Modifier.fillMaxWidth(),
    ) {
        Column(modifier = Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(4.dp), content = content)
    }
}

/** Turns a Discover error token from the API into a short message. */
internal fun discoverErrorText(code: String, isVi: Boolean): String = when (code) {
    "network_error", "sync_error" -> if (isVi) "Không kết nối được máy chủ." else "Cannot reach the server."
    "not_signed_in" -> if (isVi) "Hãy đăng nhập ở tab Web trước." else "Sign in from the Web tab first."
    "HTTP 401" ->
        if (isVi) {
            "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
        } else {
            "Your session has expired. Please sign in again."
        }
    "invalid_victory_note_body" ->
        if (isVi) "Lời ghi nhớ cần từ 1 đến 280 ký tự." else "Victory notes need between 1 and 280 characters."
    "victory_note_not_found" ->
        if (isVi) "Không tìm thấy ghi chú này." else "That victory note could not be found."
    "body_too_short", "body_too_long" ->
        if (isVi) "Lá thư cần từ 20 đến 1200 ký tự." else "Letters need between 20 and 1200 characters."
    "invalid_unlock_date" -> if (isVi) "Hãy chọn ngày mở thư hợp lệ." else "Choose a valid unlock date."
    "date_in_past" -> if (isVi) "Ngày mở thư phải sau hôm nay." else "The unlock date must be after today."
    "date_too_far" ->
        if (isVi) "Ngày mở thư phải nằm trong vòng 730 ngày." else "Choose an unlock date within 730 days."
    "invalid_focus_target" ->
        if (isVi) "Số phút tập trung phải từ 30 đến 5000." else "Focus minutes must be between 30 and 5000."
    "invalid_unlock_kind" ->
        if (isVi) "Hãy chọn một điều kiện mở thư hợp lệ." else "Choose a valid unlock condition."
    "invalid_unlock_condition" ->
        if (isVi) "Mỗi lá thư chỉ dùng một điều kiện mở." else "A letter can only have one unlock condition."
    "time_capsule_locked" -> if (isVi) {
        "Lá thư vẫn đang niêm phong. Hãy quay lại khi điều kiện mở đã hoàn tất."
    } else {
        "This letter is still sealed. Come back when its unlock condition is complete."
    }
    "time_capsule_not_found" ->
        if (isVi) "Không tìm thấy lá thư này." else "That letter could not be found."
    "discover_sync_unavailable" -> if (isVi) {
        "Tính năng đang chờ đồng bộ cơ sở dữ liệu. Vui lòng thử lại khi đồng bộ hoàn tất."
    } else {
        "This feature is waiting for database sync. Please try again once the sync finishes."
    }
    else -> if (isVi) {
        "Không thể hoàn tất thao tác. Vui lòng thử lại."
    } else {
        "Could not complete that action. Please try again."
    }
}
