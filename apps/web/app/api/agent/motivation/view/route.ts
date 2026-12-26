import { NextResponse } from "next/server";
import { z } from "zod";
import { MotivationError, markMotivationViewed } from "@/lib/data/motivation";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const bodySchema = z.object({ itemId: z.string().uuid() });

/** Counts one real open (play / expand / open-link) of a card. */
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
      { error: parsed.error.issues[0]?.message ?? "Invalid payload", code: "invalid" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const result = await markMotivationViewed(parsed.data.itemId, request);
    return NextResponse.json(result, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const code = error instanceof MotivationError ? error.code : "unknown";
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Mark viewed failed", code },
      { status: code === "unauthorized" ? 401 : 400, headers: NO_STORE_HEADERS },
    );
  }
}
