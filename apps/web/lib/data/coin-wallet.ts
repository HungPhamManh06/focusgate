import "server-only";

import { withUser } from "@/lib/db";
import { getSupabaseContext, unwrapSupabase } from "@/lib/supabase/data-client";

export type TaiXiuSide = "tai" | "xiu";

export type CoinActivityReason =
  | "daily_chest"
  | "morning_chest"
  | "quick_play"
  | "micro_step"
  | "boss_defeat"
  | "flash_bounty"
  | "distraction_resist"
  | "health_goal"
  | "checkin_bonus"
  | "chill_reset"
  | "crate_open"
  | "decor_purchase";

export interface CoinWalletSnapshot {
  balance: number;
  version: number;
  updatedAtMs: number;
  applied?: boolean;
}

export interface CoinClaimSnapshot extends CoinWalletSnapshot {
  coinsEarned: number;
}

export interface TaiXiuStartResult {
  roundId: string;
  opensAtMs: number;
}

export interface TaiXiuBetResult {
  dice: [number, number, number];
  total: number;
  result: TaiXiuSide;
  side: TaiXiuSide;
  stake: number;
  won: boolean;
  payout: number;
  net: number;
  balance: number;
  version: number;
  updatedAtMs: number;
}

export type CoinWalletErrorCode =
  | "unauthorized"
  | "invalid"
  | "insufficient_coins"
  | "round_locked"
  | "round_not_found"
  | "round_already_settled"
  | "unknown";

export class CoinWalletError extends Error {
  code: CoinWalletErrorCode;
  constructor(code: CoinWalletErrorCode, message: string) {
    super(message);
    this.name = "CoinWalletError";
    this.code = code;
  }
}

function mapError(error: unknown): CoinWalletError {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("not_authenticated") || message.toLowerCase().includes("unauthorized")) {
    return new CoinWalletError("unauthorized", message);
  }
  const direct: CoinWalletErrorCode[] = [
    "insufficient_coins",
    "round_locked",
    "round_not_found",
    "round_already_settled",
  ];
  for (const code of direct) {
    if (message.includes(code)) return new CoinWalletError(code, message);
  }
  if (message.includes("invalid_")) {
    return new CoinWalletError("invalid", message);
  }
  return new CoinWalletError("unknown", message);
}

function toNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value) || 0;
}

function mapSnapshot(raw: unknown): CoinWalletSnapshot {
  const row = (raw ?? {}) as Record<string, unknown>;
  return {
    balance: toNumber(row.balance),
    version: toNumber(row.version),
    updatedAtMs: toNumber(row.updatedAtMs),
    applied: typeof row.applied === "boolean" ? row.applied : undefined,
  };
}

export async function getCoinWallet(request?: Request): Promise<CoinWalletSnapshot> {
  try {
    const ctx = await getSupabaseContext(request);
    if (ctx) {
      const data = unwrapSupabase(await ctx.supabase.rpc("rpc_coin_wallet_get"));
      return mapSnapshot(data);
    }
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>("select public.rpc_coin_wallet_get() as result");
      return mapSnapshot(result.rows[0]?.result);
    });
  } catch (error) {
    throw mapError(error);
  }
}

export async function migrateLocalCoins(
  request: Request,
  input: { localBalance: number; idempotencyKey: string },
): Promise<CoinWalletSnapshot> {
  try {
    const ctx = await getSupabaseContext(request);
    if (ctx) {
      const data = unwrapSupabase(
        await ctx.supabase.rpc("rpc_coin_migrate_local", {
          p_local_balance: input.localBalance,
          p_idempotency_key: input.idempotencyKey,
        }),
      );
      return mapSnapshot(data);
    }
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_coin_migrate_local($1, $2) as result",
        [input.localBalance, input.idempotencyKey],
      );
      return mapSnapshot(result.rows[0]?.result);
    });
  } catch (error) {
    throw mapError(error);
  }
}

export async function startTaiXiuRound(request: Request): Promise<TaiXiuStartResult> {
  try {
    const ctx = await getSupabaseContext(request);
    let raw: unknown;
    if (ctx) {
      raw = unwrapSupabase(await ctx.supabase.rpc("rpc_tai_xiu_start"));
    } else {
      raw = await withUser(async (db) => {
        const result = await db.query<{ result: unknown }>("select public.rpc_tai_xiu_start() as result");
        return result.rows[0]?.result;
      });
    }
    const row = (raw ?? {}) as Record<string, unknown>;
    if (typeof row.roundId !== "string") {
      throw new CoinWalletError("unknown", "Invalid round payload");
    }
    return { roundId: row.roundId, opensAtMs: toNumber(row.opensAtMs) };
  } catch (error) {
    throw mapError(error);
  }
}

export async function setCoinBalance(
  request: Request,
  input: { balance: number; idempotencyKey: string },
): Promise<CoinWalletSnapshot> {
  try {
    const ctx = await getSupabaseContext(request);
    if (ctx) {
      const data = unwrapSupabase(
        await ctx.supabase.rpc("rpc_coin_set_balance", {
          p_balance: input.balance,
          p_idempotency_key: input.idempotencyKey,
        }),
      );
      return mapSnapshot(data);
    }
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_coin_set_balance($1, $2) as result",
        [input.balance, input.idempotencyKey],
      );
      return mapSnapshot(result.rows[0]?.result);
    });
  } catch (error) {
    throw mapError(error);
  }
}

export async function betTaiXiuRound(
  request: Request,
  input: { roundId: string; side: TaiXiuSide; stake: number; idempotencyKey: string },
): Promise<TaiXiuBetResult> {
  try {
    const ctx = await getSupabaseContext(request);
    let raw: unknown;
    if (ctx) {
      raw = unwrapSupabase(
        await ctx.supabase.rpc("rpc_tai_xiu_bet", {
          p_round_id: input.roundId,
          p_side: input.side,
          p_stake: input.stake,
          p_idempotency_key: input.idempotencyKey,
        }),
      );
    } else {
      raw = await withUser(async (db) => {
        const result = await db.query<{ result: unknown }>(
          "select public.rpc_tai_xiu_bet($1, $2, $3, $4) as result",
          [input.roundId, input.side, input.stake, input.idempotencyKey],
        );
        return result.rows[0]?.result;
      });
    }
    const row = (raw ?? {}) as Record<string, unknown>;
    const rawDice = Array.isArray(row.dice) ? row.dice : [];
    if (rawDice.length !== 3) {
      throw new CoinWalletError("unknown", "Invalid bet payload");
    }
    const dice = rawDice.map((d) => toNumber(d)) as [number, number, number];
    const result: TaiXiuSide = row.result === "tai" ? "tai" : "xiu";
    const side: TaiXiuSide = row.side === "tai" ? "tai" : "xiu";
    return {
      dice,
      total: toNumber(row.total),
      result,
      side,
      stake: toNumber(row.stake),
      won: Boolean(row.won),
      payout: toNumber(row.payout),
      net: toNumber(row.net),
      balance: toNumber(row.balance),
      version: toNumber(row.version),
      updatedAtMs: toNumber(row.updatedAtMs),
    };
  } catch (error) {
    throw mapError(error);
  }
}

function mapClaimSnapshot(raw: unknown): CoinClaimSnapshot {
  const row = (raw ?? {}) as Record<string, unknown>;
  return {
    ...mapSnapshot(raw),
    coinsEarned: toNumber(row.coinsEarned),
  };
}

export async function claimTaskCoinReward(
  input: {
    taskOrPlanTaskId: string;
    multiplier?: number;
    bonus?: number;
    dateIso?: string | null;
  },
  request?: Request,
): Promise<CoinClaimSnapshot> {
  const multiplier = Math.min(3, Math.max(1, Number(input.multiplier ?? 1) || 1));
  const bonus = Math.min(60, Math.max(0, Math.round(Number(input.bonus ?? 0) || 0)));
  const dateIso = input.dateIso ?? null;
  try {
    const ctx = await getSupabaseContext(request);
    if (ctx) {
      const data = unwrapSupabase(
        await ctx.supabase.rpc("rpc_coin_claim_task_reward", {
          p_task_or_plan_task_id: input.taskOrPlanTaskId,
          p_multiplier: multiplier,
          p_bonus: bonus,
          p_date_iso: dateIso,
        }),
      );
      return mapClaimSnapshot(data);
    }
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_coin_claim_task_reward($1, $2, $3, $4) as result",
        [input.taskOrPlanTaskId, multiplier, bonus, dateIso],
      );
      return mapClaimSnapshot(result.rows[0]?.result);
    });
  } catch (error) {
    throw mapError(error);
  }
}

export async function claimFocusCoinReward(
  sessionId: string,
  request?: Request,
): Promise<CoinClaimSnapshot> {
  try {
    const ctx = await getSupabaseContext(request);
    if (ctx) {
      const data = unwrapSupabase(
        await ctx.supabase.rpc("rpc_coin_claim_focus_reward", {
          p_session_id: sessionId,
        }),
      );
      return mapClaimSnapshot(data);
    }
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_coin_claim_focus_reward($1) as result",
        [sessionId],
      );
      return mapClaimSnapshot(result.rows[0]?.result);
    });
  } catch (error) {
    throw mapError(error);
  }
}

export async function claimPlanCoinReward(
  planId: string,
  request?: Request,
): Promise<CoinClaimSnapshot> {
  try {
    const ctx = await getSupabaseContext(request);
    if (ctx) {
      const data = unwrapSupabase(
        await ctx.supabase.rpc("rpc_coin_claim_plan_reward", {
          p_plan_id: planId,
        }),
      );
      return mapClaimSnapshot(data);
    }
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_coin_claim_plan_reward($1) as result",
        [planId],
      );
      return mapClaimSnapshot(result.rows[0]?.result);
    });
  } catch (error) {
    throw mapError(error);
  }
}

export async function claimActivityCoins(
  input: {
    reason: CoinActivityReason;
    refId: string;
    idempotencyKey: string;
    amount?: number | null;
  },
  request?: Request,
): Promise<CoinClaimSnapshot> {
  const amount =
    input.amount !== undefined && input.amount !== null ? Math.round(input.amount) : null;
  try {
    const ctx = await getSupabaseContext(request);
    if (ctx) {
      const data = unwrapSupabase(
        await ctx.supabase.rpc("rpc_coin_claim_activity", {
          p_reason: input.reason,
          p_ref_id: input.refId,
          p_idempotency_key: input.idempotencyKey,
          p_amount: amount,
        }),
      );
      return mapClaimSnapshot(data);
    }
    return await withUser(async (db) => {
      const result = await db.query<{ result: unknown }>(
        "select public.rpc_coin_claim_activity($1, $2, $3, $4) as result",
        [input.reason, input.refId, input.idempotencyKey, amount],
      );
      return mapClaimSnapshot(result.rows[0]?.result);
    });
  } catch (error) {
    throw mapError(error);
  }
}
