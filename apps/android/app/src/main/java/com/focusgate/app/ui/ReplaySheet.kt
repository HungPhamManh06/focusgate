package com.focusgate.app.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.net.Uri
import androidx.core.content.FileProvider
import java.io.File
import java.io.FileOutputStream
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.focusgate.app.util.AgentApi
import com.focusgate.app.util.DiscoverClient
import com.focusgate.app.util.ReplaySummary
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// ---- 7-Day Replay / Thước phim 7 ngày ----

@Composable
internal fun ReplaySheetContent(isVi: Boolean) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var period by remember { mutableStateOf(7) }
    var summary by remember { mutableStateOf<ReplaySummary?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var loading by remember { mutableStateOf(true) }

    fun load(days: Int) {
        loading = true
        error = null
        scope.launch {
            val res = withContext(Dispatchers.IO) { DiscoverClient.fetchReplay(context, days) }
            if (res != null) {
                summary = res
                error = null
            } else {
                error = AgentApi.lastErrorOrNetwork()
            }
            loading = false
        }
    }

    LaunchedEffect(period) { load(period) }

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .verticalScroll(rememberScrollState())
            .padding(horizontal = 16.dp)
            .padding(bottom = 24.dp),
    ) {
        Text(
            text = if (isVi) "🎬 Thước Phim 7 Ngày" else "🎬 7-Day Replay",
            style = MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
        )
        Spacer(Modifier.height(8.dp))
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            DiscoverChip(
                label = if (isVi) "7 ngày" else "7 days",
                selected = period == 7,
                modifier = Modifier.weight(1f),
                onClick = { period = 7 },
            )
            DiscoverChip(
                label = if (isVi) "30 ngày" else "30 days",
                selected = period == 30,
                modifier = Modifier.weight(1f),
                onClick = { period = 30 },
            )
        }
        SheetNotice(
            text = error?.let { discoverErrorText(it, isVi) },
            isError = true,
            retryLabel = if (isVi) "Thử lại" else "Retry",
            onRetry = { load(period) },
        )

        val data = summary
        if (loading && data == null) {
            Spacer(Modifier.height(10.dp))
            SheetHint(if (isVi) "Đang tải…" else "Loading…")
            return@Column
        }
        if (data == null) return@Column

        Spacer(Modifier.height(10.dp))
        val title = replayTitle(data.titleId, isVi)
        Surface(
            shape = RoundedCornerShape(14.dp),
            color = MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.55f),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Column(modifier = Modifier.padding(12.dp)) {
                Text(
                    text = title.first,
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = FontWeight.Bold,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = title.second,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onPrimaryContainer,
                )
                Spacer(Modifier.height(4.dp))
                Text(
                    text = "${data.startDate} → ${data.endDate}",
                    style = MaterialTheme.typography.labelSmall,
                    color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.8f),
                )
            }
        }
        Spacer(Modifier.height(10.dp))
        if (!data.hasActivity) {
            SheetHint(
                if (isVi) {
                    "Chưa có hoạt động trong ${data.periodDays} ngày qua."
                } else {
                    "No activity in the last ${data.periodDays} days yet."
                },
            )
        } else {
            ReplayLine(
                label = if (isVi) "Phút tập trung" else "Focus minutes",
                value = if (isVi) {
                    "${data.focusMinutes} (kỳ trước ${data.previousFocusMinutes})"
                } else {
                    "${data.focusMinutes} (previous ${data.previousFocusMinutes})"
                },
            )
            ReplayLine(
                label = if (isVi) "Phiên hợp lệ" else "Valid sessions",
                value = "${data.validSessionCount}/${data.completedSessionCount}",
            )
            ReplayLine(
                label = if (isVi) "Ngày có hoạt động" else "Active days",
                value = "${data.activeDays}/${data.periodDays}",
            )
            ReplayLine(
                label = if (isVi) "Giờ vàng" else "Peak hour",
                value = data.peakHour?.let { "$it:00" } ?: "—",
            )
            ReplayLine(
                label = if (isVi) "Việc đã xong" else "Tasks completed",
                value = "${data.tasksCompleted}",
            )
            ReplayLine(
                label = if (isVi) "Giữ cổng" else "Guard held",
                value = if (isVi) {
                    "${data.guardHeldDays} ngày · khiên ${data.shieldDays} · cứu ${data.rescuedDays} · đứt ${data.brokenDays}"
                } else {
                    "${data.guardHeldDays} days · shield ${data.shieldDays} · saved ${data.rescuedDays} · broken ${data.brokenDays}"
                },
            )
            ReplayLine(
                label = if (isVi) "Lần bị chặn" else "Blocked attempts",
                value = "${data.blockedAttempts}",
            )
            ReplayLine(
                label = if (isVi) "Thưởng" else "Rewards",
                value = "+${data.coinsEarned} 🪙 · +${data.xpEarned} XP",
            )
        }
        Spacer(Modifier.height(12.dp))
        OutlinedButton(
            onClick = { shareReplaySummary(context, data, isVi) },
            modifier = Modifier.fillMaxWidth(),
        ) {
            Text(if (isVi) "Chia sẻ thước phim" else "Share replay")
        }
    }
}

@Composable
private fun ReplayLine(label: String, value: String) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .padding(vertical = 4.dp),
        horizontalArrangement = Arrangement.SpaceBetween,
    ) {
        Text(
            text = label,
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.weight(1f),
        )
        Text(
            text = value,
            style = MaterialTheme.typography.bodySmall,
            fontWeight = FontWeight.SemiBold,
        )
    }
}

private fun replayTitle(titleId: String, isVi: Boolean): Pair<String, String> = when (titleId) {
    "steady_keeper" -> if (isVi) {
        "Người Giữ Nhịp Đều Đặn" to "Bạn đã xuất hiện đều đặn — đó là một kỹ năng thật sự, không phải may mắn."
    } else {
        "The Steady Keeper" to "You showed up consistently — that is a real skill, not luck."
    }
    "midnight_architect" -> if (isVi) {
        "Kiến Trúc Sư Đêm Khuya" to "Ý tưởng của bạn thường thức dậy sau khi thành phố đã đi ngủ."
    } else {
        "The Midnight Architect" to "Your best ideas tend to wake up after the city has gone quiet."
    }
    "sunrise_gatekeeper" -> if (isVi) {
        "Người Canh Cổng Bình Minh" to "Bạn bắt đầu ngày mới trước khi thế giới kịp ồn ào — buổi sáng là lợi thế yên tĩnh của bạn."
    } else {
        "The Sunrise Gatekeeper" to "You start before the world gets loud — mornings are your quiet advantage."
    }
    "task_sniper" -> if (isVi) {
        "Tay Săn Việc Gọn Gàng" to "Bạn hoàn thành việc đã bắt đầu và giữ chất lượng phiên tập trung."
    } else {
        "The Clean Finisher" to "You finish what you start and keep your focus sessions sharp."
    }
    else -> if (isVi) {
        "Người Xây Nền" to "Từng phút hợp lệ hôm nay là nền móng cho nhịp điệu ngày mai."
    } else {
        "The Foundation Builder" to "Every verified minute this week is a brick under tomorrow's rhythm."
    }
}

private fun shareReplaySummary(context: android.content.Context, data: ReplaySummary, isVi: Boolean) {
    val width = 720
    val height = 960
    val bitmap = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.drawColor(Color.parseColor("#F4F7F2"))
    val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = 44f
        color = Color.parseColor("#1F2A1F")
        isFakeBoldText = true
    }
    val bodyPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = 30f
        color = Color.parseColor("#2F3B2F")
    }
    canvas.drawText(if (isVi) "Thước phim ${data.periodDays} ngày" else "${data.periodDays}-day replay", 40f, 80f, titlePaint)
    var y = 140f
    val lines = listOf(
        (if (isVi) "Phút tập trung" else "Focus minutes") to "${data.focusMinutes}",
        (if (isVi) "Phiên hợp lệ" else "Valid sessions") to "${data.validSessionCount}/${data.completedSessionCount}",
        (if (isVi) "Ngày hoạt động" else "Active days") to "${data.activeDays}/${data.periodDays}",
        (if (isVi) "Việc đã xong" else "Tasks completed") to "${data.tasksCompleted}",
        (if (isVi) "Thưởng" else "Rewards") to "+${data.coinsEarned} coins · +${data.xpEarned} XP",
    )
    for ((label, value) in lines) {
        canvas.drawText("$label: $value", 40f, y, bodyPaint)
        y += 48f
    }
    val file = File(context.cacheDir, "replay_share.png")
    FileOutputStream(file).use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    val uri: Uri = FileProvider.getUriForFile(context, "${context.packageName}.fileprovider", file)
    val intent = Intent(Intent.ACTION_SEND).apply {
        type = "image/png"
        putExtra(Intent.EXTRA_STREAM, uri)
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
    }
    context.startActivity(Intent.createChooser(intent, if (isVi) "Chia sẻ" else "Share"))
}
