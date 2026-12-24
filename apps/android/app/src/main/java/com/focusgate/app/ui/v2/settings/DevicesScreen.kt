package com.focusgate.app.ui.v2.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Phone
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.ui.v2.FgHostState
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.design.FgBadge
import com.focusgate.app.ui.v2.design.FgCard
import com.focusgate.app.ui.v2.design.FgDivider
import com.focusgate.app.ui.v2.design.FgEmptyState
import com.focusgate.app.ui.v2.design.FgErrorState
import com.focusgate.app.ui.v2.design.FgHeroCard
import com.focusgate.app.ui.v2.design.FgLoading
import com.focusgate.app.ui.v2.design.FgNotice
import com.focusgate.app.ui.v2.design.FgPrimaryButton
import com.focusgate.app.ui.v2.design.FgSectionHeader
import com.focusgate.app.ui.v2.design.FgSecondaryButton
import com.focusgate.app.ui.v2.design.FgSpace
import com.focusgate.app.ui.v2.design.FgStat
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.ui.v2.nav.AppRoute
import com.focusgate.app.ui.v2.nav.AppTab
import com.focusgate.app.util.AgentPreferences
import androidx.compose.runtime.setValue
import com.focusgate.app.ui.v2.design.FgScreenContent
import com.focusgate.app.ui.v2.FgSheet
import com.focusgate.app.ui.v2.data.AgentMobileApi
import com.focusgate.app.util.PlanSyncManager
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.runtime.rememberCoroutineScope
import org.json.JSONObject
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.ui.text.style.TextAlign
import com.focusgate.app.ui.v2.design.FgPill
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip

/** Devices - list registered devices, rename, revoke. */
@Composable
fun DevicesScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val host = LocalFgHost.current

    // Device list state - placeholder using local preferences
    var devices by remember { mutableStateOf(
        // In real app: fetch from API, here we use local data
        listOf(
            Triple("Device Android", "android", "12/5/2024"),
            Triple("Device Web", "web", "11/5/2024"),
        ).mapNotNull { (name, platform, lastSeen) ->
            if (name.isNotBlank()) Triple(name, platform, lastSeen) else null
        }
    ) }

    // Helper format last seen
    fun formatLastSeen(dateStr: String): String {
        // Simple formatting - in real app would use proper date parsing
        if (dateStr.isBlank()) return "-"
        return dateStr
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 32.dp),
    ) {
        FgScreenContent {

            // --- Header ---
            FgHeroCard(contentPadding = 20.dp) {
                Column(verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(
                        text = if (isVi) "Danh sách thiết bị" else "Devices",
                        style = MaterialTheme.typography.titleLarge,
                        color = MaterialTheme.colorScheme.onBackground,
                    )
                }
            }

            // --- Device list ---
            FgSectionHeader(title = if (isVi) "Danh sách thiết bị" else "Device list")
            if (devices.isEmpty()) {
                FgEmptyState(
                    title = if (isVi) "Chưa có thiết bị" else "No devices yet",
                    message = if (isVi) "Thiết bị sẽ xuất hiện sau khi đăng nhập" else "Devices will appear after sign in",
                    actionLabel = if (isVi) "Đăng nhập" else "Sign in",
                    onAction = { nav.push(AppRoute.SETTINGS) },
                )
            } else {
                devices.mapIndexed { index, (name, platform, lastSeen) ->
                    FgCard(contentPadding = 12.dp) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(8.dp)) {
                            // Device badge
                            Box(
                                modifier = Modifier
                                    .size(32.dp)
                                    .background(MaterialTheme.colorScheme.primary, CircleShape)
                                    .clip(CircleShape),
                                contentAlignment = Alignment.Center,
                            ) {
                                Icon(
                                    imageVector = Icons.Filled.Phone,
                                    contentDescription = null,
                                    tint = MaterialTheme.colorScheme.onPrimary,
                                    modifier = Modifier.size(18.dp),
                                )
                            }
                            Spacer(Modifier.width(8.dp))
                            Column(verticalArrangement = Arrangement.Center) {
                                Text(
                                    text = name,
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurface,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                Text(
                                    text = if (isVi) platform else platform,
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            Spacer(Modifier.width(4.dp))
                            // Last seen
                            Text(
                                text = if (isVi) "Vào lúc ${formatLastSeen(lastSeen)}" else "Last seen ${formatLastSeen(lastSeen)}",
                                style = MaterialTheme.typography.labelSmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            // ... actions would go here (rename, revoke)
                            // simplified for now
                        }
                    }
                }
            }

            // --- Add device FAB ---
            FgPrimaryButton(
                text = if (isVi) "Thêm thiết bị" else "Add Device",
                onClick = {},
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}