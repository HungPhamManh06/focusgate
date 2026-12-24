"use server";

import { revalidatePath } from "next/cache";
import { friendlyDbError } from "@/lib/data/errors";
import { equipRankUnlock } from "@/lib/data/rank-achievements";
import { claimMoodRecoveryXp } from "@/lib/data/mood-recovery";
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

/**
 * Claims LIFE RANK XP after a Mood Recovery / Random Restart challenge is
 * completed. The server validates the challenge id and awards its configured
 * reward (daily XP is unlimited); the client only reports what the database paid.
 */
export async function claimMoodRecoveryXpAction(
  challengeId: string,
  locale: "en" | "vi" = "en",
): Promise<ActionState> {
  const isVi = locale === "vi";
  try {
    const award = await claimMoodRecoveryXp(challengeId);
    revalidatePath("/rank");
    const rankXpAward = {
      xp: award.duplicate ? 0 : award.xp,
      requestedXp: award.requestedXp,
      capped: award.capped,
      duplicate: award.duplicate,
      dailyCap: award.dailyCap,
    };
    const message = award.duplicate
      ? isVi
        ? `Thử thách này đã được tính +${award.xpReward} XP hôm nay rồi nên không cộng thêm.`
        : `This challenge already earned +${award.xpReward} XP today, so nothing was added.`
      : isVi
        ? `+${award.xp} XP Rank → Cá nhân.`
        : `+${award.xp} LIFE RANK XP → Personal.`;
    return { success: message, rankXpAward };
  } catch (err) {
    return { error: friendlyDbError(err) };
  }
}
