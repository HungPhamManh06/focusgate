package com.focusgate.app.ui.v2.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.data.AgentRepository
import com.focusgate.app.ui.v2.design.FgCard
import com.focusgate.app.ui.v2.design.FgEmptyState
import com.focusgate.app.ui.v2.design.FgHeroCard
import com.focusgate.app.ui.v2.design.FgLoading
import com.focusgate.app.ui.v2.design.FgErrorState
import com.focusgate.app.ui.v2.design.FgPrimaryButton
import com.focusgate.app.ui.v2.design.FgScreenContent
import com.focusgate.app.ui.v2.design.FgSectionHeader
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.PlanSyncManager
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private data class DeviceEntry(
    val id: String,
    val name: String,
    val platform: String,
    val status: String,
    val lastSeenAt: String,
)

/** Devices — live registered devices list from `/api/agent/devices`. */
@Composable
fun DevicesScreen(
    nav: AppNavigator,
    isVi: Boolean,
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val host = LocalFgHost.current
    val scope = rememberCoroutineScope()

    var devices by remember { mutableStateOf<List<DeviceEntry>>(emptyList()) }
    var loading by remember { mutableStateOf(true) }
    var syncing by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }

    suspend fun loadDevices() {
        loading = true
        error = null
        runCatching {
            withContext(Dispatchers.IO) { AgentRepository.devices(context) }
        }.onSuccess { obj ->
            val arr = obj.optJSONArray("devices")
            val parsed = mutableListOf<DeviceEntry>()
            if (arr != null) {
                for (i in 0 until arr.length()) {
                    val item = arr.optJSONObject(i) ?: continue
                    parsed.add(
                        DeviceEntry(
                            id = item.optString("id", ""),
                            name = item.optString("name", "Device"),
                            platform = item.optString("platform", "unknown"),
                            status = item.optString("status", "active"),
                            lastSeenAt = item.optString("last_seen_at", item.optString("lastSeenAt", "")),
                        ),
                    )
                }
            }
            devices = parsed
        }.onFailure { t ->
            if (t is kotlinx.coroutines.CancellationException) throw t
            error = if (isVi) "Không tải được danh sách thiết bị" else "Could not load devices"
        }
        loading = false
    }

    LaunchedEffect(host.dataVersion) {
        if (AgentPreferences.getAccessToken(context) != null) {
            loadDevices()
        } else {
            loading = false
        }
    }

    Column(
        modifier = modifier
            .fillMaxSize()
            .verticalScroll(rememberScrollState())
            .padding(bottom = 32.dp),
    ) {
        FgScreenContent {
            FgHeroCard(contentPadding = 20.dp) {
                Text(
                    text = if (isVi) "Thiết bị đồng bộ" else "Synced Devices",
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                )
                Text(
                    text = if (isVi) {
                        "Xem các thiết bị Android & Windows đang kết nối tài khoản"
                    } else {
                        "View connected Android & Windows devices"
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            FgSectionHeader(title = if (isVi) "Danh sách thiết bị" else "Device list")
            if (loading) {
                FgLoading(label = if (isVi) "Đang tải..." else "Loading...")
            } else if (AgentPreferences.getAccessToken(context).isNullOrBlank()) {
                FgEmptyState(
                    title = if (isVi) "Chưa đăng nhập" else "Signed out",
                    message = if (isVi) "Đăng nhập trong Cài đặt để xem thiết bị." else "Sign in from Settings to view your devices.",
                )
            } else if (error != null) {
                FgErrorState(message = error.orEmpty(), retryLabel = if (isVi) "Thử lại" else "Retry", onRetry = { scope.launch { loadDevices() } })
            } else if (devices.isEmpty()) {
                FgEmptyState(
                    title = if (isVi) "Chưa có thiết bị" else "No devices yet",
                    message = if (isVi) "Bấm Đồng bộ bên dưới để đăng ký thiết bị này." else "Tap Sync below to register this device.",
                )
            } else {
                devices.forEach { dev ->
                    FgCard(contentPadding = 12.dp) {
                        Row(
                            modifier = Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Column(modifier = Modifier.weight(1f)) {
                                Text(
                                    text = dev.name,
                                    style = MaterialTheme.typography.titleSmall,
                                    fontWeight = FontWeight.SemiBold,
                                )
                                Text(
                                    text = "${dev.platform.uppercase()} · ${dev.status}",
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            if (dev.lastSeenAt.isNotBlank()) {
                                Text(
                                    text = dev.lastSeenAt.take(10),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                }
            }

            Spacer(Modifier.height(4.dp))
            FgPrimaryButton(
                text = if (syncing) {
                    if (isVi) "Đang đồng bộ..." else "Syncing..."
                } else {
                    if (isVi) "Đồng bộ thiết bị" else "Sync this device"
                },
                enabled = !loading && !syncing && AgentPreferences.getAccessToken(context) != null,
                onClick = {
                    syncing = true
                    scope.launch {
                        try {
                            withContext(Dispatchers.IO) { PlanSyncManager.syncNow(context) }
                            loadDevices()
                        } catch (cancelled: kotlinx.coroutines.CancellationException) {
                            throw cancelled
                        } catch (_: Exception) {
                            error = if (isVi) "Không thể đồng bộ thiết bị." else "Could not sync this device."
                        } finally {
                            syncing = false
                        }
                    }
                },
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}
