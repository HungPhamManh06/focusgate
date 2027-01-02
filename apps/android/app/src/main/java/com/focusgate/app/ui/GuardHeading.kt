package com.focusgate.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.filled.Edit
import androidx.compose.material.icons.filled.Info
import androidx.compose.material.icons.filled.Lock
import androidx.compose.material.icons.filled.Warning
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import com.focusgate.app.policy.ProtectionLevel

@Composable
internal fun GuardHeading(
    isVi: Boolean, level: ProtectionLevel, serviceMissing: Boolean,
    onBreak: Boolean, emergency: Boolean, unsaved: Boolean,
) {
    fun tr(en: String, vi: String) = if (isVi) vi else en
    val title = when {
        emergency -> tr("Emergency access", "Đang mở khẩn cấp")
        onBreak -> tr("15-minute break", "Đang nghỉ 15 phút")
        serviceMissing -> tr("Restart monitoring", "Cần bật lại giám sát")
        level == ProtectionLevel.PROTECTED -> tr("Protected", "Đang bảo vệ")
        level == ProtectionLevel.DEGRADED -> tr("Check protection", "Cần kiểm tra bảo vệ")
        else -> tr("Protection off", "Đã tắt bảo vệ")
    }
    val paused = emergency || onBreak
    val warning = !paused && (serviceMissing || level != ProtectionLevel.PROTECTED)
    val tint = if (warning) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.primary
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically) {
        Icon(when {
            paused -> Icons.Default.Info
            warning -> Icons.Default.Warning
            else -> Icons.Default.Lock
        }, contentDescription = null, tint = tint)
        Text(title, style = MaterialTheme.typography.titleLarge, color = tint)
    }
    if (unsaved) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Default.Edit, contentDescription = null)
            Text(tr("Unsaved changes. The last saved rules still apply.",
                "Có thay đổi chưa lưu. Quy tắc đã lưu vẫn được áp dụng."),
                style = MaterialTheme.typography.bodyMedium)
        }
    }
}
