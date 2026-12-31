package com.focusgate.app.ui.v2.settings

import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.compose.LifecycleResumeEffect
import com.focusgate.app.BuildConfig
import com.focusgate.app.admin.ManagedDeviceController
import com.focusgate.app.ui.v2.LocalFgHost
import com.focusgate.app.ui.v2.design.*
import com.focusgate.app.ui.v2.nav.AppNavigator
import com.focusgate.app.ui.v2.nav.AppRoute
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.PermissionChecks

@Composable
fun SettingsScreen(
    nav: AppNavigator,
    isVi: Boolean,
    onOpenSetup: () -> Unit,
    onOpenThemePicker: () -> Unit,
    currentPreset: String = "",
    onThemePresetChange: (String) -> Unit = {},
    modifier: Modifier = Modifier,
    onLanguageChange: (String) -> Unit = {},
    onOpenAccount: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val host = LocalFgHost.current
    val signedIn = !AgentPreferences.getAccessToken(context).isNullOrBlank()
    var confirm by remember { mutableStateOf(false) }
    var language by remember(isVi) { mutableStateOf(if (isVi) "vi" else "en") }
    fun tr(en: String, vi: String) = if (language == "vi") vi else en

    FgScreenContent(modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(bottom = 32.dp)) {
        FgHeroCard {
            FgSectionHeader(title = tr("Account", "Tài khoản"))
            Text(
                if (signedIn) AgentPreferences.getUserEmail(context).orEmpty().ifBlank { tr("Signed in", "Đã đăng nhập") }
                else tr("Sign in to sync across devices.", "Đăng nhập để đồng bộ giữa các thiết bị."),
                style = MaterialTheme.typography.bodyMedium,
            )
            if (signedIn) {
                FgSecondaryButton(text = tr("Sign out", "Đăng xuất"), onClick = { confirm = true })
            } else {
                FgPrimaryButton(text = tr("Sign in", "Đăng nhập"), onClick = onOpenAccount ?: onOpenSetup)
            }
        }
        FgSectionHeader(title = tr("Language and appearance", "Ngôn ngữ và giao diện"))
        FgCard {
            Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                listOf("vi" to "Tiếng Việt", "en" to "English").forEach { (id, label) ->
                    FilterChip(
                        selected = language == id,
                        label = { Text(label) },
                        onClick = {
                            language = id
                            AgentPreferences.setLanguage(context, id)
                            onLanguageChange(id)
                            host.bumpData()
                        },
                    )
                }
            }
            FgSecondaryButton(text = tr("Choose theme", "Chọn giao diện"), onClick = onOpenThemePicker)
        }
        FgSectionHeader(title = tr("Protection and permissions", "Bảo vệ và quyền truy cập"))
        ProtectionPermissions(language == "vi")
        FgCard {
            FgPrimaryButton(text = tr("Protection", "Bảo vệ"), onClick = { nav.push(AppRoute.GUARD) })
            FgSecondaryButton(text = tr("Connected devices", "Thiết bị kết nối"), onClick = { nav.push(AppRoute.DEVICES) })
            FgSecondaryButton(text = tr("Review setup", "Xem lại thiết lập"), onClick = onOpenSetup)
        }
        FgSecondaryButton(text = tr("Open FocusGate Web", "Mở FocusGate Web"), onClick = { nav.push(AppRoute.WEB_FALLBACK) })
    }

    if (confirm && signedIn) {
        AlertDialog(
            onDismissRequest = { confirm = false },
            title = { Text(tr("Sign out on this device?", "Đăng xuất trên thiết bị này?")) },
            text = { Text(tr("Account sync will pause until you sign in again.", "Đồng bộ tài khoản sẽ tạm dừng đến khi bạn đăng nhập lại.")) },
            confirmButton = {
                TextButton(onClick = {
                    confirm = false
                    if (onOpenAccount != null) onOpenAccount() else {
                        AgentPreferences.clearAuthSession(context)
                        host.bumpData()
                    }
                }) {
                    Text(tr("Sign out", "Đăng xuất"), color = MaterialTheme.colorScheme.error)
                }
            },
            dismissButton = { TextButton(onClick = { confirm = false }) { Text(tr("Cancel", "Hủy")) } },
        )
    }
}

@Composable
private fun ProtectionPermissions(isVi: Boolean) {
    val context = LocalContext.current
    var refresh by remember { mutableIntStateOf(0) }
    LifecycleResumeEffect(Unit) {
        refresh++
        onPauseOrDispose { }
    }
    val managed = remember(refresh) {
        BuildConfig.MANAGED_MODE && AgentPreferences.isManagedEnforcementEnabled(context) &&
            ManagedDeviceController(context).isDeviceOwner()
    }
    fun tr(en: String, vi: String) = if (isVi) vi else en
    FgCard {
        Text(if (managed) tr("Managed device", "Thiết bị được quản lý") else tr("Personal device", "Thiết bị cá nhân"), style = MaterialTheme.typography.titleMedium)
        Text(
            if (managed) tr("Device Owner can suspend apps under the active policy. Contact your administrator for changes.", "Device Owner có thể tạm ngưng ứng dụng theo chính sách. Liên hệ quản trị viên để thay đổi.")
            else tr("Usage access detects the app in use. The overlay shows the blocking screen. You can change both permissions in Android.", "Quyền truy cập dữ liệu sử dụng giúp nhận biết ứng dụng đang mở. Quyền hiển thị trên ứng dụng khác dùng để hiện màn hình chặn. Bạn có thể đổi cả hai trong Android."),
            style = MaterialTheme.typography.bodyMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
        val permissions = listOf(
            Triple(tr("Usage access", "Dữ liệu sử dụng"), PermissionChecks.hasUsageAccess(context), PermissionChecks::openUsageAccessSettings),
            Triple(tr("Display over other apps", "Hiển thị trên ứng dụng khác"), PermissionChecks.hasOverlayAccess(context), PermissionChecks::openOverlaySettings),
            Triple(tr("Notifications", "Thông báo"), PermissionChecks.hasNotificationPermission(context), PermissionChecks::openAppNotificationSettings),
        )
        permissions.forEach { (label, granted, open) ->
            FgDivider()
            TextButton(onClick = { open(context) }, modifier = Modifier.fillMaxWidth()) {
                Text(label, Modifier.weight(1f))
                Text(if (granted) tr("Granted", "Đã cấp") else tr("Off", "Chưa cấp"))
            }
        }
    }
}
