import "server-only";

import { LOCAL_USER_ID, withUser } from "@/lib/db";
import {
  getSupabaseContext,
  getSupabaseUserTimezone,
  localDateInTimezone,
  unwrapSupabase,
} from "@/lib/supabase/data-client";
import {
  computeActiveFocusSeconds,
  isValidCompletedFocusRecord,
  sanitizeFocusSessionType,
  type FocusTrackingRecord,
  type TrackingFocusStatus,
} from "@/lib/domain/focus-tracking";
import type { DayPoint, HourlyPoint, Statistics } from "./types";
import { getV2Settings } from "./v2-settings";

interface DayRow {
  day: string;
  focus_seconds: number;
  tasks: number;
  entertainment_seconds: number;
}

interface FocusStatsRow {
  started_at: string;
  status: TrackingFocusStatus;
  session_type: string | null;
  ended_at: string | null;
  paused_at: string | null;
  paused_seconds: number | null;
  active_seconds: number | null;
  actual_minutes: number | null;
  credited_minutes: number;
  is_valid: boolean;
  task_id: string | null;
}

function mapStatsFocusRow(row: FocusStatsRow): FocusTrackingRecord {
  return {
    sessionType: sanitizeFocusSessionType(row.session_type),
    status: row.status,
    startedAt: row.started_at,
    endedAt: row.ended_at,
    pausedAt: row.paused_at,
    pausedSeconds: Math.max(0, row.paused_seconds ?? 0),
    activeSeconds: Math.max(0, row.active_seconds ?? 0),
    actualMinutes: Math.max(0, row.actual_minutes ?? 0),
    isValid: Boolean(row.is_valid),
  };
}

function localHourInTimezone(timezone: string, date: Date): number {
  if (Number.isNaN(date.getTime())) return 0;
  const formatted = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    hour12: false,
    timeZone: timezone,
  }).format(date);
  const parsed = Number.parseInt(formatted, 10);
  return Number.isFinite(parsed) ? parsed % 24 : 0;
}

function computeStreaks(
  days: DayPoint[],
  frozenDates: ReadonlyArray<string> = [],
): { currentStreak: number; bestStreak: number } {
  const frozenSet = new Set(frozenDates);
  let best = 0;
  let running = 0;
  for (const day of days) {
    if (day.focusMinutes > 0 || day.tasksCompleted > 0 || frozenSet.has(day.date)) {
      running += 1;
      if (running > best) best = running;
    } else {
      running = 0;
    }
  }
  let current = 0;
  for (let i = days.length - 1; i >= 0; i -= 1) {
    const day = days[i]!;
    if (day.focusMinutes > 0 || day.tasksCompleted > 0 || frozenSet.has(day.date)) {
      current += 1;
    } else if (i === days.length - 1) {
      // Today may still be in progress; check consecutive streak ending yesterday.
      continue;
    } else {
      break;
    }
  }
  return { currentStreak: current, bestStreak: best };
}

function buildDayKeys(timezone: string, period: number): string[] {
  const todayStr = localDateInTimezone(timezone);
  const anchor = new Date(`${todayStr}T12:00:00Z`).getTime();
  const keys: string[] = [];
  for (let i = period - 1; i >= 0; i -= 1) {
    keys.push(new Date(anchor - i * 86_400_000).toISOString().slice(0, 10));
  }
  return keys;
}

export async function getStatistics(
  periodDays: number,
  locale: "en" | "vi" = "en",
  request?: Request,
): Promise<Statistics> {
  const period = [7, 30, 90].includes(periodDays) ? periodDays : 7;
  const dateLocale = locale === "vi" ? "vi-VN" : "en-GB";

  const ctx = await getSupabaseContext(request);
  if (ctx) {
    const timezone = await getSupabaseUserTimezone(ctx.supabase, ctx.userId);
    const dayKeys = buildDayKeys(timezone, period);
    const startDayKey = dayKeys[0]!;
    // Fetch slightly wider window (-1 day) in UTC so timezone offsets are covered cleanly.
    const cutoffIso = new Date(
      new Date(`${startDayKey}T00:00:00Z`).getTime() - 86_400_000,
    ).toISOString();

    const [focusRes, taskRes, usageRes, rulesRes, v2] = await Promise.all([
      ctx.supabase
        .from("focus_sessions")
        .select(
          "started_at, status, session_type, ended_at, paused_at, paused_seconds, active_seconds, actual_minutes, credited_minutes, is_valid, task_id",
        )
        .eq("user_id", ctx.userId)
        .in("status", ["completed", "running", "paused"])
        .gte("started_at", cutoffIso),
      ctx.supabase
        .from("tasks")
        .select("id, status, completed_at, category")
        .eq("user_id", ctx.userId)
        .in("status", ["todo", "in_progress", "completed"]),
      ctx.supabase
        .from("usage_events")
        .select("started_at, duration_seconds, was_blocked, grant_id, identifier")
        .eq("user_id", ctx.userId)
        .gte("started_at", cutoffIso),
      ctx.supabase
        .from("block_rules")
        .select("identifier")
        .eq("user_id", ctx.userId)
        .eq("rule_type", "block"),
      getV2Settings(request),
    ]);

    if (focusRes.error) console.error("[stats] focus_sessions query failed:", focusRes.error.message);
    if (taskRes.error) console.error("[stats] tasks query failed:", taskRes.error.message);
    if (usageRes.error) console.error("[stats] usage_events query failed:", usageRes.error.message);

    const focusRows = (focusRes.data ?? []) as FocusStatsRow[];
    const taskRows = (taskRes.data ?? []) as Array<{
      id: string;
      status: string;
      completed_at: string | null;
      category: string | null;
    }>;
    const usageRows = (usageRes.data ?? []) as Array<{
      started_at: string;
      duration_seconds: number;
      was_blocked: boolean;
      grant_id: string | null;
      identifier: string;
    }>;
    const blockedIdentifiers = new Set(
      ((rulesRes.data ?? []) as Array<{ identifier: string }>).map((r) =>
        r.identifier.trim().toLowerCase(),
      ),
    );

    const taskCategoryById = new Map<string, string>();
    for (const t of taskRows) {
      if (t.id && t.category) taskCategoryById.set(t.id, t.category);
    }

    const dayMap = new Map<string, { focus: number; tasks: number; usageSeconds: number }>();
    for (const key of dayKeys) {
      dayMap.set(key, { focus: 0, tasks: 0, usageSeconds: 0 });
    }

    let focusMinutes = 0;
    let sessionCount = 0;
    let validCount = 0;
    const categoryTotals = new Map<string, number>();
    const hourlyBuckets: HourlyPoint[] = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      focusMinutes: 0,
      blockedAttempts: 0,
    }));
    const statsNowMs = Date.now();
    for (const row of focusRows) {
      const started = new Date(row.started_at);
      if (Number.isNaN(started.getTime())) continue;
      const day = localDateInTimezone(timezone, started);
      if (day < startDayKey) continue;
      const record = mapStatsFocusRow(row);
      const isActive = row.status === "running" || row.status === "paused";
      if (!isActive) sessionCount += 1;

      let rowSeconds = 0;
      if (isActive) {
        rowSeconds = computeActiveFocusSeconds(record, statsNowMs);
      } else if (isValidCompletedFocusRecord(record)) {
        validCount += 1;
        rowSeconds = computeActiveFocusSeconds(record, statsNowMs);
      }
      if (rowSeconds <= 0) continue;

      const rowMinutes = rowSeconds / 60;
      focusMinutes += rowMinutes;
      const bucket = dayMap.get(day);
      if (bucket) bucket.focus += rowMinutes;
      const h = localHourInTimezone(timezone, started);
      hourlyBuckets[h]!.focusMinutes += rowMinutes;
      const category = (row.task_id ? taskCategoryById.get(row.task_id) : undefined) ?? "free_focus";
      categoryTotals.set(category, (categoryTotals.get(category) ?? 0) + rowMinutes);
    }

    let completedTasks = 0;
    let openTasks = 0;
    for (const row of taskRows) {
      if (row.status === "todo" || row.status === "in_progress") {
        openTasks += 1;
      } else if (row.status === "completed" && row.completed_at) {
        const completed = new Date(row.completed_at);
        if (Number.isNaN(completed.getTime())) continue;
        const day = localDateInTimezone(timezone, completed);
        if (day >= startDayKey) {
          completedTasks += 1;
          const bucket = dayMap.get(day);
          if (bucket) bucket.tasks += 1;
        }
      }
    }

    let entertainmentSeconds = 0;
    let blockedAttempts = 0;
    for (const row of usageRows) {
      const started = new Date(row.started_at);
      if (Number.isNaN(started.getTime())) continue;
      const day = localDateInTimezone(timezone, started);
      if (day < startDayKey) continue;
      if (row.was_blocked) {
        blockedAttempts += 1;
        const h = localHourInTimezone(timezone, started);
        hourlyBuckets[h]!.blockedAttempts += 1;
        continue;
      }
      const isEntertainment =
        row.grant_id !== null || blockedIdentifiers.has(row.identifier.trim().toLowerCase());
      if (!isEntertainment) continue;
      entertainmentSeconds += row.duration_seconds;
      const bucket = dayMap.get(day);
      if (bucket) bucket.usageSeconds += row.duration_seconds;
    }

    const days: DayPoint[] = dayKeys.map((key) => {
      const bucket = dayMap.get(key) ?? { focus: 0, tasks: 0, usageSeconds: 0 };
      return {
        date: key,
        label: new Intl.DateTimeFormat(dateLocale, {
          day: "numeric",
          month: "short",
          timeZone: "UTC",
        }).format(new Date(`${key}T12:00:00Z`)),
        focusMinutes: Math.round(bucket.focus),
        tasksCompleted: bucket.tasks,
        entertainmentMinutes: Math.round(bucket.usageSeconds / 60),
      };
    });

    const totalDecided = completedTasks + openTasks;
    const bestDay = days.reduce<DayPoint | null>((best, day) => {
      if (!best || day.focusMinutes > best.focusMinutes) return day;
      return best;
    }, null);
    const { currentStreak, bestStreak } = computeStreaks(days, v2.frozenDates);
    const categoryBreakdown = Array.from(categoryTotals.entries())
      .map(([category, minutes]) => ({ category, minutes: Math.round(minutes) }))
      .sort((a, b) => b.minutes - a.minutes);
    const hourlyBreakdown = hourlyBuckets.map((bucket) => ({
      ...bucket,
      focusMinutes: Math.round(bucket.focusMinutes),
    }));
    const peakHourBucket = hourlyBreakdown.reduce<HourlyPoint | null>(
      (best, cur) => (!best || cur.focusMinutes > best.focusMinutes ? cur : best),
      null,
    );

    return {
      days,
      periodDays: period,
      focusMinutes: Math.round(focusMinutes),
      sessionCount,
      tasksCompleted: completedTasks,
      openTasks,
      completionRate: totalDecided > 0 ? Math.round((completedTasks / totalDecided) * 100) : 0,
      entertainmentMinutes: Math.round(entertainmentSeconds / 60),
      blockedAttempts,
      currentStreak,
      bestStreak,
      categoryBreakdown,
      hourlyBreakdown,
      peakFocusHour:
        peakHourBucket && peakHourBucket.focusMinutes > 0 ? peakHourBucket.hour : null,
      frozenDates: v2.frozenDates,
      streakFreezeCount: v2.streakFreezeCount,
      validRate: sessionCount > 0 ? Math.round((validCount / sessionCount) * 100) : 0,
      bestDay: bestDay && bestDay.focusMinutes > 0 ? bestDay : null,
    };
  }

  return withUser(async (db) => {
    const timezoneResult = await db.query<{ timezone: string }>(
      "select timezone from public.profiles where id = $1",
      [LOCAL_USER_ID],
    );
    const timezone = timezoneResult.rows[0]?.timezone ?? "UTC";

    const daysResult = await db.query<DayRow>(
      `with days as (
         select generate_series(
           (now() at time zone $2)::date - ($3::int - 1),
           (now() at time zone $2)::date,
           interval '1 day'
         )::date as day
       ),
       focus as (
         select (fs.started_at at time zone $2)::date as day,
                coalesce(sum(
                  case
                    when fs.status = 'completed' and fs.session_type <> 'standard_focus'
                      then greatest(coalesce(nullif(fs.active_seconds, 0), fs.actual_minutes * 60, 0), 0)
                    when fs.status = 'completed' and fs.is_valid
                      then greatest(coalesce(nullif(fs.active_seconds, 0), fs.actual_minutes * 60, 0), 0)
                    when fs.status in ('running', 'paused')
                      then least(36000, greatest(0,
                        floor(extract(epoch from (
                          case when fs.status = 'running' then now() else coalesce(fs.paused_at, now()) end
                        ) - fs.started_at))::int - greatest(coalesce(fs.paused_seconds, 0), 0)
                      ))
                    else 0
                  end
                ), 0)::int as seconds
         from public.focus_sessions fs
         where fs.user_id = $1 and fs.status in ('completed', 'running', 'paused')
         group by 1
       ),
       completed as (
         select (completed_at at time zone $2)::date as day, count(*)::int as tasks
         from public.tasks
         where user_id = $1 and status = 'completed' and completed_at is not null
         group by 1
       ),
       usage as (
         select (u.started_at at time zone $2)::date as day,
                coalesce(sum(u.duration_seconds), 0)::int as seconds
         from public.usage_events u
         where u.user_id = $1
           and not u.was_blocked
           and (
             u.grant_id is not null
             or exists (
               select 1 from public.block_rules r
               where r.user_id = u.user_id
                 and r.rule_type = 'block'
                 and lower(trim(r.identifier)) = lower(trim(u.identifier))
             )
           )
         group by 1
       )
       select to_char(d.day, 'YYYY-MM-DD') as day,
              coalesce(f.seconds, 0)::int as focus_seconds,
              coalesce(c.tasks, 0)::int as tasks,
              coalesce(u.seconds, 0)::int as entertainment_seconds
       from days d
       left join focus f on f.day = d.day
       left join completed c on c.day = d.day
       left join usage u on u.day = d.day
       order by d.day`,
      [LOCAL_USER_ID, timezone, period],
    );

    const summaryResult = await db.query<{
      focus_seconds: number;
      session_count: number;
      valid_count: number;
      completed_tasks: number;
      open_tasks: number;
      entertainment_seconds: number;
    }>(
      `select
         coalesce((
           select sum(
             case
               when fs.status = 'completed' and fs.session_type <> 'standard_focus'
                 then greatest(coalesce(nullif(fs.active_seconds, 0), fs.actual_minutes * 60, 0), 0)
               when fs.status = 'completed' and fs.is_valid
                 then greatest(coalesce(nullif(fs.active_seconds, 0), fs.actual_minutes * 60, 0), 0)
               when fs.status in ('running', 'paused')
                 then least(36000, greatest(0,
                   floor(extract(epoch from (
                     case when fs.status = 'running' then now() else coalesce(fs.paused_at, now()) end
                   ) - fs.started_at))::int - greatest(coalesce(fs.paused_seconds, 0), 0)
                 ))
               else 0
             end
           ) from public.focus_sessions fs
           where fs.user_id = $1 and fs.status in ('completed', 'running', 'paused')
             and (fs.started_at at time zone $2)::date >= (now() at time zone $2)::date - ($3::int - 1)
         ), 0)::int as focus_seconds,
         coalesce((
           select count(*) from public.focus_sessions
           where user_id = $1 and status = 'completed'
             and (started_at at time zone $2)::date >= (now() at time zone $2)::date - ($3::int - 1)
         ), 0)::int as session_count,
         coalesce((
           select count(*) from public.focus_sessions
           where user_id = $1 and status = 'completed'
             and (is_valid or (session_type <> 'standard_focus' and coalesce(active_seconds, 0) > 0))
             and (started_at at time zone $2)::date >= (now() at time zone $2)::date - ($3::int - 1)
         ), 0)::int as valid_count,
         coalesce((
           select count(*) from public.tasks
           where user_id = $1 and status = 'completed'
             and (completed_at at time zone $2)::date >= (now() at time zone $2)::date - ($3::int - 1)
         ), 0)::int as completed_tasks,
         (select count(*) from public.tasks where user_id = $1 and status in ('todo','in_progress'))::int as open_tasks,
         coalesce((
           select sum(u.duration_seconds) from public.usage_events u
           where u.user_id = $1
             and not u.was_blocked
             and (
               u.grant_id is not null
               or exists (
                 select 1 from public.block_rules r
                 where r.user_id = u.user_id
                   and r.rule_type = 'block'
                   and lower(trim(r.identifier)) = lower(trim(u.identifier))
               )
             )
             and (u.started_at at time zone $2)::date >= (now() at time zone $2)::date - ($3::int - 1)
         ), 0)::int as entertainment_seconds`,
      [LOCAL_USER_ID, timezone, period],
    );

    const summary = summaryResult.rows[0];

    const days: DayPoint[] = daysResult.rows.map((row) => ({
      date: row.day,
      label: new Intl.DateTimeFormat("en-GB", {
        day: "numeric",
        month: "short",
        timeZone: "UTC",
      }).format(new Date(`${row.day}T12:00:00Z`)),
      focusMinutes: Math.round(row.focus_seconds / 60),
      tasksCompleted: row.tasks,
      entertainmentMinutes: Math.round(row.entertainment_seconds / 60),
    }));

    const totalDecided = (summary?.completed_tasks ?? 0) + (summary?.open_tasks ?? 0);
    const bestDay = days.reduce<DayPoint | null>((best, day) => {
      if (!best || day.focusMinutes > best.focusMinutes) return day;
      return best;
    }, null);

    return {
      days,
      periodDays: period,
      focusMinutes: Math.round((summary?.focus_seconds ?? 0) / 60),
      sessionCount: summary?.session_count ?? 0,
      tasksCompleted: summary?.completed_tasks ?? 0,
      openTasks: summary?.open_tasks ?? 0,
      completionRate:
        totalDecided > 0 ? Math.round(((summary?.completed_tasks ?? 0) / totalDecided) * 100) : 0,
      entertainmentMinutes: Math.round((summary?.entertainment_seconds ?? 0) / 60),
      validRate:
        (summary?.session_count ?? 0) > 0
          ? Math.round(((summary?.valid_count ?? 0) / (summary?.session_count ?? 1)) * 100)
          : 0,
      bestDay: bestDay && bestDay.focusMinutes > 0 ? bestDay : null,
    };
  });
}
