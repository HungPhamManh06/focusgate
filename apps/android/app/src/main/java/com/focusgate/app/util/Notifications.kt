package com.focusgate.app.util

import android.app.Notification
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.util.Log
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import com.focusgate.app.R
import com.focusgate.app.admin.EmergencyPresentationState
import com.focusgate.app.admin.EmergencyStatusPresentation
import com.focusgate.app.ui.MainActivity
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

object NotificationIds {
    const val CHANNEL_PROTECTION = "focusgate_protection"
    const val CHANNEL_ALERTS = "focusgate_alerts"
    const val MONITOR_NOTIFICATION = 1001
    const val PROTECTION_ALERT = 1002
    const val BLOCK_FAILED_ALERT = 1003
    const val EMERGENCY_ALERT = 1004
    const val LIVE_FOCUS_NOTIFICATION = 1005
    const val FLIP_UP_WARNING_ALERT = 1006
    const val BREAK_CYCLE_ALERT = 1007
    const val GUARD_REMINDER = 1008
    const val BUDGET_ALERT = 1009
    const val VICTORY_NOTE_REMINDER = 1010
    const val GATEBOT = 1011
}

object Notifications {
    private const val TAG = "FocusGateNotifications"

    fun monitorNotification(
        context: Context,
        usageGranted: Boolean,
        overlayGranted: Boolean,
        emergencyActive: Boolean = false,
        emergencyPresentation: EmergencyStatusPresentation? = null,
    ): Notification {
        val contentIntent = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val focusActionIntent = PendingIntent.getActivity(
            context,
            10011,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(MainActivity.EXTRA_START_QUICK_FOCUS, true)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val addTaskActionIntent = PendingIntent.getActivity(
            context,
            10012,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(MainActivity.EXTRA_OPEN_ADD_TASK, true)
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

        val isVi = AgentPreferences.getLanguage(context) == "vi"
        val planSummary = if (GateBot.settings(context).revealTitle) AgentPreferences.getPlanSummaryText(context) else ""
        val tasksPreview = if (GateBot.settings(context).revealTitle) AgentPreferences.getWidgetTasksPreview(context) else ""
        val focusRunning = AgentPreferences.isActiveFocusRunning(context)
        val unlocked = AgentPreferences.isPlanUnlocked(context)
        val lastSync = AgentPreferences.getLastSyncAt(context)
        val timeSuffix = if (lastSync > 0L) {
            val hhmm = SimpleDateFormat("HH:mm", Locale.getDefault()).format(Date(lastSync))
            if (isVi) " · Cập nhật $hhmm" else " · Synced $hhmm"
        } else {
            ""
        }

        val liveTitle = when {
            !usageGranted || !overlayGranted -> context.getString(R.string.notification_title)
            focusRunning -> if (isVi) "FocusGate · 🔴 Đang tập trung" else "FocusGate · 🔴 Focusing"
            unlocked -> if (isVi) "FocusGate · 🔓 Cổng đã mở" else "FocusGate · 🔓 Gate Open"
            planSummary.isNotBlank() -> "FocusGate · $planSummary"
            else -> context.getString(R.string.notification_title)
        }

        val text = when {
            !usageGranted -> context.getString(R.string.notification_usage_missing)
            !overlayGranted -> context.getString(R.string.notification_overlay_missing)
            emergencyPresentation?.state == EmergencyPresentationState.EMERGENCY_FAILED ->
                emergencyPresentation.message
            emergencyPresentation?.state == EmergencyPresentationState.EMERGENCY_ACTIVE_DEGRADED ->
                emergencyPresentation.message
            emergencyActive || emergencyPresentation?.state == EmergencyPresentationState.EMERGENCY_ACTIVE ->
                emergencyPresentation?.message ?: context.getString(R.string.notification_emergency_active)
            tasksPreview.isNotBlank() -> {
                val rpg = MobileRpgEngine.loadSnapshot(context)
                val hud = if (isVi) {
                    "📱 Mở máy: ${rpg.pickupsToday}/${rpg.pickupGoal} · 🛡️ Kháng: ${rpg.resistStreakToday}"
                } else {
                    "📱 Pickups: ${rpg.pickupsToday}/${rpg.pickupGoal} · 🛡️ Resisted: ${rpg.resistStreakToday}"
                }
                "$hud · $tasksPreview$timeSuffix"
            }
            else -> "${context.getString(R.string.notification_text)}$timeSuffix"
        }

        val builder = NotificationCompat.Builder(context, NotificationIds.CHANNEL_PROTECTION)
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle(liveTitle)
            .setContentText(text)
            .setStyle(NotificationCompat.BigTextStyle().bigText(text))
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setContentIntent(contentIntent)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setCategory(NotificationCompat.CATEGORY_SERVICE)
        if (usageGranted && overlayGranted && !focusRunning) {
            builder.addAction(
                android.R.drawable.ic_media_play,
                if (isVi) "⚡ Tập trung 25p" else "⚡ 25m Focus",
                focusActionIntent,
            )
            builder.addAction(
                android.R.drawable.ic_input_add,
                if (isVi) "+ Thêm việc" else "+ Add Task",
                addTaskActionIntent,
            )
        }
        return builder.build()
    }

    fun updateMonitorNotification(
        context: Context,
        usageGranted: Boolean,
        overlayGranted: Boolean,
        emergencyActive: Boolean = false,
        emergencyPresentation: EmergencyStatusPresentation? = null,
    ) {
        post(
            context,
            NotificationIds.MONITOR_NOTIFICATION,
            monitorNotification(
                context = context,
                usageGranted = usageGranted,
                overlayGranted = overlayGranted,
                emergencyActive = emergencyActive,
                emergencyPresentation = emergencyPresentation,
            ),
        )
    }

    fun notifyEmergencyIssue(context: Context, presentation: EmergencyStatusPresentation) {
        if (presentation.state != EmergencyPresentationState.EMERGENCY_ACTIVE_DEGRADED &&
            presentation.state != EmergencyPresentationState.EMERGENCY_FAILED
        ) {
            return
        }
        val title = if (presentation.state == EmergencyPresentationState.EMERGENCY_FAILED) {
            "Emergency access could not be verified"
        } else {
            "Emergency access partial restore"
        }
        val contentIntent = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, NotificationIds.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle(title)
            .setContentText(presentation.message)
            .setStyle(NotificationCompat.BigTextStyle().bigText(presentation.message))
            .setContentIntent(contentIntent)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()
        post(context, NotificationIds.EMERGENCY_ALERT, notification)
    }

    fun notifyProtectionLost(context: Context, reason: String) {
        val openIntent = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, NotificationIds.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle(context.getString(R.string.notification_protection_off_title))
            .setContentText(reason)
            .setStyle(NotificationCompat.BigTextStyle().bigText(reason))
            .setContentIntent(openIntent)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()
        post(context, NotificationIds.PROTECTION_ALERT, notification)
    }

    private fun guardRearmIntent(context: Context, requestCode: Int = 10080): PendingIntent =
        PendingIntent.getBroadcast(
            context,
            requestCode,
            Intent(context, com.focusgate.app.service.GuardActionReceiver::class.java).apply {
                action = com.focusgate.app.service.GuardActionReceiver.ACTION_REARM
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )

    fun notifyMonitoringDisabled(context: Context, pendingMustDo: Int = AgentPreferences.getGuardPendingMustDo(context)) {
        val isVi = AgentPreferences.getLanguage(context) == "vi"
        val title = if (isVi) "FocusGate đã tắt giám sát" else "FocusGate protection is off"
        val body = if (pendingMustDo > 0) {
            if (isVi) {
                "Bạn vừa tắt giám sát khi còn $pendingMustDo việc Bắt buộc hôm nay. Các ứng dụng đã chọn không còn bị giới hạn."
            } else {
                "You turned off monitoring while $pendingMustDo Must-do task(s) remain today. Selected apps are no longer restricted."
            }
        } else if (isVi) {
            "Bạn vừa tắt giám sát. Các ứng dụng đã chọn không còn bị giới hạn. Chạm để bật lại bảo vệ."
        } else {
            "You turned off monitoring. Selected apps are no longer restricted. Tap to turn protection back on."
        }
        val openIntent = PendingIntent.getActivity(
            context,
            0,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, NotificationIds.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(openIntent)
            .addAction(
                android.R.drawable.ic_lock_lock,
                if (isVi) "Bật lại giám sát" else "Turn protection back on",
                guardRearmIntent(context),
            )
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()
        post(context, NotificationIds.PROTECTION_ALERT, notification)
    }

    fun notifyGuardReminder(context: Context, pendingMustDo: Int) {
        val isVi = AgentPreferences.getLanguage(context) == "vi"
        val title = if (isVi) {
            "Còn $pendingMustDo việc để mở cổng hôm nay"
        } else {
            "$pendingMustDo task(s) left to open today's gate"
        }
        val body = if (isVi) {
            "Giám sát đang tắt. Bật lại để giữ Lá chắn hôm nay và làm tiếp 2 phút thôi."
        } else {
            "Monitoring is off. Turn it back on to keep today's Shield and try just 2 minutes."
        }
        val openIntent = PendingIntent.getActivity(
            context,
            10081,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, NotificationIds.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(openIntent)
            .addAction(
                android.R.drawable.ic_lock_lock,
                if (isVi) "Bật lại giám sát" else "Turn protection back on",
                guardRearmIntent(context, 10082),
            )
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()
        post(context, NotificationIds.GUARD_REMINDER, notification)
    }

    fun notifyEntertainmentBudgetWarning(context: Context, remainingMinutes: Int) {
        val isVi = AgentPreferences.getLanguage(context) == "vi"
        val title = if (isVi) "Sắp hết quỹ giải trí hôm nay" else "Almost out of today's leisure time"
        val body = if (isVi) {
            "Còn khoảng $remainingMinutes phút thưởng hôm nay. Hết quỹ, ứng dụng bị chặn sẽ tự khóa lại."
        } else {
            "About $remainingMinutes minutes of earned time left today. When it runs out, restricted apps lock again."
        }
        val openIntent = PendingIntent.getActivity(
            context,
            10083,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, NotificationIds.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(openIntent)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()
        post(context, NotificationIds.BUDGET_ALERT, notification)
    }

    fun notifyEntertainmentBudgetExhausted(context: Context) {
        val isVi = AgentPreferences.getLanguage(context) == "vi"
        val title = if (isVi) "Hết quỹ giải trí hôm nay" else "Today's leisure budget is used up"
        val body = if (isVi) {
            "Ứng dụng bị chặn đã bật khóa lại. Nghỉ một chút và chuẩn bị cho ngày mai nhé."
        } else {
            "Restricted apps are locked again. Take a break and get ready for tomorrow."
        }
        val openIntent = PendingIntent.getActivity(
            context,
            10084,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, NotificationIds.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.ic_lock_lock)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(openIntent)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()
        post(context, NotificationIds.BUDGET_ALERT, notification)
    }

    fun notifyVictoryNoteReminder(context: Context) {
        val isVi = AgentPreferences.getLanguage(context) == "vi"
        val title = if (isVi) "Ghi một chiến thắng nhỏ hôm nay" else "Write down one small win today"
        val body = if (isVi) {
            "Mở Hũ Chiến Thắng và lưu lại một điều bạn vừa làm được."
        } else {
            "Open the Victory Jar and save one thing you just did well."
        }
        val openIntent = PendingIntent.getActivity(
            context,
            10100,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra(MainActivity.EXTRA_OPEN_DISCOVER, "jar")
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, NotificationIds.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.ic_input_add)
            .setContentTitle(title)
            .setContentText(body)
            .setStyle(NotificationCompat.BigTextStyle().bigText(body))
            .setContentIntent(openIntent)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()
        post(context, NotificationIds.VICTORY_NOTE_REMINDER, notification)
    }

    fun cancelGuardNotifications(context: Context) {
        NotificationManagerCompat.from(context).cancel(NotificationIds.PROTECTION_ALERT)
        NotificationManagerCompat.from(context).cancel(NotificationIds.GUARD_REMINDER)
    }

    fun notifyBlockScreenFailed(context: Context, packageName: String) {
        val notification = NotificationCompat.Builder(context, NotificationIds.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.stat_sys_warning)
            .setContentTitle(context.getString(R.string.notification_block_failed_title))
            .setContentText(context.getString(R.string.notification_block_failed_body, packageName))
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setAutoCancel(true)
            .build()
        post(context, NotificationIds.BLOCK_FAILED_ALERT, notification)
    }

    internal fun showGateBot(context: Context, nudge: GateNudge) {
        val vi = AgentPreferences.getLanguage(context) == "vi"
        val intent = Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP)
            .putExtra(MainActivity.EXTRA_OPEN_DISCOVER, "gatebot")
        val open = PendingIntent.getActivity(context, NotificationIds.GATEBOT, intent,
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT)
        val text = if (GateBot.settings(context).revealTitle) nudge.text
            else if (vi) "Bạn muốn cùng mình xem lại kế hoạch?" else "Ready to check in?"
        post(context, NotificationIds.GATEBOT, NotificationCompat.Builder(context, NotificationIds.CHANNEL_PROTECTION)
            .setSmallIcon(android.R.drawable.ic_dialog_info).setContentTitle("GateBot")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE).setContentText(text).setSilent(true)
            .setTimeoutAfter(60 * 60_000L).setContentIntent(open).setAutoCancel(true).build())
    }

    internal fun showGoal(context: Context, target: AlarmTarget, muted: Boolean) {
        val vi = AgentPreferences.getLanguage(context) == "vi"
        val open = PendingIntent.getActivity(context, 20, Intent(context, MainActivity::class.java)
            .addFlags(Intent.FLAG_ACTIVITY_SINGLE_TOP or Intent.FLAG_ACTIVITY_CLEAR_TOP), PendingIntent.FLAG_IMMUTABLE)
        val builder = NotificationCompat.Builder(context, NotificationIds.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle("GateBot · " + target.minutes + " min" +
                if (GateBot.settings(context).revealTitle) " · " + AgentPreferences.getActiveFocusTitle(context).orEmpty() else "")
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setContentText(if (muted) (if (vi) "Chọn nghỉ hoặc tập trung tiếp" else "Rest or keep focusing")
                else if (vi) "Đã đạt mục tiêu" else "Goal reached")
            .setOngoing(true).setSilent(true).setOnlyAlertOnce(true)
            .setCategory(NotificationCompat.CATEGORY_ALARM).setContentIntent(open)
        if (!muted) {
            val stop = PendingIntent.getBroadcast(context, 24,
                Intent(context, com.focusgate.app.service.FocusNotificationActionReceiver::class.java)
                    .setAction(com.focusgate.app.service.FocusNotificationActionReceiver.ACTION_SILENCE)
                    .setData(android.net.Uri.fromParts("focusalarm", target.key, null)), PendingIntent.FLAG_IMMUTABLE)
            builder.addAction(android.R.drawable.ic_media_pause, if (vi) "Tắt chuông" else "Silence", stop)
        }
        post(context, NotificationIds.LIVE_FOCUS_NOTIFICATION, builder.build())
    }

    fun showLiveFocusNotification(
        context: Context,
        taskTitle: String,
        endsAtEpochMs: Long,
        isPaused: Boolean = false,
    ) {
        val isVi = AgentPreferences.getLanguage(context) == "vi"
        val openIntent = PendingIntent.getActivity(
            context,
            20,
            Intent(context, MainActivity::class.java).putExtra(MainActivity.EXTRA_OPEN_DISCOVER, "studio"),
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val completeIntent = PendingIntent.getBroadcast(
            context,
            21,
            Intent(context, com.focusgate.app.service.FocusNotificationActionReceiver::class.java).apply {
                action = com.focusgate.app.service.FocusNotificationActionReceiver.ACTION_COMPLETE_FOCUS
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val pauseIntent = PendingIntent.getBroadcast(
            context,
            22,
            Intent(context, com.focusgate.app.service.FocusNotificationActionReceiver::class.java).apply {
                action = com.focusgate.app.service.FocusNotificationActionReceiver.ACTION_PAUSE_FOCUS
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        FocusAlarm.arm(context)
        if (FocusAlarm.waiting()) return
        val builder = NotificationCompat.Builder(context, NotificationIds.CHANNEL_PROTECTION)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle((if (isVi) "Đang tập trung" else "Focusing") +
                if (GateBot.settings(context).revealTitle) " · $taskTitle" else "")
            .setContentText(
                if (isPaused) {
                    if (isVi) "Đã tạm dừng — chạm để tiếp tục" else "Paused — tap to resume"
                } else {
                    if (isVi) "Cổng giải trí đang khóa cho đến khi xong phiên" else "Leisure gate locked until sprint ends"
                },
            )
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setCategory(NotificationCompat.CATEGORY_PROGRESS)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(openIntent)
        if (AgentPreferences.getBreakEndsAtMs(context) <= System.currentTimeMillis()) builder.addAction(
                android.R.drawable.ic_menu_save,
                if (isVi) "Hoàn thành" else "Complete",
                completeIntent,
            )
        if (!isPaused && AgentPreferences.getActiveFocusSessionId(context) != null) builder.addAction(
                android.R.drawable.ic_media_pause,
                if (isVi) "Tạm dừng" else "Pause",
                pauseIntent,
            )


        if (!isPaused && endsAtEpochMs > System.currentTimeMillis()) {
            val goal = AgentPreferences.getActiveFocusPlannedMinutes(context)
            val remainingMin = ((endsAtEpochMs - System.currentTimeMillis()) / 60_000L).toInt().coerceIn(0, goal)
            builder
                .setWhen(endsAtEpochMs)
                .setShowWhen(true)
                .setUsesChronometer(true)
                .setChronometerCountDown(true)
                .setProgress(goal, goal - remainingMin, false)
        }

        post(context, NotificationIds.LIVE_FOCUS_NOTIFICATION, builder.build())
    }

    fun cancelLiveFocusNotification(context: Context) {
        NotificationManagerCompat.from(context).cancel(NotificationIds.LIVE_FOCUS_NOTIFICATION)
    }

    fun showFlipUpWarningNotification(context: Context, taskTitle: String) {
        val isVi = AgentPreferences.getLanguage(context) == "vi"
        val openIntent = PendingIntent.getActivity(
            context,
            10060,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, NotificationIds.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.ic_dialog_alert)
            .setContentTitle(
                if (isVi) "⚠️ Bạn vừa ngửa điện thoại! (15s)" else "⚠️ Phone lifted! (15s to decide)",
            )
            .setContentText(
                if (isVi) {
                    "Úp máy xuống trong 15s để giữ phiên, hoặc mở để chọn số phút tạm dừng — quá 15s phiên sẽ bị HUỶ!"
                } else {
                    "Flip face-down within 15s to keep this session, or pause — session cancels at 0s!"
                },
            )
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setAutoCancel(true)
            .setContentIntent(openIntent)
            .build()
        post(context, NotificationIds.FLIP_UP_WARNING_ALERT, notification)
    }

    fun cancelFlipUpWarningNotification(context: Context) {
        NotificationManagerCompat.from(context).cancel(NotificationIds.FLIP_UP_WARNING_ALERT)
    }

    fun showSessionCompleteBreakReadyNotification(context: Context) {
        val isVi = AgentPreferences.getLanguage(context) == "vi"
        val openIntent = PendingIntent.getActivity(
            context,
            10070,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, NotificationIds.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(
                if (isVi) "🎉 Xong 25p Tập Trung!" else "🎉 25m Focus Complete!",
            )
            .setContentText(
                if (isVi) {
                    "Hãy NGỬA màn hình điện thoại lên để bắt đầu 5 phút nghỉ ngơi nhé!"
                } else {
                    "Flip your phone FACE-UP now to begin your 5-minute break!"
                },
            )
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(openIntent)
            .build()
        post(context, NotificationIds.BREAK_CYCLE_ALERT, notification)
    }

    fun showBreakEndedResumeNotification(context: Context) {
        val isVi = AgentPreferences.getLanguage(context) == "vi"
        val openIntent = PendingIntent.getActivity(
            context,
            10071,
            Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
            },
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        val notification = NotificationCompat.Builder(context, NotificationIds.CHANNEL_ALERTS)
            .setSmallIcon(android.R.drawable.ic_lock_idle_alarm)
            .setContentTitle(
                if (isVi) "⏰ Hết 5 phút nghỉ ngơi!" else "⏰ 5-Minute Break Over!",
            )
            .setContentText(
                if (isVi) {
                    "Hãy ÚP mặt điện thoại xuống bàn để vào phiên tập trung 25p tiếp theo!"
                } else {
                    "Flip your phone FACE-DOWN on the desk to start your next 25m focus sprint!"
                },
            )
            .setVisibility(NotificationCompat.VISIBILITY_PRIVATE)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .setContentIntent(openIntent)
            .build()
        post(context, NotificationIds.BREAK_CYCLE_ALERT, notification)
    }

    private fun post(context: Context, id: Int, notification: Notification) {
        try {
            NotificationManagerCompat.from(context).notify(id, notification)
        } catch (exception: SecurityException) {
            // POST_NOTIFICATIONS was denied; the in-app status screen still works.
            Log.w(TAG, "Notification permission missing", exception)
        }
    }
}
