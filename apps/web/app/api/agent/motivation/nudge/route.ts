import { NextResponse } from "next/server";
import { z } from "zod";
import { MotivationError, getMotivationNudge, setMotivationNudge } from "@/lib/data/motivation";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/** Card of the day: `{item, shownToday, nudgeEnabled}` (one card per local day). */
export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  try {
    return NextResponse.json(await getMotivationNudge(request), { headers: NO_STORE_HEADERS });
  } catch (error) {
    const code = error instanceof MotivationError ? error.code : "unknown";
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Nudge request failed", code },
      { status: code === "unauthorized" ? 401 : 400, headers: NO_STORE_HEADERS },
    );
  }
}

const bodySchema = z.object({ enabled: z.boolean() });

/** Turns the daily nudge on/off (shared by web and Android). */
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
    const { nudgeEnabled, snapshot } = await setMotivationNudge(parsed.data.enabled, request);
    return NextResponse.json({ nudgeEnabled, snapshot }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const code = error instanceof MotivationError ? error.code : "unknown";
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Nudge update failed", code },
      { status: code === "unauthorized" ? 401 : 400, headers: NO_STORE_HEADERS },
    );
  }
}
