package com.focusgate.app.ui

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import com.focusgate.app.util.AgentPreferences
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

@Composable
fun LockScreenThemeSheetContent(
    dashboardData: LockScreenDashboardData,
    isVi: Boolean,
    onApplied: (String) -> Unit,
) {
    val context = LocalContext.current
    val haptic = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()

    var selectedTheme by remember {
        mutableStateOf(LockScreenTheme.fromId(AgentPreferences.getLockScreenTheme(context)))
    }
    var autoUpdate by remember {
        mutableStateOf(AgentPreferences.isAutoLockWallpaperEnabled(context))
    }
    var applying by remember { mutableStateOf(false) }

    val previewBitmap = remember(selectedTheme, dashboardData) {
        LockScreenWallpaperRenderer.renderBitmap(
            data = dashboardData,
            theme = selectedTheme,
            width = 540,
            height = 1160,
        )
    }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 12.dp),
    ) {
        Text(
            text = if (isVi) "Theme Màn Hình Khóa" else "Lock Screen Dashboard Themes",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
        )
        Text(
            text = if (isVi) {
                "Hiển thị tiến độ năm, lưới thói quen tuần và chuỗi kỷ luật trực tiếp ngoài màn hình khóa."
            } else {
                "Display your live year progress, weekly habit grid, and streaks right on your lock screen."
            },
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 2.dp),
        )

        Spacer(Modifier.height(14.dp))

        // Live Phone Lock Screen Mockup Preview
        Box(
            modifier = Modifier
                .fillMaxWidth(),
            contentAlignment = Alignment.Center,
        ) {
            Box(
                modifier = Modifier
                    .width(210.dp)
                    .aspectRatio(9f / 19.3f)
                    .clip(RoundedCornerShape(28.dp))
                    .border(2.5.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(28.dp)),
            ) {
                Image(
                    bitmap = previewBitmap.asImageBitmap(),
                    contentDescription = "Lock screen preview",
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxSize(),
                )
                // Simulated system lock screen clock at top
                Column(
                    modifier = Modifier
                        .align(Alignment.TopCenter)
                        .padding(top = 24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(
                        text = if (isVi) "T4, 2 thg 12" else "Wed, Dec 2",
                        color = Color.White.copy(alpha = 0.88f),
                        fontSize = 10.sp,
                        fontWeight = FontWeight.Medium,
                    )
                    Text(
                        text = "22:09",
                        color = Color.White.copy(alpha = 0.94f),
                        fontSize = 38.sp,
                        fontWeight = FontWeight.Bold,
                        letterSpacing = (-1).sp,
                    )
                }
            }
        }

        Spacer(Modifier.height(16.dp))

        Text(
            text = if (isVi) "Chọn phong cách" else "Choose style",
            style = MaterialTheme.typography.labelLarge,
            fontWeight = FontWeight.SemiBold,
        )
        Spacer(Modifier.height(8.dp))

        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            LockScreenTheme.entries.forEach { theme ->
                val selected = selectedTheme == theme
                Row(
                    modifier = Modifier
                        .fillMaxWidth()
                        .clip(RoundedCornerShape(16.dp))
                        .background(MaterialTheme.colorScheme.surfaceContainerHighest)
                        .border(
                            width = if (selected) 2.dp else 1.dp,
                            color = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                            shape = RoundedCornerShape(16.dp),
                        )
                        .clickable {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            selectedTheme = theme
                            AgentPreferences.setLockScreenTheme(context, theme.id)
                        }
                        .padding(horizontal = 14.dp, vertical = 11.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                        modifier = Modifier.weight(1f),
                    ) {
                        Box(
                            modifier = Modifier
                                .size(34.dp)
                                .clip(CircleShape)
                                .background(Color(theme.bgTop))
                                .border(2.dp, Color(theme.accentColor), CircleShape),
                            contentAlignment = Alignment.Center,
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(12.dp)
                                    .clip(CircleShape)
                                    .background(Color(theme.accentColor)),
                            )
                        }
                        Column {
                            Text(
                                text = if (isVi) theme.titleVi else theme.titleEn,
                                style = MaterialTheme.typography.bodyMedium,
                                fontWeight = if (selected) FontWeight.Bold else FontWeight.SemiBold,
                            )
                            Text(
                                text = theme.subtitleVi,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                            )
                        }
                    }
                    if (selected) {
                        Text(
                            text = "✓",
                            color = MaterialTheme.colorScheme.primary,
                            fontWeight = FontWeight.Bold,
                        )
                    }
                }
            }
        }

        Spacer(Modifier.height(14.dp))

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .clip(RoundedCornerShape(16.dp))
                .background(MaterialTheme.colorScheme.surfaceContainerHighest)
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.SpaceBetween,
        ) {
            Column(modifier = Modifier.weight(1f).padding(end = 10.dp)) {
                Text(
                    text = if (isVi) "Tự động cập nhật màn hình khóa" else "Auto-refresh lock screen",
                    style = MaterialTheme.typography.bodyMedium,
                    fontWeight = FontWeight.SemiBold,
                )
                Text(
                    text = if (isVi) {
                        "Tự vẽ lại số liệu mới mỗi khi bạn hoàn thành việc."
                    } else {
                        "Automatically refreshes stats whenever you complete a task."
                    },
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Switch(
                checked = autoUpdate,
                onCheckedChange = {
                    autoUpdate = it
                    AgentPreferences.setAutoLockWallpaperEnabled(context, it)
                },
            )
        }

        Spacer(Modifier.height(16.dp))

        Button(
            onClick = {
                if (applying) return@Button
                applying = true
                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                scope.launch {
                    val ok = withContext(Dispatchers.IO) {
                        AgentPreferences.setLockScreenTheme(context, selectedTheme.id)
                        LockScreenWallpaperRenderer.applyWallpaper(
                            context = context,
                            data = dashboardData,
                            theme = selectedTheme,
                            applyHomeToo = false,
                        )
                    }
                    applying = false
                    onApplied(
                        if (ok) {
                            if (isVi) "Đã áp dụng theme \"${selectedTheme.titleVi}\" cho Màn hình khóa!" else "Applied \"${selectedTheme.titleEn}\" to Lock Screen!"
                        } else {
                            if (isVi) "Không thể đặt hình nền màn hình khóa trên thiết bị này." else "Could not update lock screen wallpaper on this device."
                        },
                    )
                }
            },
            enabled = !applying,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                text = if (applying) {
                    if (isVi) "Đang áp dụng…" else "Applying…"
                } else {
                    if (isVi) "✨ Áp dụng cho Màn hình khóa" else "✨ Apply to Lock Screen"
                },
                fontWeight = FontWeight.Bold,
            )
        }

        Spacer(Modifier.height(8.dp))

        OutlinedButton(
            onClick = {
                if (applying) return@OutlinedButton
                applying = true
                haptic.performHapticFeedback(HapticFeedbackType.LongPress)
                scope.launch {
                    val ok = withContext(Dispatchers.IO) {
                        AgentPreferences.setLockScreenTheme(context, selectedTheme.id)
                        LockScreenWallpaperRenderer.applyWallpaper(
                            context = context,
                            data = dashboardData,
                            theme = selectedTheme,
                            applyHomeToo = true,
                        )
                    }
                    applying = false
                    onApplied(
                        if (ok) {
                            if (isVi) "Đã áp dụng cho cả Màn hình khóa & Màn hình chính!" else "Applied to Lock & Home Screen!"
                        } else {
                            if (isVi) "Không thể đặt hình nền trên thiết bị này." else "Could not update wallpaper on this device."
                        },
                    )
                }
            },
            enabled = !applying,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(
                text = if (isVi) "Áp dụng cho cả Màn hình khóa & Chính" else "Apply to Lock & Home Screen",
            )
        }

        Spacer(Modifier.height(18.dp))
    }
}
