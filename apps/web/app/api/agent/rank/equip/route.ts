import { NextResponse } from "next/server";
import { friendlyDbError } from "@/lib/data/errors";
import {
  equipRankUnlock,
  getRankEquippedIdentity,
} from "@/lib/data/rank-achievements";
import {
  AGENT_RANK_NO_STORE_HEADERS,
  rankEquipBodySchema,
} from "@/lib/domain/agent-rank-api";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

/** `POST /api/agent/rank/equip` — equip/unequip one cosmetic slot. */
export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: AGENT_RANK_NO_STORE_HEADERS },
    );
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON body" },
      { status: 400, headers: AGENT_RANK_NO_STORE_HEADERS },
    );
  }

  const parsed = rankEquipBodySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid equip payload" },
      { status: 400, headers: AGENT_RANK_NO_STORE_HEADERS },
    );
  }

  try {
    const result = await equipRankUnlock(
      parsed.data.unlockId,
      parsed.data.slot,
      request,
    );
    const identity = await getRankEquippedIdentity(request);
    return NextResponse.json(
      { ...result, identity },
      { headers: AGENT_RANK_NO_STORE_HEADERS },
    );
  } catch (error) {
    const message = friendlyDbError(error);
    const status = /not_authenticated|unauthorized/i.test(message)
      ? 401
      : /unlock|invalid|forbidden|slot|not owned|not found|does not/i.test(message)
        ? 400
        : 500;
    return NextResponse.json(
      { error: message },
      { status, headers: AGENT_RANK_NO_STORE_HEADERS },
    );
  }
}
