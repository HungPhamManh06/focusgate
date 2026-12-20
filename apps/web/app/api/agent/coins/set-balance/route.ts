import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function POST() {
  // Disabled: there is no trusted administrator authorization model, so ordinary
  // authenticated users must never be able to modify their Coin Wallet balance.
  return NextResponse.json({ error: "Disabled" }, { status: 403, headers: NO_STORE_HEADERS });
}