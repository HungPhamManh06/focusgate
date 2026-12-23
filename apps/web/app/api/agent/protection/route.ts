import { NextResponse } from "next/server";
import { z } from "zod";
import { friendlyDbError } from "@/lib/data/errors";
import { getGuardOverview, recordProtectionEvent } from "@/lib/data/guard-integrity";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const eventBodySchema = z.object({
  deviceId: z.string().uuid().nullable().optional(),
  eventType: z.enum(["monitoring_disabled", "monitoring_rearmed", "bounded_break_started"]),
  reasonCode: z.string().max(40).nullable().optional(),
  pendingMustDo: z.number().int().min(0).max(50).optional(),
  remainingFocusMinutes: z.number().int().min(0).max(2000).optional(),
  occurredAt: z.string().datetime({ offset: true }),
  clientKey: z.string().min(6).max(120),
  notifyPartner: z.boolean().optional(),
});

export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }
  try {
    const overview = await getGuardOverview(request);
    return NextResponse.json(overview, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
}

export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const parsed = eventBodySchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid protection event" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const body = parsed.data;
    const result = await recordProtectionEvent(
      {
        deviceId: body.deviceId ?? null,
        eventType: body.eventType,
        reasonCode: body.reasonCode ?? null,
        pendingMustDo: body.pendingMustDo ?? 0,
        remainingFocusMinutes: body.remainingFocusMinutes ?? 0,
        occurredAt: body.occurredAt,
        clientKey: body.clientKey,
        notifyPartner: body.notifyPartner ?? false,
      },
      request,
    );
    return NextResponse.json(result, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (message.includes("invalid_device") || message.includes("invalid_")) {
      return NextResponse.json({ error: message }, { status: 400, headers: NO_STORE_HEADERS });
    }
    if (message.includes("forbidden") || message.includes("Unknown or revoked device")) {
      return NextResponse.json({ error: "Unknown or revoked device" }, { status: 403, headers: NO_STORE_HEADERS });
    }
    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
}
