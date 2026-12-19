"use server";

import {
  archiveRewardItem,
  cancelRewardClaim,
  getRewardShop,
  markRewardClaimBought,
  redeemRewardItem,
  RewardShopError,
  setRewardShopRatio,
  upsertRewardItem,
  type RewardShopErrorCode,
} from "@/lib/data/reward-shop";
import {
  validateRewardItemInput,
  type RewardShopCategory,
  type RewardShopSnapshot,
} from "@/lib/domain/reward-shop-engine";
import { revalidateWorkspace } from "./shared";

export type RewardShopActionResult =
  | {
      ok: true;
      snapshot: RewardShopSnapshot;
      coinsCharged?: number;
      refunded?: number;
    }
  | { ok: false; error: string; code?: RewardShopErrorCode };

const ERROR_CODES: RewardShopErrorCode[] = [
  "unauthorized",
  "invalid",
  "insufficient_coins",
  "item_not_found",
  "redemption_not_found",
  "redemption_not_open",
  "redemption_already_bought",
  "too_many_items",
  "unknown",
];

function toFailure(error: unknown): { ok: false; error: string; code?: RewardShopErrorCode } {
  if (error instanceof RewardShopError) {
    return { ok: false, error: error.message, code: ERROR_CODES.includes(error.code) ? error.code : "unknown" };
  }
  const message = error instanceof Error ? error.message : String(error);
  return { ok: false, error: message.split("\n")[0] ?? "Reward shop request failed" };
}

export async function rewardShopLoadAction(): Promise<RewardShopActionResult> {
  try {
    return { ok: true, snapshot: await getRewardShop() };
  } catch (error) {
    return toFailure(error);
  }
}

export async function rewardShopUpsertItemAction(input: {
  id?: string | null;
  title: string;
  emoji?: string | null;
  category?: RewardShopCategory | null;
  priceVnd: number;
}): Promise<RewardShopActionResult> {
  const validation = validateRewardItemInput({ title: input.title, priceVnd: input.priceVnd });
  if (!validation.ok) {
    return { ok: false, error: validation.error, code: "invalid" };
  }
  try {
    const snapshot = await upsertRewardItem(
      {
        id: input.id ?? null,
        title: validation.title,
        emoji: input.emoji ?? null,
        category: input.category ?? null,
        priceVnd: input.priceVnd,
      },
      undefined,
    );
    revalidateWorkspace();
    return { ok: true, snapshot };
  } catch (error) {
    return toFailure(error);
  }
}

export async function rewardShopArchiveItemAction(
  id: string,
  archived = true,
): Promise<RewardShopActionResult> {
  try {
    const snapshot = await archiveRewardItem(id, archived, undefined);
    revalidateWorkspace();
    return { ok: true, snapshot };
  } catch (error) {
    return toFailure(error);
  }
}

export async function rewardShopSetRatioAction(
  coinsPerVnd: number,
): Promise<RewardShopActionResult> {
  try {
    const snapshot = await setRewardShopRatio(coinsPerVnd, undefined);
    revalidateWorkspace();
    return { ok: true, snapshot };
  } catch (error) {
    return toFailure(error);
  }
}

export async function rewardShopRedeemAction(input: {
  itemId: string;
  idempotencyKey: string;
}): Promise<RewardShopActionResult> {
  if (!input.itemId) return { ok: false, error: "invalid_item", code: "invalid" };
  const idempotencyKey =
    input.idempotencyKey && input.idempotencyKey.length >= 4
      ? input.idempotencyKey
      : `reward-${input.itemId}-${Date.now()}`;
  try {
    const result = await redeemRewardItem({ itemId: input.itemId, idempotencyKey }, undefined);
    const snapshot = await getRewardShop(undefined);
    revalidateWorkspace();
    return { ok: true, snapshot, coinsCharged: result.coinsCharged };
  } catch (error) {
    return toFailure(error);
  }
}

export async function rewardShopMarkBoughtAction(id: string): Promise<RewardShopActionResult> {
  try {
    await markRewardClaimBought(id, undefined);
    const snapshot = await getRewardShop(undefined);
    revalidateWorkspace();
    return { ok: true, snapshot };
  } catch (error) {
    return toFailure(error);
  }
}

export async function rewardShopCancelAction(
  id: string,
  reason?: string | null,
): Promise<RewardShopActionResult> {
  try {
    const result = await cancelRewardClaim(id, reason ?? null, undefined);
    const snapshot = await getRewardShop(undefined);
    revalidateWorkspace();
    return { ok: true, snapshot, refunded: result.refunded };
  } catch (error) {
    return toFailure(error);
  }
}
