import { NextResponse } from "next/server";
import { betTaiXiuRound, CoinWalletError } from "@/lib/data/coin-wallet";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  try {
    const body = (await request.json()) as {
      roundId?: unknown;
      side?: unknown;
      stake?: unknown;
      idempotencyKey?: unknown;
    };
    const roundId = typeof body.roundId === "string" ? body.roundId : "";
    const side = body.side === "tai" || body.side === "xiu" ? body.side : null;
    const stake = Number(body.stake);
    const idempotencyKey =
      typeof body.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
    if (!roundId || !side || !Number.isInteger(stake) || stake < 1 || idempotencyKey.length < 4) {
      return NextResponse.json({ error: "Invalid bet request" }, { status: 400, headers: NO_STORE_HEADERS });
    }
    const result = await betTaiXiuRound(request, {
      roundId,
      side,
      stake,
      idempotencyKey,
    });
    return NextResponse.json(result, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const code = error instanceof CoinWalletError ? error.code : "unknown";
    const status = code === "unauthorized" ? 401 : code === "insufficient_coins" ? 409 : 400;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Bet failed", code },
      { status, headers: NO_STORE_HEADERS },
    );
  }
}
