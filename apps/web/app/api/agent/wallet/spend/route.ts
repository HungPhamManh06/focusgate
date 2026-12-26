import { NextResponse } from "next/server";
import { friendlyDbError } from "@/lib/data/errors";
import {
  getWalletSnapshot,
  spendWalletMinutes,
  WalletSpendError,
} from "@/lib/data/rewards";
import {
  AGENT_WALLET_NO_STORE_HEADERS,
  walletSpendBodySchema,
} from "@/lib/domain/agent-wallet-api";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

/**
 * `POST /api/agent/wallet/spend`
 * Body: `{ minutes: 1..600, reason?: string, idempotencyKey?: string }`.
 * The grant is picked server-side; the response carries the spend result plus
 * a fresh wallet snapshot.
 */
export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: AGENT_WALLET_NO_STORE_HEADERS },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: AGENT_WALLET_NO_STORE_HEADERS },
    );
  }

  const parsed = walletSpendBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid spend payload" },
      { status: 400, headers: AGENT_WALLET_NO_STORE_HEADERS },
    );
  }

  try {
    const spend = await spendWalletMinutes(
      {
        minutes: parsed.data.minutes,
        reason: parsed.data.reason,
        idempotencyKey: parsed.data.idempotencyKey,
      },
      request,
    );
    const snapshot = await getWalletSnapshot(request, 10);
    return NextResponse.json(
      { spend, ...snapshot },
      { headers: AGENT_WALLET_NO_STORE_HEADERS },
    );
  } catch (error) {
    const message =
      error instanceof Error ? friendlyDbError(error) : "Could not spend earned minutes";
    const unauthorized = /unauthorized|not_authenticated/i.test(message);
    const status = unauthorized ? 401 : 400;
    return NextResponse.json(
      {
        error: message,
        code: error instanceof WalletSpendError ? error.code : "unknown",
      },
      { status, headers: AGENT_WALLET_NO_STORE_HEADERS },
    );
  }
}
