import { NextResponse } from "next/server";
import { z } from "zod";
import { listDiscoveredApps, upsertDiscoveredApps } from "@/lib/data/v2-settings";
import { friendlyDbError } from "@/lib/data/errors";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const bodySchema = z.object({
  deviceId: z.string().uuid(),
  platform: z.enum(["windows", "android", "web"]).default("windows"),
  apps: z
    .array(
      z.object({
        identifier: z.string().trim().min(1).max(180),
        displayName: z.string().trim().min(1).max(180),
      }),
    )
    .max(200),
});

/** `GET /api/agent/apps` — discovered apps for the caller, for device/profile display. */
export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  try {
    const apps = await listDiscoveredApps(request);
    return NextResponse.json({ apps }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const message = friendlyDbError(error);
    const status = /unauthor/i.test(message) ? 401 : 400;
    return NextResponse.json({ error: message }, { status, headers: NO_STORE_HEADERS });
  }
}

export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let json: unknown;
  try {
    json = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const parsed = bodySchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid apps payload" }, { status: 400 });
  }

  const result = await upsertDiscoveredApps(parsed.data, request);
  if (result.status === "forbidden") {
    return NextResponse.json({ error: "Unknown or revoked device" }, { status: 403 });
  }

  return NextResponse.json({ count: result.count });
}
