package com.focusgate.app.ui

import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.TextButton
import com.focusgate.app.ui.theme.FocusGateTheme
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp

private data class ThemeOption(
    val id: String,
    val titleEn: String,
    val titleVi: String,
    val swatchBg: Color,
    val swatchCard: Color,
    val swatchAccent: Color,
)

private val THEME_OPTIONS = listOf(
    ThemeOption("auto", "Monochrome Glass · System", "Monochrome Glass · Tự động", Color(0xFFF4F4F7), Color.White, Color(0xFF19191B)),
    ThemeOption("crimson", "Crimson Editorial", "Giấy Ấm & Đỏ Thẫm", Color(0xFFF7F3F3), Color(0xFFFFFFFF), Color(0xFFB91C1C)),
    ThemeOption("espresso", "Soft Moss Night", "Xanh Lá Nhạt Đêm", Color(0xFF060A07), Color(0xFF132017), Color(0xFF86EFAC)),
    ThemeOption("obsidian", "Obsidian OLED", "Đen Thuần OLED", Color(0xFF000000), Color(0xFF111116), Color(0xFFF43F5E)),
    ThemeOption("matcha", "Kyoto Matcha", "Trà Đạo Kyoto", Color(0xFFF3F5F0), Color(0xFFE6ECE2), Color(0xFF2D6A4F)),
    ThemeOption("nordic", "Nordic Slate", "Bắc Âu Tối Giản", Color(0xFFF3F6FA), Color(0xFFE4ECF7), Color(0xFF2563EB)),
    ThemeOption("wellness", "Wellness Liquid Glass", "Kính Mờ Liquid Glass", Color(0xFF133C8A), Color(0xFF2250AB), Color(0xFFFACC15)),
    ThemeOption("velvet", "Velvet Shield", "Khiên Đêm Nhung", Color(0xFF07071A), Color(0xFF181A38), Color(0xFF7B7CFF)),
    ThemeOption("smarthome", "Smart Home VisionOS", "Kính Khói VisionOS", Color(0xFF1F1D1B), Color(0xFF35312D), Color(0xFF2DD4BF)),
)

@Composable
fun ThemePickerSheetContent(
    currentPreset: String,
    isVi: Boolean,
    onSelect: (String) -> Unit,
    onOpenLockScreenThemes: (() -> Unit)? = null,
) {
    val haptic = LocalHapticFeedback.current
    val preview = rememberSaveable(currentPreset) { mutableStateOf<String?>(null) }
    THEME_OPTIONS.find { it.id == preview.value }?.let { choice ->
        FocusGateTheme(preset = choice.id) {
            AlertDialog(
                onDismissRequest = { preview.value = null },
                title = { Text(if (isVi) choice.titleVi else choice.titleEn) },
                text = {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(if (isVi) "Xem trước" else "Preview", style = MaterialTheme.typography.labelLarge,
                            color = MaterialTheme.colorScheme.secondary)
                        MissionCard {
                            Text(if (isVi) "Tập trung" else "Focus", style = MaterialTheme.typography.titleMedium)
                            Text("25:00", style = MaterialTheme.typography.headlineLarge)
                        }
                    }
                },
                confirmButton = {
                    Button(onClick = { preview.value = null; onSelect(choice.id) }) {
                        Text(if (isVi) "Áp dụng" else "Apply")
                    }
                },
                dismissButton = {
                    TextButton(onClick = { preview.value = null }) { Text(if (isVi) "Hủy" else "Cancel") }
                }
            )
        }
    }
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 20.dp, vertical = 14.dp),
    ) {
        Text(
            text = if (isVi) "Bảng màu FocusGate" else "FocusGate themes",
            style = MaterialTheme.typography.titleLarge,
            modifier = Modifier.semantics { heading() },
        )
        Text(
            text = if (isVi) {
                "Monochrome Glass tự chuyển sáng và tối theo điện thoại."
            } else {
                "Monochrome Glass follows your phone’s light and dark modes."
            },
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.padding(top = 2.dp),
        )

        Spacer(Modifier.height(14.dp))

        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            THEME_OPTIONS.forEach { opt ->
                val selected = currentPreset == opt.id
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
                        .clickable(role = Role.Button) {
                            haptic.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            preview.value = opt.id
                        }
                        .padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Row(
                        modifier = Modifier.weight(1f),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        // FocusGate 25.0: 3-strip live palette preview (Bg · Card · Accent)
                        Row(
                            modifier = Modifier
                                .clip(RoundedCornerShape(10.dp))
                                .border(1.dp, MaterialTheme.colorScheme.outlineVariant, RoundedCornerShape(10.dp)),
                        ) {
                            Box(
                                modifier = Modifier
                                    .size(width = 16.dp, height = 30.dp)
                                    .background(opt.swatchBg),
                            )
                            Box(
                                modifier = Modifier
                                    .size(width = 16.dp, height = 30.dp)
                                    .background(opt.swatchCard),
                            )
                            Box(
                                modifier = Modifier
                                    .size(width = 14.dp, height = 30.dp)
                                    .background(opt.swatchAccent),
                            )
                        }
                        Text(
                            text = if (isVi) opt.titleVi else opt.titleEn,
                            style = MaterialTheme.typography.bodyLarge,
                            fontWeight = if (selected) FontWeight.Bold else FontWeight.Medium,
                        )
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
        if (onOpenLockScreenThemes != null) {
            Spacer(Modifier.height(14.dp))
            Button(
                onClick = onOpenLockScreenThemes,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Text(
                    text = if (isVi) "✨ Theme Màn hình khóa (Lịch & Chuỗi)" else "✨ Lock Screen Dashboard Themes",
                    fontWeight = FontWeight.Bold,
                )
            }
        }
        Spacer(Modifier.height(18.dp))
    }
}
