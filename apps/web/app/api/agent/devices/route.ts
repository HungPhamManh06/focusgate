import { NextResponse } from "next/server";
import { listDevices } from "@/lib/data/devices";
import { friendlyDbError } from "@/lib/data/errors";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

/**
 * `GET /api/agent/devices` — list the caller's devices (ownership scoped by the
 * bearer token via `getSupabaseContext(request)`). Read-only: device
 * registration happens through agent registration endpoints, never here.
 */
export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  try {
    const devices = await listDevices(request);
    return NextResponse.json({ devices }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const message = friendlyDbError(error);
    const status = /unauthor/i.test(message) ? 401 : 400;
    return NextResponse.json({ error: message }, { status, headers: NO_STORE_HEADERS });
  }
}
