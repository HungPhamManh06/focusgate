-- =============================================================================
-- FocusGate – 0036 unified daily focus tracking
--
-- Extends the existing canonical public.focus_sessions table instead of adding
-- feature-specific daily counters:
--   1. Stores `session_type` (standard / quick 2m / future micro 1m / momentum 5m).
--   2. Stores server-validated `active_seconds` (paused time excluded).
--   3. Backfills historical completed sessions from actual_minutes without
--      changing historical credited_minutes, is_valid or XP/rank rows.
--   4. Extends start/complete RPCs while keeping existing standard Focus Mode
--      validation, credits, plan progress and rank triggers unchanged.
--   5. Short-focus sessions are tracked for daily focus totals but do not earn
--      legacy Focus credit/XP/coins (credited_minutes stays 0).
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. New tracking columns
-- ---------------------------------------------------------------------------
alter table public.focus_sessions
    add column if not exists session_type text not null default 'standard_focus';
alter table public.focus_sessions
    add column if not exists active_seconds integer not null default 0;

do $$
begin
    if not exists (
        select 1 from pg_constraint
        where conname = 'focus_sessions_session_type_check'
          and conrelid = 'public.focus_sessions'::regclass
    ) then
        alter table public.focus_sessions
            add constraint focus_sessions_session_type_check
            check (session_type in (
                'standard_focus',
                'quick_focus_2m',
                'micro_focus_1m',
                'momentum_focus_5m'
            ));
    end if;

    if not exists (
        select 1 from pg_constraint
        where conname = 'focus_sessions_active_seconds_check'
          and conrelid = 'public.focus_sessions'::regclass
    ) then
        alter table public.focus_sessions
            add constraint focus_sessions_active_seconds_check
            check (active_seconds between 0 and 36000);
    end if;
end $$;

-- Backfill historical completed rows from the existing actual_minutes value.
-- This preserves historical focus-time data without touching credited_minutes.
alter table public.focus_sessions disable trigger user;
update public.focus_sessions
set active_seconds = least(greatest(actual_minutes, 0) * 60, 36000)
where status = 'completed'
  and active_seconds = 0
  and actual_minutes > 0;
alter table public.focus_sessions enable trigger user;

-- ---------------------------------------------------------------------------
-- 2. Server-authoritative validation trigger (extends migration 0009)
-- ---------------------------------------------------------------------------
create or replace function public.fn_validate_focus_session()
returns trigger
language plpgsql
as $$
declare
    v_user_min_valid integer := 1;
    v_min_valid integer := 1;
    v_elapsed_minutes integer;
    v_paused_seconds integer := 0;
    v_active_seconds integer := 0;
begin
    if tg_op = 'INSERT' then
        select s.min_valid_focus_minutes into v_user_min_valid
        from public.user_settings s
        where s.user_id = new.user_id;

        new.session_type := coalesce(nullif(trim(new.session_type), ''), 'standard_focus');

        if new.min_valid_minutes is null or new.min_valid_minutes < 1 then
            if new.session_type = 'standard_focus' then
                new.min_valid_minutes := least(120, greatest(coalesce(v_user_min_valid, 1), 1));
            else
                -- Short-focus sessions use a 1-minute snapshot so 1m/2m/5m
                -- sessions remain trackable regardless of the standard threshold.
                new.min_valid_minutes := 1;
            end if;
        else
            new.min_valid_minutes := least(120, greatest(new.min_valid_minutes, 1));
        end if;
    else
        new.min_valid_minutes := coalesce(old.min_valid_minutes, new.min_valid_minutes, 1);
        new.session_type := coalesce(old.session_type, new.session_type, 'standard_focus');
    end if;

    v_min_valid := greatest(coalesce(new.min_valid_minutes, 1), 1);
    v_paused_seconds := greatest(0, coalesce(new.paused_seconds, 0));
    new.paused_seconds := v_paused_seconds;
    new.is_valid := false;
    new.credited_minutes := 0;

    if new.planned_minutes is null or new.planned_minutes not between 1 and 600 then
        raise exception 'invalid_input: planned minutes must be between 1 and 600'
            using errcode = '22023';
    end if;

    if new.ended_at is not null and new.ended_at < new.started_at then
        raise exception 'focus session ends before it starts' using errcode = '22007';
    end if;

    if new.status = 'completed' and new.ended_at is not null then
        v_active_seconds := least(
            greatest(
                floor(
                    extract(epoch from (new.ended_at - new.started_at)) - v_paused_seconds
                )::integer,
                0
            ),
            36000
        );
        new.active_seconds := v_active_seconds;
        v_elapsed_minutes := floor(v_active_seconds / 60)::integer;

        if new.actual_minutes is null or new.actual_minutes < 0 then
            new.actual_minutes := 0;
        end if;
        if new.actual_minutes > v_elapsed_minutes + 1 then
            new.actual_minutes := least(v_elapsed_minutes, 600);
        end if;
        new.actual_minutes := least(greatest(new.actual_minutes, 0), 600);

        if new.session_type = 'standard_focus' then
            new.is_valid := new.actual_minutes >= v_min_valid
                and (new.planned_minutes * 2) >= v_min_valid
                and new.actual_minutes > 0;

            if new.is_valid then
                new.credited_minutes := least(new.actual_minutes, new.planned_minutes * 2);
            else
                new.credited_minutes := 0;
            end if;
        else
            -- Short sessions count in unified daily focus time (active_seconds),
            -- but stay out of legacy credit/XP/rank triggers.
            new.is_valid := false;
            new.credited_minutes := 0;
        end if;
    elsif new.status = 'cancelled' then
        new.actual_minutes := 0;
        new.active_seconds := 0;
        new.is_valid := false;
        new.credited_minutes := 0;
    else
        new.active_seconds := 0;
    end if;

    return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. Extend start RPC with session type (backward-compatible default)
-- ---------------------------------------------------------------------------
drop function if exists public.rpc_start_focus_session(
    uuid, text, integer, public.focus_mode, uuid, uuid
);

create or replace function public.rpc_start_focus_session(
    p_device_id uuid,
    p_client_id text,
    p_planned_minutes integer,
    p_mode public.focus_mode default 'custom',
    p_task_id uuid default null,
    p_daily_plan_id uuid default null,
    p_session_type text default 'standard_focus'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_min_valid integer := 1;
    v_min_planned integer := 1;
    v_session_type text := coalesce(nullif(trim(p_session_type), ''), 'standard_focus');
    v_task public.tasks%rowtype;
    v_plan public.daily_plans%rowtype;
    v_session public.focus_sessions%rowtype;
begin
    if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;
    if p_client_id is null or char_length(p_client_id) not between 8 and 100 then
        raise exception 'invalid_input: client id must be 8–100 characters' using errcode = '22023';
    end if;
    if p_planned_minutes is null or p_planned_minutes not between 1 and 600 then
        raise exception 'invalid_input: planned minutes must be between 1 and 600'
            using errcode = '22023';
    end if;
    if v_session_type not in (
        'standard_focus', 'quick_focus_2m', 'micro_focus_1m', 'momentum_focus_5m'
    ) then
        raise exception 'invalid_input: unknown focus session type %', v_session_type
            using errcode = '22023';
    end if;

    if not exists (
        select 1 from public.devices d
        where d.id = p_device_id and d.user_id = v_uid and d.status = 'active'
    ) then
        raise exception 'forbidden: unknown or revoked device' using errcode = '42501';
    end if;

    -- Serialize starts per user so retries and double taps are deterministic.
    perform pg_advisory_xact_lock(hashtextextended('focus-start:' || v_uid::text, 0));

    -- Replay of the same client-generated id is idempotent.
    select * into v_session from public.focus_sessions
    where device_id = p_device_id and client_id = p_client_id and user_id = v_uid;
    if found then
        return jsonb_build_object(
            'sessionId', v_session.id,
            'status', v_session.status,
            'startedAt', v_session.started_at,
            'plannedMinutes', v_session.planned_minutes,
            'minValidMinutes', v_session.min_valid_minutes,
            'sessionType', v_session.session_type,
            'idempotent', true);
    end if;

    select coalesce(s.min_valid_focus_minutes, 1) into v_min_valid
    from public.user_settings s
    where s.user_id = v_uid;

    if v_session_type = 'standard_focus' then
        v_min_valid := greatest(coalesce(v_min_valid, 1), 1);
        v_min_planned := (v_min_valid + 1) / 2;

        if p_planned_minutes * 2 < v_min_valid then
            raise exception 'invalid_input: planned duration (% min, max credit % min) cannot satisfy minimum valid focus duration (% min; plan at least % min)',
                p_planned_minutes,
                p_planned_minutes * 2,
                v_min_valid,
                v_min_planned
                using errcode = '22023';
        end if;
    else
        v_min_valid := 1;
    end if;

    if exists (
        select 1 from public.focus_sessions
        where user_id = v_uid and status in ('running', 'paused')
    ) then
        raise exception 'focus_session_active: finish or cancel the open session first'
            using errcode = '55000';
    end if;

    if p_task_id is not null then
        select * into v_task from public.tasks
        where id = p_task_id and user_id = v_uid;
        if not found then
            raise exception 'forbidden: task does not belong to the user' using errcode = '42501';
        end if;
        if v_task.status in ('completed', 'cancelled') then
            raise exception 'invalid_input: a % task cannot be focused on', v_task.status
                using errcode = '22023';
        end if;
    end if;

    if p_daily_plan_id is not null then
        select * into v_plan from public.daily_plans
        where id = p_daily_plan_id and user_id = v_uid;
        if not found then raise exception 'plan_not_found' using errcode = 'P0002'; end if;
        if v_plan.status in ('completed', 'skipped') then
            raise exception 'plan_not_active: the plan is closed' using errcode = '55000';
        end if;
        if p_task_id is null then
            raise exception 'invalid_input: a plan-linked session needs a task'
                using errcode = '22023';
        end if;
        if not exists (
            select 1 from public.daily_plan_tasks pt
            where pt.plan_id = p_daily_plan_id
              and pt.task_id = p_task_id
              and pt.user_id = v_uid
        ) then
            raise exception 'invalid_input: task is not part of this plan'
                using errcode = '22023';
        end if;
    end if;

    insert into public.focus_sessions
        (user_id, task_id, daily_plan_id, device_id, client_id, mode,
         planned_minutes, min_valid_minutes, actual_minutes, credited_minutes,
         active_seconds, session_type, status, started_at)
    values
        (v_uid, p_task_id, p_daily_plan_id, p_device_id, p_client_id, p_mode,
         p_planned_minutes, v_min_valid, 0, 0, 0, v_session_type, 'running', now())
    returning * into v_session;

    return jsonb_build_object(
        'sessionId', v_session.id,
        'status', 'running',
        'startedAt', v_session.started_at,
        'plannedMinutes', v_session.planned_minutes,
        'minValidMinutes', v_session.min_valid_minutes,
        'sessionType', v_session.session_type,
        'idempotent', false);
end;
$$;

-- ---------------------------------------------------------------------------
-- 4. Complete RPC: authoritative active seconds + session type in payload
-- ---------------------------------------------------------------------------
create or replace function public.rpc_complete_focus_session(p_session_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_session public.focus_sessions%rowtype;
    v_extra_pause integer := 0;
    v_total_paused integer := 0;
    v_active_seconds integer := 0;
    v_elapsed integer := 0;
begin
    if v_uid is null then raise exception 'not_authenticated' using errcode = '42501'; end if;

    select * into v_session from public.focus_sessions
    where id = p_session_id and user_id = v_uid
    for update;
    if not found then raise exception 'forbidden: unknown session' using errcode = '42501'; end if;

    if v_session.status = 'completed' then
        return jsonb_build_object(
            'sessionId', v_session.id,
            'actualMinutes', v_session.actual_minutes,
            'activeSeconds', v_session.active_seconds,
            'creditedMinutes', v_session.credited_minutes,
            'plannedMinutes', v_session.planned_minutes,
            'minValidMinutes', v_session.min_valid_minutes,
            'isValid', v_session.is_valid,
            'sessionType', v_session.session_type,
            'endedAt', v_session.ended_at,
            'idempotent', true);
    end if;
    if v_session.status = 'cancelled' then
        raise exception 'focus_session_closed: the session was cancelled' using errcode = '55000';
    end if;
    if not exists (
        select 1 from public.devices d
        where d.id = v_session.device_id and d.user_id = v_uid and d.status = 'active'
    ) then
        raise exception 'forbidden: the session device is revoked' using errcode = '42501';
    end if;

    if v_session.status = 'paused' and v_session.paused_at is not null then
        v_extra_pause := greatest(
            0,
            floor(extract(epoch from (now() - v_session.paused_at)))::integer
        );
    end if;

    v_total_paused := coalesce(v_session.paused_seconds, 0) + v_extra_pause;

    -- The server clock is authoritative; paused time is excluded from active focus.
    v_active_seconds := least(
        greatest(
            floor(
                extract(epoch from (now() - v_session.started_at)) - v_total_paused
            )::integer,
            0
        ),
        36000
    );
    v_elapsed := least(floor(v_active_seconds / 60)::integer, 600);

    update public.focus_sessions
    set status = 'completed',
        ended_at = now(),
        paused_at = null,
        paused_seconds = v_total_paused,
        actual_minutes = v_elapsed,
        active_seconds = v_active_seconds
    where id = v_session.id
    returning * into v_session;

    return jsonb_build_object(
        'sessionId', v_session.id,
        'actualMinutes', v_session.actual_minutes,
        'activeSeconds', v_session.active_seconds,
        'creditedMinutes', v_session.credited_minutes,
        'plannedMinutes', v_session.planned_minutes,
        'minValidMinutes', v_session.min_valid_minutes,
        'isValid', v_session.is_valid,
        'sessionType', v_session.session_type,
        'endedAt', v_session.ended_at,
        'idempotent', false);
end;
$$;

revoke all on function public.rpc_start_focus_session(
    uuid, text, integer, public.focus_mode, uuid, uuid, text
) from public, anon;
revoke all on function public.rpc_complete_focus_session(uuid) from public, anon;

grant execute on function
    public.rpc_start_focus_session(
        uuid, text, integer, public.focus_mode, uuid, uuid, text
    ),
    public.rpc_complete_focus_session(uuid)
to authenticated;

commit;
