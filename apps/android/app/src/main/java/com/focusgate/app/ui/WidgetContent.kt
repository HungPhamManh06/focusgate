package com.focusgate.app.ui

import android.appwidget.AppWidgetManager
import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import android.os.Bundle
import android.view.View
import android.widget.RemoteViews
import com.focusgate.app.R
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.MobileRpgEngine

internal fun RemoteViews.bindDashboard(context: Context, options: Bundle, small: Boolean): Boolean {
    val vi = AgentPreferences.getLanguage(context) == "vi"
    fun tr(vn: String, en: String) = if (vi) vn else en
    val gate = com.focusgate.app.util.GateBot.settings(context)
    val focus = AgentPreferences.isActiveFocusRunning(context) || AgentPreferences.getActiveFocusSessionId(context) != null
    val current = AgentPreferences.hasTodayWidgetData(context)
    val done = if (current) AgentPreferences.widgetDone(context) else 0
    val total = if (current) AgentPreferences.widgetTotal(context) else 0
    val status = when {
        focus -> tr("Tập trung", "Focusing")
        !current -> "FocusGate"
        AgentPreferences.isPlanUnlocked(context) -> tr("Đã mở", "Unlocked")
        else -> tr("Đang khóa", "Locked")
    }
    val title = when {
        !current -> tr("Đồng bộ", "Sync plan")
        total == 0 -> tr("Chưa có việc", "No tasks")
        done == total -> tr("Đã xong", "All done")
        !gate.revealTitle -> tr("Còn ${total - done} việc", "${total - done} tasks left")
        else -> AgentPreferences.getWidgetTasksPreview(context).substringBefore('\n').removePrefix("• ").trim()
    }
    val portrait = context.resources.configuration.orientation == android.content.res.Configuration.ORIENTATION_PORTRAIT
    val minHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT)
    val minWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH)
    val height = if (portrait) options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minHeight) else minHeight
    val width = if (portrait) minWidth else options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minWidth)
    val font = context.resources.configuration.fontScale
    val tall = height >= 70 + 68 * font
    val showExtra = !small && height >= 80 + 128 * font && width >= 215
    val summary = if (small) R.id.streak_widget_summary else R.id.widget_tasks_preview
    setInt(summary, "setMaxLines", if (tall) 2 else 1)
    setTextViewText(summary, title)
    val ratio = "$done/$total"
    val badge = if (small) R.id.streak_widget_badge else R.id.widget_status
    val showRing = !small && total > 0 && (width == 0 || width >= 174)
    setTextViewText(badge, when {
        total > 0 && !showRing -> "$status · $ratio"
        !small && current && width >= 215 && font <= 1.15f -> "FocusGate · $status"
        else -> status
    })
    val action = if (small) R.id.streak_widget_cta else R.id.widget_focus_btn
    setTextViewText(action, if (focus) tr("Mở phiên", "Open") else tr("▶ 25p", "▶ 25m"))
    setContentDescription(action, if (focus) tr("Mở phiên tập trung", "Open focus session")
        else tr("Tập trung 25 phút", "Focus for 25 minutes"))
    if (!small) {
        setTextViewText(R.id.widget_add_btn, tr("+ Thêm", "+ Add"))
        setViewVisibility(R.id.widget_progress, if (showRing) View.VISIBLE else View.GONE)
        if (showRing) {
            setImageViewBitmap(R.id.widget_progress, progressRing(context, done, total))
            setContentDescription(R.id.widget_progress, tr("Đã xong $ratio việc", "$ratio completed"))
        }
        setViewVisibility(R.id.widget_extra, if (showExtra) View.VISIBLE else View.GONE)
        if (showExtra) {
            val rpg = MobileRpgEngine.loadSnapshot(context)
            val stats = tr("Mở máy", "Pickups") + " ${rpg.pickupsToday}/${rpg.pickupGoal} · " +
                tr("Kháng", "Resist") + " ${rpg.resistStreakToday} · ${rpg.bossHp} HP"
            setTextViewText(R.id.widget_extra, if (gate.enabled("widget")) "$stats\nGateBot · " +
                tr("Xem gợi ý", "Check in") else stats)
        }
    }
    return focus
}

private fun progressRing(context: Context, done: Int, total: Int): Bitmap {
    val bitmap = Bitmap.createBitmap(144, 144, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        style = Paint.Style.STROKE
        strokeWidth = 12f
        strokeCap = Paint.Cap.ROUND
        color = context.getColor(R.color.widget_control)
    }
    canvas.drawCircle(72f, 72f, 64f, paint)
    paint.color = context.getColor(R.color.widget_accent)
    if (done > 0) canvas.drawArc(8f, 8f, 136f, 136f, -90f, 360f * done / total, false, paint)
    paint.style = Paint.Style.FILL
    paint.color = context.getColor(R.color.widget_text)
    paint.textAlign = Paint.Align.CENTER
    paint.typeface = Typeface.DEFAULT_BOLD
    paint.textSize = 38f
    val ratio = "$done/$total"
    paint.textSize *= minOf(1f, 104f / paint.measureText(ratio))
    canvas.drawText(ratio, 72f, 72f - (paint.ascent() + paint.descent()) / 2f, paint)
    return bitmap
}
