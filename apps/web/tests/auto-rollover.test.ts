import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  selectRolloverCandidates,
  selectSpecificRolloverTasks,
} from "../lib/domain/auto-rollover.ts";
import { buildUpcomingSchedule } from "../lib/domain/upcoming-schedule.ts";

describe("Auto-Rollover domain selector", () => {
  const today = "2026-12-02";

  it("carries over only unfinished tasks from previous plan and drops completed/cancelled", () => {
    const result = selectRolloverCandidates({
      todayIso: today,
      previousPlanTasks: [
        { taskId: "t-done", kind: "must_do", status: "completed", completedAt: "2026-12-01T10:00:00Z" },
        { taskId: "t-cancel", kind: "should_do", status: "cancelled", completedAt: null },
        {
          taskId: "t-open-1",
          kind: "must_do",
          status: "todo",
          completedAt: null,
          requiredFocusMinutes: 25,
          dueDate: "2026-12-01T12:00:00Z",
        },
        {
          taskId: "t-open-2",
          kind: "bonus",
          status: "in_progress",
          completedAt: null,
          requiredFocusMinutes: 0,
          dueDate: null,
        },
      ],
      scheduledForTodayTasks: [],
    });

    assert.equal(result.length, 2);
    assert.equal(result[0]?.taskId, "t-open-1");
    assert.equal(result[0]?.needsDueDateBump, true);
    assert.equal(result[0]?.requiredFocusMinutes, 25);
    assert.equal(result[1]?.taskId, "t-open-2");
    assert.equal(result[1]?.needsDueDateBump, false);
  });

  it("merges previous plan tasks with tasks pre-scheduled for today without duplicates", () => {
    const result = selectRolloverCandidates({
      todayIso: today,
      previousPlanTasks: [
        { taskId: "t-shared", kind: "must_do", status: "todo", requiredFocusMinutes: 30 },
        { taskId: "t-prev-bonus", kind: "bonus", status: "todo", requiredFocusMinutes: 0 },
      ],
      scheduledForTodayTasks: [
        { taskId: "t-shared", kind: "should_do", status: "todo", requiredFocusMinutes: 0 },
        { taskId: "t-sched-must", kind: "must_do", status: "todo", requiredFocusMinutes: 15 },
      ],
    });

    assert.equal(result.length, 3);
    // Ordered must_do first, then bonus; t-shared keeps previous_plan kind & focus target
    assert.deepEqual(
      result.map((r) => ({ id: r.taskId, kind: r.kind, source: r.source })),
      [
        { id: "t-shared", kind: "must_do", source: "previous_plan" },
        { id: "t-sched-must", kind: "must_do", source: "scheduled_today" },
        { id: "t-prev-bonus", kind: "bonus", source: "previous_plan" },
      ],
    );
  });

  it("selects only explicitly chosen open tasks and skips already-scheduled or completed items", () => {
    const picked = selectSpecificRolloverTasks({
      candidates: [
        { taskId: "t-1", kind: "must_do", status: "todo", requiredFocusMinutes: 25 },
        { taskId: "t-2", kind: "should_do", status: "todo", requiredFocusMinutes: 0 },
        { taskId: "t-3", kind: "bonus", status: "todo", requiredFocusMinutes: 0 },
        { taskId: "t-4", kind: "must_do", status: "completed", completedAt: "2026-12-01T12:00:00Z" },
      ],
      selectedTaskIds: ["t-2", "t-3", "t-4", "t-2"],
      alreadyInTargetPlanIds: ["t-3"],
    });

    assert.equal(picked.length, 1);
    assert.deepEqual(picked[0], {
      taskId: "t-2",
      kind: "should_do",
      requiredFocusMinutes: 0,
    });
  });

  it("places tasks deferred from today to tomorrow into the Tomorrow upcoming bucket", () => {
    const schedule = buildUpcomingSchedule(
      [
        {
          id: "t-lau-nha",
          title: "lau nhà, quét nhà",
          description: null,
          category: "personal",
          kind: "should_do",
          priority: "medium",
          estimatedMinutes: 30,
          requiredFocusMinutes: 0,
          dueDate: "2026-12-02T12:00:00.000Z",
          status: "todo",
          completedAt: null,
          createdAt: "2026-12-01T10:00:00.000Z",
        },
      ],
      "2026-12-01",
      14,
    );

    const tomorrowBucket = schedule.days.find((d) => d.dateIso === "2026-12-02");
    assert.equal(tomorrowBucket?.tasks.length, 1);
    assert.equal(tomorrowBucket?.tasks[0]?.id, "t-lau-nha");
  });
});
