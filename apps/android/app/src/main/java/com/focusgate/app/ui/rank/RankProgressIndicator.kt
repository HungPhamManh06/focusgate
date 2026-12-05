package com.focusgate.app.ui.rank

import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

/**
 * One tier progress bar with an accessible description (Phase 8).
 *
 * `percent` is always the server's `percentToNextTier`; this composable never
 * derives progress from XP locally.
 */
@Composable
fun RankProgressIndicator(
    percent: Int,
    label: String,
    modifier: Modifier = Modifier,
    color: Color = MaterialTheme.colorScheme.primary,
    showLabel: Boolean = true,
) {
    val safePercent = percent.coerceIn(0, 100)
    Column(modifier = modifier) {
        LinearProgressIndicator(
            progress = { safePercent / 100f },
            modifier = Modifier
                .fillMaxWidth()
                .height(6.dp)
                .clip(RoundedCornerShape(999.dp))
                .semantics { contentDescription = label },
            color = color,
            trackColor = MaterialTheme.colorScheme.surfaceVariant,
        )
        if (showLabel) {
            Spacer(Modifier.height(4.dp))
            Text(
                text = label,
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Medium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
