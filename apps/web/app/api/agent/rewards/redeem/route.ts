import { NextResponse } from "next/server";
import { z } from "zod";
import { getRewardShop, redeemRewardItem, RewardShopError } from "@/lib/data/reward-shop";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const bodySchema = z.object({
  itemId: z.string().uuid(),
  // Supplied by the client so a retried request (lost response) cannot debit twice.
  idempotencyKey: z.string().min(4).max(200),
});

/** Converts coins into a real-life receipt: debits the wallet and opens a claim. */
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
    const result = await redeemRewardItem(parsed.data, request);
    const snapshot = await getRewardShop(request);
    return NextResponse.json(
      {
        ...result,
        balance: result.balance,
        snapshot,
      },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    const code = error instanceof RewardShopError ? error.code : "unknown";
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Redeem failed",
        code,
      },
      { status: code === "unauthorized" ? 401 : 400, headers: NO_STORE_HEADERS },
    );
  }
}
