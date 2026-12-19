import { NextResponse } from "next/server";
import { getRewardShop, RewardShopError } from "@/lib/data/reward-shop";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/**
 * Reward shop snapshot for the Android client (and anything else that is not the
 * Next.js app): catalog with coin prices, open receipts and lifetime stats.
 * Mirrors `GET /api/agent/coins`.
 */
export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  try {
    const snapshot = await getRewardShop(request);
    return NextResponse.json(snapshot, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const status = error instanceof RewardShopError && error.code === "unauthorized" ? 401 : 400;
    return NextResponse.json(
      {
        error: error instanceof Error ? error.message : "Reward shop request failed",
        code: error instanceof RewardShopError ? error.code : "unknown",
      },
      { status, headers: NO_STORE_HEADERS },
    );
  }
}
