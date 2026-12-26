import { NextResponse } from "next/server";
import {
  agentRenameDeviceSchema,
  isNotFoundError,
  isValidUuid,
} from "@/lib/domain/agent-devices";
import { listDevices, renameDevice, revokeDevice } from "@/lib/data/devices";
import { friendlyDbError } from "@/lib/data/errors";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

function errorStatus(prefix: string, error: unknown): number {
  if (isNotFoundError(error)) return 404;
  const message = `${prefix} ${error instanceof Error ? error.message : String(error ?? "")}`;
  return /unauthor/i.test(message) ? 401 : 400;
}

async function readJson(request: Request): Promise<unknown | null> {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

/** `PATCH /api/agent/devices/[id]` body `{ name }` — rename a caller-owned device. */
export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid device id" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  const raw = await readJson(request);
  if (raw === null) {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
  const parsed = agentRenameDeviceSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid device payload" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    await renameDevice(id, parsed.data.name, request);
    const devices = await listDevices(request);
    return NextResponse.json({ ok: true, devices }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: errorStatus("rename", error), headers: NO_STORE_HEADERS },
    );
  }
}

/** `DELETE /api/agent/devices/[id]` — revoke a caller-owned device. */
export async function DELETE(
  request: Request,
  context: { params: Promise<{ id: string }> },
) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  const { id } = await context.params;
  if (!isValidUuid(id)) {
    return NextResponse.json(
      { error: "Invalid device id" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const { revokedGrants } = await revokeDevice(id, request);
    return NextResponse.json(
      { ok: true, revokedGrants },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: errorStatus("revoke", error), headers: NO_STORE_HEADERS },
    );
  }
}
