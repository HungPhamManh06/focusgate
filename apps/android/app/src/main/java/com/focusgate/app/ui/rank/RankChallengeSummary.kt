package com.focusgate.app.ui.rank

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.focusgate.app.R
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
    val dailyComplete = challenges.dailyTotal > 0 && challenges.dailyCompleted >= challenges.dailyTotal
    val weeklyComplete = challenges.weeklyTotal > 0 && challenges.weeklyCompleted >= challenges.weeklyTotal

    Column(modifier = modifier.fillMaxWidth()) {
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            QuestStatPill(
                label = if (isVi) "Nhiệm vụ ngày" else "Daily quests",
                value = "${challenges.dailyCompleted}/${challenges.dailyTotal}",
                highlighted = dailyComplete,
                modifier = Modifier.weight(1f),
            )
            QuestStatPill(
                label = if (isVi) "Nhiệm vụ tuần" else "Weekly quests",
                value = "${challenges.weeklyCompleted}/${challenges.weeklyTotal}",
                highlighted = weeklyComplete,
                modifier = Modifier.weight(1f),
            )
        }

        Spacer(Modifier.height(8.dp))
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
            val bossRemaining = (boss.target - boss.progress).coerceAtLeast(0)
            val sprintHint = if (bossRemaining > 0 && boss.status != "defeated") {
                val sprints = ((bossRemaining + 24) / 25).coerceAtLeast(1)
                if (isVi) " · ~$sprints phiên" else " · ~$sprints sprints"
            } else {
                ""
            }
            val bossMinutes = if (isVi) {
                "${boss.progress}/${boss.target} phút$sprintHint"
            } else {
                "${boss.progress}/${boss.target}m$sprintHint"
            }
            Surface(
                modifier = Modifier
                    .fillMaxWidth()
                    .semantics { contentDescription = bossLabel },
                shape = RoundedCornerShape(12.dp),
                color = MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.36f),
                border = BorderStroke(
                    width = 0.75.dp,
                    color = MaterialTheme.colorScheme.outline.copy(alpha = 0.20f),
                ),
            ) {
                Row(
                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Image(
                        painter = painterResource(id = R.drawable.rank_boss),
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(34.dp)
                            .clip(CircleShape),
                    )
                    Spacer(Modifier.width(10.dp))
                    Column(modifier = Modifier.weight(1f)) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                text = bossTitle,
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.Medium,
                                color = MaterialTheme.colorScheme.onSurface,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f),
                            )
                            Spacer(Modifier.width(6.dp))
                            val bossDefeated = boss.progress >= boss.target && boss.target > 0
                            val bossLeft = (boss.target - boss.progress).coerceAtLeast(0)
                            val bossStatText = if (bossDefeated) {
                                if (isVi) "✓ Đã hạ gục!" else "✓ Defeated!"
                            } else {
                                if (isVi) "$bossMinutes · còn ${bossLeft}p" else "$bossMinutes · ${bossLeft}m left"
                            }
                            Text(
                                text = bossStatText,
                                style = MaterialTheme.typography.labelSmall,
                                fontWeight = FontWeight.SemiBold,
                                color = MaterialTheme.colorScheme.primary,
                                maxLines = 1,
                                softWrap = false,
                            )
                        }
                        Spacer(Modifier.height(5.dp))
                        RankProgressIndicator(
                            percent = boss.percent,
                            label = bossLabel,
                            showLabel = false,
                            barHeight = 5.dp,
                        )
                    }
                }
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

@Composable
private fun QuestStatPill(
    label: String,
    value: String,
    highlighted: Boolean,
    modifier: Modifier = Modifier,
) {
    Surface(
        modifier = modifier,
        shape = RoundedCornerShape(10.dp),
        color = if (highlighted) {
            MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f)
        } else {
            MaterialTheme.colorScheme.surfaceVariant.copy(alpha = 0.40f)
        },
        border = BorderStroke(
            width = 0.75.dp,
            color = if (highlighted) {
                MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)
            } else {
                MaterialTheme.colorScheme.outline.copy(alpha = 0.18f)
            },
        ),
    ) {
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 10.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f),
            )
            Spacer(Modifier.width(4.dp))
            Text(
                text = if (highlighted) "✓ $value" else value,
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.SemiBold,
                color = if (highlighted) {
                    MaterialTheme.colorScheme.primary
                } else {
                    MaterialTheme.colorScheme.onSurface
                },
                maxLines = 1,
                softWrap = false,
            )
        }
    }
}
