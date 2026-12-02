package com.focusgate.app.ui

import android.app.WallpaperManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.LinearGradient
import android.graphics.Paint
import android.graphics.RadialGradient
import android.graphics.Rect
import android.graphics.RectF
import android.graphics.Shader
import android.graphics.Typeface
import android.graphics.drawable.BitmapDrawable
import android.net.Uri
import android.os.Build
import java.io.File
import java.io.FileOutputStream
import java.util.Calendar

enum class LockScreenTheme(
    val id: String,
    val titleEn: String,
    val titleVi: String,
    val subtitleVi: String,
    val bgTop: Int,
    val bgMid: Int,
    val bgBottom: Int,
    val glowColor: Int,
    val cardFill: Int,
    val cardStroke: Int,
    val textPrimary: Int,
    val textSecondary: Int,
    val accentColor: Int,
    val pillPast: Int,
    val pillFuture: Int,
) {
    MIDNIGHT_GLASS(
        id = "midnight_glass",
        titleEn = "Midnight Glass",
        titleVi = "Kính Đêm Đô Thị",
        subtitleVi = "Giống ảnh mẫu · Kính mờ tối trên nền xanh đêm",
        bgTop = Color.parseColor("#1D3354"),
        bgMid = Color.parseColor("#101824"),
        bgBottom = Color.parseColor("#0B0E14"),
        glowColor = Color.parseColor("#38BDF8"),
        cardFill = Color.argb(208, 22, 25, 32),
        cardStroke = Color.argb(66, 255, 255, 255),
        textPrimary = Color.parseColor("#F8FAFC"),
        textSecondary = Color.parseColor("#94A3B8"),
        accentColor = Color.parseColor("#6EE7B7"),
        pillPast = Color.parseColor("#CBD5E1"),
        pillFuture = Color.argb(95, 71, 85, 105),
    ),
    AURORA(
        id = "aurora",
        titleEn = "Aurora Sanctuary",
        titleVi = "Cực Quang Ngọc",
        subtitleVi = "Nền cực quang lục bảo · Tím than huyền ảo",
        bgTop = Color.parseColor("#0D2F2E"),
        bgMid = Color.parseColor("#11192E"),
        bgBottom = Color.parseColor("#090B14"),
        glowColor = Color.parseColor("#34D399"),
        cardFill = Color.argb(200, 16, 28, 34),
        cardStroke = Color.argb(72, 110, 231, 183),
        textPrimary = Color.parseColor("#ECFDF5"),
        textSecondary = Color.parseColor("#94A3B8"),
        accentColor = Color.parseColor("#34D399"),
        pillPast = Color.parseColor("#A7F3D0"),
        pillFuture = Color.argb(85, 51, 65, 85),
    ),
    OBSIDIAN(
        id = "obsidian",
        titleEn = "Obsidian OLED",
        titleVi = "Đen Thuần OLED",
        subtitleVi = "Nền đen tuyệt đối tiết kiệm pin AMOLED",
        bgTop = Color.parseColor("#050507"),
        bgMid = Color.parseColor("#000000"),
        bgBottom = Color.parseColor("#000000"),
        glowColor = Color.parseColor("#F43F5E"),
        cardFill = Color.argb(235, 18, 18, 22),
        cardStroke = Color.argb(56, 255, 255, 255),
        textPrimary = Color.parseColor("#FAFAFA"),
        textSecondary = Color.parseColor("#8A8A96"),
        accentColor = Color.parseColor("#FB7185"),
        pillPast = Color.parseColor("#D4D4D8"),
        pillFuture = Color.argb(100, 52, 52, 60),
    ),
    MATCHA(
        id = "matcha",
        titleEn = "Matcha Zen",
        titleVi = "Trà Đạo Kyoto",
        subtitleVi = "Xanh rêu trầm dịu mắt · Nhịp kỷ luật tĩnh tại",
        bgTop = Color.parseColor("#1D3225"),
        bgMid = Color.parseColor("#14231A"),
        bgBottom = Color.parseColor("#0C1510"),
        glowColor = Color.parseColor("#86EFAC"),
        cardFill = Color.argb(212, 24, 38, 29),
        cardStroke = Color.argb(70, 187, 247, 208),
        textPrimary = Color.parseColor("#F0FDF4"),
        textSecondary = Color.parseColor("#A7C4B5"),
        accentColor = Color.parseColor("#86EFAC"),
        pillPast = Color.parseColor("#BBF7D0"),
        pillFuture = Color.argb(90, 62, 84, 70),
    );

    companion object {
        fun fromId(id: String): LockScreenTheme =
            entries.firstOrNull { it.id == id } ?: MIDNIGHT_GLASS
    }
}

data class LockScreenHabitRow(
    val title: String,
    val completedToday: Boolean,
    val streakDays: Int,
)

data class LockScreenDashboardData(
    val completedToday: Int,
    val totalToday: Int,
    val habits: List<LockScreenHabitRow>,
    val weeklyActivity: List<Int>, // 7 values for Mon..Sun
    val isVi: Boolean = true,
)

object LockScreenWallpaperRenderer {

    private const val BASE_WALLPAPER_FILENAME = "focusgate_lockscreen_base.jpg"

    fun baseWallpaperFile(context: Context): File =
        File(context.filesDir, BASE_WALLPAPER_FILENAME)

    fun hasCustomBaseWallpaper(context: Context): Boolean =
        baseWallpaperFile(context).let { it.exists() && it.length() > 0L }

    fun saveBaseWallpaperFromUri(context: Context, uri: Uri): Boolean {
        return runCatching {
            context.contentResolver.openInputStream(uri)?.use { input ->
                val raw = BitmapFactory.decodeStream(input) ?: return false
                // Downscale very large gallery photos safely to max 2400px to avoid OOM
                val maxDim = 2400
                val scale = minOf(1f, maxDim.toFloat() / maxOf(raw.width, raw.height).toFloat())
                val target = if (scale < 1f) {
                    Bitmap.createScaledBitmap(
                        raw,
                        (raw.width * scale).toInt().coerceAtLeast(1),
                        (raw.height * scale).toInt().coerceAtLeast(1),
                        true,
                    ).also { if (it !== raw) raw.recycle() }
                } else {
                    raw
                }
                FileOutputStream(baseWallpaperFile(context)).use { out ->
                    target.compress(Bitmap.CompressFormat.JPEG, 92, out)
                }
                target.recycle()
                true
            } ?: false
        }.getOrDefault(false)
    }

    fun clearCustomBaseWallpaper(context: Context) {
        runCatching { baseWallpaperFile(context).delete() }
    }

    fun loadBaseWallpaperBitmap(context: Context): Bitmap? {
        // 1. Prefer user's saved photo (works 100% on Android 11-16 with zero storage permissions)
        val saved = baseWallpaperFile(context)
        if (saved.exists() && saved.length() > 0L) {
            runCatching { BitmapFactory.decodeFile(saved.absolutePath) }
                .getOrNull()
                ?.let { return it }
        }
        // 2. Best-effort fallback: try reading current system wallpaper (works on Android <=12 or OEMs that allow it)
        return runCatching {
            val drawable = WallpaperManager.getInstance(context).drawable
            (drawable as? BitmapDrawable)?.bitmap
        }.getOrNull()
    }

    private fun drawCenterCropBitmap(canvas: Canvas, src: Bitmap, destW: Int, destH: Int) {
        val srcRatio = src.width.toFloat() / src.height.toFloat().coerceAtLeast(1f)
        val dstRatio = destW.toFloat() / destH.toFloat().coerceAtLeast(1f)
        val srcRect = if (srcRatio > dstRatio) {
            val cropW = (src.height * dstRatio).toInt().coerceAtLeast(1)
            val left = ((src.width - cropW) / 2).coerceAtLeast(0)
            Rect(left, 0, (left + cropW).coerceAtMost(src.width), src.height)
        } else {
            val cropH = (src.width / dstRatio).toInt().coerceAtLeast(1)
            val top = ((src.height - cropH) / 2).coerceAtLeast(0)
            Rect(0, top, src.width, (top + cropH).coerceAtMost(src.height))
        }
        val dstRect = Rect(0, 0, destW, destH)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG or Paint.FILTER_BITMAP_FLAG)
        canvas.drawBitmap(src, srcRect, dstRect, paint)
    }

    private val ROW_PALETTE = intArrayOf(
        Color.parseColor("#5EC2C6"), // cyan
        Color.parseColor("#7BC97F"), // green
        Color.parseColor("#E8837C"), // coral
        Color.parseColor("#7A9CE8"), // periwinkle
        Color.parseColor("#E8B85C"), // amber
        Color.parseColor("#B388EB"), // violet
        Color.parseColor("#F28B82"), // salmon
        Color.parseColor("#64D2CE"), // teal
    )

    private fun pickEmoji(title: String, index: Int): String {
        val lower = title.lowercase()
        return when {
            lower.contains("nước") || lower.contains("water") -> "💧"
            lower.contains("dậy") || lower.contains("sáng") || lower.contains("wake") -> "⏰"
            lower.contains("anh") || lower.contains("học") || lower.contains("english") || lower.contains("study") -> "🧠"
            lower.contains("chạy") || lower.contains("tập") || lower.contains("gym") || lower.contains("run") -> "🏃"
            lower.contains("đọc") || lower.contains("sách") || lower.contains("read") -> "📖"
            lower.contains("ngủ") || lower.contains("sleep") -> "😴"
            lower.contains("tiền") || lower.contains("tiết kiệm") || lower.contains("save") -> "💰"
            lower.contains("thiền") || lower.contains("meditat") -> "🧘"
            lower.contains("lau") || lower.contains("dọn") || lower.contains("nhà") -> "🧹"
            else -> listOf("🎯", "⚡", "✨", "📌", "🔥", "🌿", "💎", "🚀")[index % 8]
        }
    }

    fun renderBitmap(
        data: LockScreenDashboardData,
        theme: LockScreenTheme,
        width: Int = 1080,
        height: Int = 2400,
        basePhoto: Bitmap? = null,
    ): Bitmap {
        val bmp = Bitmap.createBitmap(width, height, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bmp)
        val s = width / 1080f

        // 1. User's own wallpaper photo (center-cropped) or atmospheric gradient fallback
        if (basePhoto != null && !basePhoto.isRecycled) {
            drawCenterCropBitmap(canvas, basePhoto, width, height)
            // Subtle dark scrim so frosted glass cards remain crisp over bright photos
            val scrimPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = Color.argb(42, 8, 10, 14)
            }
            canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), scrimPaint)
        } else {
            val bgPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                shader = LinearGradient(
                    0f, 0f, 0f, height.toFloat(),
                    intArrayOf(theme.bgTop, theme.bgMid, theme.bgBottom),
                    floatArrayOf(0f, 0.52f, 1f),
                    Shader.TileMode.CLAMP,
                )
            }
            canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), bgPaint)

            // Soft ambient glow behind top & mid cards
            val glowPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                shader = RadialGradient(
                    width * 0.5f,
                    height * 0.30f,
                    width * 0.72f,
                    intArrayOf(
                        Color.argb(52, Color.red(theme.glowColor), Color.green(theme.glowColor), Color.blue(theme.glowColor)),
                        Color.TRANSPARENT,
                    ),
                    null,
                    Shader.TileMode.CLAMP,
                )
            }
            canvas.drawRect(0f, 0f, width.toFloat(), height.toFloat(), glowPaint)
        }

        val padX = 56f * s
        val cardRadius = 44f * s
        val cardFillPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = theme.cardFill
            style = Paint.Style.FILL
        }
        val cardStrokePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = theme.cardStroke
            style = Paint.Style.STROKE
            strokeWidth = 2.2f * s
        }

        val cal = Calendar.getInstance()
        val year = cal.get(Calendar.YEAR)
        val currentMonth = cal.get(Calendar.MONTH) + 1 // 1..12
        val dayOfYear = cal.get(Calendar.DAY_OF_YEAR)
        val totalDaysInYear = cal.getActualMaximum(Calendar.DAY_OF_YEAR)
        val yearPct = ((dayOfYear * 100f) / totalDaysInYear.toFloat()).toInt().coerceIn(1, 100)
        val daysLeft = (totalDaysInYear - dayOfYear).coerceAtLeast(0)

        // Safe top offset so system lock screen clock sits cleanly above
        var y = height * 0.275f

        // ==================== CARD 1: YEAR PROGRESS ====================
        val yearCardH = 290f * s
        val yearRect = RectF(padX, y, width - padX, y + yearCardH)
        canvas.drawRoundRect(yearRect, cardRadius, cardRadius, cardFillPaint)
        canvas.drawRoundRect(yearRect, cardRadius, cardRadius, cardStrokePaint)

        val titlePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = theme.textPrimary
            textSize = 44f * s
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        val mutedPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = theme.textSecondary
            textSize = 27f * s
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
        }

        canvas.drawText(year.toString(), yearRect.left + 38f * s, yearRect.top + 70f * s, titlePaint)
        val pctText = "$yearPct%"
        val pctW = titlePaint.measureText(pctText)
        canvas.drawText(pctText, yearRect.right - 38f * s - pctW, yearRect.top + 70f * s, titlePaint)

        // 12 month pills
        val innerLeft = yearRect.left + 38f * s
        val innerW = yearRect.width() - 76f * s
        val pillGap = 14f * s
        val pillW = (innerW - pillGap * 11f) / 12f
        val pillH = 74f * s
        val pillTop = yearRect.top + 104f * s
        val pillPaint = Paint(Paint.ANTI_ALIAS_FLAG)
        val monthNumPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = 23f * s
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }

        for (m in 1..12) {
            val px = innerLeft + (m - 1) * (pillW + pillGap)
            val pRect = RectF(px, pillTop, px + pillW, pillTop + pillH)
            pillPaint.color = when {
                m < currentMonth -> theme.pillPast
                m == currentMonth -> theme.accentColor
                else -> theme.pillFuture
            }
            canvas.drawRoundRect(pRect, 18f * s, 18f * s, pillPaint)
            monthNumPaint.color = if (m == currentMonth) theme.textPrimary else theme.textSecondary
            canvas.drawText(m.toString(), pRect.centerX(), pRect.bottom + 34f * s, monthNumPaint)
        }

        val leftFooter = if (data.isVi) "Tỷ lệ hoàn thành $yearPct%" else "$yearPct% of year complete"
        val rightFooter = if (data.isVi) "Còn $daysLeft ngày" else "$daysLeft days left"
        canvas.drawText(leftFooter, innerLeft, yearRect.bottom - 26f * s, mutedPaint)
        val rfW = mutedPaint.measureText(rightFooter)
        canvas.drawText(rightFooter, yearRect.right - 38f * s - rfW, yearRect.bottom - 26f * s, mutedPaint)

        y = yearRect.bottom + 30f * s

        // ==================== CARD 2: WEEKLY HABIT MATRIX ====================
        val rows = data.habits.take(8).ifEmpty {
            listOf(
                LockScreenHabitRow(if (data.isVi) "Hoàn thành việc Bắt buộc" else "Finish Must-dos", data.completedToday >= data.totalToday && data.totalToday > 0, 1),
                LockScreenHabitRow(if (data.isVi) "Phiên tập trung sâu 25p" else "Deep Focus Sprint 25m", data.completedToday > 0, 1),
            )
        }
        val rowStep = 76f * s
        val weekCardH = (205f * s) + rows.size * rowStep
        val weekRect = RectF(padX, y, width - padX, y + weekCardH)
        canvas.drawRoundRect(weekRect, cardRadius, cardRadius, cardFillPaint)
        canvas.drawRoundRect(weekRect, cardRadius, cardRadius, cardStrokePaint)

        val headerText = if (data.isVi) "Tuần này" else "This week"
        canvas.drawText(headerText, weekRect.left + 38f * s, weekRect.top + 70f * s, titlePaint)

        // Compute Mon..Sun dates of current week
        val mondayCal = Calendar.getInstance().apply {
            firstDayOfWeek = Calendar.MONDAY
            set(Calendar.DAY_OF_WEEK, Calendar.MONDAY)
        }
        val todayDowIndex = ((cal.get(Calendar.DAY_OF_WEEK) + 5) % 7).coerceIn(0, 6) // 0=Mon..6=Sun
        val startDay = mondayCal.get(Calendar.DAY_OF_MONTH)
        val startMonth = mondayCal.get(Calendar.MONTH) + 1
        val endCal = (mondayCal.clone() as Calendar).apply { add(Calendar.DAY_OF_MONTH, 6) }
        val endDay = endCal.get(Calendar.DAY_OF_MONTH)
        val endMonth = endCal.get(Calendar.MONTH) + 1
        val rangeLabel = if (data.isVi) {
            "$startDay thg $startMonth – $endDay thg $endMonth"
        } else {
            "$startDay/$startMonth – $endDay/$endMonth"
        }
        canvas.drawText(
            rangeLabel,
            weekRect.left + 38f * s + titlePaint.measureText(headerText) + 22f * s,
            weekRect.top + 68f * s,
            mutedPaint,
        )

        // Top-right completion pill badge (e.g. 8/8)
        val badgeText = "${data.completedToday}/${data.totalToday.coerceAtLeast(rows.size)}"
        val badgeTextPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#0B1610")
            textSize = 30f * s
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            textAlign = Paint.Align.CENTER
        }
        val badgeW = (badgeTextPaint.measureText(badgeText) + 52f * s).coerceAtLeast(108f * s)
        val badgeRect = RectF(
            weekRect.right - 36f * s - badgeW,
            weekRect.top + 32f * s,
            weekRect.right - 36f * s,
            weekRect.top + 86f * s,
        )
        pillPaint.color = theme.accentColor
        canvas.drawRoundRect(badgeRect, 27f * s, 27f * s, pillPaint)
        canvas.drawText(badgeText, badgeRect.centerX(), badgeRect.centerY() + 11f * s, badgeTextPaint)

        // Day headers T2..CN
        val gridLeft = weekRect.left + 388f * s
        val gridRight = weekRect.right - 34f * s
        val colGap = 14f * s
        val colW = (gridRight - gridLeft - colGap * 6f) / 7f
        val dayNames = if (data.isVi) arrayOf("T2", "T3", "T4", "T5", "T6", "T7", "CN") else arrayOf("M", "T", "W", "T", "F", "S", "S")
        val colHeaderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            textSize = 23f * s
            textAlign = Paint.Align.CENTER
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }

        val dayHeaderY = weekRect.top + 130f * s
        val dayNumY = weekRect.top + 174f * s
        for (d in 0 until 7) {
            val dayCal = (mondayCal.clone() as Calendar).apply { add(Calendar.DAY_OF_MONTH, d) }
            val cx = gridLeft + d * (colW + colGap) + colW / 2f
            colHeaderPaint.color = theme.textSecondary
            canvas.drawText(dayNames[d], cx, dayHeaderY, colHeaderPaint)
            if (d == todayDowIndex) {
                pillPaint.color = theme.textPrimary
                canvas.drawCircle(cx, dayNumY - 9f * s, 24f * s, pillPaint)
                colHeaderPaint.color = Color.parseColor("#0F172A")
            } else {
                colHeaderPaint.color = theme.textPrimary
            }
            canvas.drawText(dayCal.get(Calendar.DAY_OF_MONTH).toString(), cx, dayNumY, colHeaderPaint)
        }

        // Habit rows + 7 colored bars
        val rowLabelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = theme.textPrimary
            textSize = 29f * s
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.NORMAL)
        }
        val barH = 26f * s
        rows.forEachIndexed { rIdx, habit ->
            val rowCenterY = weekRect.top + 230f * s + rIdx * rowStep
            val emoji = pickEmoji(habit.title, rIdx)
            val cleanTitle = if (habit.title.length > 15) "${habit.title.take(14)}…" else habit.title
            canvas.drawText("$emoji  $cleanTitle", weekRect.left + 34f * s, rowCenterY + 10f * s, rowLabelPaint)

            val rowColor = ROW_PALETTE[rIdx % ROW_PALETTE.size]
            val dimColor = Color.argb(62, Color.red(rowColor), Color.green(rowColor), Color.blue(rowColor))
            for (d in 0 until 7) {
                val bx = gridLeft + d * (colW + colGap)
                val bRect = RectF(bx, rowCenterY - barH / 2f, bx + colW, rowCenterY + barH / 2f)
                val filled = when {
                    d > todayDowIndex -> false
                    d == todayDowIndex -> habit.completedToday
                    else -> (data.weeklyActivity.getOrNull(d) ?: 0) > 0 || (habit.streakDays > (todayDowIndex - d))
                }
                pillPaint.color = if (filled) rowColor else dimColor
                canvas.drawRoundRect(bRect, 9f * s, 9f * s, pillPaint)
            }
        }

        y = weekRect.bottom + 30f * s

        // ==================== CARD 3 & 4: BOTTOM 2-COLUMN SUMMARY ====================
        val bottomH = 276f * s
        val colMidGap = 28f * s
        val halfW = (width - padX * 2f - colMidGap) / 2f
        val leftCard = RectF(padX, y, padX + halfW, y + bottomH)
        val rightCard = RectF(leftCard.right + colMidGap, y, width - padX, y + bottomH)

        canvas.drawRoundRect(leftCard, cardRadius, cardRadius, cardFillPaint)
        canvas.drawRoundRect(leftCard, cardRadius, cardRadius, cardStrokePaint)
        canvas.drawRoundRect(rightCard, cardRadius, cardRadius, cardFillPaint)
        canvas.drawRoundRect(rightCard, cardRadius, cardRadius, cardStrokePaint)

        // Left card: Today completion summary
        val allDone = data.totalToday > 0 && data.completedToday >= data.totalToday
        val leftHeaderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = if (allDone) theme.accentColor else theme.textPrimary
            textSize = 31f * s
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        val leftTitle = if (allDone) {
            if (data.isVi) "✓ Xong hết hôm nay" else "✓ All done today"
        } else {
            if (data.isVi) "● Tiến độ hôm nay" else "● Today's progress"
        }
        canvas.drawText(leftTitle, leftCard.left + 32f * s, leftCard.top + 66f * s, leftHeaderPaint)

        val bigStatPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = theme.textPrimary
            textSize = 86f * s
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        val scoreStr = "${data.completedToday}/${data.totalToday.coerceAtLeast(rows.size)}"
        canvas.drawText(scoreStr, leftCard.left + 34f * s, leftCard.bottom - 52f * s, bigStatPaint)
        if (allDone) {
            val checkPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = theme.accentColor
                textSize = 66f * s
                typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            }
            canvas.drawText("✓", leftCard.left + 44f * s + bigStatPaint.measureText(scoreStr), leftCard.bottom - 56f * s, checkPaint)
        }

        // Right card: Current streaks
        val rightHeaderPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = Color.parseColor("#FB923C")
            textSize = 31f * s
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
        }
        canvas.drawText(
            if (data.isVi) "🔥 Chuỗi hiện tại" else "🔥 Current streaks",
            rightCard.left + 30f * s,
            rightCard.top + 66f * s,
            rightHeaderPaint,
        )

        val topStreaks = rows.sortedByDescending { it.streakDays }.take(3)
        val streakLabelPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = theme.textPrimary
            textSize = 26f * s
        }
        val streakNumPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            color = theme.accentColor
            textSize = 29f * s
            typeface = Typeface.create(Typeface.SANS_SERIF, Typeface.BOLD)
            textAlign = Paint.Align.RIGHT
        }
        topStreaks.forEachIndexed { idx, item ->
            val sy = rightCard.top + 126f * s + idx * 54f * s
            val em = pickEmoji(item.title, idx)
            val shortName = if (item.title.length > 13) "${item.title.take(12)}…" else item.title
            canvas.drawText("$em $shortName", rightCard.left + 30f * s, sy, streakLabelPaint)
            canvas.drawText(
                item.streakDays.coerceAtLeast(1).toString(),
                rightCard.right - 30f * s,
                sy,
                streakNumPaint,
            )
        }

        return bmp
    }

    fun applyWallpaper(
        context: Context,
        data: LockScreenDashboardData,
        theme: LockScreenTheme,
        applyHomeToo: Boolean = false,
    ): Boolean {
        return runCatching {
            val dm = context.resources.displayMetrics
            val w = dm.widthPixels.coerceAtLeast(1080)
            val h = dm.heightPixels.coerceAtLeast(2200)
            val basePhoto = loadBaseWallpaperBitmap(context)
            val bitmap = renderBitmap(
                data = data,
                theme = theme,
                width = w,
                height = h,
                basePhoto = basePhoto,
            )
            val wm = WallpaperManager.getInstance(context)
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.N) {
                val flags = if (applyHomeToo) {
                    WallpaperManager.FLAG_LOCK or WallpaperManager.FLAG_SYSTEM
                } else {
                    WallpaperManager.FLAG_LOCK
                }
                wm.setBitmap(bitmap, null, true, flags)
            } else {
                wm.setBitmap(bitmap)
            }
            bitmap.recycle()
            true
        }.getOrDefault(false)
    }
}
