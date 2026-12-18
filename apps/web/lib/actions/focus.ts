"use server";

import {
  cancelFocusSession,
  completeFocusSession,
  pauseFocusSession,
  resumeFocusSession,
  startFocusSession,
} from "@/lib/data/focus";
import { friendlyDbError } from "@/lib/data/errors";
import { claimFocusCoinReward } from "@/lib/data/coin-wallet";
import { getWorkspace } from "@/lib/data/workspace";
import {
  focusStartSchema,
  validatePlannedDurationAgainstMinValid,
} from "@/lib/validation";
import { revalidateWorkspace } from "./shared";
import { firstIssue, type ActionState } from "./types";
import type { FocusMode } from "@/lib/data/types";

export async function startFocusAction(input: {
  taskId: string | null;
  mode: FocusMode;
  minutes: number;
}): Promise<ActionState> {
  const parsed = focusStartSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    const workspace = await getWorkspace();
    const minValidCheck = validatePlannedDurationAgainstMinValid({
      plannedMinutes: parsed.data.minutes,
      minValidFocusMinutes: workspace.settings.minValidFocusMinutes,
    });
    if (!minValidCheck.valid) {
      return { error: minValidCheck.error };
    }

    await startFocusSession({
      taskId: parsed.data.taskId ?? null,
      mode: parsed.data.mode,
      plannedMinutes: parsed.data.minutes,
    });
    revalidateWorkspace();
    return { success: "Focus session started." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function cancelFocusAction(sessionId: string): Promise<ActionState> {
  try {
    await cancelFocusSession(sessionId);
    revalidateWorkspace();
    return { success: "Session cancelled. Nothing was counted." };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export interface FocusPauseResumeResult extends ActionState {
  status?: "running" | "paused";
  pausedAt?: string | null;
  pausedSeconds?: number;
}

export async function pauseFocusAction(sessionId: string): Promise<FocusPauseResumeResult> {
  try {
    const res = await pauseFocusSession(sessionId);
    return {
      success: "Focus session paused.",
      status: "paused",
      pausedAt: res.pausedAt,
      pausedSeconds: res.pausedSeconds,
    };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function resumeFocusAction(sessionId: string): Promise<FocusPauseResumeResult> {
  try {
    const res = await resumeFocusSession(sessionId);
    return {
      success: "Focus session resumed.",
      status: "running",
      pausedAt: null,
      pausedSeconds: res.pausedSeconds,
    };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export interface FocusCompletionActionResult extends ActionState {
  verification?: {
    sessionId: string;
    actualMinutes: number;
    creditedMinutes: number;
    plannedMinutes: number;
    minValidMinutes: number;
    isValid: boolean;
    idempotent: boolean;
    coinsEarned?: number;
    coinBalance?: number;
  };
}

export async function completeFocusAction(
  sessionId: string,
): Promise<FocusCompletionActionResult> {
  try {
    const result = await completeFocusSession(sessionId);
    let coinsEarned: number | undefined;
    let coinBalance: number | undefined;
    try {
      const coinRes = await claimFocusCoinReward(sessionId);
      coinsEarned = coinRes.coinsEarned;
      coinBalance = coinRes.balance;
    } catch {
      // Non-fatal if migration 0035 is not yet applied on remote DB.
    }
    revalidateWorkspace();

    const verification = {
      ...result,
      ...(coinsEarned !== undefined ? { coinsEarned } : {}),
      ...(coinBalance !== undefined ? { coinBalance } : {}),
    };
    const coinTag = coinsEarned && coinsEarned > 0 ? ` (+${coinsEarned} 🪙)` : "";

    if (!result.isValid) {
      return {
        success: `Session ended (${result.actualMinutes}m elapsed) — below the minimum valid focus duration, so 0m were credited.${coinTag}`,
        verification,
        ...(coinsEarned !== undefined ? { coinsEarned } : {}),
        ...(coinBalance !== undefined ? { coinBalance } : {}),
      };
    }

    const capped = result.creditedMinutes < result.actualMinutes;
    return {
      success: capped
        ? `Session verified — ${result.creditedMinutes} focused minutes credited (${result.actualMinutes}m total elapsed, capped at 2× planned duration).${coinTag}`
        : `Session verified — ${result.creditedMinutes} focused minutes credited.${coinTag}`,
      verification,
      ...(coinsEarned !== undefined ? { coinsEarned } : {}),
      ...(coinBalance !== undefined ? { coinBalance } : {}),
    };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}
