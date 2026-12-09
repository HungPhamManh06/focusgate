"use server";

import { revalidatePath } from "next/cache";
import { withUser } from "@/lib/db";
import { friendlyDbError } from "@/lib/data/errors";
import { getSupabaseContext } from "@/lib/supabase/data-client";

export interface UpdateAvatarResult {
  ok: boolean;
  avatarUrl?: string | null;
  error?: string;
}

const MAX_AVATAR_LEN = 200_000;
const VALID_AVATAR_REGEX =
  /^(https:\/\/[^\s]+|data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+)$/i;

export async function updateUserAvatarAction(
  avatarUrl: string | null,
): Promise<UpdateAvatarResult> {
  const clean = avatarUrl && avatarUrl.trim().length > 0 ? avatarUrl.trim() : null;
  if (clean) {
    if (clean.length > MAX_AVATAR_LEN) {
      return { ok: false, error: "Ảnh đại diện quá lớn (tối đa 200 KB sau khi nén)." };
    }
    if (!VALID_AVATAR_REGEX.test(clean)) {
      return { ok: false, error: "Định dạng ảnh đại diện không hợp lệ." };
    }
  }

  try {
    const ctx = await getSupabaseContext();
    if (ctx) {
      const { data, error } = await ctx.supabase.rpc("rpc_update_user_avatar", {
        p_avatar_url: clean,
      });
      if (error) {
        return { ok: false, error: friendlyDbError(error) };
      }
      const saved = (data as { avatarUrl?: string | null } | null)?.avatarUrl ?? clean;
      revalidatePath("/", "layout");
      revalidatePath("/settings");
      revalidatePath("/rank");
      return { ok: true, avatarUrl: saved };
    }

    await withUser((db) =>
      db.query("select public.rpc_update_user_avatar($1::text) as res", [clean]),
    );

    revalidatePath("/", "layout");
    revalidatePath("/settings");
    revalidatePath("/rank");
    return { ok: true, avatarUrl: clean };
  } catch (error) {
    return { ok: false, error: friendlyDbError(error) };
  }
}
