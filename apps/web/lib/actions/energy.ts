"use server";

import { getTodayEnergyCheckin, setTodayEnergyCheckin, getEnergyHistory } from "@/lib/data/energy";
import type { EnergyLevelValue } from "@/lib/data/energy";
import { friendlyDbError } from "@/lib/data/errors";
import { revalidateWorkspace } from "./shared";
import { firstIssue, type ActionState } from "./types";
import { z } from "zod";

const energySchema = z.object({
  energyLevel: z.enum(["high", "medium", "low"]),
});

export interface EnergyCheckinActionResult extends ActionState {
  energyLevel?: EnergyLevelValue;
  localDate?: string;
  updatedAtMs?: number;
  rewardApplied?: boolean;
  coinsEarned?: number;
  balance?: number;
  version?: number;
  walletUpdatedAtMs?: number;
}

export async function getEnergyHistoryAction(days = 7): Promise<{ history: Array<{ localDate: string; energyLevel: EnergyLevelValue }> } | { error: string }> {
  try {
    const history = await getEnergyHistory(days);
    return { history };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function getTodayEnergyAction(): Promise<EnergyCheckinActionResult> {
  try {
    const checkin = await getTodayEnergyCheckin();
    return {
      success: "ok",
      energyLevel: checkin?.energyLevel,
      localDate: checkin?.localDate,
    };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}

export async function setTodayEnergyAction(input: {
  energyLevel: EnergyLevelValue;
}): Promise<EnergyCheckinActionResult> {
  const parsed = energySchema.safeParse(input);
  if (!parsed.success) return { error: firstIssue(parsed.error) };
  try {
    const checkin = await setTodayEnergyCheckin(parsed.data.energyLevel);
    revalidateWorkspace();
    return {
      success: "ok",
      energyLevel: checkin.energyLevel,
      localDate: checkin.localDate,
      updatedAtMs: checkin.updatedAtMs,
      rewardApplied: checkin.rewardApplied,
      coinsEarned: checkin.coinsEarned,
      balance: checkin.balance,
      version: checkin.version,
      walletUpdatedAtMs: checkin.walletUpdatedAtMs,
    };
  } catch (error) {
    return { error: friendlyDbError(error) };
  }
}