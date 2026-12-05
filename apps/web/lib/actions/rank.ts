"use server";

import { revalidatePath } from "next/cache";
import { friendlyDbError } from "@/lib/data/errors";
import { equipRankUnlock } from "@/lib/data/rank-achievements";
import type { RankEquipSlot } from "@focusgate/shared-contracts";
import type { ActionState } from "./types";

/**
 * Server action for the cosmetic picker.
 *
 * It forwards an owned-unlock id and a slot; everything else (identity, ownership,
 * slot type) is re-derived by `rpc_equip_rank_unlock`. The client never sends a
 * user id, a progress value or an XP amount, and local inventory state is only
 * refreshed after this action resolves.
 */
export async function equipRankUnlockAction(
  unlockId: string | null,
  slot: RankEquipSlot,
  locale: "en" | "vi" = "en",
): Promise<ActionState> {
  const isVi = locale === "vi";
  try {
    await equipRankUnlock(unlockId, slot);
    revalidatePath("/rank");
    revalidatePath("/rank/achievements");
    return {
      success: unlockId
        ? isVi
          ? slot === "badge"
            ? "Đã đeo huy hiệu."
            : "Đã chọn danh hiệu."
          : slot === "badge"
            ? "Badge equipped."
            : "Title equipped."
        : isVi
          ? "Đã bỏ trang bị."
          : "Unequipped.",
    };
  } catch (err) {
    return { error: friendlyDbError(err) };
  }
}
