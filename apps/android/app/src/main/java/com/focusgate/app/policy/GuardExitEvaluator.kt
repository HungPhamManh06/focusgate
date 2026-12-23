package com.focusgate.app.policy

/**
 * Pure decision for the Guard "Monitoring" switch.
 *
 * When monitoring is on, no emergency is active and today's plan still has a
 * pending Must-do, turning monitoring off goes through the Guard sheet instead
 * of flipping immediately. Every other case keeps the fast toggle.
 */
data class GuardExitState(
    val guarded: Boolean,
    val pendingMustDoCount: Int = 0,
    val pendingTitles: List<String> = emptyList(),
    val nextTaskId: String? = null,
    val nextTaskTitle: String? = null,
    val remainingFocusMinutes: Int = 0,
    val planId: String? = null,
)

object GuardExitEvaluator {
    fun evaluate(
        monitorEnabled: Boolean,
        emergencyActive: Boolean,
        plan: RemoteDailyPlan?,
    ): GuardExitState {
        if (!monitorEnabled || emergencyActive || plan == null) {
            return GuardExitState(guarded = false, planId = plan?.id)
        }
        if (plan.status == "completed" || plan.status == "skipped") {
            return GuardExitState(guarded = false, planId = plan.id)
        }
        val pending = plan.tasks.filter { task ->
            task.kind == "must_do" && task.status != "completed"
        }
        if (pending.isEmpty()) {
            return GuardExitState(guarded = false, planId = plan.id)
        }
        val next = pending.firstOrNull()
        val remainingFocus = pending.sumOf { task ->
            maxOf(0, task.requiredFocusMinutes - task.focusDone)
        }
        return GuardExitState(
            guarded = true,
            pendingMustDoCount = pending.size,
            pendingTitles = pending.map { it.title },
            nextTaskId = next?.taskId?.takeIf { it.isNotBlank() },
            nextTaskTitle = next?.title,
            remainingFocusMinutes = remainingFocus,
            planId = plan.id,
        )
    }
}
