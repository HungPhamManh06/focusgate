import { NextResponse } from "next/server";
import { z } from "zod";
import { friendlyDbError } from "@/lib/data/errors";
import { setTaskPriority } from "@/lib/data/task-priority";
import { isAuthorizedApiRequest } from "@/lib/supabase/api-auth";

const body = z.object({
  taskId: z.string().uuid().nullable(),
  expectedVersion: z.number().int().min(0).max(2147483647),
}).strict();

export async function POST(request: Request) {
  if (!(await isAuthorizedApiRequest(request))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const parsed = body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid task priority" }, { status: 400 });
  }
  try {
    const { taskId, expectedVersion } = parsed.data;
    const priority = await setTaskPriority(taskId, expectedVersion, request);
    return NextResponse.json({ priority });
  } catch (error) {
    const message = friendlyDbError(error);
    const status = message.includes("task_priority_conflict") ? 409 : 400;
    return NextResponse.json({ error: message }, { status });
  }
}
