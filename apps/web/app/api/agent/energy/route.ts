import { NextResponse } from "next/server";
import { getCoinWallet } from "@/lib/data/coin-wallet";
import {
  getEnergyCoinsEarnedToday,
  getEnergyHistory,
  getTodayEnergyCheckin,
  setTodayEnergyCheckin,
} from "@/lib/data/energy";
import { friendlyDbError } from "@/lib/data/errors";
import {
  AGENT_ENERGY_DAYS_DEFAULT,
  agentEnergyCheckinSchema,
  buildAgentEnergyGetPayload,
  buildAgentEnergyPostPayload,
  parseEnergyDaysQuery,
} from "@/lib/domain/agent-focus-schemas";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

export async function GET(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const days = parseEnergyDaysQuery(new URL(request.url).searchParams.get("days"));
    const [today, history, wallet] = await Promise.all([
      getTodayEnergyCheckin(request),
      getEnergyHistory(days, request),
      getCoinWallet(request).catch(() => null),
    ]);
    const coinsEarnedToday = today
      ? await getEnergyCoinsEarnedToday(today.localDate, request).catch(() => 0)
      : 0;

    const payload = buildAgentEnergyGetPayload({
      today: today
        ? { localDate: today.localDate, energyLevel: today.energyLevel }
        : null,
      history,
      coinsEarnedToday,
      coins: wallet
        ? {
            balance: wallet.balance,
            version: wallet.version,
            updatedAtMs: wallet.updatedAtMs,
          }
        : null,
      days,
    });
    return NextResponse.json(payload, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
}

export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json(
      { error: "Unauthorized" },
      { status: 401, headers: NO_STORE_HEADERS },
    );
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

  const parsed = agentEnergyCheckinSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid energy check-in payload" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
    const saved = await setTodayEnergyCheckin(parsed.data.level, request);
    const days = AGENT_ENERGY_DAYS_DEFAULT;
    const [history, coinsEarnedToday] = await Promise.all([
      getEnergyHistory(days, request),
      getEnergyCoinsEarnedToday(saved.localDate, request).catch(
        () => saved.coinsEarned ?? 0,
      ),
    ]);

    const payload = buildAgentEnergyPostPayload({
      saved,
      history,
      coinsEarnedToday,
      days,
    });
    return NextResponse.json(payload, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return NextResponse.json(
      { error: friendlyDbError(error) },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }
}
