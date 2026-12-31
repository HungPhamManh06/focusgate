import "server-only";

import { withUser } from "@/lib/db";
import { getSupabaseContext } from "@/lib/supabase/data-client";

export interface TaskPriority {
  taskId: string | null;
  version: number;
}

export async function getTaskPriority(request?: Request): Promise<TaskPriority | null> {
  const ctx = await getSupabaseContext(request);
  const empty = { taskId: null, version: 0 };
  if (ctx) {
    const { data, error } = await ctx.supabase.from("task_pins")
      .select("task_id, version").eq("user_id", ctx.userId).maybeSingle();
    // Hosted databases may still be awaiting migration 0057.
    if (error?.code === "PGRST205" || error?.code === "42P01") return null;
    if (error) throw new Error(error.message);
    return data ? { taskId: data.task_id, version: data.version } : empty;
  }
  return withUser(async (db) => {
    const { rows } = await db.query<TaskPriority>(
      'select task_id as "taskId", version from public.task_pins where user_id = auth.uid()',
    );
    return rows[0] ?? empty;
  });
}

export async function setTaskPriority(
  taskId: string | null,
  expectedVersion: number,
  request: Request,
): Promise<TaskPriority> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase.rpc("rpc_set_task_priority", {
      p_task_id: taskId,
      p_expected_version: expectedVersion,
    });
    if (error?.code === "PGRST202" || error?.code === "42883") {
      throw new Error("Task pinning requires database migration 0057.");
    }
    if (error) throw new Error(error.message);
    return data;
  }
  return withUser(async (db) => {
    const { rows } = await db.query<{ priority: TaskPriority }>(
      "select public.rpc_set_task_priority($1, $2) as priority",
      [taskId, expectedVersion],
    );
    if (!rows[0]) throw new Error("Missing task priority response");
    return rows[0].priority;
  });
}
