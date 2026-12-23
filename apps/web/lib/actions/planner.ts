"use server";

import {
  activatePlan,
  addPlanTask,
  amendPlanTask,
  completePlan,
  completePlanTask,
  confirmPlan,
  ensureTodayPlan,
  populateTodayHabits,
  removePlanTask,
} from "@/lib/data/planner";
import { friendlyDbError } from "@/lib/data/errors";
import { grantEarnedTime } from "@/lib/data/v2-settings";
import { taskKinds } from "@/lib/validation";
import { revalidateWorkspace } from "./shared";
import type { ActionState } from "./types";
import { claimPlanCoinReward, claimTaskCoinReward } from "@/lib/data/coin-wallet";
import { claimGuardShieldBonus } from "@/lib/data/guard-integrity";
import type { TaskKind } from "@/lib/data/types";

export async function createPlanAction(): Promise<ActionState> {
  try {
    await ensureTodayPlan();
    revalidateWorkspace();
    return { success: "Today's plan is ready." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function populateTodayHabitsAction(planId?: string | null): Promise<ActionState> {
  try {
    const targetPlanId = planId ?? (await ensureTodayPlan());
    const added = await populateTodayHabits(targetPlanId);
    revalidateWorkspace();
    return added > 0
      ? { success: `Loaded ${added} daily task${added === 1 ? "" : "s"} into today's plan.` }
      : { success: "No new daily habits or previous plan tasks to load." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function addPlanTaskAction(input: {
  planId: string;
  taskId: string;
  kind: TaskKind;
}): Promise<ActionState> {
  if (!taskKinds.includes(input.kind)) return { error: "Choose a valid task type." };
  try {
    await addPlanTask(input.planId, input.taskId, input.kind);
    revalidateWorkspace();
    return { success: "Task added to today's plan." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function addSuggestedTaskToTodayPlanAction(input: {
  planId: string | null;
  taskId: string;
  kind: TaskKind;
}): Promise<ActionState> {
  if (!taskKinds.includes(input.kind)) return { error: "Choose a valid task type." };
  if (!input.taskId) return { error: "Task id is required." };
  try {
    const targetPlanId = input.planId ?? (await ensureTodayPlan());
    await addPlanTask(targetPlanId, input.taskId, input.kind);
    revalidateWorkspace();
    return { success: "Task added to today's plan." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function removePlanTaskAction(planTaskId: string): Promise<ActionState> {
  try {
    await removePlanTask(planTaskId);
    revalidateWorkspace();
    return { success: "Task removed from the plan." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function amendPlanTaskAction(input: {
  planTaskId: string;
  newKind: TaskKind;
  reason?: string | null;
}): Promise<ActionState> {
  if (!taskKinds.includes(input.newKind)) return { error: "Choose a valid task type." };
  try {
    const outcome = await amendPlanTask(
      input.planTaskId,
      input.newKind,
      input.reason?.trim() || null,
    );
    revalidateWorkspace();
    if (!outcome.changed) return { success: "Task commitment tier unchanged." };
    return {
      success: outcome.exception
        ? "Exception recorded in gate history and task tier updated."
        : "Task commitment tier updated.",
    };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function confirmPlanAction(planId: string): Promise<ActionState> {
  try {
    await confirmPlan(planId);
    revalidateWorkspace();
    return { success: "Plan confirmed. It is now locked for editing." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function confirmAndActivatePlanAction(planId: string): Promise<ActionState> {
  try {
    await confirmPlan(planId);
    await activatePlan(planId);
    revalidateWorkspace();
    return { success: "Plan confirmed and focus is now active." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function activatePlanAction(planId: string): Promise<ActionState> {
  try {
    await activatePlan(planId);
    revalidateWorkspace();
    return { success: "Focus mode is active. Go do the work." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function completePlanTaskAction(
  planTaskId: string,
  coinOptions?: { multiplier?: number; bonus?: number; dateIso?: string | null },
): Promise<ActionState> {
  try {
    await completePlanTask(planTaskId);
    try {
      await grantEarnedTime(5, "plan_task_completed");
    } catch {
      // Non-fatal if v2 RPC is not yet migrated.
    }
    let coinsEarned: number | undefined;
    let coinBalance: number | undefined;
    try {
      const coinRes = await claimTaskCoinReward({
        taskOrPlanTaskId: planTaskId,
        multiplier: coinOptions?.multiplier,
        bonus: coinOptions?.bonus,
        dateIso: coinOptions?.dateIso ?? null,
      });
      coinsEarned = coinRes.coinsEarned;
      coinBalance = coinRes.balance;
    } catch {
      // Non-fatal if migration 0035 is not yet applied on remote DB.
    }
    revalidateWorkspace();
    return {
      success:
        coinsEarned && coinsEarned > 0
          ? `Task completed (+5m Earned Time · +${coinsEarned} 🪙).`
          : "Task completed (+5m Earned Time).",
      ...(coinsEarned !== undefined ? { coinsEarned } : {}),
      ...(coinBalance !== undefined ? { coinBalance } : {}),
    };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function completePlanAction(planId: string): Promise<ActionState> {
  try {
    await completePlan(planId);
    let coinsEarned: number | undefined;
    let coinBalance: number | undefined;
    try {
      const coinRes = await claimPlanCoinReward(planId);
      coinsEarned = coinRes.coinsEarned;
      coinBalance = coinRes.balance;
    } catch {
      // Non-fatal if migration 0035 is not yet applied on remote DB.
    }
    try {
      const shieldRes = await claimGuardShieldBonus();
      if (shieldRes.coinsEarned > 0) {
        coinsEarned = (coinsEarned ?? 0) + shieldRes.coinsEarned;
        if (shieldRes.balance !== undefined) coinBalance = shieldRes.balance;
      }
    } catch {
      // Non-fatal if migration 0046 is not yet applied on remote DB.
    }
    revalidateWorkspace();
    return {
      success:
        coinsEarned && coinsEarned > 0
          ? `Day complete (+${coinsEarned} 🪙). Your reward is ready to claim.`
          : "Day complete. Your reward is ready to claim.",
      ...(coinsEarned !== undefined ? { coinsEarned } : {}),
      ...(coinBalance !== undefined ? { coinBalance } : {}),
    };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}
