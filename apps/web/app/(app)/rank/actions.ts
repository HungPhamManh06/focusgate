"use server";

import { revalidatePath } from "next/cache";
import { withUser } from "@/lib/db";
import { friendlyDbError } from "@/lib/data/errors";
import { getSupabaseContext } from "@/lib/supabase/data-client";

export interface SetRankBossTargetResult {
  ok: boolean;
  target?: number;
  error?: string;
}

const MIN_BOSS_TARGET_MINUTES = 60;
const MAX_BOSS_TARGET_MINUTES = 6000;

export async function setRankBossTargetAction(
  targetMinutes: number,
): Promise<SetRankBossTargetResult> {
  const normalized = Math.trunc(Number(targetMinutes));
  if (
    !Number.isFinite(normalized) ||
    normalized < MIN_BOSS_TARGET_MINUTES ||
    normalized > MAX_BOSS_TARGET_MINUTES
  ) {
    return {
      ok: false,
      error: `Mục tiêu đánh Boss phải từ ${MIN_BOSS_TARGET_MINUTES} đến ${MAX_BOSS_TARGET_MINUTES} phút.`,
    };
  }

  try {
    const ctx = await getSupabaseContext();
    if (ctx) {
      const { data, error } = await ctx.supabase.rpc("rpc_set_rank_boss_target", {
        p_target_minutes: normalized,
      });
      if (error) {
        return { ok: false, error: friendlyDbError(error) };
      }
      const nextTarget =
        typeof (data as { target?: unknown } | null)?.target === "number"
          ? (data as { target: number }).target
          : normalized;
      revalidatePath("/rank");
      revalidatePath("/");
      revalidatePath("/focus");
      return { ok: true, target: nextTarget };
    }

    const result = await withUser(async (db) => {
      const res = await db.query<{ res: { target?: number } }>(
        "select public.rpc_set_rank_boss_target($1::integer) as res",
        [normalized],
      );
      return res.rows[0]?.res;
    });

    revalidatePath("/rank");
    revalidatePath("/");
    revalidatePath("/focus");
    return { ok: true, target: result?.target ?? normalized };
  } catch (error) {
    return { ok: false, error: friendlyDbError(error) };
  }
}

export interface EquipRankFrameResult {
  ok: boolean;
  frame?: { tier: string; seasonNumber: number } | null;
  error?: string;
}

export async function equipRankFrameAction(
  seasonId: string | null,
): Promise<EquipRankFrameResult> {
  try {
    const ctx = await getSupabaseContext();
    if (ctx) {
      const { data, error } = await ctx.supabase.rpc("rpc_equip_rank_frame", {
        p_season_id: seasonId,
      });
      if (error) {
        return { ok: false, error: friendlyDbError(error) };
      }
      const frame =
        (data as { frame?: { tier: string; seasonNumber: number } | null } | null)?.frame ?? null;
      revalidatePath("/", "layout");
      revalidatePath("/rank");
      revalidatePath("/settings");
      return { ok: true, frame };
    }

    const res = await withUser(async (db) => {
      const row = await db.query<{
        res: { frame?: { tier: string; seasonNumber: number } | null };
      }>("select public.rpc_equip_rank_frame($1::uuid) as res", [seasonId]);
      return row.rows[0]?.res?.frame ?? null;
    });

    revalidatePath("/", "layout");
    revalidatePath("/rank");
    revalidatePath("/settings");
    return { ok: true, frame: res };
  } catch (error) {
    return { ok: false, error: friendlyDbError(error) };
  }
}
