package com.focusgate.app.service

import android.content.Context
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import com.focusgate.app.util.Notifications
import java.util.concurrent.TimeUnit

class VictoryNoteReminderWorker(
    appContext: Context,
    params: WorkerParameters,
) : CoroutineWorker(appContext, params) {

    override suspend fun doWork(): Result {
        Notifications.notifyVictoryNoteReminder(applicationContext)
        return Result.success()
    }

    companion object {
        private const val WORK_NAME = "focusgate_victory_note_reminder"

        fun scheduleDaily(context: Context) {
            val request = PeriodicWorkRequestBuilder<VictoryNoteReminderWorker>(1, TimeUnit.DAYS)
                .setInitialDelay(4, TimeUnit.HOURS)
                .build()
            WorkManager.getInstance(context).enqueueUniquePeriodicWork(
                WORK_NAME,
                ExistingPeriodicWorkPolicy.KEEP,
                request,
            )
        }
    }
}
