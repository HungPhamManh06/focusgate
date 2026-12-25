package com.focusgate.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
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
import androidx.compose.ui.text.font.FontStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.util.AgentApi
import com.focusgate.app.util.PartnerOverview
import com.focusgate.app.util.PartnerStatus
import com.focusgate.app.util.PartnersClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Accountability Partner ("Bạn đồng hành · Co-Focus") card for the Guard tab.
 *
 * Uses the existing web API resource `/api/agent/partners`:
 * - GET overview (pending invite code + paired partners),
 * - POST invite / accept / cheer.
 */
@Composable
fun PartnersCard(
    isVi: Boolean,
    refreshKey: Long,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var signedIn by remember { mutableStateOf(AgentApi.isSignedIn(context)) }
    var loading by remember { mutableStateOf(signedIn) }
    var error by remember { mutableStateOf<String?>(null) }
    var overview by remember { mutableStateOf<PartnerOverview?>(null) }
    var inviteCode by remember { mutableStateOf<String?>(null) }
    var joinCode by remember { mutableStateOf("") }
    var busy by remember { mutableStateOf(false) }
    var feedback by remember { mutableStateOf<String?>(null) }

    fun load() {
        if (!AgentApi.isSignedIn(context)) {
            signedIn = false
            loading = false
            return
        }
        signedIn = true
        loading = true
        error = null
        scope.launch {
            val result = withContext(Dispatchers.IO) { PartnersClient.fetchOverview(context) }
            if (result != null) {
                overview = result
                if (!result.pendingInviteCode.isNullOrBlank()) inviteCode = result.pendingInviteCode
                error = null
            } else {
                error = PartnersClient.lastSyncError ?: "network_error"
            }
            loading = false
        }
    }

    fun createInvite() {
        if (busy) return
        busy = true
        error = null
        feedback = null
        scope.launch {
            val code = withContext(Dispatchers.IO) { PartnersClient.createInvite(context) }
            busy = false
            if (code != null) {
                inviteCode = code
                feedback = if (isVi) {
                    "Đã tạo mã mời $code — gửi cho bạn của bạn."
                } else {
                    "Invite code $code — share it with your friend."
                }
            } else {
                error = PartnersClient.lastSyncError ?: "network_error"
            }
        }
    }

    fun acceptInvite() {
        if (busy || joinCode.trim().length < 4) return
        busy = true
        error = null
        feedback = null
        scope.launch {
            val result = withContext(Dispatchers.IO) { PartnersClient.acceptInvite(context, joinCode) }
            busy = false
            if (result != null) {
                overview = result
                joinCode = ""
                feedback = if (isVi) "Đã ghép đôi bạn đồng hành!" else "Paired with partner!"
            } else {
                error = PartnersClient.lastSyncError ?: "network_error"
            }
        }
    }

    fun sendCheer(partner: PartnerStatus) {
        if (busy) return
        busy = true
        error = null
        feedback = null
        scope.launch {
            val message = if (isVi) PartnersClient.DEFAULT_CHEER_VI else PartnersClient.DEFAULT_CHEER_EN
            val sent = withContext(Dispatchers.IO) {
                PartnersClient.sendCheer(context, partner.partnerUserId, message)
            }
            busy = false
            if (sent) {
                feedback = if (isVi) {
                    "Đã gửi lời cổ vũ tới ${partner.displayName}!"
                } else {
                    "Cheer sent to ${partner.displayName}!"
                }
            } else {
                error = PartnersClient.lastSyncError ?: "network_error"
            }
        }
    }

    LaunchedEffect(refreshKey) { load() }

    Card(
        modifier = Modifier
            .fillMaxWidth()
            .padding(horizontal = 16.dp, vertical = 6.dp),
    ) {
        Column(modifier = Modifier.padding(16.dp)) {
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    text = if (isVi) "🤝 Bạn đồng hành (Co-Focus)" else "🤝 Accountability Partner (Co-Focus)",
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    modifier = Modifier.weight(1f),
                )
                if (signedIn) {
                    TextButton(
                        onClick = { load() },
                        enabled = !loading && !busy,
                    ) {
                        Text(if (isVi) "Làm mới" else "Refresh")
                    }
                }
            }

            if (!signedIn) {
                Text(
                    text = if (isVi) {
                        "Đăng nhập tài khoản FocusGate ở tab Web để dùng Bạn đồng hành."
                    } else {
                        "Sign in to your FocusGate account in the Web tab to use the Accountability Partner."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            if (signedIn) {
            val current = overview
            if (current == null) {
                Text(
                    text = if (loading) {
                        if (isVi) "Đang tải…" else "Loading…"
                    } else {
                        if (isVi) "Chưa tải được dữ liệu bạn đồng hành." else "Could not load partner data."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            } else if (current.partners.isEmpty()) {
                Text(
                    text = if (isVi) {
                        "Mời 1 người bạn cùng khóa cổng. Chỉ hiển thị trạng thái Cổng và số task còn lại — tuyệt đối không gửi tên việc cá nhân."
                    } else {
                        "Pair with a friend to lock gates together. Only gate status and remaining task count are shared — task titles stay private."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    current.partners.forEach { partner ->
                        PartnerRow(
                            partner = partner,
                            isVi = isVi,
                            cheerBusy = busy,
                            onCheer = { sendCheer(partner) },
                        )
                    }
                }
            }

            val code = inviteCode
            if (!code.isNullOrBlank()) {
                Spacer(Modifier.height(10.dp))
                Surface(
                    shape = RoundedCornerShape(12.dp),
                    color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Row(
                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text(
                            text = if (isVi) "Mã mời: $code" else "Invite code: $code",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.Bold,
                        )
                        TextButton(
                            onClick = {
                                val copied = runCatching {
                                    val clipboard = context.getSystemService(android.content.ClipboardManager::class.java)
                                    clipboard?.setPrimaryClip(
                                        android.content.ClipData.newPlainText("partner-invite", code),
                                    )
                                }.isSuccess
                                if (copied) {
                                    feedback = if (isVi) "Đã sao chép mã mời." else "Invite code copied."
                                }
                            },
                        ) {
                            Text(if (isVi) "Sao chép" else "Copy")
                        }
                    }
                }
            }

            Spacer(Modifier.height(10.dp))
            if (code.isNullOrBlank()) {
                OutlinedButton(
                    onClick = { createInvite() },
                    enabled = !busy && !loading,
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Text(if (isVi) "Tạo mã mời" else "Create invite code")
                }
                Spacer(Modifier.height(8.dp))
            }

            OutlinedTextField(
                value = joinCode,
                onValueChange = { joinCode = it.take(16) },
                label = { Text(if (isVi) "Nhập mã mời của bạn" else "Enter a partner invite code") },
                singleLine = true,
                enabled = !busy,
                modifier = Modifier.fillMaxWidth(),
            )
            Spacer(Modifier.height(6.dp))
            Button(
                onClick = { acceptInvite() },
                enabled = !busy && joinCode.trim().length >= 4,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(if (isVi) "Ghép đôi" else "Pair up")
            }

            feedback?.let { text ->
                Spacer(Modifier.height(8.dp))
                Text(
                    text = text,
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
            error?.let { text ->
                Spacer(Modifier.height(8.dp))
                Text(
                    text = if (isVi) "Lỗi: $text" else "Error: $text",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.error,
                )
            }
            }
        }
    }
}

@Composable
private fun PartnerRow(
    partner: PartnerStatus,
    isVi: Boolean,
    cheerBusy: Boolean,
    onCheer: () -> Unit,
) {
    Row(
        modifier = Modifier.fillMaxWidth(),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column(modifier = Modifier.weight(1f)) {
            Text(
                text = partner.displayName,
                style = MaterialTheme.typography.bodyMedium,
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                text = PartnersClient.gateStatusLabel(partner.gateStatus, isVi),
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.SemiBold,
                color = when (partner.gateStatus) {
                    "focusing" -> MaterialTheme.colorScheme.primary
                    "locked" -> MaterialTheme.colorScheme.error
                    else -> MaterialTheme.colorScheme.onSurfaceVariant
                },
            )
            Text(
                text = if (isVi) {
                    "Còn ${partner.remainingTasks} việc · đã xong ${partner.completedToday} việc hôm nay"
                } else {
                    "${partner.remainingTasks} tasks left · ${partner.completedToday} done today"
                },
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            partner.lastCheerMessage?.let { message ->
                Text(
                    text = if (message.startsWith("⚠️")) {
                        message.removePrefix("⚠️").trim()
                    } else {
                        "\u201C$message\u201D"
                    },
                    style = MaterialTheme.typography.labelSmall,
                    fontStyle = if (message.startsWith("⚠️")) FontStyle.Normal else FontStyle.Italic,
                    color = if (message.startsWith("⚠️")) {
                        MaterialTheme.colorScheme.error
                    } else {
                        MaterialTheme.colorScheme.primary
                    },
                )
            }
        }
        OutlinedButton(
            onClick = onCheer,
            enabled = !cheerBusy,
        ) {
            Text(if (isVi) "Cổ vũ" else "Cheer")
        }
    }
}
