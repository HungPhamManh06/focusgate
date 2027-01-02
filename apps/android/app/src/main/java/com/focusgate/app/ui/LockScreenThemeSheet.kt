package com.focusgate.app.ui

import android.graphics.Bitmap
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.layout.heightIn
import androidx.compose.runtime.produceState
import androidx.compose.ui.graphics.Brush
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
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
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
    var error by remember { mutableStateOf<String?>(null) }
    var applying by remember { mutableStateOf(false) }
    var photoVersion by remember { mutableIntStateOf(0) }
    val hasCustomPhoto = remember(photoVersion) {
        LockScreenWallpaperRenderer.hasCustomBaseWallpaper(context)
    }

    val photoPickerLauncher = rememberLauncherForActivityResult(
        contract = ActivityResultContracts.PickVisualMedia(),
    ) { uri ->
        if (uri != null) {
            scope.launch {
                val saved = withContext(Dispatchers.IO) {
                    LockScreenWallpaperRenderer.saveBaseWallpaperFromUri(context, uri)
                }
                if (saved) {
                    photoVersion += 1
                    error = null
                } else error = if (isVi) "Không đọc được ảnh này." else "Cannot read this photo."
            }
        }
    }

    val metrics = context.resources.displayMetrics
    val aspect = minOf(metrics.widthPixels, metrics.heightPixels).toFloat() /
        maxOf(metrics.widthPixels, metrics.heightPixels)
    val preview by produceState<Bitmap?>(null, selectedTheme, dashboardData, photoVersion, aspect) {
        value = withContext(Dispatchers.IO) {
            val photo = LockScreenWallpaperRenderer.loadBaseWallpaperBitmap(context)
            try {
                LockScreenWallpaperRenderer.renderBitmap(dashboardData.forDisplay(com.focusgate.app.util.GateBot.settings(context).revealTitle), selectedTheme, 540, (540 / aspect).toInt(), photo)
            } finally {
                photo?.recycle()
            }
        }
    }
    fun applyTheme(home: Boolean) {
        if (applying) return
        applying = true
        error = null
        haptic.performHapticFeedback(HapticFeedbackType.LongPress)
        scope.launch {
            val ok = withContext(Dispatchers.IO) {
                LockScreenWallpaperRenderer.applyWallpaper(context, dashboardData, selectedTheme, home)
            }
            applying = false
            if (ok) {
                onApplied(when {
                    home -> if (isVi) "Đã đổi cả hai hình nền" else "Both wallpapers updated"
                    isVi -> "Đã đổi hình nền màn hình khóa"
                    else -> "Lock screen updated"
                })
            } else error = if (isVi) "Không thể đặt hình nền trên thiết bị này." else "Unable to set wallpaper."
        }
    }

    val colors = MaterialTheme.colorScheme
    Column(
        Modifier.fillMaxWidth().verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 12.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Text(if (isVi) "Màn hình khóa" else "Lock screen",
            style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
        Text(if (isVi) "Tên việc và tiến độ sẽ hiển thị khi máy đang khóa." else "Task names and progress will be visible while locked.",
            style = MaterialTheme.typography.bodyMedium, color = colors.onSurfaceVariant)
        Box(
            Modifier.align(Alignment.CenterHorizontally).width(168.dp).aspectRatio(aspect)
                .clip(RoundedCornerShape(26.dp)).background(Color(selectedTheme.bgTop))
                .border(2.dp, colors.outlineVariant, RoundedCornerShape(26.dp)),
            contentAlignment = Alignment.TopCenter,
        ) {
            preview?.let {
                Image(it.asImageBitmap(), if (isVi) "Xem trước màn hình khóa" else "Lock screen preview", Modifier.fillMaxSize())
            }
            val clock = remember { android.text.format.DateFormat.getTimeFormat(context).format(java.util.Date()) }
            Text(clock, Modifier.padding(top = 22.dp), color = Color.White, fontSize = 31.sp,
                fontWeight = FontWeight.SemiBold, maxLines = 1)
        }

        LockScreenTheme.entries.chunked(2).forEach { pair ->
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                pair.forEach { theme ->
                    val selected = selectedTheme == theme
                    val shape = RoundedCornerShape(20.dp)
                    Row(
                        Modifier.weight(1f).heightIn(min = 62.dp).clip(shape)
                            .background(if (selected) colors.primary.copy(.1f) else colors.surfaceContainerHigh)
                            .border(if (selected) 1.5.dp else 1.dp,
                                if (selected) colors.primary else colors.outlineVariant, shape)
                            .selectable(selected, enabled = !applying, role = Role.RadioButton) {
                                haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                selectedTheme = theme
                            }.padding(10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(9.dp),
                    ) {
                        Box(Modifier.size(32.dp).background(
                            Brush.linearGradient(listOf(Color(theme.accentColor), Color(theme.bgMid))), CircleShape),
                            contentAlignment = Alignment.Center) {
                            if (selected) Text("✓", color = Color.White, fontWeight = FontWeight.Bold)
                        }
                        Text(if (isVi) theme.titleVi else theme.titleEn, style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }
        Column(Modifier.fillMaxWidth().clip(RoundedCornerShape(24.dp)).background(colors.surfaceContainerHigh)
            .padding(horizontal = 16.dp, vertical = 8.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
                Text(if (isVi) "Ảnh nền" else "Wallpaper", Modifier.weight(1f), fontWeight = FontWeight.Medium)
                if (hasCustomPhoto) {
                    TextButton(enabled = !applying, onClick = {
                        LockScreenWallpaperRenderer.clearCustomBaseWallpaper(context)
                        photoVersion += 1
                    }) { Text(if (isVi) "Đặt lại" else "Reset") }
                }
                TextButton(enabled = !applying, onClick = {
                    photoPickerLauncher.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly))
                }) { Text(if (isVi) "Chọn ảnh" else "Photo") }
            }
            androidx.compose.material3.HorizontalDivider(color = colors.outlineVariant)
            Row(Modifier.fillMaxWidth().padding(vertical = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f).padding(end = 12.dp)) {
                    Text(if (isVi) "Tự cập nhật" else "Auto-refresh", fontWeight = FontWeight.Medium)
                    Text(if (isVi) "Làm mới màn hình khóa khi đồng bộ kế hoạch." else "Refresh the lock screen on plan sync.",
                        style = MaterialTheme.typography.bodySmall, color = colors.onSurfaceVariant)
                }
                Switch(checked = autoUpdate, enabled = !applying, onCheckedChange = {
                    autoUpdate = it
                    AgentPreferences.setAutoLockWallpaperEnabled(context, it)
                })
            }
        }
        error?.let { Text(it, color = colors.error) }
        Button(onClick = { applyTheme(false) }, enabled = !applying,
            modifier = Modifier.fillMaxWidth().heightIn(min = 50.dp)) {
            Text(when {
                applying -> if (isVi) "Đang áp dụng…" else "Applying…"
                isVi -> "Đặt cho màn hình khóa"
                else -> "Set lock screen"
            }, fontWeight = FontWeight.SemiBold)
        }
        OutlinedButton(onClick = { applyTheme(true) }, enabled = !applying,
            modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
            Text(if (isVi) "Đặt cho cả hai màn hình" else "Set lock and home screens")
        }
        Spacer(Modifier.height(6.dp))
    }
}
