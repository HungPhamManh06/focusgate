import "server-only";

import { LOCAL_USER_ID, withUser } from "@/lib/db";
import {
  selectRolloverCandidates,
  selectSpecificRolloverTasks,
  type RolloverSourceTask,
} from "@/lib/domain/auto-rollover";
import { addDaysIso, extractDateIso } from "@/lib/domain/upcoming-schedule";
import type { TaskKind, TaskStatus } from "@/lib/data/types";
import {
  getSupabaseContext,
  getSupabaseUserTimezone,
  localDateInTimezone,
} from "@/lib/supabase/data-client";

export interface AutoRolloverResult {
  rolledOver: number;
  planId: string | null;
}

/**
 * FocusGate v32.0: Idempotent automatic rollover on a new day.
 * Runs ONLY when no `daily_plans` record exists yet for `today`.
 * Carries over unfinished tasks from the most recent previous daily plan (within 7 days)
 * + any open tasks pre-scheduled for `today` (`due_date = today`), and bumps stale `due_date`
 * to `today` so nothing is silently lost across day boundaries.
 */
export async function ensureAutoRolloverForToday(request?: Request): Promise<AutoRolloverResult> {
  const ctx = await getSupabaseContext(request);

  if (ctx) {
    const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
    const today = localDateInTimezone(timezone);

    // 1. Idempotency guard: if today's plan already exists, never touch it again.
    const existingRes = await ctx.supabase
      .from("daily_plans")
      .select("id")
      .eq("user_id", ctx.userId)
      .eq("plan_date", today)
      .maybeSingle();
    if (existingRes.error || existingRes.data?.id) {
      return { rolledOver: 0, planId: (existingRes.data?.id as string | undefined) ?? null };
    }

    const lookbackStart = addDaysIso(today, -7);

    // 2. Find most recent previous plan within the last 7 days + open tasks scheduled for today.
    const [prevPlanRes, openTasksRes] = await Promise.all([
      ctx.supabase
        .from("daily_plans")
        .select("id, plan_date")
        .eq("user_id", ctx.userId)
        .lt("plan_date", today)
        .gte("plan_date", lookbackStart)
        .order("plan_date", { ascending: false })
        .limit(1)
        .maybeSingle(),
      ctx.supabase
        .from("tasks")
        .select("id, kind, status, completed_at, required_focus_minutes, due_date")
        .eq("user_id", ctx.userId)
        .in("status", ["todo", "in_progress"]),
    ]);

    const openTaskRows = (openTasksRes.data ?? []) as Array<{
      id: string;
      kind: TaskKind;
      status: TaskStatus;
      completed_at: string | null;
      required_focus_minutes: number;
      due_date: string | null;
    }>;
    const openById = new Map(openTaskRows.map((t) => [t.id, t]));

    const previousPlanTasks: RolloverSourceTask[] = [];
    const prevPlanId = prevPlanRes.data?.id as string | undefined;
    if (prevPlanId) {
      const prevTasksRes = await ctx.supabase
        .from("daily_plan_tasks")
        .select("task_id, kind, required_focus_minutes, completed_at")
        .eq("plan_id", prevPlanId)
        .eq("user_id", ctx.userId)
        .is("completed_at", null);

      const prevRows = (prevTasksRes.data ?? []) as Array<{
        task_id: string;
        kind: TaskKind;
        required_focus_minutes: number;
        completed_at: string | null;
      }>;
      for (const row of prevRows) {
        const liveTask = openById.get(row.task_id);
        if (!liveTask) continue;
        previousPlanTasks.push({
          taskId: row.task_id,
          kind: row.kind,
          status: liveTask.status,
          completedAt: row.completed_at ?? liveTask.completed_at,
          requiredFocusMinutes: row.required_focus_minutes,
          dueDate: liveTask.due_date,
        });
      }
    }

    const scheduledForTodayTasks: RolloverSourceTask[] = openTaskRows
      .filter((t) => extractDateIso(t.due_date) === today)
      .map((t) => ({
        taskId: t.id,
        kind: t.kind,
        status: t.status,
        completedAt: t.completed_at,
        requiredFocusMinutes: t.required_focus_minutes,
        dueDate: t.due_date,
      }));

    const candidates = selectRolloverCandidates({
      todayIso: today,
      previousPlanTasks,
      scheduledForTodayTasks,
    });
    if (candidates.length === 0) {
      return { rolledOver: 0, planId: null };
    }

    // 3. Create today's draft plan & insert rolled-over tasks.
    const createdRes = await ctx.supabase.rpc("rpc_create_daily_plan", {
      p_plan_date: today,
    });
    const planId = (createdRes.data as { planId?: string } | null)?.planId ?? null;
    if (createdRes.error || !planId) {
      return { rolledOver: 0, planId: null };
    }

    let added = 0;
    for (const candidate of candidates) {
      const addRes = await ctx.supabase.rpc("rpc_add_plan_task", {
        p_plan_id: planId,
        p_task_id: candidate.taskId,
        p_kind: candidate.kind,
        p_planned_start: null,
        p_planned_minutes: null,
      });
      if (!addRes.error) added += 1;
    }

    // 4. Bump stale due_date (< today) on carried-over tasks to today so Upcoming stays tidy.
    const bumpIds = candidates.filter((c) => c.needsDueDateBump).map((c) => c.taskId);
    if (bumpIds.length > 0) {
      await ctx.supabase
        .from("tasks")
        .update({ due_date: `${today}T12:00:00.000Z` })
        .eq("user_id", ctx.userId)
        .in("id", bumpIds);
    }

    return { rolledOver: added, planId };
  }

  // Local Postgres fallback
  return withUser(async (db) => {
    const todayRes = await db.query<{ today: string }>(
      `select to_char((now() at time zone pr.timezone)::date, 'YYYY-MM-DD') as today
       from public.profiles pr where pr.id = $1 limit 1`,
      [LOCAL_USER_ID],
    );
    const today = todayRes.rows[0]?.today ?? new Date().toISOString().slice(0, 10);

    const existing = await db.query<{ id: string }>(
      `select id from public.daily_plans where user_id = $1 and plan_date = $2::date limit 1`,
      [LOCAL_USER_ID, today],
    );
    if (existing.rows[0]?.id) {
      return { rolledOver: 0, planId: existing.rows[0].id };
    }

    const lookbackStart = addDaysIso(today, -7);
    const prevPlanRes = await db.query<{ id: string }>(
      `select id from public.daily_plans
       where user_id = $1 and plan_date < $2::date and plan_date >= $3::date
       order by plan_date desc limit 1`,
      [LOCAL_USER_ID, today, lookbackStart],
    );

    const previousPlanTasks: RolloverSourceTask[] = [];
    const prevPlanId = prevPlanRes.rows[0]?.id;
    if (prevPlanId) {
      const prevRows = await db.query<{
        task_id: string;
        kind: TaskKind;
        status: TaskStatus;
        completed_at: string | null;
        required_focus_minutes: number;
        due_date: string | null;
      }>(
        `select pt.task_id, pt.kind, t.status, pt.completed_at, pt.required_focus_minutes,
                to_char(t.due_date, 'YYYY-MM-DD') as due_date
         from public.daily_plan_tasks pt
         join public.tasks t on t.id = pt.task_id
         where pt.plan_id = $1 and pt.user_id = $2
           and pt.completed_at is null
           and t.status in ('todo', 'in_progress')`,
        [prevPlanId, LOCAL_USER_ID],
      );
      for (const r of prevRows.rows) {
        previousPlanTasks.push({
          taskId: r.task_id,
          kind: r.kind,
          status: r.status,
          completedAt: r.completed_at,
          requiredFocusMinutes: r.required_focus_minutes,
          dueDate: r.due_date,
        });
      }
    }

    const schedRows = await db.query<{
      id: string;
      kind: TaskKind;
      status: TaskStatus;
      required_focus_minutes: number;
      due_date: string | null;
    }>(
      `select id, kind, status, required_focus_minutes, to_char(due_date, 'YYYY-MM-DD') as due_date
       from public.tasks
       where user_id = $1
         and status in ('todo', 'in_progress')
         and to_char(due_date, 'YYYY-MM-DD') = $2`,
      [LOCAL_USER_ID, today],
    );

    const candidates = selectRolloverCandidates({
      todayIso: today,
      previousPlanTasks,
      scheduledForTodayTasks: schedRows.rows.map((r) => ({
        taskId: r.id,
        kind: r.kind,
        status: r.status,
        completedAt: null,
        requiredFocusMinutes: r.required_focus_minutes,
        dueDate: r.due_date,
      })),
    });
    if (candidates.length === 0) {
      return { rolledOver: 0, planId: null };
    }

    const created = await db.query<{ result: { planId?: string } }>(
      `select public.rpc_create_daily_plan($1::date) as result`,
      [today],
    );
    const planId = created.rows[0]?.result?.planId ?? null;
    if (!planId) return { rolledOver: 0, planId: null };

    let added = 0;
    for (const candidate of candidates) {
      try {
        await db.query(
          `select public.rpc_add_plan_task($1::uuid, $2::uuid, $3::public.task_kind, null, null)`,
          [planId, candidate.taskId, candidate.kind],
        );
        added += 1;
      } catch {
        // Skip duplicates safely
      }
    }

    const bumpIds = candidates.filter((c) => c.needsDueDateBump).map((c) => c.taskId);
    if (bumpIds.length > 0) {
      await db.query(
        `update public.tasks set due_date = $1::timestamptz where user_id = $2 and id = any($3::uuid[])`,
        [`${today}T12:00:00.000Z`, LOCAL_USER_ID, bumpIds],
      );
    }

    return { rolledOver: added, planId };
  });
}

/**
 * FocusGate v35.0: Selective per-task / multi-select rollover to a target date (e.g. tomorrow).
 * Idempotently ensures the target date's `daily_plans` exists, adds only the selected open tasks
 * that aren't already in that plan, and updates their `tasks.due_date` so Upcoming & Android stay in sync.
 */
export async function rolloverSelectedTasksToDate(input: {
  taskIds: ReadonlyArray<string>;
  toDate: string;
}): Promise<{ moved: number; alreadyScheduled: number; planId: string | null }> {
  const uniqueIds = Array.from(new Set(input.taskIds.map((id) => id.trim()).filter(Boolean)));
  if (uniqueIds.length === 0) {
    return { moved: 0, alreadyScheduled: 0, planId: null };
  }

  const ctx = await getSupabaseContext();
  if (ctx) {
    // 1. Ensure target date plan exists (idempotent)
    let planId: string | null = null;
    const existingPlan = await ctx.supabase
      .from("daily_plans")
      .select("id")
      .eq("user_id", ctx.userId)
      .eq("plan_date", input.toDate)
      .maybeSingle();

    if (existingPlan.data?.id) {
      planId = existingPlan.data.id as string;
    } else {
      const createdRes = await ctx.supabase.rpc("rpc_create_daily_plan", {
        p_plan_date: input.toDate,
      });
      planId = (createdRes.data as { planId?: string } | null)?.planId ?? null;
    }
    if (!planId) return { moved: 0, alreadyScheduled: 0, planId: null };

    // 2. Fetch existing tasks in target plan + live task metadata
    const [targetTasksRes, liveTasksRes] = await Promise.all([
      ctx.supabase
        .from("daily_plan_tasks")
        .select("task_id")
        .eq("plan_id", planId)
        .eq("user_id", ctx.userId),
      ctx.supabase
        .from("tasks")
        .select("id, kind, status, completed_at, required_focus_minutes, due_date")
        .eq("user_id", ctx.userId)
        .in("id", uniqueIds),
    ]);

    const alreadyIds = ((targetTasksRes.data ?? []) as Array<{ task_id: string }>).map(
      (r) => r.task_id,
    );
    const liveRows = (liveTasksRes.data ?? []) as Array<{
      id: string;
      kind: TaskKind;
      status: TaskStatus;
      completed_at: string | null;
      required_focus_minutes: number;
      due_date: string | null;
    }>;

    const toAdd = selectSpecificRolloverTasks({
      candidates: liveRows.map((t) => ({
        taskId: t.id,
        kind: t.kind,
        status: t.status,
        completedAt: t.completed_at,
        requiredFocusMinutes: t.required_focus_minutes,
        dueDate: t.due_date,
      })),
      selectedTaskIds: uniqueIds,
      alreadyInTargetPlanIds: alreadyIds,
    });

    let moved = 0;
    for (const item of toAdd) {
      const addRes = await ctx.supabase.rpc("rpc_add_plan_task", {
        p_plan_id: planId,
        p_task_id: item.taskId,
        p_kind: item.kind,
        p_planned_start: null,
        p_planned_minutes: null,
      });
      if (!addRes.error) moved += 1;
    }

    // 3. Update due_date on all selected open tasks so Upcoming Planner & Android reflect tomorrow
    const openSelectedIds = liveRows
      .filter((t) => !t.completed_at && (t.status === "todo" || t.status === "in_progress"))
      .map((t) => t.id);
    if (openSelectedIds.length > 0) {
      await ctx.supabase
        .from("tasks")
        .update({ due_date: `${input.toDate}T12:00:00.000Z` })
        .eq("user_id", ctx.userId)
        .in("id", openSelectedIds);
    }

    const alreadyScheduled = openSelectedIds.filter((id) => alreadyIds.includes(id)).length;
    return { moved, alreadyScheduled, planId };
  }

  // Local Postgres fallback
  return withUser(async (db) => {
    let planId: string | null = null;
    const existing = await db.query<{ id: string }>(
      `select id from public.daily_plans where user_id = $1 and plan_date = $2::date limit 1`,
      [LOCAL_USER_ID, input.toDate],
    );
    if (existing.rows[0]?.id) {
      planId = existing.rows[0].id;
    } else {
      const created = await db.query<{ result: { planId?: string } }>(
        `select public.rpc_create_daily_plan($1::date) as result`,
        [input.toDate],
      );
      planId = created.rows[0]?.result?.planId ?? null;
    }
    if (!planId) return { moved: 0, alreadyScheduled: 0, planId: null };

    const targetRes = await db.query<{ task_id: string }>(
      `select task_id from public.daily_plan_tasks where plan_id = $1 and user_id = $2`,
      [planId, LOCAL_USER_ID],
    );
    const alreadyIds = targetRes.rows.map((r) => r.task_id);

    const liveRes = await db.query<{
      id: string;
      kind: TaskKind;
      status: TaskStatus;
      completed_at: string | null;
      required_focus_minutes: number;
      due_date: string | null;
    }>(
      `select id, kind, status, completed_at, required_focus_minutes,
              to_char(due_date, 'YYYY-MM-DD') as due_date
       from public.tasks
       where user_id = $1 and id = any($2::uuid[])`,
      [LOCAL_USER_ID, uniqueIds],
    );

    const toAdd = selectSpecificRolloverTasks({
      candidates: liveRes.rows.map((t) => ({
        taskId: t.id,
        kind: t.kind,
        status: t.status,
        completedAt: t.completed_at,
        requiredFocusMinutes: t.required_focus_minutes,
        dueDate: t.due_date,
      })),
      selectedTaskIds: uniqueIds,
      alreadyInTargetPlanIds: alreadyIds,
    });

    let moved = 0;
    for (const item of toAdd) {
      try {
        await db.query(
          `select public.rpc_add_plan_task($1::uuid, $2::uuid, $3::public.task_kind, null, null)`,
          [planId, item.taskId, item.kind],
        );
        moved += 1;
      } catch {
        // Skip duplicate safely
      }
    }

    const openSelectedIds = liveRes.rows
      .filter((t) => !t.completed_at && (t.status === "todo" || t.status === "in_progress"))
      .map((t) => t.id);
    if (openSelectedIds.length > 0) {
      await db.query(
        `update public.tasks set due_date = $1::timestamptz where user_id = $2 and id = any($3::uuid[])`,
        [`${input.toDate}T12:00:00.000Z`, LOCAL_USER_ID, openSelectedIds],
      );
    }

    const alreadyScheduled = openSelectedIds.filter((id) => alreadyIds.includes(id)).length;
    return { moved, alreadyScheduled, planId };
  });
}
