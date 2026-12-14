package com.focusgate.app.ui

import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.widget.RemoteViews
import com.focusgate.app.R
import com.focusgate.app.util.AgentPreferences
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * FocusGate 7.0: Compact 2x2 Streak & 1-Tap Focus Home Screen Widget.
 */
class FocusGateStreakWidgetProvider : AppWidgetProvider() {

    override fun onUpdate(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetIds: IntArray,
    ) {
        for (appWidgetId in appWidgetIds) {
            updateWidget(context, appWidgetManager, appWidgetId)
        }
    }

    companion object {
        fun updateAll(context: Context) {
            val manager = AppWidgetManager.getInstance(context) ?: return
            val ids = manager.getAppWidgetIds(
                ComponentName(context, FocusGateStreakWidgetProvider::class.java),
            )
            for (id in ids) {
                updateWidget(context, manager, id)
            }
        }

        private fun updateWidget(
            context: Context,
            manager: AppWidgetManager,
            appWidgetId: Int,
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_focusgate_streak)
            val isVi = AgentPreferences.getLanguage(context) == "vi"
            val unlocked = AgentPreferences.isPlanUnlocked(context)
            val focusing = AgentPreferences.isActiveFocusRunning(context)

            val syncTime = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date())
            val badge = when {
                focusing -> if (isVi) "Đang tập trung · $syncTime" else "Focusing · $syncTime"
                unlocked -> if (isVi) "Cổng đã mở · $syncTime" else "Gate Open · $syncTime"
                else -> if (isVi) "Cổng đang khóa · $syncTime" else "Gate Locked · $syncTime"
            }
            views.setTextViewText(R.id.streak_widget_badge, badge)
            val baseSummary = AgentPreferences.getPlanSummaryText(context)
            val topTask = if (!unlocked) {
                AgentPreferences.getWidgetTasksPreview(context)
                    .lineSequence()
                    .map { it.trim().removePrefix("•").removePrefix("☐").trim() }
                    .firstOrNull { it.isNotBlank() && !it.startsWith("✓") }
            } else {
                null
            }
            val displaySummary = if (!topTask.isNullOrBlank()) {
                val clipped = if (topTask.length > 26) "${topTask.take(25)}…" else topTask
                "$baseSummary\n→ $clipped"
            } else {
                baseSummary
            }
            views.setTextViewText(R.id.streak_widget_summary, displaySummary)
            views.setTextViewText(
                R.id.streak_widget_cta,
                if (focusing) {
                    if (isVi) "Mở phiên" else "Open Sprint"
                } else {
                    if (isVi) "⚡ Focus 25p" else "⚡ 25m Focus"
                },
            )

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                102,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            val focusCtaIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(MainActivity.EXTRA_START_QUICK_FOCUS, !focusing)
            }
            val focusCtaPending = PendingIntent.getActivity(
                context,
                103,
                focusCtaIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.streak_widget_root, pendingIntent)
            views.setOnClickPendingIntent(R.id.streak_widget_cta, focusCtaPending)

            manager.updateAppWidget(appWidgetId, views)
        }
    }
}
