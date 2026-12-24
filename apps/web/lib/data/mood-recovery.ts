import "server-only";

import { withUser } from "@/lib/db";
import { getSupabaseContext } from "@/lib/supabase/data-client";

export interface MoodRecoveryXpAward {
  challengeId: string;
  awarded: boolean;
  duplicate: boolean;
  capped: boolean;
  xp: number;
  requestedXp: number;
  xpReward: number;
  dailyCap: number;
}

function toNumber(value: unknown): number {
  return typeof value === "number" && Number.isFinite(value) ? value : Number(value) || 0;
}

function toBoolean(value: unknown): boolean {
  return value === true;
}

function mapAward(raw: unknown, challengeId: string): MoodRecoveryXpAward {
  const row = (raw ?? {}) as Record<string, unknown>;
  const xpReward = toNumber(row.xpReward);
  return {
    challengeId: typeof row.challengeId === "string" ? row.challengeId : challengeId,
    awarded: toBoolean(row.awarded),
    duplicate: toBoolean(row.duplicate),
    capped: toBoolean(row.capped),
    xp: toNumber(row.xp),
    requestedXp: toNumber(row.requestedXp) || xpReward,
    xpReward,
    dailyCap: toNumber(row.dailyCap),
  };
}

/**
 * Claims server-verified LIFE RANK XP for a completed Mood Recovery challenge.
 * The channel id is validated and priced by `rpc_claim_mood_recovery_xp`; the
 * client never sends an XP amount. One payout per challenge per local day.
 */
export async function claimMoodRecoveryXp(challengeId: string): Promise<MoodRecoveryXpAward> {
  const ctx = await getSupabaseContext();
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_claim_mood_recovery_xp", {
      p_challenge_id: challengeId,
    });
    if (error) throw new Error(error.message);
    return mapAward(data, challengeId);
  }

  return withUser(async (db) => {
    const result = await db.query<{ result: unknown }>(
      "select public.rpc_claim_mood_recovery_xp($1) as result",
      [challengeId],
    );
    return mapAward(result.rows[0]?.result, challengeId);
  });
}
