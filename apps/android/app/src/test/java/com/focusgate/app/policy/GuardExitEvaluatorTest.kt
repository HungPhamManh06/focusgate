package com.focusgate.app.policy

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

class GuardExitEvaluatorTest {

    private fun task(
        id: String,
        kind: String = "must_do",
        status: String = "pending",
        required: Int = 25,
        done: Int = 0,
        title: String = "Task $id",
    ) = RemotePlanTask(
        planTaskId = "pt-$id",
        taskId = id,
        title = title,
        kind = kind,
        status = status,
        requiredFocusMinutes = required,
        focusDone = done,
    )

    private fun plan(
        status: String = "active",
        tasks: List<RemotePlanTask>,
    ) = RemoteDailyPlan(
        id = "plan-1",
        planDate = "2026-12-23",
        status = status,
        allTasksTotal = tasks.size,
        allTasksCompleted = tasks.count { it.status == "completed" },
        allCompleted = tasks.isNotEmpty() && tasks.all { it.status == "completed" },
        tasks = tasks,
    )

    @Test
    fun `guards when monitoring is on with pending must-do`() {
        val state = GuardExitEvaluator.evaluate(
            monitorEnabled = true,
            emergencyActive = false,
            plan = plan(
                tasks = listOf(
                    task("1", title = "Write report", required = 25, done = 10),
                    task("2", kind = "should_do", required = 15),
                ),
            ),
        )
        assertTrue(state.guarded)
        assertEquals(1, state.pendingMustDoCount)
        assertEquals(listOf("Write report"), state.pendingTitles)
        assertEquals("1", state.nextTaskId)
        assertEquals(15, state.remainingFocusMinutes)
        assertEquals("plan-1", state.planId)
    }

    @Test
    fun `does not guard when plan is completed`() {
        val state = GuardExitEvaluator.evaluate(
            monitorEnabled = true,
            emergencyActive = false,
            plan = plan(
                status = "completed",
                tasks = listOf(task("1", status = "completed")),
            ),
        )
        assertFalse(state.guarded)
    }

    @Test
    fun `does not guard during emergency`() {
        val state = GuardExitEvaluator.evaluate(
            monitorEnabled = true,
            emergencyActive = true,
            plan = plan(tasks = listOf(task("1"))),
        )
        assertFalse(state.guarded)
    }

    @Test
    fun `does not guard when monitoring is already off or no plan`() {
        assertFalse(
            GuardExitEvaluator.evaluate(
                monitorEnabled = false,
                emergencyActive = false,
                plan = plan(tasks = listOf(task("1"))),
            ).guarded,
        )
        val noPlan = GuardExitEvaluator.evaluate(
            monitorEnabled = true,
            emergencyActive = false,
            plan = null,
        )
        assertFalse(noPlan.guarded)
        assertNull(noPlan.planId)
    }

    @Test
    fun `does not guard when only should-do tasks remain`() {
        val state = GuardExitEvaluator.evaluate(
            monitorEnabled = true,
            emergencyActive = false,
            plan = plan(tasks = listOf(task("1", kind = "should_do"))),
        )
        assertFalse(state.guarded)
    }

    @Test
    fun `skips completed must-do and picks next pending task`() {
        val state = GuardExitEvaluator.evaluate(
            monitorEnabled = true,
            emergencyActive = false,
            plan = plan(
                tasks = listOf(
                    task("1", status = "completed", title = "Done"),
                    task("2", title = "Next", required = 20, done = 5),
                    task("3", title = "Later", required = 10, done = 0),
                ),
            ),
        )
        assertTrue(state.guarded)
        assertEquals(2, state.pendingMustDoCount)
        assertEquals("2", state.nextTaskId)
        assertEquals("Next", state.nextTaskTitle)
        assertEquals(25, state.remainingFocusMinutes)
    }
}
