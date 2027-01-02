package com.focusgate.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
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
import com.focusgate.app.util.MotivationCard
import com.focusgate.app.util.MotivationKind
import com.focusgate.app.util.MotivationNudge
import com.focusgate.app.util.MotivationSnapshot
import com.focusgate.app.util.MotivationStationClient
import com.focusgate.app.util.MotivationStationEngine
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Trạm động lực (Inspiration Station) inside the GateBuddy room.
 *
 * Mirrors the web tab: paste a link, the phone recognises the source, the card
 * opens in the right app (YouTube plays in the YouTube app / browser), plus the
 * one-card-a-day nudge and 🎲 "Liều động lực". Cards and the daily nudge live on
 * the server, so the phone and the web station never disagree.
 *
 * No image picker in this phase: the plan keeps native uploads out (no Coil /
 * picker dependency), so images are added by pasting an image URL.
 */
@Composable
fun MotivationStationSheetContent(
    isVi: Boolean,
    onDismiss: () -> Unit,
    onWebLibrary: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var snapshot by remember { mutableStateOf<MotivationSnapshot?>(null) }
    var nudge by remember { mutableStateOf<MotivationNudge?>(null) }
    var loading by remember { mutableStateOf(true) }
    var busyKey by remember { mutableStateOf<String?>(null) }
    var message by remember { mutableStateOf<String?>(null) }
    var filter by rememberSaveable { mutableStateOf<MotivationKind?>(null) }
    var link by rememberSaveable { mutableStateOf("") }
    var title by rememberSaveable { mutableStateOf("") }
    var note by rememberSaveable { mutableStateOf("") }
    var tagsInput by rememberSaveable { mutableStateOf("") }
    var pinned by rememberSaveable { mutableStateOf(false) }
    var query by rememberSaveable { mutableStateOf("") }
    var pinnedOnly by rememberSaveable { mutableStateOf(false) }
    var adding by rememberSaveable { mutableStateOf(false) }
    var drawnId by remember { mutableStateOf<String?>(null) }
    var playerCard by remember { mutableStateOf<MotivationCard?>(null) }
    var playerTarget by remember { mutableStateOf<String?>(null) }

    fun offlineMessage(): String =
        MotivationStationClient.lastSyncError?.let { if (isVi) "Lỗi: $it" else "Error: $it" }
            ?: (if (isVi) "Không tải được trạm (cần đăng nhập / mạng)." else "Could not reach the station (sign in / network).")

    fun applySnapshot(next: MotivationSnapshot?) {
        if (next == null) {
            message = offlineMessage()
            return
        }
        snapshot = next
        message = null
    }

    var retry by remember { mutableStateOf(0) }
    LaunchedEffect(retry) {
        nudge = withContext(Dispatchers.IO) { MotivationStationClient.fetchNudge(context) }
    }

    LaunchedEffect(retry) {
        loading = true
        message = null
        snapshot = null
        drawnId = null
        val next = withContext(Dispatchers.IO) {
            MotivationStationClient.fetchStation(context)
        }
        applySnapshot(next)
        loading = false
    }

    fun run(key: String, block: suspend () -> MotivationSnapshot?) {
        scope.launch {
            busyKey = key
            message = null
            val next = withContext(Dispatchers.IO) { block() }
            busyKey = null
            if (next != null) applySnapshot(next) else message = offlineMessage()
        }
    }

    /**
     * Plays the card inside the app (WebView) instead of leaving for TikTok or
     * the browser. Uploaded images have no public URL, so their signed URL is
     * resolved first; cards with neither a URL nor a file cannot be opened.
     */
    fun openCard(card: MotivationCard, markViewed: Boolean = true) {
        val path = card.storagePath?.takeIf { it.isNotBlank() }
        when {
            // Normal cards: the dialog picks the embed / page URL itself.
            card.url != null -> {
                playerTarget = null
                playerCard = card
            }
            path != null -> {
                scope.launch {
                    val signed = withContext(Dispatchers.IO) {
                        MotivationStationClient.fetchFileUrl(context, path)
                    }
                    if (signed != null) {
                        playerTarget = signed
                        playerCard = card
                    } else {
                        message = if (isVi) {
                            "Không mở được ảnh này (cần đăng nhập / mạng)."
                        } else {
                            "Could not open this image (sign in / network)."
                        }
                    }
                }
            }
            else -> return
        }
        if (markViewed) {
            scope.launch {
                val next = withContext(Dispatchers.IO) { MotivationStationClient.markViewed(context, card.id) }
                if (next != null) snapshot = next
            }
        }
    }

    fun save() {
        val parsed = MotivationStationEngine.parseLink(link)
        if (!parsed.ok) {
            message = MotivationStationEngine.errorMessage(parsed.error ?: "invalid_url", isVi)
            return
        }
        val clean = parsed.link!!
        val tags = MotivationStationEngine.normalizeTags(tagsInput)
        val finalTitle = title.trim().ifEmpty { MotivationStationEngine.defaultTitleFor(clean, isVi) }
        val problem = MotivationStationEngine.validateInput(
            title = finalTitle,
            url = clean.url,
            note = note,
            tags = tags,
            kind = clean.kind,
            provider = clean.provider,
        )
        if (problem != null) {
            message = MotivationStationEngine.errorMessage(problem, isVi)
            return
        }
        scope.launch {
            busyKey = "save"
            message = null
            val next = withContext(Dispatchers.IO) {
                MotivationStationClient.upsert(
                    context = context,
                    title = finalTitle,
                    url = clean.url,
                    kind = clean.kind,
                    provider = clean.provider,
                    note = note,
                    tags = tags,
                    pinned = pinned,
                )
            }
            busyKey = null
            if (next != null) {
                applySnapshot(next)
                link = ""
                title = ""
                note = ""
                tagsInput = ""
                pinned = false
                adding = false
                query = ""
                filter = null
                pinnedOnly = false
                message = if (isVi) "Đã lưu thẻ — mở lại bất cứ lúc nào." else "Card saved — come back to it anytime."
            } else {
                message = offlineMessage()
            }
        }
    }

    fun toggleNudge(enabled: Boolean) {
        scope.launch {
            busyKey = "nudge"
            val update = withContext(Dispatchers.IO) {
                MotivationStationClient.setNudgeEnabled(context, enabled)
            }
            busyKey = null
            if (update == null) {
                message = offlineMessage()
            } else {
                nudge = MotivationNudge(
                    card = nudge?.card,
                    shownToday = nudge?.shownToday ?: false,
                    nudgeEnabled = update.nudgeEnabled,
                )
                update.snapshot?.let { snapshot = it }
            }
        }
    }

    val current = snapshot
    val cards = remember(current, filter, pinnedOnly, query) {
        MotivationStationEngine.filterCards(current?.cards.orEmpty(), filter, pinnedOnly, query)
    }
    val drawn = cards.firstOrNull { it.id == drawnId }
    val parsedPreview = remember(link) {
        if (link.isBlank()) null else MotivationStationEngine.parseLink(link)
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .imePadding()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 18.dp, vertical = 10.dp),
        verticalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column {
            Text(
                text = if (isVi) "Trạm động lực" else "Motivation station",
                style = MaterialTheme.typography.titleMedium,
                fontWeight = FontWeight.Bold,
            )
            if (current != null) Text(
                text = MotivationStationEngine.summarize(
                    current.stats,
                    isVi,
                ),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                lineHeight = 14.sp,
            )
        }

        if (onWebLibrary != null) {
            androidx.compose.material3.OutlinedButton(
                onClick = onWebLibrary,
                enabled = busyKey == null,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (isVi) "Mở thư viện web để tải ảnh" else "Open web library to upload photos")
            }
        }

        // Card of the day + nudge switch
        val nudgeCard = nudge?.card
        if (nudgeCard != null) {
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.tertiaryContainer,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(horizontal = 12.dp, vertical = 10.dp)) {
                    Text(
                        text = if (isVi) "Thẻ hôm nay" else "Today's card",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.Bold,
                        color = MaterialTheme.colorScheme.primary,
                    )
                    Text(
                        text = "${nudgeCard.provider.emoji} ${nudgeCard.title}",
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 2,
                    )
                    nudgeCard.note?.let { text ->
                        Text(
                            text = text,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 2,
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth(),
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Button(
                            onClick = { openCard(nudgeCard) },
                            shape = RoundedCornerShape(10.dp),
                            enabled = nudgeCard.url != null,
                        ) {
                            Text(text = if (isVi) "Xem 30 giây" else "Watch 30s", style = MaterialTheme.typography.labelLarge)
                        }
                        if (nudge?.shownToday == false && nudge?.nudgeEnabled == true) {
                            Text(
                                text = if (isVi) "Sẽ nhắc lại mỗi ngày" else "Nudged once a day",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }
        Row(
            modifier = Modifier.fillMaxWidth(),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Text(
                text = if (isVi) "Nhắc 1 thẻ mỗi ngày" else "One card a day",
                style = MaterialTheme.typography.labelMedium,
            )
            Switch(
                checked = nudge?.nudgeEnabled ?: true,
                onCheckedChange = { toggleNudge(it) },
                enabled = busyKey == null && nudge != null,
            )
        }

        OutlinedTextField(
            value = query,
            onValueChange = { query = it.take(100) },
            label = { Text(if (isVi) "Tìm tiêu đề, ghi chú, #thẻ" else "Search titles, notes, #tags") },
            singleLine = true,
            modifier = Modifier.fillMaxWidth(),
        )

        // Filters
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            FilterChip(
                label = if (isVi) "Tất cả" else "All",
                selected = filter == null && !pinnedOnly,
                onClick = { filter = null; pinnedOnly = false; query = "" },
            )
            FilterChip(
                label = if (isVi) "Đã ghim" else "Pinned",
                selected = pinnedOnly,
                onClick = { pinnedOnly = !pinnedOnly },
            )
            MotivationKind.entries.forEach { kind ->
                FilterChip(
                    label = MotivationStationEngine.kindLabel(kind, isVi),
                    selected = filter == kind,
                    onClick = { filter = if (filter == kind) null else kind },
                )
            }
        }

        Button(
            onClick = { drawnId = MotivationStationEngine.drawCard(cards, drawnId)?.id },
            enabled = cards.isNotEmpty() && busyKey == null,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (isVi) "Lấy động lực ngẫu nhiên (${cards.size})" else "Draw a card (${cards.size})")
        }
        drawn?.let { card ->
            Surface(
                onClick = { openCard(card) },
                enabled = busyKey == null && (card.url != null || card.storagePath != null),
                color = MaterialTheme.colorScheme.primaryContainer,
                shape = RoundedCornerShape(16.dp),
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = (if (isVi) "Mở · " else "Open · ") + card.title,
                    modifier = Modifier.padding(16.dp),
                    fontWeight = FontWeight.SemiBold,
                )
            }
        }

        message?.let { text ->
            Surface(
                shape = RoundedCornerShape(10.dp),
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

        if (!loading && current == null) {
            Button(onClick = { retry++ }, enabled = busyKey == null) {
                Text(if (isVi) "Thử lại" else "Retry")
            }
        }
        if (loading) {
            Text(
                text = if (isVi) "Đang tải trạm động lực…" else "Loading the station…",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }

        androidx.compose.material3.OutlinedButton(
            onClick = { adding = !adding },
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (adding) {
                if (isVi) "Thu gọn" else "Collapse"
            } else {
                if (isVi) "+ Thêm video hoặc ảnh" else "+ Add a video or image"
            })
        }
        if (adding) {
            // Add form
            OutlinedTextField(
                value = link,
                onValueChange = { link = it.take(MotivationStationEngine.URL_MAX) },
                label = { Text(if (isVi) "Dán link video hoặc ảnh" else "Paste a video or image link") },
                placeholder = { Text("https://youtube.com/watch?v=…") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            parsedPreview?.let { preview ->
                Text(
                    text = preview.link?.let { parsed ->
                        "${MotivationStationEngine.providerLabel(parsed.provider, isVi)} · " +
                            "${MotivationStationEngine.kindLabel(parsed.kind, isVi)}" +
                            (parsed.videoId?.let { id -> " · $id" } ?: "")
                    } ?: MotivationStationEngine.errorMessage(preview.error ?: "invalid_url", isVi),
                    style = MaterialTheme.typography.labelSmall,
                    color = if (preview.ok) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
                    lineHeight = 14.sp,
                )
            }
            OutlinedTextField(
                value = title,
                onValueChange = { title = it.take(MotivationStationEngine.TITLE_MAX) },
                label = { Text(if (isVi) "Tiêu đề (bỏ trống để tự đặt)" else "Title (blank to auto-name)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = note,
                onValueChange = { note = it.take(MotivationStationEngine.NOTE_MAX) },
                label = { Text(if (isVi) "Vì sao nó quan trọng?" else "Why does it matter?") },
                modifier = Modifier.fillMaxWidth(),
            )
            OutlinedTextField(
                value = tagsInput,
                onValueChange = { tagsInput = it.take(120) },
                label = { Text(if (isVi) "Tag (cách nhau bằng dấu phẩy)" else "Tags (comma separated)") },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Text(text = if (isVi) "Ghim lên đầu" else "Pin to top", style = MaterialTheme.typography.labelMedium, modifier = Modifier.weight(1f))
                Switch(checked = pinned, onCheckedChange = { pinned = it })
                Button(
                    onClick = { save() },
                    shape = RoundedCornerShape(10.dp),
                    enabled = !loading && busyKey == null && link.isNotBlank(),
                ) {
                    Text(
                        text = if (busyKey == "save") {
                            if (isVi) "Đang lưu…" else "Saving…"
                        } else {
                            if (isVi) "Lưu thẻ" else "Save card"
                        },
                        style = MaterialTheme.typography.labelLarge,
                    )
                }
            }
        }

        // Cards
        if (current != null && cards.isEmpty() && !loading) {
            Text(
                text = if (isVi) {
                    "Chưa có thẻ phù hợp. Thử đổi bộ lọc hoặc thêm liên kết ở trên."
                } else {
                    "No matching cards. Change the filter or add a link above."
                },
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        cards.forEach { card ->
            Surface(
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.surfaceVariant,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp)) {
                    Text(
                        text = "${card.provider.emoji} ${card.title}",
                        style = MaterialTheme.typography.bodyMedium,
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 2,
                    )
                    Text(
                        text = buildString {
                            append(MotivationStationEngine.providerLabel(card.provider, isVi))
                            append(" · ")
                            append(MotivationStationEngine.kindLabel(card.kind, isVi))
                            append(" · ")
                            append(MotivationStationEngine.formatViewCount(card.viewCount, isVi))
                            append(" · ")
                            append(
                                MotivationStationEngine.formatLastViewed(
                                    card.lastViewedAtMs,
                                    System.currentTimeMillis(),
                                    isVi,
                                ),
                            )
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    card.note?.let { text ->
                        Text(
                            text = text,
                            style = MaterialTheme.typography.labelMedium,
                            maxLines = 2,
                        )
                    }
                    if (card.tags.isNotEmpty()) {
                        Text(
                            text = card.tags.joinToString(" ") { "#$it" },
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.primary,
                            maxLines = 1,
                        )
                    }
                    Row(
                        modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                        horizontalArrangement = Arrangement.spacedBy(4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Button(
                            onClick = { openCard(card) },
                            shape = RoundedCornerShape(10.dp),
                            enabled = busyKey == null && (card.url != null || card.storagePath != null),
                        ) {
                            val playable = MotivationStationEngine.embedUrl(card) != null ||
                                (card.kind != MotivationKind.IMAGE && card.url != null)
                            Text(
                                text = if (playable) {
                                    if (isVi) "Phát" else "Play"
                                } else {
                                    if (isVi) "Xem" else "View"
                                },
                                style = MaterialTheme.typography.labelLarge,
                            )
                        }
                        Button(
                            onClick = {
                                run("pin:${card.id}") {
                                    MotivationStationClient.setPinned(context, card.id, !card.pinned)
                                }
                            },
                            shape = RoundedCornerShape(10.dp),
                            enabled = busyKey == null,
                        ) {
                            Text(
                                text = if (card.pinned) {
                                    if (isVi) "Bỏ ghim" else "Unpin"
                                } else {
                                    if (isVi) "Ghim" else "Pin"
                                },
                                style = MaterialTheme.typography.labelLarge,
                            )
                        }
                        Button(
                            onClick = {
                                run("archive:${card.id}") {
                                    MotivationStationClient.archive(context, card.id, true)
                                }
                            },
                            shape = RoundedCornerShape(10.dp),
                            enabled = busyKey == null,
                        ) {
                            Text(text = if (isVi) "Ẩn" else "Hide", style = MaterialTheme.typography.labelLarge)
                        }
                    }
                }
            }
        }

        Text(
            text = if (isVi) {
                "Cùng một trạm với web: thẻ thêm trên máy tính hiện ở đây và ngược lại. Ảnh tải lên từ web vẫn mở được trên điện thoại."
            } else {
                "One station with the web: cards added on desktop show up here and vice versa. Images uploaded from the web still open on your phone."
            },
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            lineHeight = 14.sp,
        )

        Spacer(Modifier.height(4.dp))
        Button(
            onClick = onDismiss,
            shape = RoundedCornerShape(12.dp),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(text = if (isVi) "Đóng" else "Close", fontWeight = FontWeight.SemiBold)
        }
        Spacer(Modifier.height(10.dp))
    }

    playerCard?.let { card ->
        MotivationPlayerDialog(
            card = card,
            isVi = isVi,
            targetUrl = playerTarget,
            onDismiss = {
                playerCard = null
                playerTarget = null
            },
        )
    }
}

@Composable
private fun FilterChip(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    androidx.compose.material3.FilterChip(selected = selected, onClick = onClick, label = { Text(label) })
}
