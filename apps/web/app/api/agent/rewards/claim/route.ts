import { NextResponse } from "next/server";
import { z } from "zod";
import {
  cancelRewardClaim,
  getRewardShop,
  markRewardClaimBought,
  RewardShopError,
} from "@/lib/data/reward-shop";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const bodySchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("bought"), redemptionId: z.string().uuid() }),
  z.object({
    op: z.literal("cancel"),
    redemptionId: z.string().uuid(),
    reason: z.string().trim().max(200).nullable().optional(),
  }),
]);

/**
 * Closes an open receipt: `bought` keeps the coins spent (the item exists now),
 * `cancel` refunds exactly what was charged, once.
 */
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
    const result =
      input.op === "bought"
        ? await markRewardClaimBought(input.redemptionId, request)
        : await cancelRewardClaim(input.redemptionId, input.reason ?? null, request);
    const snapshot = await getRewardShop(request);
    return NextResponse.json({ ...result, snapshot }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const code = error instanceof RewardShopError ? error.code : "unknown";
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Claim update failed", code },
      { status: code === "unauthorized" ? 401 : 400, headers: NO_STORE_HEADERS },
    );
  }
}
