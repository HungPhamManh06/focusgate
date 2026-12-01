import type { TaskKind, TaskStatus } from "@/lib/data/types";

export interface RolloverSourceTask {
  taskId: string;
  kind: TaskKind;
  status: TaskStatus;
  completedAt?: string | null;
  requiredFocusMinutes?: number;
  dueDate?: string | null;
}

export interface RolloverCandidate {
  taskId: string;
  kind: TaskKind;
  requiredFocusMinutes: number;
  source: "previous_plan" | "scheduled_today";
  needsDueDateBump: boolean;
}

const KIND_ORDER: Record<TaskKind, number> = {
  must_do: 0,
  should_do: 1,
  bonus: 2,
};

function isOpenTask(status: TaskStatus, completedAt?: string | null): boolean {
  if (completedAt) return false;
  return status === "todo" || status === "in_progress";
}

function extractIsoDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const m = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return m?.[1] ?? null;
}

/**
 * Pure, deterministic selector that merges:
 * 1) unfinished tasks from the most recent previous daily plan (keeping kind & focus target), and
 * 2) open tasks pre-scheduled for `todayIso` via Upcoming Planner.
 * Deduplicates by `taskId` and orders Must-do -> Should-do -> Bonus.
 */
export function selectRolloverCandidates(input: {
  todayIso: string;
  previousPlanTasks: ReadonlyArray<RolloverSourceTask>;
  scheduledForTodayTasks: ReadonlyArray<RolloverSourceTask>;
}): RolloverCandidate[] {
  const byTaskId = new Map<string, RolloverCandidate>();

  for (const item of input.previousPlanTasks) {
    if (!isOpenTask(item.status, item.completedAt)) continue;
    if (byTaskId.has(item.taskId)) continue;
    const due = extractIsoDate(item.dueDate);
    byTaskId.set(item.taskId, {
      taskId: item.taskId,
      kind: item.kind,
      requiredFocusMinutes: Math.max(0, item.requiredFocusMinutes ?? 0),
      source: "previous_plan",
      needsDueDateBump: Boolean(due && due < input.todayIso),
    });
  }

  for (const item of input.scheduledForTodayTasks) {
    if (!isOpenTask(item.status, item.completedAt)) continue;
    if (byTaskId.has(item.taskId)) continue;
    byTaskId.set(item.taskId, {
      taskId: item.taskId,
      kind: item.kind,
      requiredFocusMinutes: Math.max(0, item.requiredFocusMinutes ?? 0),
      source: "scheduled_today",
      needsDueDateBump: false,
    });
  }

  return Array.from(byTaskId.values()).sort(
    (a, b) => (KIND_ORDER[a.kind] ?? 2) - (KIND_ORDER[b.kind] ?? 2),
  );
}
