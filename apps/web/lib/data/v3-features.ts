import "server-only";

import { LOCAL_USER_ID, withUser } from "@/lib/db";
import { AgentApiError } from "@/lib/domain/agent-api-error";
import { getSupabaseContext } from "@/lib/supabase/data-client";

export interface GoalRecord {
  id: string;
  title: string;
  periodType: "weekly" | "monthly";
  targetValue: number;
  currentValue: number;
  unit: string;
  status: "active" | "completed" | "archived";
}

interface GoalRow {
  id: string;
  title: string;
  period_type: string;
  target_value: string | number;
  current_value: string | number;
  unit: string;
  status: string;
}

const GOAL_COLUMNS = "id, title, period_type, target_value, current_value, unit, status";

function mapGoalRow(row: GoalRow): GoalRecord {
  return {
    id: String(row.id),
    title: String(row.title),
    periodType: row.period_type === "monthly" ? "monthly" : "weekly",
    targetValue: Number(row.target_value ?? 1),
    currentValue: Number(row.current_value ?? 0),
    unit: String(row.unit ?? "hours"),
    status:
      row.status === "completed"
        ? "completed"
        : row.status === "archived"
          ? "archived"
          : "active",
  };
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

export interface PlanScheduleItem {
  planTaskId: string;
  title: string;
  scheduledStart: string | null;
  scheduledEnd: string | null;
  completed: boolean;
}

export interface FocusNoteItem {
  id: string;
  taskTitle: string | null;
  creditedMinutes: number;
  startedAt: string;
  note: string | null;
}

export async function listGoals(request?: Request): Promise<GoalRecord[]> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    try {
      const { data, error } = await ctx.supabase
        .from("goals")
        .select(GOAL_COLUMNS)
        .eq("user_id", ctx.userId)
        .neq("status", "archived")
        .order("created_at", { ascending: false })
        .limit(30);
      if (error) {
        console.error("[v3] listGoals failed:", error.message);
        return [];
      }
      return ((data ?? []) as GoalRow[]).map(mapGoalRow);
    } catch {
      return [];
    }
  }

  return withUser(async (db) => {
    const res = await db.query<GoalRow>(
      `select ${GOAL_COLUMNS}
       from public.goals
       where user_id = $1 and status <> 'archived'
       order by created_at desc
       limit 30`,
      [LOCAL_USER_ID],
    );
    return res.rows.map(mapGoalRow);
  });
}

export interface GoalCreateInput {
  title: string;
  periodType: "weekly" | "monthly";
  targetValue: number;
  unit: string;
}

export async function createGoal(
  input: GoalCreateInput,
  request?: Request,
): Promise<GoalRecord> {
  const title = input.title.trim();
  const target = round2(Math.max(1, input.targetValue));
  const unit = input.unit.trim() || "hours";
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase
      .from("goals")
      .insert({
        user_id: ctx.userId,
        title,
        period_type: input.periodType,
        target_value: target,
        current_value: 0,
        unit,
      })
      .select(GOAL_COLUMNS)
      .single();
    if (error) throw new Error(error.message);
    if (!data) throw new Error("Goal was not created.");
    return mapGoalRow(data as GoalRow);
  }

  return withUser(async (db) => {
    const res = await db.query<GoalRow>(
      `insert into public.goals (user_id, title, period_type, target_value, current_value, unit)
       values ($1, $2, $3, $4, 0, $5)
       returning ${GOAL_COLUMNS}`,
      [LOCAL_USER_ID, title, input.periodType, target, unit],
    );
    const row = res.rows[0];
    if (!row) throw new Error("Goal was not created.");
    return mapGoalRow(row);
  });
}

export async function incrementGoalProgress(
  goalId: string,
  delta: number,
  request?: Request,
): Promise<GoalRecord> {
  const safeDelta = round2(delta);
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase
      .from("goals")
      .select("id, current_value, target_value")
      .eq("id", goalId)
      .eq("user_id", ctx.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!data) throw new AgentApiError("Goal not found.", 404);
    const next = Math.max(0, round2(Number(data.current_value ?? 0) + safeDelta));
    const completed = next >= Number(data.target_value ?? 1);
    const { data: updated, error: upErr } = await ctx.supabase
      .from("goals")
      .update({
        current_value: next,
        status: completed ? "completed" : "active",
        updated_at: new Date().toISOString(),
      })
      .eq("id", goalId)
      .eq("user_id", ctx.userId)
      .select(GOAL_COLUMNS)
      .maybeSingle();
    if (upErr) throw new Error(upErr.message);
    if (!updated) throw new AgentApiError("Goal not found.", 404);
    return mapGoalRow(updated as GoalRow);
  }

  return withUser(async (db) => {
    const res = await db.query<GoalRow>(
      `update public.goals
       set current_value = greatest(0, round(current_value + $1::numeric, 2)),
           status = case
             when greatest(0, round(current_value + $1::numeric, 2)) >= target_value then 'completed'
             else 'active'
           end,
           updated_at = now()
       where id = $2::uuid and user_id = $3
       returning ${GOAL_COLUMNS}`,
      [safeDelta, goalId, LOCAL_USER_ID],
    );
    const row = res.rows[0];
    if (!row) throw new AgentApiError("Goal not found.", 404);
    return mapGoalRow(row);
  });
}

export interface GoalUpdateInput {
  title?: string;
  periodType?: "weekly" | "monthly";
  targetValue?: number;
  unit?: string;
  status?: "active" | "completed" | "archived";
}

export async function updateGoal(
  goalId: string,
  input: GoalUpdateInput,
  request?: Request,
): Promise<GoalRecord> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data: existingRow, error } = await ctx.supabase
      .from("goals")
      .select(GOAL_COLUMNS)
      .eq("id", goalId)
      .eq("user_id", ctx.userId)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!existingRow) throw new AgentApiError("Goal not found.", 404);
    const existing = mapGoalRow(existingRow as GoalRow);
    const nextTarget =
      input.targetValue !== undefined ? round2(Math.max(1, input.targetValue)) : existing.targetValue;
    const nextStatus =
      input.status ??
      (input.targetValue !== undefined && existing.status !== "archived"
        ? existing.currentValue >= nextTarget
          ? "completed"
          : "active"
        : existing.status);
    const { data: updated, error: upErr } = await ctx.supabase
      .from("goals")
      .update({
        title: input.title !== undefined ? input.title.trim() : existing.title,
        period_type: input.periodType ?? existing.periodType,
        target_value: nextTarget,
        unit: input.unit !== undefined ? input.unit.trim() || existing.unit : existing.unit,
        status: nextStatus,
        updated_at: new Date().toISOString(),
      })
      .eq("id", goalId)
      .eq("user_id", ctx.userId)
      .select(GOAL_COLUMNS)
      .maybeSingle();
    if (upErr) throw new Error(upErr.message);
    if (!updated) throw new AgentApiError("Goal not found.", 404);
    return mapGoalRow(updated as GoalRow);
  }

  return withUser(async (db) => {
    const cur = await db.query<GoalRow>(
      `select ${GOAL_COLUMNS} from public.goals
       where id = $1::uuid and user_id = $2
       for update`,
      [goalId, LOCAL_USER_ID],
    );
    const existingRow = cur.rows[0];
    if (!existingRow) throw new AgentApiError("Goal not found.", 404);
    const existing = mapGoalRow(existingRow);
    const nextTarget =
      input.targetValue !== undefined ? round2(Math.max(1, input.targetValue)) : existing.targetValue;
    const nextStatus =
      input.status ??
      (input.targetValue !== undefined && existing.status !== "archived"
        ? existing.currentValue >= nextTarget
          ? "completed"
          : "active"
        : existing.status);
    const upd = await db.query<GoalRow>(
      `update public.goals
       set title = $3, period_type = $4, target_value = $5, unit = $6,
           status = $7, updated_at = now()
       where id = $1::uuid and user_id = $2
       returning ${GOAL_COLUMNS}`,
      [
        goalId,
        LOCAL_USER_ID,
        input.title !== undefined ? input.title.trim() : existing.title,
        input.periodType ?? existing.periodType,
        nextTarget,
        input.unit !== undefined ? input.unit.trim() || existing.unit : existing.unit,
        nextStatus,
      ],
    );
    const row = upd.rows[0];
    if (!row) throw new AgentApiError("Goal not found.", 404);
    return mapGoalRow(row);
  });
}

export async function archiveGoal(goalId: string, request?: Request): Promise<GoalRecord> {
  return updateGoal(goalId, { status: "archived" }, request);
}

export async function deleteGoal(goalId: string, request?: Request): Promise<void> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase
      .from("goals")
      .delete()
      .eq("id", goalId)
      .eq("user_id", ctx.userId)
      .select("id");
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) throw new AgentApiError("Goal not found.", 404);
    return;
  }
  await withUser(async (db) => {
    const res = await db.query<{ id: string }>(
      "delete from public.goals where id = $1::uuid and user_id = $2 returning id",
      [goalId, LOCAL_USER_ID],
    );
    if (res.rows.length === 0) throw new AgentApiError("Goal not found.", 404);
  });
}

export async function setPlanTaskSchedule(
  planTaskId: string,
  start: string | null,
  end: string | null,
  request?: Request,
): Promise<void> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { error } = await ctx.supabase.rpc("rpc_set_plan_task_schedule", {
      p_plan_task_id: planTaskId,
      p_start: start ?? "",
      p_end: end ?? "",
    });
    if (error) throw new Error(error.message);
    return;
  }
  await withUser(async (db) => {
    await db.query("select public.rpc_set_plan_task_schedule($1, $2, $3)", [
      planTaskId,
      start ?? "",
      end ?? "",
    ]);
  });
}

export async function listPlanSchedules(
  planId: string | null,
  request?: Request,
): Promise<PlanScheduleItem[]> {
  if (!planId) return [];
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    try {
      const { data, error } = await ctx.supabase
        .from("daily_plan_tasks")
        .select("id, scheduled_start, scheduled_end, completed_at, tasks!inner(title)")
        .eq("plan_id", planId)
        .eq("user_id", ctx.userId);
      if (error) return [];
      return (data ?? []).map((r) => {
        const t = Array.isArray(r.tasks) ? r.tasks[0] : r.tasks;
        return {
          planTaskId: String(r.id),
          title: String((t as { title?: string } | null)?.title ?? "Task"),
          scheduledStart: (r.scheduled_start as string | null) ?? null,
          scheduledEnd: (r.scheduled_end as string | null) ?? null,
          completed: Boolean(r.completed_at),
        };
      });
    } catch {
      return [];
    }
  }

  return withUser(async (db) => {
    const res = await db.query<{
      id: string;
      title: string;
      scheduled_start: string | null;
      scheduled_end: string | null;
      completed_at: string | Date | null;
    }>(
      `select pt.id, t.title, pt.scheduled_start, pt.scheduled_end, pt.completed_at
       from public.daily_plan_tasks pt
       join public.tasks t on t.id = pt.task_id
       where pt.plan_id = $1 and pt.user_id = $2`,
      [planId, LOCAL_USER_ID],
    );
    return res.rows.map((r) => ({
      planTaskId: r.id,
      title: r.title,
      scheduledStart: r.scheduled_start,
      scheduledEnd: r.scheduled_end,
      completed: Boolean(r.completed_at),
    }));
  });
}

export async function saveFocusSessionNote(
  sessionId: string,
  note: string,
  request?: Request,
): Promise<void> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { error } = await ctx.supabase.rpc("rpc_save_focus_session_note", {
      p_session_id: sessionId,
      p_note: note,
    });
    if (error) throw new Error(error.message);
    return;
  }
  await withUser(async (db) => {
    await db.query("select public.rpc_save_focus_session_note($1, $2)", [sessionId, note]);
  });
}

export async function listRecentFocusNotes(
  limit = 5,
  request?: Request,
): Promise<FocusNoteItem[]> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    try {
      const { data, error } = await ctx.supabase
        .from("focus_sessions")
        .select("id, credited_minutes, started_at, note, task_id")
        .eq("user_id", ctx.userId)
        .eq("status", "completed")
        .order("started_at", { ascending: false })
        .limit(limit);
      if (error) return [];
      const rows = (data ?? []) as Array<{
        id: string;
        credited_minutes: number;
        started_at: string;
        note: string | null;
        task_id: string | null;
      }>;
      const taskIds = rows.map((r) => r.task_id).filter((id): id is string => Boolean(id));
      const titleMap = new Map<string, string>();
      if (taskIds.length > 0) {
        const { data: tasks } = await ctx.supabase
          .from("tasks")
          .select("id, title")
          .in("id", taskIds);
        for (const t of tasks ?? []) {
          titleMap.set(String(t.id), String(t.title));
        }
      }
      return rows.map((r) => ({
        id: r.id,
        taskTitle: r.task_id ? (titleMap.get(r.task_id) ?? null) : null,
        creditedMinutes: Number(r.credited_minutes ?? 0),
        startedAt: r.started_at,
        note: r.note ?? null,
      }));
    } catch {
      return [];
    }
  }

  return withUser(async (db) => {
    const res = await db.query<{
      id: string;
      title: string | null;
      credited_minutes: number;
      started_at: string | Date;
      note: string | null;
    }>(
      `select f.id, t.title, f.credited_minutes, f.started_at, f.note
       from public.focus_sessions f
       left join public.tasks t on t.id = f.task_id
       where f.user_id = $1 and f.status = 'completed'
       order by f.started_at desc
       limit $2`,
      [LOCAL_USER_ID, limit],
    );
    return res.rows.map((r) => ({
      id: r.id,
      taskTitle: r.title,
      creditedMinutes: Number(r.credited_minutes ?? 0),
      startedAt:
        r.started_at instanceof Date ? r.started_at.toISOString() : String(r.started_at),
      note: r.note,
    }));
  });
}
