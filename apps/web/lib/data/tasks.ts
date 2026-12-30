import "server-only";

import { cache } from "react";
import type { RankDomain } from "@focusgate/shared-contracts";
import { LOCAL_USER_ID, withUser } from "@/lib/db";
import {
  assertSupabaseOk,
  getSupabaseContext,
  getSupabaseUserTimezone,
  localDateInTimezone,
  unwrapSupabase,
} from "@/lib/supabase/data-client";
import { toIso } from "./format";
import { AgentApiError } from "@/lib/domain/agent-api-error";
import type { TaskCompletionOutcome } from "@/lib/domain/rank-award-feedback";
import { resolveTaskCompletionOutcome } from "@/lib/domain/rank-award-feedback";
import type { Task, TaskCategory, TaskKind, TaskPriority, TaskStatus } from "./types";

export interface TaskFilters {
  kind?: TaskKind | null;
  view?: "open" | "done" | "all";
  search?: string | null;
  /** Optional cap (used by agent payloads to stay bounded). */
  limit?: number;
}

export interface TaskCounts {
  total: number;
  open: number;
  completed: number;
  mustDoOpen: number;
  shouldDoOpen: number;
  bonusOpen: number;
}

export interface TaskInput {
  title: string;
  description: string | null;
  category: TaskCategory;
  /** `null` = Automatic: the category mapping decides the LIFE RANK domain. */
  rankDomain?: RankDomain | null;
  kind: TaskKind;
  priority: TaskPriority;
  estimatedMinutes: number;
  requiredFocusMinutes: number;
  dueDate: string | null;
  isDailyHabit?: boolean;
}

interface TaskRow {
  id: string;
  title: string;
  description: string | null;
  category: TaskCategory;
  rank_domain: RankDomain | null;
  kind: TaskKind;
  priority: TaskPriority;
  estimated_minutes: number;
  required_focus_minutes: number;
  due_date: string | Date | null;
  is_daily_habit: boolean;
  status: TaskStatus;
  completed_at: string | Date | null;
  created_at: string | Date;
}

function mapTask(row: TaskRow): Task {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    category: row.category,
    rankDomain: row.rank_domain ?? null,
    kind: row.kind,
    priority: row.priority,
    estimatedMinutes: row.estimated_minutes,
    requiredFocusMinutes: row.required_focus_minutes,
    dueDate: toIso(row.due_date),
    isDailyHabit: Boolean(row.is_daily_habit),
    status: row.status,
    completedAt: toIso(row.completed_at),
    createdAt: toIso(row.created_at) ?? new Date().toISOString(),
  };
}

const TASK_COLUMNS = `id, title, description, category, rank_domain, kind, priority,
  estimated_minutes, required_focus_minutes, due_date, is_daily_habit, status, completed_at, created_at`;

const STATUS_ORDER: Record<string, number> = {
  in_progress: 0,
  todo: 1,
  completed: 3,
};

const PRIORITY_ORDER: Record<TaskPriority, number> = {
  urgent: 0,
  high: 1,
  medium: 2,
  low: 3,
};

function compareTasks(a: Task, b: Task): number {
  const statusDiff = (STATUS_ORDER[a.status] ?? 2) - (STATUS_ORDER[b.status] ?? 2);
  if (statusDiff !== 0) return statusDiff;
  const priorityDiff = (PRIORITY_ORDER[a.priority] ?? 3) - (PRIORITY_ORDER[b.priority] ?? 3);
  if (priorityDiff !== 0) return priorityDiff;
  if (a.dueDate && b.dueDate) {
    const dueDiff = a.dueDate.localeCompare(b.dueDate);
    if (dueDiff !== 0) return dueDiff;
  } else if (a.dueDate) {
    return -1;
  } else if (b.dueDate) {
    return 1;
  }
  return b.createdAt.localeCompare(a.createdAt);
}

/**
 * Automatically resets daily habits (`is_daily_habit = true`) that were completed
 * on a previous local day back to `todo` so they repeat on the new day.
 * Never resets habits completed today.
 */
async function resetStaleDailyHabitsForNewDayImpl(request?: Request): Promise<number> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
    const today = localDateInTimezone(timezone);
    const { data, error } = await ctx.supabase
      .from("tasks")
      .select("id, completed_at")
      .eq("user_id", ctx.userId)
      .eq("is_daily_habit", true)
      .eq("status", "completed");
    if (error || !data || data.length === 0) return 0;

    const staleIds = data
      .filter((row) => {
        if (!row.completed_at) return true;
        return localDateInTimezone(timezone, new Date(String(row.completed_at))) < today;
      })
      .map((row) => String(row.id));

    if (staleIds.length === 0) return 0;

    await ctx.supabase
      .from("tasks")
      .update({ status: "todo", completed_at: null })
      .eq("user_id", ctx.userId)
      .in("id", staleIds);

    return staleIds.length;
  }

  return withUser(async (db) => {
    const res = await db.query<{ id: string }>(
      `update public.tasks t
       set status = 'todo', completed_at = null
       from public.profiles pr
       where pr.id = t.user_id
         and t.user_id = $1
         and t.is_daily_habit = true
         and t.status = 'completed'
         and (
           t.completed_at is null
           or (t.completed_at at time zone pr.timezone)::date < (now() at time zone pr.timezone)::date
         )
       returning t.id`,
      [LOCAL_USER_ID],
    );
    return res.rows.length;
  });
}

/**
 * Memoized per request: the shell (getTodayPlan) and listTasks share one run,
 * so the habit reset never runs twice in the same navigation.
 */
export const resetStaleDailyHabitsForNewDay = cache(resetStaleDailyHabitsForNewDayImpl);

function resolveTaskLimit(limit: number | undefined): number | null {
  if (limit === undefined) return null;
  if (!Number.isFinite(limit)) return null;
  return Math.max(1, Math.min(500, Math.floor(limit)));
}

export async function listTasks(
  filters: TaskFilters = {},
  request?: Request,
): Promise<Task[]> {
  await resetStaleDailyHabitsForNewDay(request).catch(() => 0);
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    let query = ctx.supabase
      .from("tasks")
      .select(TASK_COLUMNS)
      .eq("user_id", ctx.userId);

    if (filters.view === "open") {
      query = query.in("status", ["todo", "in_progress"]);
    } else if (filters.view === "done") {
      query = query.eq("status", "completed");
    } else {
      query = query.neq("status", "cancelled");
    }

    if (filters.kind) {
      query = query.eq("kind", filters.kind);
    }

    const search = filters.search?.trim();
    if (search) {
      const escaped = search.replace(/[%_]/g, "\\$&");
      query = query.or(`title.ilike.%${escaped}%,description.ilike.%${escaped}%`);
    }

    const limit = resolveTaskLimit(filters.limit);
    if (limit !== null) query = query.limit(limit);

    const rows = unwrapSupabase(await query) as TaskRow[];
    return rows.map(mapTask).sort(compareTasks);
  }

  return withUser(async (db) => {
    const params: unknown[] = [LOCAL_USER_ID];
    let sql = `select ${TASK_COLUMNS} from public.tasks where user_id = $1`;

    if (filters.view === "open") {
      sql += ` and status in ('todo', 'in_progress')`;
    } else if (filters.view === "done") {
      sql += ` and status = 'completed'`;
    } else {
      sql += ` and status <> 'cancelled'`;
    }

    if (filters.kind) {
      params.push(filters.kind);
      sql += ` and kind = $${params.length}::public.task_kind`;
    }

    if (filters.search?.trim()) {
      params.push(`%${filters.search.trim()}%`);
      sql += ` and (title ilike $${params.length} or coalesce(description, '') ilike $${params.length})`;
    }

    sql += ` order by
      case status when 'in_progress' then 0 when 'todo' then 1 when 'completed' then 3 else 2 end,
      case priority when 'urgent' then 0 when 'high' then 1 when 'medium' then 2 else 3 end,
      due_date asc nulls last, created_at desc`;

    const limit = resolveTaskLimit(filters.limit);
    if (limit !== null) {
      params.push(limit);
      sql += ` limit $${params.length}`;
    }

    const result = await db.query<TaskRow>(sql, params);
    return result.rows.map(mapTask);
  });
}

export async function getTaskById(id: string, request?: Request): Promise<Task | null> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data, error } = await ctx.supabase
      .from("tasks")
      .select(TASK_COLUMNS)
      .eq("id", id)
      .eq("user_id", ctx.userId)
      .neq("status", "cancelled")
      .maybeSingle();
    if (error) throw new Error(error.message);
    return data ? mapTask(data as TaskRow) : null;
  }

  return withUser(async (db) => {
    const result = await db.query<TaskRow>(
      `select ${TASK_COLUMNS} from public.tasks
       where id = $1 and user_id = $2 and status <> 'cancelled'
       limit 1`,
      [id, LOCAL_USER_ID],
    );
    const row = result.rows[0];
    return row ? mapTask(row) : null;
  });
}

export async function getTaskCounts(request?: Request): Promise<TaskCounts> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const rows = unwrapSupabase(
      await ctx.supabase
        .from("tasks")
        .select("status, kind")
        .eq("user_id", ctx.userId),
    ) as Array<{ status: TaskStatus; kind: TaskKind }>;

    let open = 0;
    let completed = 0;
    let mustDoOpen = 0;
    let shouldDoOpen = 0;
    let bonusOpen = 0;

    for (const row of rows) {
      if (row.status === "todo" || row.status === "in_progress") {
        open += 1;
        if (row.kind === "must_do") mustDoOpen += 1;
        else if (row.kind === "should_do") shouldDoOpen += 1;
        else if (row.kind === "bonus") bonusOpen += 1;
      } else if (row.status === "completed") {
        completed += 1;
      }
    }

    return { total: rows.length, open, completed, mustDoOpen, shouldDoOpen, bonusOpen };
  }

  return withUser(async (db) => {
    const result = await db.query<{
      total: number;
      open: number;
      completed: number;
      must_open: number;
      should_open: number;
      bonus_open: number;
    }>(
      `select
         count(*)::int as total,
         count(*) filter (where status in ('todo','in_progress'))::int as open,
         count(*) filter (where status = 'completed')::int as completed,
         count(*) filter (where status in ('todo','in_progress') and kind = 'must_do')::int as must_open,
         count(*) filter (where status in ('todo','in_progress') and kind = 'should_do')::int as should_open,
         count(*) filter (where status in ('todo','in_progress') and kind = 'bonus')::int as bonus_open
       from public.tasks where user_id = $1`,
      [LOCAL_USER_ID],
    );
    const row = result.rows[0];
    return {
      total: row?.total ?? 0,
      open: row?.open ?? 0,
      completed: row?.completed ?? 0,
      mustDoOpen: row?.must_open ?? 0,
      shouldDoOpen: row?.should_open ?? 0,
      bonusOpen: row?.bonus_open ?? 0,
    };
  });
}

export async function createTask(input: TaskInput, request?: Request): Promise<Task> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const row = unwrapSupabase(
      await ctx.supabase
        .from("tasks")
        .insert({
          user_id: ctx.userId,
          title: input.title,
          description: input.description,
          category: input.category,
          rank_domain: input.rankDomain ?? null,
          kind: input.kind,
          priority: input.priority,
          estimated_minutes: input.estimatedMinutes,
          required_focus_minutes: input.requiredFocusMinutes,
          due_date: input.dueDate,
          is_daily_habit: Boolean(input.isDailyHabit),
        })
        .select(TASK_COLUMNS)
        .single(),
      "Task was not created.",
    ) as TaskRow;
    return mapTask(row);
  }

  return withUser(async (db) => {
    const result = await db.query<TaskRow>(
      `insert into public.tasks
        (user_id, title, description, category, rank_domain, kind, priority,
         estimated_minutes, required_focus_minutes, due_date, is_daily_habit)
       values ($1, $2, $3, $4::public.task_category, $5, $6::public.task_kind,
               $7::public.task_priority, $8, $9, $10, $11)
       returning ${TASK_COLUMNS}`,
      [
        LOCAL_USER_ID,
        input.title,
        input.description,
        input.category,
        input.rankDomain ?? null,
        input.kind,
        input.priority,
        input.estimatedMinutes,
        input.requiredFocusMinutes,
        input.dueDate,
        Boolean(input.isDailyHabit),
      ],
    );
    const row = result.rows[0];
    if (!row) throw new Error("Task was not created.");
    return mapTask(row);
  });
}

export async function updateTask(
  id: string,
  input: TaskInput,
  request?: Request,
): Promise<Task> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const { data: updated, error: updateErr } = await ctx.supabase
      .from("tasks")
      .update({
        title: input.title,
        description: input.description,
        category: input.category,
        rank_domain: input.rankDomain ?? null,
        kind: input.kind,
        priority: input.priority,
        estimated_minutes: input.estimatedMinutes,
        required_focus_minutes: input.requiredFocusMinutes,
        due_date: input.dueDate,
        is_daily_habit: Boolean(input.isDailyHabit),
      })
      .eq("id", id)
      .eq("user_id", ctx.userId)
      .select(TASK_COLUMNS)
      .maybeSingle();
    if (!updated) {
      if (updateErr && updateErr.code !== "PGRST116") throw new Error(updateErr.message);
      throw new AgentApiError("Task not found.", 404);
    }
    const row = updated as TaskRow;

    // Sync updated kind & focus target to today's and upcoming unfinished daily_plan_tasks
    // so Dashboard / Gate / Planner reflect Task edits immediately.
    const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
    const today = localDateInTimezone(timezone);
    const activePlansRes = await ctx.supabase
      .from("daily_plans")
      .select("id")
      .eq("user_id", ctx.userId)
      .gte("plan_date", today);
    const activePlanIds = ((activePlansRes.data ?? []) as Array<{ id: string }>).map((p) => p.id);
    if (activePlanIds.length > 0) {
      await ctx.supabase
        .from("daily_plan_tasks")
        .update({
          kind: input.kind,
          required_focus_minutes: input.requiredFocusMinutes,
        })
        .eq("user_id", ctx.userId)
        .eq("task_id", id)
        .is("completed_at", null)
        .in("plan_id", activePlanIds);
    }

    return mapTask(row);
  }

  return withUser(async (db) => {
    const result = await db.query<TaskRow>(
      `update public.tasks set
         title = $3, description = $4, category = $5::public.task_category,
         rank_domain = $6, kind = $7::public.task_kind,
         priority = $8::public.task_priority,
         estimated_minutes = $9, required_focus_minutes = $10, due_date = $11,
         is_daily_habit = $12
       where id = $1 and user_id = $2
       returning ${TASK_COLUMNS}`,
      [
        id,
        LOCAL_USER_ID,
        input.title,
        input.description,
        input.category,
        input.rankDomain ?? null,
        input.kind,
        input.priority,
        input.estimatedMinutes,
        input.requiredFocusMinutes,
        input.dueDate,
        Boolean(input.isDailyHabit),
      ],
    );
    const row = result.rows[0];
    if (!row) throw new AgentApiError("Task not found.", 404);

    await db.query(
      `update public.daily_plan_tasks pt
         set kind = $3::public.task_kind,
             required_focus_minutes = $4
       from public.daily_plans dp
       where pt.plan_id = dp.id
         and pt.user_id = $2
         and pt.task_id = $1
         and pt.completed_at is null
         and dp.plan_date >= (
           now() at time zone coalesce((select timezone from public.profiles where id = $2), 'UTC')
         )::date`,
      [id, LOCAL_USER_ID, input.kind, input.requiredFocusMinutes],
    );

    return mapTask(row);
  });
}

export async function deleteTask(id: string, request?: Request): Promise<void> {
  const existing = await getTaskById(id, request);
  if (!existing) throw new AgentApiError("Task not found.", 404);

  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const delRes = await ctx.supabase
      .from("tasks")
      .delete()
      .eq("id", id)
      .eq("user_id", ctx.userId);

    if (!delRes.error) return;

    // If referenced by historical daily_plan_tasks or focus_sessions (FK 23503),
    // soft-delete (`status = 'cancelled', is_daily_habit = false`) unless it is
    // locked inside today's active/confirmed plan.
    if (delRes.error.code === "23503") {
      const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
      const today = localDateInTimezone(timezone);
      const { data: activeLinks } = await ctx.supabase
        .from("daily_plan_tasks")
        .select("id, daily_plans!inner(plan_date, status)")
        .eq("user_id", ctx.userId)
        .eq("task_id", id)
        .eq("daily_plans.plan_date", today)
        .in("daily_plans.status", ["confirmed", "active"])
        .limit(1);

      if (activeLinks && activeLinks.length > 0) {
        throw new Error("This task is locked in today's active plan and cannot be deleted.");
      }

      assertSupabaseOk(
        await ctx.supabase
          .from("tasks")
          .update({ status: "cancelled", is_daily_habit: false })
          .eq("id", id)
          .eq("user_id", ctx.userId),
      );
      return;
    }

    assertSupabaseOk(delRes);
    return;
  }

  await withUser(async (db) => {
    try {
      await db.query("delete from public.tasks where id = $1 and user_id = $2", [
        id,
        LOCAL_USER_ID,
      ]);
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code !== "23503") throw err;
      const locked = await db.query<{ id: string }>(
        `select pt.id
         from public.daily_plan_tasks pt
         join public.daily_plans p on p.id = pt.plan_id
         join public.profiles pr on pr.id = p.user_id
         where pt.user_id = $1 and pt.task_id = $2
           and p.plan_date = (now() at time zone pr.timezone)::date
           and p.status in ('confirmed', 'active')
         limit 1`,
        [LOCAL_USER_ID, id],
      );
      if (locked.rows.length > 0) {
        throw new Error("This task is locked in today's active plan and cannot be deleted.");
      }
      await db.query(
        `update public.tasks set status = 'cancelled', is_daily_habit = false
         where id = $1 and user_id = $2`,
        [id, LOCAL_USER_ID],
      );
    }
  });
}

/**
 * Completing a task that belongs to an active daily plan goes through the
 * backend RPC so focus coverage is verified. Other tasks are simple toggles.
 *
 * The result now carries what the rank trigger actually paid: the ledger row for
 * this plan task, or `capped` when the daily allowance swallowed the award. The
 * caller never guesses XP — a task outside today's plan reports no award.
 */
export async function completeTask(
  id: string,
  request?: Request,
): Promise<TaskCompletionOutcome> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
    const today = localDateInTimezone(timezone);
    const planTasks = unwrapSupabase(
      await ctx.supabase
        .from("daily_plan_tasks")
        .select(
          "id, completed_at, daily_plans!inner(status, plan_date), tasks!inner(required_focus_minutes)",
        )
        .eq("user_id", ctx.userId)
        .eq("task_id", id)
        .eq("daily_plans.status", "active")
        .eq("daily_plans.plan_date", today)
        .limit(1),
    ) as Array<{
      id: string;
      completed_at: string | null;
      tasks: { required_focus_minutes: number } | Array<{ required_focus_minutes: number }>;
    }>;

    const activePlanTask = planTasks[0];
    if (activePlanTask) {
      const wasComplete = activePlanTask.completed_at !== null;
      const taskReq = Array.isArray(activePlanTask.tasks)
        ? activePlanTask.tasks[0]?.required_focus_minutes
        : activePlanTask.tasks?.required_focus_minutes;
      const rpcName = taskReq === 0 ? "rpc_complete_plan_task_direct" : "rpc_complete_plan_task";
      assertSupabaseOk(
        await ctx.supabase.rpc(rpcName, {
          p_plan_task_id: activePlanTask.id,
        }),
      );
      // Ensure completed_at is stamped on tasks so daily-habit reset never reverts today's completion.
      await ctx.supabase
        .from("tasks")
        .update({ status: "completed", completed_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", ctx.userId)
        .is("completed_at", null);

      // The trigger wrote (or refused) this completion's ledger row inside the
      // RPC transaction, so reading it now reports the paid amount instead of
      // assuming the configured one.
      const { data: ledgerRow, error: ledgerError } = await ctx.supabase
        .from("rank_xp_ledger")
        .select("xp, domain")
        .eq("user_id", ctx.userId)
        .eq("source", "task_completion")
        .eq("source_id", activePlanTask.id)
        .maybeSingle();

      const row = ledgerRow as { xp: number; domain: RankDomain } | null;
      return resolveTaskCompletionOutcome({
        viaPlan: true,
        planTaskWasComplete: wasComplete,
        ledgerReadFailed: Boolean(ledgerError),
        ledger: row ? { xp: Number(row.xp), domain: row.domain } : null,
      });
    }

    assertSupabaseOk(
      await ctx.supabase
        .from("tasks")
        .update({ status: "completed", completed_at: new Date().toISOString() })
        .eq("id", id)
        .eq("user_id", ctx.userId)
        .neq("status", "completed"),
    );
    return resolveTaskCompletionOutcome({
      viaPlan: false,
      planTaskWasComplete: false,
      ledger: null,
    });
  }

  return withUser(async (db) => {
    const planTask = await db.query<{
      id: string;
      completed_at: string | null;
      task_req: number;
    }>(
      `select pt.id, pt.completed_at, t.required_focus_minutes as task_req
       from public.daily_plan_tasks pt
       join public.daily_plans p on p.id = pt.plan_id
       join public.profiles pr on pr.id = p.user_id
       join public.tasks t on t.id = pt.task_id
       where pt.user_id = $1
         and pt.task_id = $2
         and p.status = 'active'
         and p.plan_date = (now() at time zone pr.timezone)::date
       limit 1`,
      [LOCAL_USER_ID, id],
    );

    const activePlanTask = planTask.rows[0];
    if (activePlanTask) {
      const wasComplete = activePlanTask.completed_at !== null;
      const rpcName =
        activePlanTask.task_req === 0
          ? "public.rpc_complete_plan_task_direct"
          : "public.rpc_complete_plan_task";
      await db.query(`select ${rpcName}($1)`, [activePlanTask.id]);
      await db.query(
        `update public.tasks set status = 'completed', completed_at = coalesce(completed_at, now())
         where id = $1 and user_id = $2`,
        [id, LOCAL_USER_ID],
      );
      const ledger = await db.query<{ xp: number; domain: RankDomain }>(
        `select xp, domain from public.rank_xp_ledger
          where user_id = $1 and source = 'task_completion' and source_id = $2
          order by created_at desc
          limit 1`,
        [LOCAL_USER_ID, activePlanTask.id],
      );
      const row = ledger.rows[0] ?? null;
      return resolveTaskCompletionOutcome({
        viaPlan: true,
        planTaskWasComplete: wasComplete,
        ledger: row ? { xp: Number(row.xp), domain: row.domain } : null,
      });
    }

    await db.query(
      `update public.tasks set status = 'completed', completed_at = now()
       where id = $1 and user_id = $2 and status <> 'completed'`,
      [id, LOCAL_USER_ID],
    );
    return resolveTaskCompletionOutcome({
      viaPlan: false,
      planTaskWasComplete: false,
      ledger: null,
    });
  });
}

export async function reopenTask(id: string, request?: Request): Promise<void> {
  const ctx = await getSupabaseContext(request);
  if (ctx) {
    assertSupabaseOk(
      await ctx.supabase
        .from("tasks")
        .update({ status: "todo", completed_at: null })
        .eq("id", id)
        .eq("user_id", ctx.userId)
        .eq("status", "completed"),
    );
    return;
  }

  await withUser(async (db) => {
    await db.query(
      `update public.tasks set status = 'todo', completed_at = null
       where id = $1 and user_id = $2 and status = 'completed'`,
      [id, LOCAL_USER_ID],
    );
  });
}
