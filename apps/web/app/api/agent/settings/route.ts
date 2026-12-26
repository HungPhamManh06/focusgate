import { NextResponse } from "next/server";
import { agentSettingsPatchSchema } from "@/lib/domain/agent-settings";
import { getNativeSettings, updateV2Settings } from "@/lib/data/v2-settings";
import { friendlyDbError } from "@/lib/data/errors";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/**
 * `GET /api/agent/settings` — curated safe settings subset for native clients.
 * Never includes integration secrets (Telegram/Discord/calendar URLs).
 */
export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  try {
    const settings = await getNativeSettings(request);
    return NextResponse.json(settings, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const message = friendlyDbError(error);
    const status = /unauthor/i.test(message) ? 401 : 400;
    return NextResponse.json({ error: message }, { status, headers: NO_STORE_HEADERS });
  }
}

/**
 * `PATCH /api/agent/settings` — update user-editable safe settings fields.
 * Unknown keys (secrets/read-only balances) are rejected with 400.
 */
export async function PATCH(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  let raw: unknown;
  try {
    raw = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const parsed = agentSettingsPatchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid settings payload" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    await updateV2Settings(parsed.data, request);
    const settings = await getNativeSettings(request);
    return NextResponse.json(settings, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const message = friendlyDbError(error);
    const status = /unauthor/i.test(message) ? 401 : 400;
    return NextResponse.json({ error: message }, { status, headers: NO_STORE_HEADERS });
  }
}
