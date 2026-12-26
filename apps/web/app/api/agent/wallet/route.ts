import { NextResponse } from "next/server";
import { friendlyDbError } from "@/lib/data/errors";
import { getWalletSnapshot } from "@/lib/data/rewards";
import {
  AGENT_WALLET_NO_STORE_HEADERS,
  parseWalletLedgerLimit,
} from "@/lib/domain/agent-wallet-api";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

/**
 * `GET /api/agent/wallet?limit=10`
 * Wallet grants/usage + recent ledger + earned-minute / unlock-pass / coin
 * balances for the bearer-authenticated caller.
 */
export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: AGENT_WALLET_NO_STORE_HEADERS },
    );
  }

  const limit = parseWalletLedgerLimit(new URL(request.url).searchParams.get("limit"));

  try {
    const snapshot = await getWalletSnapshot(request, limit);
    return NextResponse.json(snapshot, { headers: AGENT_WALLET_NO_STORE_HEADERS });
  } catch (error) {
    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: 500, headers: AGENT_WALLET_NO_STORE_HEADERS },
    );
  }
}
