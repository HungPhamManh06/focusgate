import { NextResponse } from "next/server";
import { CoinWalletError, migrateLocalCoins } from "@/lib/data/coin-wallet";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  try {
    const body = (await request.json()) as { localBalance?: unknown; idempotencyKey?: unknown };
    const localBalance = Number(body.localBalance);
    const idempotencyKey =
      typeof body.idempotencyKey === "string" && body.idempotencyKey.trim().length >= 4
        ? body.idempotencyKey.trim()
        : "web-local-wallet-migration";
    if (!Number.isFinite(localBalance) || localBalance < 0) {
      return NextResponse.json({ error: "Invalid localBalance" }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const wallet = await migrateLocalCoins(request, {
      localBalance: Math.floor(localBalance),
      idempotencyKey,
    });
    return NextResponse.json(wallet, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const status = error instanceof CoinWalletError && error.code === "unauthorized" ? 401 : 400;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Coin migration failed" },
      { status, headers: NO_STORE_HEADERS },
    );
  }
}
