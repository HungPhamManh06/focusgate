package com.focusgate.app.ui.v2.settings

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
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
import androidx.compose.foundation.layout.Spacer
import androidx.compose.ui.text.style.TextAlign
import com.focusgate.app.ui.v2.design.FgPill
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.ui.draw.clip

/** Settings - account, general, security, and web fallback. */
@Composable
fun SettingsScreen(
    nav: AppNavigator,
    isVi: Boolean,
    onOpenSetup: () -> Unit,
    onOpenThemePicker: () -> Unit,
    currentPreset: String = "",
    onThemePresetChange: (String) -> Unit = {},
    modifier: Modifier = Modifier,
) {
    val context = LocalContext.current
    val host = LocalFgHost.current

    // Account state
    var signedIn by remember { mutableStateOf(AgentPreferences.getAccessToken(context) != null) }
    var selectedLanguage by remember { mutableStateOf(AgentPreferences.getLanguage(context)) }
    var selectedTheme by remember { mutableStateOf(currentPreset.ifBlank { AgentPreferences.getAppThemePreset(context) }) }

    // --- Account / Profile ---
    FgHeroCard(contentPadding = 20.dp) {
        Column(verticalArrangement = Arrangement.Center, horizontalAlignment = Alignment.CenterHorizontally) {
            if (!signedIn) {
                // Sign in card
                FgSectionHeader(title = if (isVi) "Tài khoản" else "Account")
                // Simple sign in placeholder
                FgNotice(
                    text = if (isVi) "Chưa đăng nhập" else "Not signed in",
                    tone = com.focusgate.app.ui.v2.design.FgNoticeTone.WARN,
                )
                FgPrimaryButton(
                    text = if (isVi) "Đăng nhập trong Cài đặt" else "Sign in from Settings",
                    onClick = { nav.push(AppRoute.SETTINGS) },
                )
            } else {
                // Signed in - show profile info
                FgSectionHeader(title = if (isVi) "Tài khoản" else "Account")
                FgNotice(
                    text = AgentPreferences.getUserEmail(context)?.take(20) ?: "",
                    tone = com.focusgate.app.ui.v2.design.FgNoticeTone.INFO,
                )
                FgPrimaryButton(
                    text = if (isVi) "Đóng xuất" else "Sign out",
                    onClick = {
                        AgentPreferences.clearAuthSession(context)
                        host.bumpData()
                        signedIn = false
                    },
                )
            }
        }
    }

    // --- General ---
    FgSectionHeader(title = if (isVi) "Thông chung" else "General")
    // Language pills
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        FgPill(
            text = "VI",
            selected = selectedLanguage == "vi",
            onClick = {
                AgentPreferences.setLanguage(context, "vi")
                selectedLanguage = "vi"
                host.bumpData()
            },
        )
        FgPill(
            text = "EN",
            selected = selectedLanguage == "en",
            onClick = {
                AgentPreferences.setLanguage(context, "en")
                selectedLanguage = "en"
                host.bumpData()
            },
        )
    }
    // Theme pills
    val themePresets = listOf(
        "crimson" to if (isVi) "Giấy Ấm" else "Crimson",
        "espresso" to if (isVi) "Xanh Đêm" else "Moss Night",
        "obsidian" to if (isVi) "Đen OLED" else "Obsidian",
        "matcha" to if (isVi) "Trà Kyoto" else "Matcha",
        "nordic" to if (isVi) "Bắc Âu" else "Nordic",
        "wellness" to if (isVi) "Kính Mờ" else "Wellness",
        "velvet" to if (isVi) "Nhung Đêm" else "Velvet",
        "smarthome" to if (isVi) "VisionOS" else "Smart Home",
    )
    Row(
        modifier = Modifier.horizontalScroll(rememberScrollState()),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        themePresets.forEach { (id, label) ->
            FgPill(
                text = label,
                selected = selectedTheme == id,
                onClick = {
                    AgentPreferences.setAppThemePreset(context, id)
                    selectedTheme = id
                    onThemePresetChange(id)
                    host.bumpData()
                },
            )
        }
    }
    FgPrimaryButton(
        text = if (isVi) "Giao diện" else "Theme",
        onClick = { onOpenThemePicker() },
    )
    // Notification behavior
    FgSectionHeader(title = if (isVi) "Thiết bị & bảo mật" else "Devices & Security")
    // Placeholder rows for verified features only
    FgPrimaryButton(text = if (isVi) "Thiết bị" else "Devices", onClick = { nav.push(AppRoute.DEVICES) })
    FgPrimaryButton(text = if (isVi) "Bảo vệ" else "Guard", onClick = { nav.push(AppRoute.GUARD) })

    // --- Web fallback ---
    FgSectionHeader(title = if (isVi) "Bản web (dự phòng)" else "Web fallback")
    FgNotice(
        text = if (isVi) "Bản web được giữ lại làm fallback tạm thời" else "Web fallback kept as temporary fallback",
        tone = com.focusgate.app.ui.v2.design.FgNoticeTone.WARN,
    )

    // --- About ---
    FgSectionHeader(title = if (isVi) "Về ứng dụng" else "About")
    FgPrimaryButton(
        text = if (isVi) "Cài đặt lại" else "Reset",
        onClick = { onOpenSetup() },
    )
}