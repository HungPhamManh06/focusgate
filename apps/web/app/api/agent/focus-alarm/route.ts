import { NextResponse } from "next/server";
import { z } from "zod";
import { withUser } from "@/lib/db";
import { getSupabaseContext } from "@/lib/supabase/data-client";

const alarmRequest = z.object({
  sessionId: z.string().uuid(),
  clientId: z.string().min(8).max(128),
  action: z.enum(["register", "status", "claim", "ringing", "fail", "silence", "extend", "break", "new"]),
  plannedMinutes: z.number().int().min(1).max(600),
  minutes: z.number().int().min(1).max(600).nullish(),
});

function respond(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "no-store" } });
}

export async function POST(request: Request) {
  if (!request.headers.get("content-type")?.includes("application/json")) {
    return respond({ error: "Expected JSON" }, 415);
  }
  const parsed = alarmRequest.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return respond({ error: "Invalid alarm command" }, 400);
  const cmd = parsed.data;
  if (cmd.action === "extend" && (!cmd.minutes || cmd.minutes + cmd.plannedMinutes > 600)) {
    return respond({ error: "The extended target must be at most 600 minutes." }, 400);
  }
  try {
    // Verifies the supplied bearer token, or reads the middleware-verified cookie user.
    // The RPC independently checks auth.uid() under the user's own credentials.
    const ctx = await getSupabaseContext(request);
    if (ctx) {
      const { data, error } = await ctx.supabase.rpc("rpc_focus_alarm", {
        p_session_id: cmd.sessionId,
        p_client_id: cmd.clientId,
        p_action: cmd.action,
        p_target: cmd.plannedMinutes,
        p_minutes: cmd.minutes ?? null,
      });
      if (error) throw error;
      return respond(data);
    }
    const result = await withUser((db) => db.query<{ alarm: unknown }>(
      "select public.rpc_focus_alarm($1,$2,$3,$4,$5) as alarm",
      [cmd.sessionId, cmd.clientId, cmd.action, cmd.plannedMinutes, cmd.minutes ?? null],
    ));
    const alarm = result.rows[0]?.alarm;
    if (!alarm) return respond({ error: "Missing alarm state" }, 500);
    return respond(alarm);
  } catch (error) {
    const { code, message } = error as { code?: string; message?: string };
    if (message?.startsWith("Unauthorized")) return respond({ error: "Unauthorized" }, 401);
    if (code === "42501") return respond({ error: "Forbidden" }, 403);
    if (code === "PGRST202") return respond({ error: "Alarm migration pending" }, 503);
    if (code === "22023" || code === "55000") return respond({ error: "Invalid alarm action" }, 409);
    return respond({ error: "Unable to sync alarm" }, 500);
  }
}
