import { NextResponse } from "next/server";
import { z } from "zod";
import { CoinWalletError, setCoinBalance } from "@/lib/data/coin-wallet";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const schema = z.object({
  balance: z.number().int().min(0).max(100000000),
  idempotencyKey: z.string().min(4).max(200),
});

export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const parsed = schema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid balance payload" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const wallet = await setCoinBalance(request, {
      balance: parsed.data.balance,
      idempotencyKey: parsed.data.idempotencyKey,
    });
    return NextResponse.json(wallet, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const status =
      error instanceof CoinWalletError && error.code === "unauthorized" ? 401 : 400;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Set balance failed" },
      { status, headers: NO_STORE_HEADERS },
    );
  }
}
