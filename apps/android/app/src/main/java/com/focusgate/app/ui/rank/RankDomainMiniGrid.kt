package com.focusgate.app.ui.rank

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.focusgate.app.rank.RankDomainInfo

/**
 * The five canonical domains in one compact row (Phase 8).
 *
 * Each cell shows the server's season XP and tier only. Ownership, tier
 * thresholds and progress maths stay on the server.
 */
@Composable
fun RankDomainMiniGrid(
    domains: List<RankDomainInfo>,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    val ordered = listOf("knowledge", "english", "career", "health", "personal")
        .mapNotNull { name -> domains.firstOrNull { it.domain == name } }
    if (ordered.isEmpty()) return
    val topXp = ordered.maxOfOrNull { it.xp } ?: 0

    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.Top,
    ) {
        ordered.forEach { domain ->
            val label = RankLabels.domain(domain.domain, isVi)
            val tierColor = RankLabels.tierColor(domain.tier)
            val hasXp = domain.xp > 0
            val isTopDomain = hasXp && domain.xp == topXp
            val pctFraction = domain.percentToNextTier.coerceIn(0, 100) / 100f
            Surface(
                modifier = Modifier
                    .weight(1f)
                    .semantics {
                        contentDescription = if (isVi) {
                            "$label: ${domain.xp} XP, hạng ${RankLabels.tier(domain.tier, true)}"
                        } else {
                            "$label: ${domain.xp} XP, ${RankLabels.tier(domain.tier, false)} tier"
                        }
                    },
                shape = RoundedCornerShape(10.dp),
                color = MaterialTheme.colorScheme.surfaceVariant.copy(
                    alpha = when {
                        isTopDomain -> 0.62f
                        hasXp -> 0.48f
                        else -> 0.28f
                    },
                ),
                border = BorderStroke(
                    width = if (isTopDomain) 1.25.dp else 0.75.dp,
                    color = when {
                        isTopDomain -> tierColor.copy(alpha = 0.65f)
                        hasXp -> tierColor.copy(alpha = 0.28f)
                        else -> MaterialTheme.colorScheme.outline.copy(alpha = 0.16f)
                    },
                ),
            ) {
                Column(
                    modifier = Modifier.padding(horizontal = 3.dp, vertical = 6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = if (isTopDomain) "★ $label" else label,
                        style = MaterialTheme.typography.labelSmall,
                        color = if (isTopDomain) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                        fontWeight = if (isTopDomain) FontWeight.SemiBold else FontWeight.Normal,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.height(4.dp))
                    RankCrest(
                        tier = domain.tier,
                        contentDescription = RankLabels.tier(domain.tier, isVi),
                        modifier = Modifier
                            .width(18.dp)
                            .height(14.dp),
                    )
                    Spacer(Modifier.height(2.dp))
                    Text(
                        text = domain.xp.toString(),
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = tierColor,
                        maxLines = 1,
                        softWrap = false,
                    )
                    Text(
                        text = RankLabels.tier(domain.tier, isVi),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        softWrap = false,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Spacer(Modifier.height(4.dp))
                    Box(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(horizontal = 4.dp)
                            .height(3.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(MaterialTheme.colorScheme.outline.copy(alpha = 0.22f)),
                    ) {
                        if (pctFraction > 0f) {
                            Box(
                                modifier = Modifier
                                    .fillMaxWidth(pctFraction.coerceAtLeast(0.08f))
                                    .fillMaxHeight()
                                    .clip(RoundedCornerShape(999.dp))
                                    .background(tierColor),
                            )
                        }
                    }
                }
            }
        }
    }
}
