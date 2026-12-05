package com.focusgate.app.ui.rank

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.focusgate.app.rank.RankBossInfo
import com.focusgate.app.rank.RankChallengesInfo

/**
 * Quest, boss and latest-unlock line for the native Rank card (Phase 8).
 *
 * Counts, boss progress and paid XP come from the server payload. A missing
 * boss (new season, no cruise yet) renders as an explicit "no boss" line, not
 * as zero progress, and an empty unlock list renders nothing.
 */
@Composable
fun RankChallengeSummary(
    challenges: RankChallengesInfo,
    boss: RankBossInfo?,
    latestUnlock: String?,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    Column(modifier = modifier.fillMaxWidth()) {
        Row(modifier = Modifier.fillMaxWidth()) {
            Text(
                text = if (isVi) "Nhiệm vụ ngày" else "Daily quests",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = "${challenges.dailyCompleted}/${challenges.dailyTotal}",
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }
        Spacer(Modifier.height(3.dp))
        Row(modifier = Modifier.fillMaxWidth()) {
            Text(
                text = if (isVi) "Nhiệm vụ tuần" else "Weekly quests",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.weight(1f),
            )
            Text(
                text = "${challenges.weeklyCompleted}/${challenges.weeklyTotal}",
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.SemiBold,
                color = MaterialTheme.colorScheme.onSurface,
            )
        }

        Spacer(Modifier.height(6.dp))
        if (boss == null) {
            Text(
                text = if (isVi) "Chưa có trùm mùa này" else "No season boss yet",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            val bossTitle = boss.titleVi?.takeIf { isVi && it.isNotBlank() } ?: boss.title
            val bossLabel = if (isVi) {
                "$bossTitle: ${boss.progress}/${boss.target} phút, ${boss.percent}%"
            } else {
                "$bossTitle: ${boss.progress} of ${boss.target} minutes, ${boss.percent}%"
            }
            Column(modifier = Modifier.semantics { contentDescription = bossLabel }) {
                Row(modifier = Modifier.fillMaxWidth()) {
                    Text(
                        text = bossTitle,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f),
                    )
                    Spacer(Modifier.width(6.dp))
                    Text(
                        text = "${boss.percent}%",
                        style = MaterialTheme.typography.labelSmall,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.onSurface,
                    )
                }
                Spacer(Modifier.height(3.dp))
                RankProgressIndicator(
                    percent = boss.percent,
                    label = bossLabel,
                    showLabel = false,
                )
            }
        }

        if (!latestUnlock.isNullOrBlank()) {
            Spacer(Modifier.height(6.dp))
            Text(
                text = latestUnlock,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 2,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}
