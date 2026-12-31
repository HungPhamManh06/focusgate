package com.focusgate.app.ui

import android.Manifest
import androidx.activity.compose.BackHandler
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.saveable.rememberSaveable
import com.focusgate.app.BuildConfig
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.PermissionChecks

private const val STEP_COUNT = 4

/** Small bilingual helper: returns the Vietnamese string when [isVi], otherwise English. */
private fun localized(isVi: Boolean, en: String, vi: String): String = if (isVi) vi else en

@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun OnboardingScreen(onFinished: () -> Unit) {
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val lifecycleOwner = LocalLifecycleOwner.current
    var step by rememberSaveable { mutableIntStateOf(0) }
    var language by remember { mutableStateOf(AgentPreferences.getLanguage(context)) }
    val isVi = language == "vi"
    fun tr(en: String, vi: String): String = localized(isVi, en, vi)
    var usageGranted by remember { mutableStateOf(PermissionChecks.hasUsageAccess(context)) }
    var overlayGranted by remember { mutableStateOf(PermissionChecks.hasOverlayAccess(context)) }
    var notificationsGranted by remember {
        mutableStateOf(PermissionChecks.hasNotificationPermission(context))
    }
    var privacyConsent by remember {
        mutableStateOf(AgentPreferences.hasPrivacyConsent(context))
    }

    fun setConsent(consent: Boolean) {
        privacyConsent = consent
        AgentPreferences.setPrivacyConsent(context, consent)
    }

    val notificationLauncher = rememberLauncherForActivityResult(
        ActivityResultContracts.RequestPermission(),
    ) { notificationsGranted = PermissionChecks.hasNotificationPermission(context) }

    fun refresh() {
        usageGranted = PermissionChecks.hasUsageAccess(context)
        overlayGranted = PermissionChecks.hasOverlayAccess(context)
        notificationsGranted = PermissionChecks.hasNotificationPermission(context)
    }

    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            if (event == Lifecycle.Event.ON_RESUME) refresh()
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose { lifecycleOwner.lifecycle.removeObserver(observer) }
    }

    val stepCounterText = tr(
        "Step ${step + 1} of $STEP_COUNT",
        "Bước ${step + 1}/$STEP_COUNT",
    )

    BackHandler(enabled = step > 0) { step-- }
    val scroll = rememberScrollState()
    LaunchedEffect(step) { scroll.scrollTo(0) }

    Scaffold(
        topBar = {
            TopAppBar(
                title = {
                    Column {
                        Text(
                            tr("FocusGate setup", "Thiết lập FocusGate"),
                            fontWeight = FontWeight.SemiBold,
                        )
                        Text(
                            stepCounterText,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                },
                actions = {
                    TextButton(
                        onClick = {
                            val newLanguage = if (language == "vi") "en" else "vi"
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            AgentPreferences.setLanguage(context, newLanguage)
                            language = newLanguage
                        },
                        modifier = Modifier
                            .widthIn(min = 48.dp)
                            .heightIn(min = 48.dp)
                            .semantics {
                                contentDescription = tr(
                                    "Switch language to Vietnamese",
                                    "Chuyển sang tiếng Anh",
                                )
                            }
                            .testTag("language_toggle"),
                        contentPadding = PaddingValues(horizontal = 12.dp),
                    ) {
                        Text(
                            text = if (language == "vi") "EN" else "VI",
                            style = MaterialTheme.typography.labelLarge,
                            fontWeight = FontWeight.SemiBold,
                        )
                    }
                },
            )
        },
    ) { padding ->
        Column(
            modifier = Modifier
                .fillMaxSize()
                .padding(padding)
                .padding(horizontal = 22.dp)
                .verticalScroll(scroll),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Spacer(Modifier.height(4.dp))
            // FocusGate 25.0: Interactive GateBot companion + pill step indicator
            Row(
                modifier = Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                val botMood = when (step) {
                    0 -> RobotMood.IDLE
                    1 -> RobotMood.THINKING
                    2 -> RobotMood.LISTENING
                    else -> RobotMood.SUCCESS
                }
                Row(
                    modifier = Modifier.weight(1f),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    AiRobotAvatar(
                        size = 44.dp,
                        mood = botMood,
                        modifier = Modifier.clearAndSetSemantics { },
                    )
                    Text(
                        text = when (step) {
                            0 -> tr("GateBot · Welcome", "GateBot · Chào mừng")
                            1 -> tr("GateBot · Usage Access", "GateBot · Quyền sử dụng")
                            2 -> tr("GateBot · Gate Overlay", "GateBot · Lớp phủ cổng")
                            else -> tr("GateBot · Ready to Protect", "GateBot · Sẵn sàng bảo vệ")
                        },
                        style = MaterialTheme.typography.labelLarge,
                        fontWeight = FontWeight.SemiBold,
                        color = MaterialTheme.colorScheme.primary,
                    )
                }
                Row(
                    modifier = Modifier.semantics(mergeDescendants = true) {
                        contentDescription = tr("Onboarding progress", "Tiến độ thiết lập")
                        stateDescription = stepCounterText
                    },
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    for (i in 0 until STEP_COUNT) {
                        val active = i == step
                        val done = i < step
                        val pillWidth by animateDpAsState(
                            targetValue = if (active) 22.dp else 8.dp,
                            animationSpec = tween(durationMillis = 260),
                            label = "onboarding_step_pill_$i",
                        )
                        Box(
                            modifier = Modifier
                                .height(6.dp)
                                .width(pillWidth)
                                .clip(RoundedCornerShape(999.dp))
                                .background(
                                    when {
                                        active -> MaterialTheme.colorScheme.primary
                                        done -> MaterialTheme.colorScheme.primary.copy(alpha = 0.45f)
                                        else -> MaterialTheme.colorScheme.surfaceVariant
                                    },
                                ),
                        )
                    }
                }
            }
            // Decorative duplicate of the pill indicator: hidden from accessibility services.
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .clearAndSetSemantics { },
                horizontalArrangement = Arrangement.spacedBy(6.dp),
            ) {
                for (i in 0 until STEP_COUNT) {
                    Box(
                        modifier = Modifier
                            .weight(1f)
                            .height(5.dp)
                            .clip(RoundedCornerShape(999.dp))
                            .background(
                                if (i <= step) MaterialTheme.colorScheme.primary
                                else MaterialTheme.colorScheme.surfaceVariant,
                            ),
                    )
                }
            }

            when (step) {
                0 -> IntroStep(
                    isVi = isVi,
                    privacyConsent = privacyConsent,
                    onPrivacyConsentChange = ::setConsent,
                )
                1 -> UsageStep(isVi = isVi, granted = usageGranted)
                2 -> OverlayStep(isVi = isVi, granted = overlayGranted)
                else -> NotificationStep(
                    isVi = isVi,
                    notificationsGranted = notificationsGranted,
                    onRequestNotifications = {
                        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                            notificationLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                        } else {
                            notificationsGranted = true
                        }
                    },
                )
            }

            Spacer(Modifier.height(4.dp))
            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                if (step > 0) {
                    OutlinedButton(onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        step -= 1
                    }) { Text(tr("Back", "Quay lại")) }
                }
                Spacer(Modifier.weight(1f))
                when (step) {
                    0 -> Button(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            step = 1
                        },
                        enabled = privacyConsent,
                    ) { Text(tr("Get started", "Bắt đầu")) }
                    1 -> Button(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            step = 2
                        },
                        enabled = usageGranted,
                    ) { Text(tr("Continue", "Tiếp tục")) }
                    2 -> Button(
                        onClick = {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            step = 3
                        },
                        enabled = overlayGranted,
                    ) { Text(tr("Continue", "Tiếp tục")) }
                    else -> Button(onClick = {
                        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                        onFinished()
                    }) { Text(tr("Finish setup", "Hoàn tất thiết lập")) }
                }
            }

            Text(
                tr(
                    "FocusGate is a friction layer, not an uninstall-proof lock. Android lets " +
                        "you revoke these permissions at any time. Emergency access is available " +
                        "for 10 minutes from the block screen and the status page.",
                    "FocusGate là một lớp ma sát, không phải khóa chống gỡ cài đặt tuyệt đối. " +
                        "Android cho phép bạn thu hồi các quyền này bất cứ lúc nào. Quyền truy cập " +
                        "khẩn cấp trong 10 phút có sẵn ở màn hình chặn và trang trạng thái.",
                ),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(bottom = 24.dp),
            )
        }
    }
}

@Composable
private fun IntroStep(
    isVi: Boolean,
    privacyConsent: Boolean,
    onPrivacyConsentChange: (Boolean) -> Unit,
) {
    Text(
        localized(isVi, "A gate for the apps you choose.", "Một cánh cổng cho những ứng dụng bạn chọn."),
        style = MaterialTheme.typography.headlineSmall,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.semantics { heading() },
    )
    Text(
        localized(
            isVi,
            "FocusGate reads which app is in the foreground, then shows a full-screen " +
                "reminder when you open an app you restricted. It does not read what you do " +
                "inside other apps and it does not use an AccessibilityService.",
            "FocusGate đọc ứng dụng nào đang ở tiền cảnh, rồi hiển thị lời nhắc toàn màn hình " +
                "khi bạn mở ứng dụng đã bị giới hạn. Ứng dụng không đọc nội dung bạn làm bên " +
                "trong ứng dụng khác và không sử dụng AccessibilityService.",
        ),
        style = MaterialTheme.typography.bodyMedium,
    )
    Card(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(22.dp),
    ) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(
                if (BuildConfig.MANAGED_MODE) localized(isVi, "Managed edition", "Phiên bản quản lý")
                else localized(isVi, "Personal edition", "Phiên bản cá nhân"),
                style = MaterialTheme.typography.titleMedium,
            )
            Text(
                if (BuildConfig.MANAGED_MODE) localized(isVi,
                    "App suspension requires Device Owner setup by an administrator and active managed enforcement.",
                    "Để tạm ngưng ứng dụng, quản trị viên cần thiết lập Device Owner và bật chế độ quản lý.")
                else localized(isVi,
                    "Use Android permissions to display the gate. Device Owner is not required.",
                    "Cấp quyền Android để hiển thị màn hình chặn. Bạn không cần thiết lập Device Owner."),
                style = MaterialTheme.typography.bodyMedium,
            )
        }
    }
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(
                localized(isVi, "What Android will ask for", "Những gì Android sẽ yêu cầu"),
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                localized(
                    isVi,
                    "• Usage Access: detect the foreground app.",
                    "• Truy cập dữ liệu sử dụng: phát hiện ứng dụng ở tiền cảnh.",
                ),
            )
            Text(
                localized(
                    isVi,
                    "• Display over other apps: show the block screen over that app.",
                    "• Hiển thị trên ứng dụng khác: hiển thị màn hình chặn đè lên ứng dụng đó.",
                ),
            )
            Text(
                localized(
                    isVi,
                    "• Notifications (optional): keep protection visible and warn you if it stops.",
                    "• Thông báo (tùy chọn): luôn hiển thị bảo vệ và cảnh báo nếu nó dừng lại.",
                ),
            )
            Text(
                localized(
                    isVi,
                    "• Device Owner is optional and only for managed/dedicated devices.",
                    "• Chủ sở hữu thiết bị là tùy chọn và chỉ dành cho thiết bị được quản lý/chuyên dụng.",
                ),
            )
        }
    }
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(
                localized(isVi, "Privacy and consent", "Quyền riêng tư và đồng ý"),
                fontWeight = FontWeight.SemiBold,
            )
            Text(
                localized(
                    isVi,
                    "FocusGate stores package names and timestamps of foreground apps so it can " +
                        "apply the rules you choose. It does not read messages, screen content or " +
                        "keystrokes. Usage Access and Display over other apps can be revoked at any " +
                        "time in Android settings.",
                    "FocusGate lưu tên gói và mốc thời gian của các ứng dụng ở tiền cảnh để áp dụng " +
                        "các quy tắc bạn chọn. Ứng dụng không đọc tin nhắn, nội dung màn hình hay " +
                        "thao tác bàn phím. Truy cập dữ liệu sử dụng và Hiển thị trên ứng dụng khác " +
                        "có thể bị thu hồi bất cứ lúc nào trong cài đặt Android.",
                ),
                style = MaterialTheme.typography.bodySmall,
            )
            Row(
                modifier = Modifier
                    .fillMaxWidth()
                    .heightIn(min = 48.dp)
                    .toggleable(
                        value = privacyConsent,
                        role = Role.Checkbox,
                        onValueChange = onPrivacyConsentChange,
                    ),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Checkbox(
                    checked = privacyConsent,
                    onCheckedChange = onPrivacyConsentChange,
                    modifier = Modifier.testTag("privacy_consent"),
                )
                Text(
                    localized(
                        isVi,
                        "I understand and agree to this local usage monitoring.",
                        "Tôi hiểu và đồng ý với việc giám sát mức sử dụng cục bộ này.",
                    ),
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
        }
    }
}

@Composable
private fun UsageStep(isVi: Boolean, granted: Boolean) {
    val context = LocalContext.current
    Text(
        localized(isVi, "1. Allow Usage Access", "1. Cho phép quyền truy cập dữ liệu sử dụng"),
        style = MaterialTheme.typography.headlineSmall,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.semantics { heading() },
    )
    Text(
        localized(
            isVi,
            "Android's Usage Access screen controls this permission. FocusGate only reads " +
                "foreground/background events and stores app package names with timestamps. " +
                "It does not read screen content, messages or keystrokes.",
            "Màn hình Truy cập dữ liệu sử dụng của Android kiểm soát quyền này. FocusGate chỉ đọc " +
                "sự kiện tiền cảnh/hậu cảnh và lưu tên gói ứng dụng kèm mốc thời gian. Ứng dụng " +
                "không đọc nội dung màn hình, tin nhắn hay thao tác bàn phím.",
        ),
        style = MaterialTheme.typography.bodyMedium,
    )
    PermissionCard(
        isVi = isVi,
        title = localized(isVi, "Usage Access", "Truy cập dữ liệu sử dụng"),
        granted = granted,
        actionLabel = localized(
            isVi,
            "Open Usage Access settings",
            "Mở cài đặt Truy cập dữ liệu sử dụng",
        ),
        onAction = { PermissionChecks.openUsageAccessSettings(context) },
    )
    if (!granted) {
        Text(
            localized(
                isVi,
                "Choose FocusGate in the list and enable \"Permit usage access\".",
                "Chọn FocusGate trong danh sách và bật \"Cho phép truy cập mức sử dụng\".",
            ),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.error,
        )
    }
}

@Composable
private fun OverlayStep(isVi: Boolean, granted: Boolean) {
    val context = LocalContext.current
    Text(
        localized(
            isVi,
            "2. Allow display over other apps",
            "2. Cho phép hiển thị trên ứng dụng khác",
        ),
        style = MaterialTheme.typography.headlineSmall,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.semantics { heading() },
    )
    Text(
        localized(
            isVi,
            "Android blocks most background activity launches. The user-granted " +
                "\"Display over other apps\" special access is the documented exemption that " +
                "lets FocusGate bring its block screen to the front when a restricted app opens.",
            "Android chặn hầu hết việc mở hoạt động từ nền. Quyền truy cập đặc biệt " +
                "\"Hiển thị trên ứng dụng khác\" do người dùng cấp là ngoại lệ được tài liệu hóa, " +
                "cho phép FocusGate đưa màn hình chặn lên trước khi ứng dụng bị giới hạn mở ra.",
        ),
        style = MaterialTheme.typography.bodyMedium,
    )
    PermissionCard(
        isVi = isVi,
        title = localized(isVi, "Display over other apps", "Hiển thị trên ứng dụng khác"),
        granted = granted,
        actionLabel = localized(isVi, "Open overlay settings", "Mở cài đặt lớp phủ"),
        onAction = { PermissionChecks.openOverlaySettings(context) },
    )
    if (!granted) {
        Text(
            localized(
                isVi,
                "Without this permission FocusGate can still measure usage, but it cannot " +
                    "show the block screen, so its status will say protection is degraded.",
                "Nếu không có quyền này, FocusGate vẫn đo được mức sử dụng nhưng không thể hiển thị " +
                    "màn hình chặn, nên trạng thái sẽ báo bảo vệ bị suy giảm.",
            ),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.error,
        )
    }
}

@Composable
private fun NotificationStep(
    isVi: Boolean,
    notificationsGranted: Boolean,
    onRequestNotifications: () -> Unit,
) {
    Text(
        localized(isVi, "3. Keep protection visible", "3. Luôn hiển thị bảo vệ"),
        style = MaterialTheme.typography.headlineSmall,
        fontWeight = FontWeight.SemiBold,
        modifier = Modifier.semantics { heading() },
    )
    Text(
        localized(
            isVi,
            "The ongoing notification makes the foreground service visible and warns you " +
                "when a permission is revoked or Android refuses the block screen. " +
                "It is optional, but recommended.",
            "Thông báo thường trực giúp dịch vụ chạy nền luôn hiển thị và cảnh báo khi quyền " +
                "bị thu hồi hoặc Android từ chối hiển thị màn hình chặn. Đây là tùy chọn nhưng " +
                "được khuyến nghị.",
        ),
        style = MaterialTheme.typography.bodyMedium,
    )
    PermissionCard(
        isVi = isVi,
        title = localized(isVi, "Notifications", "Thông báo"),
        granted = notificationsGranted,
        actionLabel = if (notificationsGranted) {
            localized(isVi, "Granted", "Đã cấp")
        } else {
            localized(isVi, "Allow notifications", "Cho phép thông báo")
        },
        onAction = onRequestNotifications,
    )
    Text(
        localized(
            isVi,
            "Next, choose the apps you want to restrict and the apps that must always stay " +
                "available. Phone, messages, system settings and the Play Store are always " +
                "excluded from blocking.",
            "Tiếp theo, hãy chọn ứng dụng bạn muốn giới hạn và ứng dụng phải luôn khả dụng. " +
                "Điện thoại, tin nhắn, cài đặt hệ thống và Play Store luôn được loại trừ khỏi " +
                "việc chặn.",
        ),
        style = MaterialTheme.typography.bodySmall,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
    )
}

@Composable
private fun PermissionCard(
    isVi: Boolean,
    title: String,
    granted: Boolean,
    actionLabel: String,
    onAction: () -> Unit,
) {
    Card(modifier = Modifier.fillMaxWidth()) {
        Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(title, fontWeight = FontWeight.SemiBold)
            Text(
                text = if (granted) {
                    localized(isVi, "Granted", "Đã cấp")
                } else {
                    localized(isVi, "Not granted", "Chưa cấp")
                },
                color = if (granted) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.error,
            )
            TextButton(onClick = onAction) { Text(actionLabel) }
        }
    }
}
