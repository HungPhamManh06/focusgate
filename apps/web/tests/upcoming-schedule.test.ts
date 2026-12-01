import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Task } from "../lib/data/types.ts";
import {
  addDaysIso,
  buildUpcomingSchedule,
  computeQuickRescheduleOptions,
  parseNaturalDateFromTitle,
} from "../lib/domain/upcoming-schedule.ts";

function mockTask(overrides: Partial<Task>): Task {
  return {
    id: overrides.id ?? "t-1",
    title: overrides.title ?? "Sample task",
    description: null,
    category: "work",
    kind: overrides.kind ?? "must_do",
    priority: "medium",
    status: overrides.status ?? "todo",
    estimatedMinutes: 25,
    requiredFocusMinutes: 0,
    dueDate: overrides.dueDate ?? null,
    completedAt: null,
    isDailyHabit: false,
    createdAt: "2026-12-01T00:00:00Z",
  };
}

describe("Upcoming Schedule domain helpers", () => {
  // 2026-12-01 is Tuesday (dow = 2)
  const today = "2026-12-01";

  it("parses Vietnamese and English natural dates from titles", () => {
    const r1 = parseNaturalDateFromTitle("Nộp báo cáo thuế ngày mai", today);
    assert.equal(r1.cleanTitle, "Nộp báo cáo thuế");
    assert.equal(r1.dueDate, "2026-12-02");

    const r2 = parseNaturalDateFromTitle("Họp khách hàng thứ 5", today);
    assert.equal(r2.cleanTitle, "Họp khách hàng");
    assert.equal(r2.dueDate, "2026-12-03");

    const r3 = parseNaturalDateFromTitle("Ôn thi 05/12", today);
    assert.equal(r3.cleanTitle, "Ôn thi");
    assert.equal(r3.dueDate, "2026-12-05");

    const r4 = parseNaturalDateFromTitle("Review design tomorrow", today);
    assert.equal(r4.cleanTitle, "Review design");
    assert.equal(r4.dueDate, "2026-12-02");

    const r5 = parseNaturalDateFromTitle("Mua sách cuối tuần", today);
    assert.equal(r5.cleanTitle, "Mua sách");
    assert.equal(r5.dueDate, "2026-12-05");
  });

  it("computes Todoist-style quick reschedule targets accurately", () => {
    const opts = computeQuickRescheduleOptions(today);
    assert.equal(opts.find((o) => o.key === "today")?.dateIso, "2026-12-01");
    assert.equal(opts.find((o) => o.key === "tomorrow")?.dateIso, "2026-12-02");
    assert.equal(opts.find((o) => o.key === "weekend")?.dateIso, "2026-12-05");
    assert.equal(opts.find((o) => o.key === "next_week")?.dateIso, "2026-12-07");
  });

  it("buckets open tasks into overdue, 14 upcoming days, later, and unscheduled", () => {
    const tasks: Task[] = [
      mockTask({ id: "overdue", dueDate: "2026-11-30T12:00:00Z" }),
      mockTask({ id: "today", dueDate: "2026-12-01T12:00:00Z" }),
      mockTask({ id: "tomorrow", dueDate: "2026-12-02T12:00:00Z" }),
      mockTask({ id: "later", dueDate: addDaysIso(today, 20) }),
      mockTask({ id: "none", dueDate: null }),
      mockTask({ id: "done", status: "completed", dueDate: "2026-12-01T12:00:00Z" }),
    ];

    const model = buildUpcomingSchedule(tasks, today, 14);
    assert.equal(model.overdue.length, 1);
    assert.equal(model.overdue[0]?.id, "overdue");
    assert.equal(model.days[0]?.tasks.length, 1);
    assert.equal(model.days[0]?.tasks[0]?.id, "today");
    assert.equal(model.days[1]?.tasks.length, 1);
    assert.equal(model.days[1]?.tasks[0]?.id, "tomorrow");
    assert.equal(model.later.length, 1);
    assert.equal(model.later[0]?.id, "later");
    assert.equal(model.unscheduled.length, 1);
    assert.equal(model.unscheduled[0]?.id, "none");
  });
});
