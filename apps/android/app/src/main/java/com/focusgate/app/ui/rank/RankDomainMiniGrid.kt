package com.focusgate.app.ui.rank

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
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

    Row(
        modifier = modifier.fillMaxWidth(),
        verticalAlignment = Alignment.Top,
    ) {
        ordered.forEach { domain ->
            val label = RankLabels.domain(domain.domain, isVi)
            Column(
                modifier = Modifier
                    .weight(1f)
                    .padding(horizontal = 2.dp)
                    .semantics {
                        contentDescription = if (isVi) {
                            "$label: ${domain.xp} XP, hạng ${RankLabels.tier(domain.tier, true)}"
                        } else {
                            "$label: ${domain.xp} XP, ${RankLabels.tier(domain.tier, false)} tier"
                        }
                    },
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Text(
                    text = label,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 1,
                    softWrap = false,
                    overflow = TextOverflow.Ellipsis,
                )
                Spacer(Modifier.height(2.dp))
                Text(
                    text = domain.xp.toString(),
                    style = MaterialTheme.typography.labelLarge,
                    fontWeight = FontWeight.SemiBold,
                    color = RankLabels.tierColor(domain.tier),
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
            }
        }
    }
}
