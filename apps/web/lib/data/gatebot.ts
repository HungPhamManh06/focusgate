import "server-only";
import { withUser } from "@/lib/db";
import { getSupabaseContext, unwrapSupabase } from "@/lib/supabase/data-client";
import { NextResponse } from "next/server";

export async function gatebotClient(request?: Request) {
  const ctx = await getSupabaseContext(request);
  return async function rpc<T>(p: Record<string, unknown>): Promise<T> {
    if (ctx) return unwrapSupabase(await ctx.supabase.rpc("gatebot", { p })) as T;
    return withUser(
      async (db) =>
        (await db.query<{ result: T }>("select public.gatebot($1::jsonb) as result", [JSON.stringify(p)]))
          .rows[0]!.result,
    );
  };
}

export function respond(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { "Cache-Control": "private, no-store" } });
}

export function gatebotError(error: unknown, en = false) {
  const msg = error instanceof Error ? error.message : "";
  if (/unauthorized/i.test(msg)) return respond({ error: "Unauthorized" }, 401);
  if (/slow down/.test(msg))
    return respond({ error: en ? "Please wait a minute." : "Vui lòng chờ một phút." }, 429);
  if (/duplicate|stale|sync disabled/i.test(msg))
    return respond(
      {
        error: en
          ? "Request expired or processed. Check the current state."
          : "Yêu cầu đã hết hạn hoặc đã xử lý. Hãy kiểm tra lại trạng thái.",
      },
      409,
    );
  return respond(
    {
      error: en
        ? "Cannot verify the result. Check your data before retrying."
        : "Chưa xác minh được kết quả. Hãy kiểm tra dữ liệu trước khi thử lại.",
    },
    503,
  );
}
