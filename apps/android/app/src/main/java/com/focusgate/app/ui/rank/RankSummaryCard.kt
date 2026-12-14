package com.focusgate.app.ui.rank

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.focusgate.app.rank.RankSnapshot

/**
 * Compact, read-only LIFE RANK card on the Android home screen (Phase 8).
 *
 * Design intent: LIFE RANK is a companion surface, not the product. The card is
 * one short block under the gate hero — tier, season XP, progress to the next
 * tier, days left, equipped badge/title, then quests, boss and the newest
 * unlock. The full experience stays on the web `/rank` dashboard, reachable
 * through "Open web rank".
 *
 * Every number comes from [snapshot]. The card never computes XP locally, never
 * shows a placeholder percentage for a state the server did not send, and never
 * presents a cached snapshot as live: `stale` adds an explicit badge and the
 * last sync time.
 */
@Composable
fun RankSummaryCard(
    snapshot: RankSnapshot?,
    isVi: Boolean,
    loading: Boolean,
    stale: Boolean,
    errorMessage: String?,
    lastSyncLabel: String?,
    onRefresh: () -> Unit,
    onOpenWeb: () -> Unit,
    modifier: Modifier = Modifier,
    statusKind: RankStatusKind = RankStatusKind.NONE,
) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val haptic = LocalHapticFeedback.current
    val activeTier = snapshot?.tier?.tier
    val activeTierColor = activeTier?.let { RankLabels.tierColor(it) }
    val isChallenger = activeTier == "challenger"
    val cardBorderColor = when {
        isChallenger -> Color(0xFF38BDF8).copy(alpha = 0.55f)
        activeTierColor != null -> activeTierColor.copy(alpha = 0.30f)
        else -> MaterialTheme.colorScheme.outline.copy(alpha = 0.35f)
    }
    val cardGradientModifier = when {
        isChallenger -> Modifier.background(
            Brush.linearGradient(
                colors = listOf(
                    Color(0xFFF59E0B).copy(alpha = 0.14f),
                    Color(0xFF38BDF8).copy(alpha = 0.08f),
                    Color.Transparent,
                ),
            ),
        )
        activeTierColor != null -> Modifier.background(
            Brush.verticalGradient(
                colors = listOf(
                    activeTierColor.copy(alpha = 0.10f),
                    Color.Transparent,
                ),
            ),
        )
        else -> Modifier
    }

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(20.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        border = BorderStroke(1.dp, cardBorderColor),
    ) {
        Column(
            modifier = cardGradientModifier.padding(horizontal = 14.dp, vertical = 12.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    text = tr("LIFE RANK", "LIFE RANK"),
                    style = MaterialTheme.typography.labelSmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                if (stale && snapshot != null) {
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = tr("offline · saved data", "ngoại tuyến · dữ liệu đã lưu"),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.error,
                        modifier = Modifier.semantics {
                            contentDescription = if (isVi) {
                                "Đang hiển thị dữ liệu LIFE RANK đã lưu, không phải dữ liệu mới nhất"
                            } else {
                                "Showing saved LIFE RANK data, not the latest state"
                            }
                        },
                    )
                } else if (snapshot != null && !lastSyncLabel.isNullOrBlank()) {
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = "● $lastSyncLabel",
                        style = MaterialTheme.typography.labelSmall,
                        color = Color(0xFF10B981),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
                Spacer(Modifier.weight(1f))
                TextButton(
                    onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        onRefresh()
                    },
                    enabled = !loading,
                ) {
                    Text(
                        text = if (loading) tr("Refreshing…", "Đang tải…") else tr("Refresh", "Làm mới"),
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }

            when {
                snapshot == null && loading -> {
                    Text(
                        text = tr("Loading your rank…", "Đang tải hạng của bạn…"),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                snapshot == null && statusKind == RankStatusKind.REVOKED -> {
                    Text(
                        text = tr(
                            "This device was revoked.",
                            "Thiết bị này đã bị thu hồi.",
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Medium,
                        color = MaterialTheme.colorScheme.error,
                    )
                    Text(
                        text = tr(
                            "Sign in and register this device again to view LIFE RANK.",
                            "Hãy đăng nhập và đăng ký lại thiết bị để xem LIFE RANK.",
                        ),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                snapshot == null && statusKind == RankStatusKind.UNAUTHORIZED -> {
                    Text(
                        text = tr(
                            "Session expired — sign in again.",
                            "Phiên đăng nhập đã hết hạn — vui lòng đăng nhập lại.",
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Medium,
                        color = MaterialTheme.colorScheme.error,
                    )
                    if (errorMessage != null) {
                        Text(
                            text = errorMessage,
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }

                snapshot == null && errorMessage != null -> {
                    Text(
                        text = tr(
                            "Rank is unavailable right now.",
                            "Hiện chưa tải được LIFE RANK.",
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        fontWeight = FontWeight.Medium,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                    Text(
                        text = errorMessage,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                    )
                }

                snapshot == null -> {
                    Text(
                        text = tr(
                            "Sign in to see your LIFE RANK progress.",
                            "Đăng nhập để xem tiến độ LIFE RANK.",
                        ),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }

                else -> {
                    RankCardContent(
                        snapshot = snapshot,
                        isVi = isVi,
                        errorMessage = errorMessage,
                        lastSyncLabel = lastSyncLabel,
                    )
                }
            }

            if (snapshot != null) {
                Spacer(Modifier.height(4.dp))
                Row(verticalAlignment = Alignment.CenterVertically) {
                    if (lastSyncLabel != null) {
                        Text(
                            text = tr("Updated $lastSyncLabel", "Cập nhật $lastSyncLabel"),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Spacer(Modifier.weight(1f))
                    TextButton(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            onOpenWeb()
                        },
                    ) {
                        Text(
                            text = tr("Open web rank", "Mở LIFE RANK trên web"),
                            style = MaterialTheme.typography.labelSmall,
                            maxLines = 1,
                            softWrap = false,
                        )
                    }
                }
            }
        }
    }
}

@Composable
private fun RankCardContent(
    snapshot: RankSnapshot,
    isVi: Boolean,
    errorMessage: String?,
    lastSyncLabel: String?,
) {
    val tr = { en: String, vi: String -> if (isVi) vi else en }
    val tierColor = RankLabels.tierColor(snapshot.tier.tier)
    val tierLabel = RankLabels.tierWithDivision(
        snapshot.tier.tier,
        snapshot.tier.percentToNextTier,
        isVi,
    )
    val season = snapshot.season

    Row(verticalAlignment = Alignment.CenterVertically) {
        val isChallenger = snapshot.tier.tier == "challenger"
        Surface(
            shape = CircleShape,
            color = tierColor.copy(alpha = if (isChallenger) 0.20f else 0.14f),
            border = BorderStroke(
                width = if (isChallenger) 1.5.dp else 1.dp,
                color = if (isChallenger) Color(0xFF38BDF8).copy(alpha = 0.72f) else tierColor.copy(alpha = 0.45f),
            ),
            modifier = Modifier
                .size(52.dp)
                .semantics {
                    contentDescription = if (isVi) {
                        "Hạng hiện tại: $tierLabel"
                    } else {
                        "Current tier: $tierLabel"
                    }
                },
        ) {
            Box(contentAlignment = Alignment.Center) {
                RankCrest(
                    tier = snapshot.tier.tier,
                    contentDescription = tierLabel,
                    modifier = Modifier
                        .width(38.dp)
                        .height(28.dp),
                )
            }
        }
        Spacer(Modifier.width(12.dp))
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = tierLabel,
                style = MaterialTheme.typography.titleSmall,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurface,
            )
            Text(
                text = tr(
                    "${snapshot.seasonXp} season XP · ${snapshot.lifetimeXp} lifetime",
                    "${snapshot.seasonXp} XP mùa này · ${snapshot.lifetimeXp} trọn đời",
                ),
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
        if (season != null) {
            Column(horizontalAlignment = Alignment.End) {
                Text(
                    text = "${season.remainingDays}",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.SemiBold,
                    color = MaterialTheme.colorScheme.onSurface,
                )
                Text(
                    text = tr("days left", "ngày còn lại"),
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }

    Spacer(Modifier.height(10.dp))
    val nextTier = snapshot.tier.nextTier?.takeUnless { snapshot.tier.isMaxTier }
    val progressLabel = when {
        nextTier == null ->
            tr("Top tier reached", "Đã đạt hạng cao nhất")
        else -> {
            val next = RankLabels.tier(nextTier, isVi)
            val remaining = snapshot.tier.xpToNextTier ?: 0
            val daysLeft = snapshot.season?.remainingDays ?: 0
            val paceSuffix = if (remaining > 0 && daysLeft > 0) {
                val perDay = ((remaining + daysLeft - 1) / daysLeft).coerceAtLeast(1)
                tr(" · ~$perDay XP/day", " · ~$perDay XP/ngày")
            } else {
                ""
            }
            tr(
                "$remaining XP to $next$paceSuffix",
                "Còn $remaining XP lên $next$paceSuffix",
            )
        }
    }
    RankProgressIndicator(
        percent = snapshot.tier.percentToNextTier,
        label = progressLabel,
        color = tierColor,
        showLabel = false,
    )
    Spacer(Modifier.height(6.dp))
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(
            text = progressLabel,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.Medium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1,
            overflow = TextOverflow.Ellipsis,
            modifier = Modifier.weight(1f),
        )
        if (nextTier != null) {
            val nextColor = RankLabels.tierColor(nextTier)
            Spacer(Modifier.width(8.dp))
            Surface(
                shape = RoundedCornerShape(999.dp),
                color = nextColor.copy(alpha = 0.12f),
                border = BorderStroke(0.75.dp, nextColor.copy(alpha = 0.32f)),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    RankCrest(
                        tier = nextTier,
                        modifier = Modifier
                            .width(15.dp)
                            .height(12.dp),
                    )
                    Spacer(Modifier.width(4.dp))
                    Text(
                        text = RankLabels.tier(nextTier, isVi),
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = nextColor,
                        maxLines = 1,
                        softWrap = false,
                    )
                }
            }
        }
    }

    val badgeTitle = snapshot.badge?.let { if (isVi) it.titleVi ?: it.title else it.title }
    val equippedTitle = snapshot.title?.let { if (isVi) it.titleVi ?: it.title else it.title }
    if (badgeTitle != null || equippedTitle != null) {
        Spacer(Modifier.height(8.dp))
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (badgeTitle != null) {
                Text(
                    text = "${snapshot.badge?.icon ?: "✦"} $badgeTitle",
                    style = MaterialTheme.typography.labelMedium,
                    fontWeight = FontWeight.Medium,
                    color = RankLabels.parseColor(snapshot.badge?.color)
                        ?: MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.semantics {
                        contentDescription = if (isVi) {
                            "Huy hiệu đang dùng: $badgeTitle"
                        } else {
                            "Equipped badge: $badgeTitle"
                        }
                    },
                )
            }
            if (badgeTitle != null && equippedTitle != null) Spacer(Modifier.width(10.dp))
            if (equippedTitle != null) {
                Text(
                    text = equippedTitle,
                    style = MaterialTheme.typography.labelMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }

    Spacer(Modifier.height(10.dp))
    RankDomainMiniGrid(domains = snapshot.domains, isVi = isVi)

    Spacer(Modifier.height(10.dp))
    val latestUnlock = snapshot.recentAchievements.firstOrNull()?.let { activity ->
        val title = if (isVi) activity.achievementTitleVi ?: activity.achievementTitle else activity.achievementTitle
        tr("Latest unlock: $title", "Mở khóa mới nhất: $title")
    }
    RankChallengeSummary(
        challenges = snapshot.challenges,
        boss = snapshot.boss,
        latestUnlock = latestUnlock,
        isVi = isVi,
    )

    if (errorMessage != null && lastSyncLabel != null) {
        Spacer(Modifier.height(6.dp))
        Text(
            text = tr(
                "Refresh failed — showing saved data.",
                "Làm mới thất bại — đang hiển thị dữ liệu đã lưu.",
            ),
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.error,
        )
    }
}
