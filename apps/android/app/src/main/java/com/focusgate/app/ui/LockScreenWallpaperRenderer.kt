package com.focusgate.app.ui

import android.app.WallpaperManager
import com.focusgate.app.util.GateBot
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
import android.text.TextPaint
import android.text.TextUtils
import com.focusgate.app.policy.RemotePlanSnapshot
import com.focusgate.app.util.AgentPreferences
import android.net.Uri
import java.io.File
import java.io.FileOutputStream

enum class LockScreenTheme(
    val id: String,
    val titleEn: String,
    val titleVi: String,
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
        val file = baseWallpaperFile(context)
        return if (file.exists()) BitmapFactory.decodeFile(file.absolutePath) else null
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

        // Work in a portrait design grid. Keep the OS clock and biometric controls clear.
        canvas.scale(s, s)
        val available = height / s * .52f
        val scale = minOf(1f, available / 820f)
        canvas.translate(540f * (1f - scale), height / s * .28f)
        canvas.scale(scale, scale)
        val primary = theme.textPrimary
        val accent = theme.accentColor
        val muted = androidx.core.graphics.ColorUtils.blendARGB(theme.textSecondary, primary, .52f)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG)
        val text = TextPaint(Paint.ANTI_ALIAS_FLAG)
        val medium = Typeface.create("sans-serif-medium", Typeface.NORMAL)
        fun label(value: String, x: Float, y: Float, size: Float, color: Int = primary,
                  align: Paint.Align = Paint.Align.LEFT, bold: Boolean = false, width: Float = 900f) {
            text.typeface = if (bold) medium else Typeface.DEFAULT
            text.color = color
            text.textSize = size
            text.textAlign = align
            val line = TextUtils.ellipsize(value, text, width, TextUtils.TruncateAt.END).toString()
            canvas.drawText(line, x, y - (text.ascent() + text.descent()) / 2f, text)
        }
        fun glass(top: Float, bottom: Float) {
            val rect = RectF(58f, top, 1022f, bottom)
            paint.color = theme.cardFill
            canvas.drawRoundRect(rect, 68f, 68f, paint)
            paint.shader = LinearGradient(58f, top, 600f, bottom, 0x20FFFFFF, 0x02FFFFFF, Shader.TileMode.CLAMP)
            paint.alpha = 255
            canvas.drawRoundRect(rect, 68f, 68f, paint)
            paint.shader = null
            paint.color = theme.cardStroke
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 2f
            canvas.drawRoundRect(rect, 68f, 68f, paint)
            paint.style = Paint.Style.FILL
        }

        val vi = data.isVi
        val date = data.date
        glass(0f, 192f)
        label(date.year.toString(), 108f, 58f, 48f, bold = true)
        val left = if (vi) "Còn ${data.daysLeft} ngày" else "${data.daysLeft} days left"
        label(left, 970f, 58f, 33f, muted, Paint.Align.RIGHT)
        label(if (data.yearPercent == 0) "<1%" else "${data.yearPercent}%", 246f, 58f, 38f, accent, bold = true)
        for (i in 0..11) {
            val x = 108f + 73f * i
            val active = i + 1 == date.monthValue
            paint.color = when {
                active -> accent
                i < date.monthValue -> theme.pillPast
                else -> theme.pillFuture
            }
            canvas.drawRoundRect(x, 100f, x + 61f, 117f, 9f, 9f, paint)
            label((i + 1).toString(), x + 30f, 148f, 28f, if (active) accent else muted, Paint.Align.CENTER, active)
        }

        val top = 216f
        val rowH = 68f
        val capacity = ((available / scale - top - 387f) / rowH).toInt().coerceIn(2, 8)
        val visible = if (data.pending.size > capacity) capacity - 1 else data.pending.size
        val rows = data.pending.size.coerceIn(1, capacity)
        glass(top, top + 387f + rows * rowH)
        val count = data.pending.size
        val heading = when {
            data.totalToday == 0 -> if (vi) "Hôm nay" else "Today"
            count == 0 -> if (vi) "Đã hoàn thành" else "All done"
            vi -> "Còn $count việc"
            count == 1 -> "1 task left"
            else -> "$count tasks left"
        }
        label(heading, 108f, top + 80f, 58f, bold = true, width = 675f)
        val ratio = "${data.completedToday}/${data.totalToday}"
        val progress = data.completedToday.toFloat() / data.totalToday.coerceAtLeast(1)
        val detail = if (vi) "$ratio việc đã xong" else "$ratio tasks done"
        label(detail, 108f, top + 146f, 36f, muted)
        val ring = RectF(830f, top + 46f, 960f, top + 176f)
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 14f
        paint.strokeCap = Paint.Cap.ROUND
        paint.color = theme.pillFuture
        canvas.drawOval(ring, paint)
        paint.color = accent
        if (progress > 0) canvas.drawArc(ring, -90f, progress * 360f, false, paint)
        label("${(progress * 100).toInt()}%", 895f, top + 111f, 34f, primary, Paint.Align.CENTER, true)
        paint.style = Paint.Style.FILL
        val days = if (vi) listOf("T2", "T3", "T4", "T5", "T6", "T7", "CN")
            else listOf("Mo", "Tu", "We", "Th", "Fr", "Sa", "Su")
        days.forEachIndexed { i, name ->
            val x = 170f + 123f * i
            val day = data.monday.plusDays(i.toLong())
            val active = day == date
            label(name, x, top + 233f, 30f, if (active) accent else muted, Paint.Align.CENTER, active)
            if (active) {
                paint.color = accent
                canvas.drawCircle(x, top + 294f, 37f, paint)
            }
            label(day.dayOfMonth.toString(), x, top + 294f, 35f,
                if (active) theme.bgBottom else primary, Paint.Align.CENTER, true)
        }
        paint.color = theme.cardStroke
        paint.strokeWidth = 2f
        canvas.drawLine(108f, top + 352f, 972f, top + 352f, paint)
        val firstY = top + 404f
        data.pending.take(visible).forEachIndexed { i, title ->
            val y = firstY + i * rowH
            paint.color = if (i == 0) accent else theme.textSecondary
            paint.style = if (i == 0) Paint.Style.FILL else Paint.Style.STROKE
            paint.strokeWidth = 3f
            canvas.drawCircle(126f, y, 13f, paint)
            label(title, 170f, y, 39f, bold = i == 0, width = 796f)
        }
        val more = count - visible
        if (more > 0) label(if (vi) "+ $more việc khác" else "+ $more more", 170f, firstY + visible * rowH, 33f, muted)
        if (count == 0) {
            val empty = if (data.totalToday == 0) {
                if (vi) "Chưa có việc trong kế hoạch" else "No tasks planned"
            } else if (vi) "Xong hết rồi, nghỉ ngơi nhé!" else "Everything is done. Enjoy your break!"
            label(empty, 108f, firstY, 37f, accent)
        }
        return bmp
    }

    private data class Applied(val data: LockScreenDashboardData, val theme: LockScreenTheme, val photoVersion: Long)
    private var lastApplied: Applied? = null

    private fun managed(c: Context) = c.getSharedPreferences("managed_wallpaper", Context.MODE_PRIVATE)

    private fun ownsLock(c: Context): Boolean = runCatching {
        val id = managed(c).getInt("lockId", 0)
        id > 0 && WallpaperManager.getInstance(c).getWallpaperId(WallpaperManager.FLAG_LOCK) == id
    }.getOrDefault(false)

    @Synchronized
    fun redactManaged(context: Context) {
        if (!ownsLock(context) || !managed(context).getBoolean("revealed", false)) return
        val data = lastApplied?.data ?: LockScreenDashboardData.from(null, AgentPreferences.getLanguage(context) == "vi")
        applyWallpaper(context, data.forDisplay(false), LockScreenTheme.fromId(AgentPreferences.getLockScreenTheme(context)),
            automatic = true)
    }

    @Synchronized
    fun refreshIfEnabled(context: Context, snapshot: RemotePlanSnapshot) {
        if (!AgentPreferences.isAutoLockWallpaperEnabled(context) || !ownsLock(context)) return
        val settings = GateBot.settings(context)
        if (!settings.enabled("lock")) return
        val data = LockScreenDashboardData.from(snapshot, AgentPreferences.getLanguage(context) == "vi").forDisplay(settings.revealTitle)
        val theme = LockScreenTheme.fromId(AgentPreferences.getLockScreenTheme(context))
        if (Applied(data, theme, baseWallpaperFile(context).lastModified()) != lastApplied) {
            applyWallpaper(context, data, theme, automatic = true)
        }
    }

    @Synchronized
    fun applyWallpaper(
        context: Context,
        data: LockScreenDashboardData,
        theme: LockScreenTheme,
        applyHomeToo: Boolean = false,
        automatic: Boolean = false,
    ): Boolean {
        return runCatching {
            val dm = context.resources.displayMetrics
            val w = minOf(dm.widthPixels, dm.heightPixels)
            val h = maxOf(dm.widthPixels, dm.heightPixels)
            val basePhoto = loadBaseWallpaperBitmap(context)
            // A shared home/lock wallpaper cannot be independently verified and redacted later.
            val reveal = !applyHomeToo && GateBot.settings(context).revealTitle
            val display = data.forDisplay(reveal)
            val bitmap = renderBitmap(
                data = display,
                theme = theme,
                width = w,
                height = h,
                basePhoto = basePhoto,
            )
            basePhoto?.recycle()
            try {
                val wm = WallpaperManager.getInstance(context)
                val flags = if (applyHomeToo) WallpaperManager.FLAG_LOCK or WallpaperManager.FLAG_SYSTEM
                    else WallpaperManager.FLAG_LOCK
                if (automatic && !ownsLock(context)) return false
                val id = wm.setBitmap(bitmap, null, false, flags)
                if (id <= 0) return false
                managed(context).edit().putInt("lockId", id).putBoolean("revealed", reveal).apply()
                AgentPreferences.setLockScreenTheme(context, theme.id)
                lastApplied = Applied(display, theme, baseWallpaperFile(context).lastModified())
            } finally {
                bitmap.recycle()
            }
            true
        }.getOrDefault(false)
    }
}
