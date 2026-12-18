"use server";

import {
  completeTask,
  createTask,
  deleteTask,
  listTasks,
  reopenTask,
  updateTask,
  type TaskInput,
} from "@/lib/data/tasks";
import { addPlanTask, ensureTodayPlan } from "@/lib/data/planner";
import type { TaskKind } from "@/lib/data/types";
import { RANK_OUTSIDE_PLAN_CODE, describeTaskCompletion } from "@/lib/domain/rank-award-feedback";
import { RANK_DAILY_XP_CAP } from "@/lib/domain/rank-config";
import { parseQuickAddRank } from "@/lib/domain/quick-add-rank";
import { extractDateIso, parseNaturalDateFromTitle } from "@/lib/domain/upcoming-schedule";
import { rankDomainLabel } from "@/components/domain/rank/rank-labels";
import { claimTaskCoinReward } from "@/lib/data/coin-wallet";
import { friendlyDbError } from "@/lib/data/errors";
import { grantEarnedTime } from "@/lib/data/v2-settings";
import {
  dateInputToIso,
  taskFormSchema,
  taskKinds,
  type TaskFormValues,
} from "@/lib/validation";
import { revalidateWorkspace } from "./shared";
import { firstIssue, type ActionState } from "./types";

function toInput(values: TaskFormValues): TaskInput {
  return {
    title: values.title,
    description: values.description.length > 0 ? values.description : null,
    category: values.category,
    // "auto" is stored as NULL so the category mapping keeps deciding the
    // domain; an explicit domain is the override.
    rankDomain: values.rankDomain === "auto" ? null : values.rankDomain,
    kind: values.kind,
    priority: values.priority,
    estimatedMinutes: values.estimatedMinutes,
    requiredFocusMinutes: values.requiredFocusMinutes,
    dueDate: dateInputToIso(values.dueDate),
    isDailyHabit: Boolean(values.isDailyHabit),
  };
}

function readForm(formData: FormData) {
  return {
    title: formData.get("title") ?? "",
    description: formData.get("description") ?? "",
    category: formData.get("category") ?? "work",
    rankDomain: formData.get("rankDomain") ?? "auto",
    kind: formData.get("kind") ?? "should_do",
    priority: formData.get("priority") ?? "medium",
    estimatedMinutes: formData.get("estimatedMinutes") ?? 25,
    requiredFocusMinutes: formData.get("requiredFocusMinutes") ?? 20,
    dueDate: formData.get("dueDate") ?? "",
    isDailyHabit: formData.get("isDailyHabit") === "on",
  };
}

export async function createTaskAction(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const parsed = taskFormSchema.safeParse(readForm(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await createTask(toInput(parsed.data));
    revalidateWorkspace();
    return { success: "Task created." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function updateTaskAction(
  _state: ActionState,
  formData: FormData,
): Promise<ActionState> {
  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "Task id is missing." };

  const parsed = taskFormSchema.safeParse(readForm(formData));
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    await updateTask(id, toInput(parsed.data));
    revalidateWorkspace();
    return { success: "Task updated." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

/**
 * Completes a task and reports what LIFE RANK actually did.
 *
 * The old version answered "Task completed (+5m Earned Time)." either way, so a
 * task outside today's plan — which awards no XP — looked identical to one that
 * did. `describeTaskCompletion` now says the paid amount and domain, names the
 * full daily cap, and flags `rank_outside_plan` so the client can offer to add
 * the task to today's plan.
 */
export async function completeTaskAction(
  taskId: string,
  locale: "en" | "vi" = "en",
): Promise<ActionState> {
  const isVi = locale === "vi";
  try {
    const result = await completeTask(taskId);
    try {
      await grantEarnedTime(5, "task_completed");
    } catch {
      // Non-fatal if v2 RPC is not yet migrated.
    }
    let coinsEarned: number | undefined;
    let coinBalance: number | undefined;
    try {
      const coinRes = await claimTaskCoinReward({ taskOrPlanTaskId: taskId });
      coinsEarned = coinRes.coinsEarned;
      coinBalance = coinRes.balance;
    } catch {
      // Non-fatal if migration 0035 is not yet applied on remote DB.
    }
    revalidateWorkspace();
    const copy = describeTaskCompletion(result, {
      isVi,
      dailyCap: RANK_DAILY_XP_CAP,
      domainLabel: (domain) => rankDomainLabel(domain, isVi),
    });
    const coinSuffix = coinsEarned && coinsEarned > 0 ? ` (+${coinsEarned} 🪙)` : "";
    return {
      success: `${copy.message}${coinSuffix}`,
      ...(coinsEarned !== undefined ? { coinsEarned } : {}),
      ...(coinBalance !== undefined ? { coinBalance } : {}),
      ...(copy.code ? { code: copy.code } : {}),
    };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

/**
 * Plans a task the user already finished, then completes it again.
 *
 * `rpc_add_plan_task` refuses tasks that are already `completed`, so the
 * "Add to today" follow-up offered by the completion toast cannot just call the
 * planner: it has to reopen the task, plan it, and complete it in that order.
 * The second completion goes through the plan path, so the trigger now writes
 * the ledger row and the toast can report the XP that was actually awarded.
 *
 * Earned Time is granted by the first completion only; reopening does not
 * revoke it, so this action deliberately does not grant it again.
 */
export async function planCompletedTaskForTodayAction(input: {
  planId: string | null;
  taskId: string;
  kind: TaskKind;
  locale?: "en" | "vi";
}): Promise<ActionState> {
  const isVi = input.locale === "vi";
  if (!taskKinds.includes(input.kind)) return { error: "Choose a valid task type." };
  if (!input.taskId) return { error: "Task id is required." };

  try {
    await reopenTask(input.taskId);
    const planId = input.planId ?? (await ensureTodayPlan());
    await addPlanTask(planId, input.taskId, input.kind);
    const result = await completeTask(input.taskId);
    revalidateWorkspace();
    const copy = describeTaskCompletion(result, {
      isVi,
      dailyCap: RANK_DAILY_XP_CAP,
      domainLabel: (domain) => rankDomainLabel(domain, isVi),
    });
    if (copy.code === RANK_OUTSIDE_PLAN_CODE) {
      // The plan exists but is not active yet, so the trigger still pays nothing.
      // Say what actually happened instead of repeating "not in today's plan".
      return {
        success: isVi
          ? "Đã thêm vào kế hoạch hôm nay. XP Rank chỉ cộng khi kế hoạch đã khóa nên hiện chưa cộng XP."
          : "Added to today's plan. LIFE RANK XP is only paid on a locked (active) plan, so no XP was added yet.",
      };
    }
    return { success: copy.message, ...(copy.code ? { code: copy.code } : {}) };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function reopenTaskAction(taskId: string): Promise<ActionState> {
  try {
    await reopenTask(taskId);
    revalidateWorkspace();
    return { success: "Task reopened." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function deleteTaskAction(taskId: string): Promise<ActionState> {
  try {
    await deleteTask(taskId);
    revalidateWorkspace();
    return { success: "Task deleted." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function rescheduleTaskDateAction(
  taskId: string,
  dueDateIso: string | null,
): Promise<ActionState> {
  if (!taskId) return { error: "Task id is missing." };
  try {
    const all = await listTasks({ view: "all" });
    const existing = all.find((t) => t.id === taskId);
    if (!existing) return { error: "Task not found." };
    await updateTask(taskId, {
      title: existing.title,
      description: existing.description,
      category: existing.category,
      rankDomain: existing.rankDomain ?? null,
      kind: existing.kind,
      priority: existing.priority,
      estimatedMinutes: existing.estimatedMinutes,
      requiredFocusMinutes: existing.requiredFocusMinutes,
      dueDate: dueDateIso ? dateInputToIso(dueDateIso) : null,
      isDailyHabit: Boolean(existing.isDailyHabit),
    });
    revalidateWorkspace();
    return { success: dueDateIso ? `Scheduled for ${dueDateIso}.` : "Cleared scheduled date." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function rescheduleOverdueToTodayAction(todayIsoStr: string): Promise<ActionState> {
  try {
    const open = await listTasks({ view: "open" });
    const overdue = open.filter((t) => {
      const d = extractDateIso(t.dueDate);
      return Boolean(d && d < todayIsoStr);
    });
    if (overdue.length === 0) return { success: "No overdue tasks." };
    const targetIso = dateInputToIso(todayIsoStr);
    for (const task of overdue) {
      await updateTask(task.id, {
        title: task.title,
        description: task.description,
        category: task.category,
        rankDomain: task.rankDomain ?? null,
        kind: task.kind,
        priority: task.priority,
        estimatedMinutes: task.estimatedMinutes,
        requiredFocusMinutes: task.requiredFocusMinutes,
        dueDate: targetIso,
        isDailyHabit: Boolean(task.isDailyHabit),
      });
    }
    revalidateWorkspace();
    return { success: `Moved ${overdue.length} overdue tasks to today.` };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function quickAddScheduledTaskAction(input: {
  title: string;
  kind?: TaskKind;
  dueDate?: string | null;
  todayIso?: string;
}): Promise<ActionState> {
  const raw = input.title.trim();
  if (!raw) return { error: "Task title is required." };
  const parsedNatural = input.todayIso
    ? parseNaturalDateFromTitle(raw, input.todayIso)
    : { cleanTitle: raw, dueDate: null };
  // Quick-add used to force `work` + Automatic, so an English task captured here
  // always fed Career. A `#english` / `#study` tag now routes it; without a tag
  // the previous default is unchanged.
  const routed = parseQuickAddRank(parsedNatural.cleanTitle || raw);
  const finalTitle = routed.title;
  const finalDue = input.dueDate ?? parsedNatural.dueDate;

  try {
    await createTask({
      title: finalTitle.slice(0, 140),
      description: null,
      category: routed.category,
      rankDomain: routed.rankDomain,
      kind: input.kind ?? "must_do",
      priority: "medium",
      estimatedMinutes: 25,
      requiredFocusMinutes: 0,
      dueDate: finalDue ? dateInputToIso(finalDue) : null,
      isDailyHabit: false,
    });
    revalidateWorkspace();
    return { success: finalDue ? `Scheduled "${finalTitle}" for ${finalDue}.` : `Created "${finalTitle}".` };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}
