import { NextResponse } from "next/server";
import { z } from "zod";
import {
  claimActivityCoins,
  claimFocusCoinReward,
  claimPlanCoinReward,
  claimTaskCoinReward,
  CoinWalletError,
} from "@/lib/data/coin-wallet";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store, max-age=0" };

const claimSchema = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("task"),
    taskId: z.string().uuid(),
    multiplier: z.number().min(1).max(3).optional(),
    bonus: z.number().int().min(0).max(60).optional(),
    dateIso: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  }),
  z.object({
    kind: z.literal("focus"),
    sessionId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("plan"),
    planId: z.string().uuid(),
  }),
  z.object({
    kind: z.literal("activity"),
    reason: z.enum([
      "daily_chest",
      "morning_chest",
      "quick_play",
      "micro_step",
      "boss_defeat",
      "flash_bounty",
      "distraction_resist",
      "health_goal",
      "checkin_bonus",
      "chill_reset",
      "crate_open",
      "decor_purchase",
    ]),
    refId: z.string().min(1).max(120),
    idempotencyKey: z.string().min(4).max(200),
    amount: z.number().int().min(1).max(500).nullable().optional(),
  }),
]);

export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401, headers: NO_STORE_HEADERS });
  }

  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400, headers: NO_STORE_HEADERS });
  }

  const parsed = claimSchema.safeParse(rawBody);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid coin claim payload" },
      { status: 400, headers: NO_STORE_HEADERS },
    );
  }

  try {
          const data = parsed.data;
    if (data.kind === "activity" && data.reason === "checkin_bonus") {
      return NextResponse.json(
        { error: "checkin_bonus must use the energy check-in flow" },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    const result =
      data.kind === "task"
        ? await claimTaskCoinReward(
            {
              taskOrPlanTaskId: data.taskId,
              multiplier: data.multiplier,
              bonus: data.bonus,
              dateIso: data.dateIso,
            },
            request,
          )
        : data.kind === "focus"
          ? await claimFocusCoinReward(data.sessionId, request)
          : data.kind === "plan"
            ? await claimPlanCoinReward(data.planId, request)
            : await claimActivityCoins(
                {
                  reason: data.reason,
                  refId: data.refId,
                  idempotencyKey: data.idempotencyKey,
                  amount: data.amount ?? null,
                },
                request,
              );

    return NextResponse.json(result, { headers: NO_STORE_HEADERS });
  } catch (error) {
    const status =
      error instanceof CoinWalletError && error.code === "unauthorized"
        ? 401
        : error instanceof CoinWalletError && error.code === "insufficient_coins"
          ? 409
          : 400;
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Coin claim failed" },
      { status, headers: NO_STORE_HEADERS },
    );
  }
}
