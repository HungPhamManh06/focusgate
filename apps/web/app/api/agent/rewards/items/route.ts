import { NextResponse } from "next/server";
import { z } from "zod";
import {
  archiveRewardItem,
  getRewardShop,
  RewardShopError,
  setRewardShopRatio,
  upsertRewardItem,
} from "@/lib/data/reward-shop";
import { MAX_ITEM_PRICE_VND, REWARD_SHOP_CATEGORIES } from "@/lib/domain/reward-shop-engine";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const bodySchema = z.discriminatedUnion("op", [
  z.object({
    op: z.literal("upsert"),
    id: z.string().uuid().nullable().optional(),
    title: z.string().trim().min(1).max(80),
    emoji: z.string().trim().min(1).max(16).nullable().optional(),
    category: z.enum(REWARD_SHOP_CATEGORIES as [string, ...string[]]).nullable().optional(),
    priceVnd: z.number().int().min(1).max(MAX_ITEM_PRICE_VND),
  }),
  z.object({
    op: z.literal("archive"),
    id: z.string().uuid(),
    archived: z.boolean().optional(),
  }),
  z.object({
    op: z.literal("ratio"),
    coinsPerVnd: z.number().int().min(1).max(20),
  }),
]);

export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const parsed = bodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid payload" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const input = parsed.data;
    if (input.op === "upsert") {
      await upsertRewardItem(
        {
          id: input.id ?? null,
          title: input.title,
          emoji: input.emoji ?? null,
          category: (input.category ?? null) as never,
          priceVnd: input.priceVnd,
        },
        request,
      );
    } else if (input.op === "archive") {
      await archiveRewardItem(input.id, input.archived ?? true, request);
    } else {
      await setRewardShopRatio(input.coinsPerVnd, request);
    }
    const snapshot = await getRewardShop(request);
    return NextResponse.json(snapshot, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const status = error instanceof RewardShopError && error.code === "unauthorized" ? 401 : 400;
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Reward shop item request failed",
        code: error instanceof RewardShopError ? error.code : "unknown",
      },
      { status, headers: NO_STORE_HEADERS },
    );
  }
}
