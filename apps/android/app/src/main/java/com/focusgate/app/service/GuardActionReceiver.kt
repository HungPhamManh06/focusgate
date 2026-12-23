package com.focusgate.app.service

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import com.focusgate.app.FocusGateApp
import com.focusgate.app.util.AgentPreferences
import com.focusgate.app.util.GuardEventReporter
import com.focusgate.app.util.Notifications
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

/** Handles the "Turn protection back on" notification action. */
class GuardActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_REARM) return
        val pending = goAsync()
        CoroutineScope(Dispatchers.IO).launch {
            try {
                if (!AgentPreferences.isMonitorEnabled(context)) {
                    FocusGateApp.coordinator(context).setMonitoring(true)
                    if (AgentPreferences.isMonitorEnabled(context)) {
                        GuardReminderWorker.cancel(context)
                        AgentPreferences.setGuardPendingMustDo(context, 0)
                        AgentPreferences.setGuardPendingRemainingFocus(context, 0)
                        AgentPreferences.setGuardLastDisableReason(context, null)
                        Notifications.cancelGuardNotifications(context)
                        GuardEventReporter.recordEvent(
                            context = context,
                            eventType = "monitoring_rearmed",
                            reasonCode = "notification",
                            pendingMustDo = 0,
                            remainingFocusMinutes = 0,
                        )
                    }
                }
            } finally {
                pending.finish()
            }
        }
    }

    companion object {
        const val ACTION_REARM = "com.focusgate.app.ACTION_GUARD_REARM"
    }
}
