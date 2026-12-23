package com.focusgate.app.service

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.focusgate.app.FocusGateApp
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.GuardEventReporter
import com.focusgate.app.util.Notifications
import java.util.concurrent.TimeUnit

/**
 * Reminds the user 10 minutes after an early monitoring-off, or turns
 * monitoring back on after an opt-in bounded break.
 */
class GuardReminderWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        val context = applicationContext
        if (AgentPreferences.isMonitorEnabled(context)) return Result.success()
        val action = inputData.getString(KEY_ACTION) ?: ACTION_REMIND
        if (action == ACTION_AUTO_REARM) {
            runCatching { FocusGateApp.coordinator(context).setMonitoring(true) }
            if (AgentPreferences.isMonitorEnabled(context)) {
                GuardEventReporter.recordEvent(
                    context = context,
                    eventType = "monitoring_rearmed",
                    reasonCode = "auto_rearm",
                    pendingMustDo = 0,
                    remainingFocusMinutes = 0,
                )
                AgentPreferences.setGuardPendingMustDo(context, 0)
                AgentPreferences.setGuardPendingRemainingFocus(context, 0)
                AgentPreferences.setGuardLastDisableReason(context, null)
                GuardReminderWorker.cancel(context)
                Notifications.cancelGuardNotifications(context)
            }
        } else {
            val pending = AgentPreferences.getGuardPendingMustDo(context)
            if (pending > 0) {
                Notifications.notifyGuardReminder(context, pending)
            }
        }
        return Result.success()
    }

    companion object {
        const val ACTION_REMIND = "remind"
        const val ACTION_AUTO_REARM = "auto_rearm"
        private const val KEY_ACTION = "guard_action"
        private const val WORK_REMIND = "focusgate_guard_reminder"
        private const val WORK_AUTO = "focusgate_guard_auto_rearm"

        fun scheduleReminder(context: Context, delayMinutes: Long = 10L) {
            val request = OneTimeWorkRequestBuilder<GuardReminderWorker>()
                .setInputData(workDataOf(KEY_ACTION to ACTION_REMIND))
                .setInitialDelay(delayMinutes.coerceAtLeast(1L), TimeUnit.MINUTES)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                WORK_REMIND,
                ExistingWorkPolicy.REPLACE,
                request,
            )
        }

        fun scheduleAutoReArm(context: Context, delayMinutes: Long = 15L) {
            val request = OneTimeWorkRequestBuilder<GuardReminderWorker>()
                .setInputData(workDataOf(KEY_ACTION to ACTION_AUTO_REARM))
                .setInitialDelay(delayMinutes.coerceAtLeast(1L), TimeUnit.MINUTES)
                .build()
            WorkManager.getInstance(context).enqueueUniqueWork(
                WORK_AUTO,
                ExistingWorkPolicy.REPLACE,
                request,
            )
        }

        fun cancel(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_REMIND)
            WorkManager.getInstance(context).cancelUniqueWork(WORK_AUTO)
        }
    }
}
