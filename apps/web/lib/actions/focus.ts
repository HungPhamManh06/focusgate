"use server";

import {
  cancelFocusSession,
  completeFocusSession,
  getActiveSession,
  getFocusRelayState,
  pauseFocusSession,
  resumeFocusSession,
  startFocusSession,
} from "@/lib/data/focus";
import { friendlyDbError } from "@/lib/data/errors";
import { claimFocusCoinReward } from "@/lib/data/coin-wallet";
import { getWorkspace } from "@/lib/data/workspace";
import {
  focusStartSchema,
  shortFocusStartSchema,
  validatePlannedDurationAgainstMinValid,
} from "@/lib/validation";
import type { FocusSessionType } from "@/lib/domain/focus-tracking";
import type { FocusRelayState } from "@/lib/domain/focus-relay";
import { revalidateWorkspace } from "./shared";
import { firstIssue, type ActionState } from "./types";
import type { FocusMode } from "@/lib/data/types";
import { nextRecoveryStage } from "@/lib/domain/momentum-system";
import { deadline } from "@/lib/domain/focus-deadline";

export interface FocusStartActionResult extends ActionState {
  sessionId?: string;
  startedAt?: string;
  sessionType?: FocusSessionType;
}

export async function getActiveFocusSessionStatusAction(): Promise<{
  status: "none" | "running" | "paused" | "unknown";
}> {
  try {
    const session = await getActiveSession();
    if (!session) return { status: "none" };
    return { status: session.status === "paused" ? "paused" : "running" };
  } catch {
    return { status: "unknown" };
  }
}

export async function startFocusAction(input: {
  clientId?: string;
  taskId: string | null;
  mode: FocusMode;
  minutes: number;
  sessionType?: FocusSessionType;
}): Promise<FocusStartActionResult> {
  const parsed = focusStartSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    if ((parsed.data.sessionType ?? "standard_focus") === "standard_focus") {
      const workspace = await getWorkspace();
      const minValidCheck = validatePlannedDurationAgainstMinValid({
        plannedMinutes: parsed.data.minutes,
        minValidFocusMinutes: workspace.settings.minValidFocusMinutes,
      });
      if (!minValidCheck.valid) {
        return { error: minValidCheck.error };
      }
    }

    const started = await startFocusSession({
      clientId: input.clientId,
      taskId: parsed.data.taskId ?? null,
      mode: parsed.data.mode,
      plannedMinutes: parsed.data.minutes,
      sessionType: parsed.data.sessionType,
    });
    revalidateWorkspace();
    return {
      success: "Focus session started.",
      sessionId: started.id,
      startedAt: started.startedAt,
      sessionType: started.sessionType,
    };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

/** Starts an explicit short-focus session (1m launch, 2m timer, Momentum blocks). */
export async function startShortFocusAction(input: {
  clientId?: string;
  taskId: string | null;
  minutes: number;
  sessionType: "quick_focus_2m" | "micro_focus_1m" | "momentum_focus_5m";
}): Promise<FocusStartActionResult> {
  const parsed = shortFocusStartSchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };

  try {
    const started = await startFocusSession({
      clientId: input.clientId,
      taskId: parsed.data.taskId ?? null,
      mode: "custom",
      plannedMinutes: parsed.data.minutes,
      sessionType: parsed.data.sessionType,
    });
    revalidateWorkspace();
    return {
      success:
        parsed.data.sessionType === "micro_focus_1m"
          ? "1-minute focus session started."
          : parsed.data.sessionType === "momentum_focus_5m"
            ? "Momentum session started."
            : "Short focus session started.",
      sessionId: started.id,
      startedAt: started.startedAt,
      sessionType: started.sessionType,
    };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function advanceRecoveryAction(sessionId: string, target: number, clientId: string) {
  const session = await getActiveSession();
  if (!session || session.id !== sessionId || session.plannedMinutes !== target ||
      session.status !== "paused" || deadline(session) === null) return "changed";
  const minutes = nextRecoveryStage(session);
  if (!minutes) return "changed";

  // Only the device that actually saved this stage may start the next one.
  const saved = await completeFocusSession(session.id);
  if (saved.idempotent) return "changed";
  if (saved.plannedMinutes === target && saved.activeSeconds >= target * 60) {
    const started = await startShortFocusAction({
      taskId: session.taskId, sessionType: "momentum_focus_5m", minutes, clientId,
    });
    if (started.sessionId) return "started";
  }
  revalidateWorkspace();
  return "saved";
}

export async function getFocusRelayAction(
  sessionId: string,
): Promise<FocusRelayState | null> {
  if (!sessionId) return null;
  try {
    const [relay, workspace] = await Promise.all([getFocusRelayState(sessionId), getWorkspace()]);
    // The last session may have been a micro session. Relay starts standard focus.
    return relay && { ...relay, minValidMinutes: workspace.settings.minValidFocusMinutes };
  } catch {
    return null;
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
    sessionType?: FocusSessionType;
    actualMinutes: number;
    activeSeconds: number;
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
    const isStandardFocus = result.sessionType === "standard_focus";
    let coinsEarned: number | undefined;
    let coinBalance: number | undefined;
    if (isStandardFocus) {
      try {
        const coinRes = await claimFocusCoinReward(sessionId);
        coinsEarned = coinRes.coinsEarned;
        coinBalance = coinRes.balance;
      } catch {
        // Non-fatal if migration 0035 is not yet applied on remote DB.
      }
    }
    revalidateWorkspace();

    const verification = {
      ...result,
      ...(coinsEarned !== undefined ? { coinsEarned } : {}),
      ...(coinBalance !== undefined ? { coinBalance } : {}),
    };
    const coinTag = coinsEarned && coinsEarned > 0 ? ` (+${coinsEarned} 🪙)` : "";

    if (!isStandardFocus) {
      return {
        success: `Short focus recorded — ${result.activeSeconds}s added to today's focus time.`,
        verification,
      };
    }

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
