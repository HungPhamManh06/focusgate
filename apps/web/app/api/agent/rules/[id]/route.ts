import { NextResponse } from "next/server";
import { agentBlockRulePatchSchema, isNotFoundError, isValidUuid } from "@/lib/domain/agent-devices";
import { deleteBlockRule, listBlockRules, toggleBlockRule } from "@/lib/data/devices";
import { friendlyDbError } from "@/lib/data/errors";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

function errorStatus(error: unknown): number {
  if (isNotFoundError(error)) return 404;
  const message = error instanceof Error ? error.message : String(error ?? "");
  return /unauthor/i.test(message) ? 401 : 400;
}

/** `PATCH /api/agent/rules/[id]` body `{ isEnabled }` — toggle a caller-owned block rule. */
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
      { error: "Invalid rule id" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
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

  const parsed = agentBlockRulePatchSchema.safeParse(raw);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid rule payload" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    await toggleBlockRule(id, parsed.data.isEnabled, request);
    const rules = await listBlockRules(request);
    return NextResponse.json({ ok: true, rules }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: errorStatus(error), headers: NO_STORE_HEADERS },
    );
  }
}

/** `DELETE /api/agent/rules/[id]` — delete a caller-owned block rule. */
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
      { error: "Invalid rule id" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    await deleteBlockRule(id, request);
    return NextResponse.json({ ok: true }, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: errorStatus(error), headers: NO_STORE_HEADERS },
    );
  }
}
