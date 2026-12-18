import { NextResponse } from "next/server";
import { CoinWalletError, getCoinWallet } from "@/lib/data/coin-wallet";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  try {
    const wallet = await getCoinWallet(request);
    return NextResponse.json(wallet, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const status = error instanceof CoinWalletError && error.code === "unauthorized" ? 401 : 400;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Coin wallet request failed" },
      { status, headers: NO_STORE_HEADERS },
    );
  }
}
