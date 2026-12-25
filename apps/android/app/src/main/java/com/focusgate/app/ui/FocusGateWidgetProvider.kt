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

class FocusGateWidgetProvider : AppWidgetProvider() {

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
                ComponentName(context, FocusGateWidgetProvider::class.java),
            )
            for (id in ids) {
                updateWidget(context, manager, id)
            }
            FocusGateStreakWidgetProvider.updateAll(context)
        }

        private fun updateWidget(
            context: Context,
            manager: AppWidgetManager,
            appWidgetId: Int,
        ) {
            val views = RemoteViews(context.packageName, R.layout.widget_focusgate)
            val isVi = AgentPreferences.getLanguage(context) == "vi"
            val summary = AgentPreferences.getPlanSummaryText(context)
            val lastSync = AgentPreferences.getLastSyncAt(context)
            val syncTag = if (lastSync > 0L) {
                " · " + SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(lastSync))
            } else {
                ""
            }
            val focusRunning = AgentPreferences.isActiveFocusRunning(context)
            val unlocked = AgentPreferences.isPlanUnlocked(context)
            val statusPrefix = when {
                focusRunning -> "⚡ "
                unlocked -> "✓ "
                else -> "🔒 "
            }
            val preview = AgentPreferences.getWidgetTasksPreview(context)
            val rpg = com.focusgate.app.util.MobileRpgEngine.loadSnapshot(context)
            val rpgStrip = if (isVi) {
                "📱 Mở: ${rpg.pickupsToday}/${rpg.pickupGoal} · 🛡️ Kháng: ${rpg.resistStreakToday} · ${rpg.bossSpec.emoji} ${rpg.bossHp}HP"
            } else {
                "📱 Pickups: ${rpg.pickupsToday}/${rpg.pickupGoal} · 🛡️ ${rpg.resistStreakToday} · ${rpg.bossSpec.emoji} ${rpg.bossHp}HP"
            }
            val discoverSummary = AgentPreferences.getDiscoverSummaryText(context)
            val combinedPreview = if (preview.isNotBlank()) "$rpgStrip\n$preview" else rpgStrip
            val widgetPreview = if (discoverSummary.isNotBlank()) "$combinedPreview\n$discoverSummary" else combinedPreview
            views.setTextViewText(R.id.widget_status, "$statusPrefix$summary$syncTag")
            views.setTextViewText(R.id.widget_tasks_preview, widgetPreview)
            views.setTextViewText(
                R.id.widget_focus_btn,
                if (focusRunning) {
                    if (isVi) "● Đang chạy" else "● Live"
                } else {
                    if (isVi) "▶ 25p" else "▶ 25m"
                },
            )
            views.setTextViewText(R.id.widget_add_btn, if (isVi) "+ Thêm" else "+ Add")

            val launchIntent = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            val pendingIntent = PendingIntent.getActivity(
                context,
                0,
                launchIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.widget_root, pendingIntent)

            val focusIntent = Intent(context, MainActivity::class.java).apply {
                putExtra(MainActivity.EXTRA_START_QUICK_FOCUS, !focusRunning)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            val focusPendingIntent = PendingIntent.getActivity(
                context,
                2,
                focusIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.widget_focus_btn, focusPendingIntent)

            val addTaskIntent = Intent(context, MainActivity::class.java).apply {
                putExtra(MainActivity.EXTRA_OPEN_ADD_TASK, true)
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            }
            val addTaskPendingIntent = PendingIntent.getActivity(
                context,
                1,
                addTaskIntent,
                PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
            )
            views.setOnClickPendingIntent(R.id.widget_add_btn, addTaskPendingIntent)

            manager.updateAppWidget(appWidgetId, views)
        }
    }
}
