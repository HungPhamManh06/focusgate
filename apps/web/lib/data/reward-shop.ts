import "server-only";

import { withUser } from "@/lib/db";
import { getSupabaseContext, unwrapSupabase } from "@/lib/supabase/data-client";
import {
  REWARD_SHOP_CATEGORIES,
  clampCoinsPerVnd,
  coinsForPrice,
  type RewardClaim,
  type RewardClaimStatus,
  type RewardShopCategory,
  type RewardShopItem,
  type RewardShopSnapshot,
  type RewardShopStats,
} from "@/lib/domain/reward-shop-engine";

export type RewardShopErrorCode =
  | "unauthorized"
  | "invalid"
  | "insufficient_coins"
  | "item_not_found"
  | "redemption_not_found"
  | "redemption_not_open"
  | "redemption_already_bought"
  | "too_many_items"
  | "unknown";

export class RewardShopError extends Error {
  code: RewardShopErrorCode;
  constructor(code: RewardShopErrorCode, message: string) {
    super(message);
    this.name = "RewardShopError";
    this.code = code;
  }
}

const DIRECT_CODES: RewardShopErrorCode[] = [
  "insufficient_coins",
  "item_not_found",
  "redemption_not_found",
  "redemption_not_open",
  "redemption_already_bought",
  "too_many_items",
];

function mapRewardError(error: unknown): RewardShopError {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("not_authenticated") || message.toLowerCase().includes("unauthorized")) {
    return new RewardShopError("unauthorized", message);
  }
  for (const code of DIRECT_CODES) {
    if (message.includes(code)) return new RewardShopError(code, message);
  }
  if (message.includes("invalid_")) return new RewardShopError("invalid", message);
  return new RewardShopError("unknown", message);
}

function toNumber(value: unknown): number {
  return typeof value === "number" ? value : Number(value) || 0;
}

function toNullableNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const numeric = toNumber(value);
  return Number.isFinite(numeric) ? numeric : null;
}

function mapCategory(value: unknown): RewardShopCategory {
  return REWARD_SHOP_CATEGORIES.includes(value as RewardShopCategory)
    ? (value as RewardShopCategory)
    : "other";
}

function mapStatus(value: unknown): RewardClaimStatus {
  if (value === "bought" || value === "cancelled") return value;
  return "open";
}

export function mapRewardItem(raw: unknown, coinsPerVnd: number): RewardShopItem {
  const row = (raw ?? {}) as Record<string, unknown>;
  const priceVnd = toNumber(row.priceVnd);
  return {
    id: typeof row.id === "string" ? row.id : "",
    title: typeof row.title === "string" ? row.title : "Reward",
    emoji: typeof row.emoji === "string" && row.emoji ? row.emoji : "🎁",
    category: mapCategory(row.category),
    priceVnd,
    // Trust the server when it already derived the price, otherwise derive it here.
    coins: row.coins === undefined ? coinsForPrice(priceVnd, coinsPerVnd) : toNumber(row.coins),
  };
}

export function mapRewardClaim(raw: unknown): RewardClaim {
  const row = (raw ?? {}) as Record<string, unknown>;
  return {
    id: typeof row.id === "string" ? row.id : "",
    itemId: typeof row.itemId === "string" ? row.itemId : null,
    title: typeof row.title === "string" ? row.title : "Reward",
    emoji: typeof row.emoji === "string" && row.emoji ? row.emoji : "🎁",
    category: mapCategory(row.category),
    priceVnd: toNumber(row.priceVnd),
    coinsCharged: toNumber(row.coinsCharged),
    status: mapStatus(row.status),
    boughtAtMs: toNullableNumber(row.boughtAtMs),
    cancelledAtMs: toNullableNumber(row.cancelledAtMs),
    cancelReason: typeof row.cancelReason === "string" ? row.cancelReason : null,
    createdAtMs: toNumber(row.createdAtMs),
  };
}

function mapStats(raw: unknown): RewardShopStats {
  const row = (raw ?? {}) as Record<string, unknown>;
  return {
    coinsSpent: toNumber(row.coinsSpent),
    vndSpent: toNumber(row.vndSpent),
    coinsThisMonth: toNumber(row.coinsThisMonth),
    boughtCount: toNumber(row.boughtCount),
    cancelledCount: toNumber(row.cancelledCount),
  };
}

function mapSnapshot(raw: unknown): RewardShopSnapshot {
  const row = (raw ?? {}) as Record<string, unknown>;
  const coinsPerVnd = clampCoinsPerVnd(row.coinsPerVnd ?? 1);
  const items = Array.isArray(row.items) ? row.items : [];
  const openClaims = Array.isArray(row.openClaims) ? row.openClaims : [];
  const recentClaims = Array.isArray(row.recentClaims) ? row.recentClaims : [];
  return {
    coinsPerVnd,
    balance: toNumber(row.balance),
    items: items.map((item) => mapRewardItem(item, coinsPerVnd)),
    openClaims: openClaims.map(mapRewardClaim),
    recentClaims: recentClaims.map(mapRewardClaim),
    stats: mapStats(row.stats),
  };
}

/**
 * Every read/write goes through the SECURITY DEFINER RPCs from migration 0037,
 * exactly like the coin wallet: hosted Supabase when configured, the bundled
 * PGlite database otherwise.
 */
async function callRpc(
  rpc: string,
  args: Record<string, unknown>,
  sql: string,
  params: unknown[],
  request?: Request,
): Promise<unknown> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    return unwrapSupabase(await ctx.supabase.rpc(rpc, args));
  }
  return withUser(async (db) => {
    const result = await db.query<{ result: unknown }>(`select public.${sql} as result`, params);
    return result.rows[0]?.result;
  });
}

export async function getRewardShop(request?: Request): Promise<RewardShopSnapshot> {
  try {
    const raw = await callRpc("rpc_reward_shop_get", {}, "rpc_reward_shop_get()", [], request);
    return mapSnapshot(raw);
  } catch (error) {
    throw mapRewardError(error);
  }
}

export async function upsertRewardItem(
  input: {
    id?: string | null;
    title: string;
    emoji?: string | null;
    category?: RewardShopCategory | null;
    priceVnd: number;
  },
  request?: Request,
): Promise<RewardShopSnapshot> {
  try {
    const args = {
      p_id: input.id ?? null,
      p_title: input.title,
      p_emoji: input.emoji ?? null,
      p_category: input.category ?? null,
      p_price_vnd: input.priceVnd,
    };
    await callRpc(
      "rpc_reward_shop_upsert_item",
      args,
      "rpc_reward_shop_upsert_item($1, $2, $3, $4, $5)",
      [args.p_id, args.p_title, args.p_emoji, args.p_category, args.p_price_vnd],
      request,
    );
    return await getRewardShop(request);
  } catch (error) {
    throw mapRewardError(error);
  }
}

export async function archiveRewardItem(
  id: string,
  archived: boolean,
  request?: Request,
): Promise<RewardShopSnapshot> {
  try {
    await callRpc(
      "rpc_reward_shop_archive_item",
      { p_id: id, p_archived: archived },
      "rpc_reward_shop_archive_item($1, $2)",
      [id, archived],
      request,
    );
    return await getRewardShop(request);
  } catch (error) {
    throw mapRewardError(error);
  }
}

export async function setRewardShopRatio(
  coinsPerVnd: number,
  request?: Request,
): Promise<RewardShopSnapshot> {
  try {
    await callRpc(
      "rpc_reward_shop_set_ratio",
      { p_coins_per_vnd: clampCoinsPerVnd(coinsPerVnd) },
      "rpc_reward_shop_set_ratio($1)",
      [clampCoinsPerVnd(coinsPerVnd)],
      request,
    );
    return await getRewardShop(request);
  } catch (error) {
    throw mapRewardError(error);
  }
}

export interface RedeemResult {
  balance: number;
  coinsCharged: number;
  applied: boolean;
  claim: RewardClaim | null;
}

export async function redeemRewardItem(
  input: { itemId: string; idempotencyKey: string },
  request?: Request,
): Promise<RedeemResult> {
  try {
    const raw = await callRpc(
      "rpc_reward_shop_redeem",
      { p_item_id: input.itemId, p_idempotency_key: input.idempotencyKey },
      "rpc_reward_shop_redeem($1, $2)",
      [input.itemId, input.idempotencyKey],
      request,
    );
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
      balance: toNumber(row.balance),
      coinsCharged: toNumber(row.coinsCharged),
      applied: Boolean(row.applied),
      claim: row.redemption ? mapRewardClaim(row.redemption) : null,
    };
  } catch (error) {
    throw mapRewardError(error);
  }
}

export interface ClaimActionResult {
  applied: boolean;
  refunded: number;
  claim: RewardClaim | null;
}

export async function markRewardClaimBought(
  id: string,
  request?: Request,
): Promise<ClaimActionResult> {
  try {
    const raw = await callRpc(
      "rpc_reward_shop_mark_bought",
      { p_redemption_id: id },
      "rpc_reward_shop_mark_bought($1)",
      [id],
      request,
    );
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
      applied: Boolean(row.applied),
      refunded: 0,
      claim: row.redemption ? mapRewardClaim(row.redemption) : null,
    };
  } catch (error) {
    throw mapRewardError(error);
  }
}

export async function cancelRewardClaim(
  id: string,
  reason?: string | null,
  request?: Request,
): Promise<ClaimActionResult> {
  try {
    const raw = await callRpc(
      "rpc_reward_shop_cancel",
      { p_redemption_id: id, p_reason: reason ?? null },
      "rpc_reward_shop_cancel($1, $2)",
      [id, reason ?? null],
      request,
    );
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
      applied: Boolean(row.applied),
      refunded: toNumber(row.refunded),
      claim: row.redemption ? mapRewardClaim(row.redemption) : null,
    };
  } catch (error) {
    throw mapRewardError(error);
  }
}
