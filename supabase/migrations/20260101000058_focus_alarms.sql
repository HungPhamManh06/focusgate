-- Clients participating in timed focus use a separate row for each deadline.
-- Legacy sessions keep their historical overtime semantics until enrolled.
begin;
-- Preserve the 0039 duration check on the original short preset. Only the
-- extension RPC increases both counters, leaving the reward type unchanged.
alter table public.focus_sessions
  add column extension_minutes integer not null default 0
    check (extension_minutes >= 0 and extension_minutes < planned_minutes),
  drop constraint focus_sessions_session_type_planned_check,
  add constraint focus_sessions_session_type_planned_check check (
    session_type = 'standard_focus'
    or (session_type = 'micro_focus_1m' and planned_minutes - extension_minutes = 1)
    or (session_type = 'quick_focus_2m' and planned_minutes - extension_minutes = 2)
    or (session_type = 'momentum_focus_5m' and planned_minutes - extension_minutes in (5,10,15,25))
  ) not valid;

create table public.focus_alarms (
  session_id uuid not null references public.focus_sessions(id) on delete cascade,
  target integer not null check (target between 1 and 600),
  round_no integer not null default 1,
  version integer not null default 1,
  origin text,
  holder text,
  claimed_at timestamptz,
  ringing_at timestamptz,
  failed_client text,
  silenced_at timestamptz,
  choice text check (choice in ('break','new','extend')),
  decided_at timestamptz,
  next_id uuid,
  primary key (session_id,target)
);
alter table public.focus_alarms enable row level security;
revoke all on public.focus_alarms from public, anon, authenticated;

-- Apply the deadline even when a legacy completion/pause RPC arrives before
-- the first alarm poll. Runs before trg_focus_sessions_validate.
create function public.fn_focus_deadline() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  deadline timestamptz := old.started_at + make_interval(secs => old.paused_seconds + old.planned_minutes * 60);
begin
  if old.mode = 'open_ended' or not exists (
    select 1 from public.focus_alarms where session_id = old.id and target = old.planned_minutes
  ) then return new; end if;
  if old.status is distinct from new.status or new.planned_minutes <> old.planned_minutes then
    update public.focus_alarms set version = version + 1
      where session_id = old.id and target = old.planned_minutes;
  end if;
  if new.status = 'completed' then
    new.paused_seconds := greatest(new.paused_seconds,
      floor(extract(epoch from (new.ended_at - old.started_at)))::integer - old.planned_minutes * 60);
    new.actual_minutes := least(new.actual_minutes,old.planned_minutes);
  elsif new.status = 'paused' and new.paused_at >= deadline then
    new.paused_at := deadline;
    new.interruption_count := old.interruption_count;
  elsif new.status = 'running' and old.paused_at >= deadline and new.planned_minutes <= old.planned_minutes then
    raise exception 'Choose a break, extension or new session first.' using errcode = '55000';
  end if;
  return new;
end;
$$;
create trigger trg_focus_deadline before update on public.focus_sessions
  for each row execute function public.fn_focus_deadline();

-- The active devices table supplies the existing FK. Alarm routing uses the
-- initiating installation/tab identifier, never the ordering of that table.
create function public.rpc_start_timed_focus(
  p_client_id text, p_planned_minutes integer, p_mode public.focus_mode, p_task_id uuid,
  p_daily_plan_id uuid, p_session_type text, p_origin text, p_platform public.device_platform
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  device uuid;
  started jsonb;
begin
  if p_origin is not null and length(p_origin) not between 8 and 128 then
    raise exception 'Invalid client' using errcode = '22023';
  end if;
  select id into device from public.devices
    where user_id = auth.uid() and status = 'active'
    order by (platform = p_platform) desc, updated_at desc, id limit 1;
  started := public.rpc_start_focus_session(device,p_client_id,p_planned_minutes,p_mode,
    p_task_id,p_daily_plan_id,p_session_type);
  if p_mode <> 'open_ended' and not (started->>'idempotent')::boolean then
    insert into public.focus_alarms(session_id,target,origin)
      values ((started->>'sessionId')::uuid,p_planned_minutes,p_origin);
  end if;
  return started;
end;
$$;

create function public.rpc_focus_alarm(
  p_session_id uuid, p_client_id text, p_action text, p_target integer, p_minutes integer default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.focus_sessions%rowtype;
  a public.focus_alarms%rowtype;
  deadline timestamptz;
  phase text;
  result jsonb;
  reward jsonb;
  v_next_id uuid;
  v_next_target integer;
  prior public.focus_alarms%rowtype;
  current_timepoint timestamptz;
begin
  if p_client_id is null or length(p_client_id) not between 8 and 128
    or p_target is null or p_target not between 1 and 600
    or p_action is null or p_action not in ('register','status','claim','ringing','fail','silence','extend','break','new') then
    raise exception 'Invalid alarm request' using errcode = '22023';
  end if;
  -- The same lock used by manual pause, completion and cancellation serializes
  -- every action. The strictly increasing target is the expected round key.
  select * into s from public.focus_sessions where id = p_session_id and user_id = auth.uid() for update;
  if not found or not exists (
    select 1 from public.devices where id = s.device_id and user_id = auth.uid() and status = 'active'
  ) then raise exception 'Forbidden' using errcode = '42501'; end if;
  if s.mode = 'open_ended' then raise exception 'No timer' using errcode = '22023'; end if;
  current_timepoint := clock_timestamp();
  deadline := s.started_at + make_interval(secs => s.paused_seconds + s.planned_minutes * 60);
  if s.status in ('running','paused') then
    if not exists (select 1 from public.focus_alarms where session_id=s.id and target=s.planned_minutes) then
      insert into public.focus_alarms(session_id,target) values(s.id,s.planned_minutes);
    end if;
    if s.status = 'running' and current_timepoint >= deadline then
      update public.focus_sessions set status='paused', paused_at=deadline where id=s.id returning * into s;
    end if;
  end if;
  select * into a from public.focus_alarms where session_id=s.id and target=s.planned_minutes;
  if s.status not in ('running','paused') then phase := 'ended';
  elsif s.status = 'running' then phase := 'running';
  elsif s.paused_at < deadline then phase := 'paused';
  elsif a.silenced_at is not null then phase := 'silenced';
  else phase := 'alarm'; end if;

  if p_target = s.planned_minutes and phase <> 'ended' then
    if p_action = 'register' and a.origin is null and a.holder is null and phase in ('running','paused') then
      update public.focus_alarms set origin=p_client_id, version=version+1
        where session_id=s.id and target=p_target;
    elsif p_action = 'fail' and phase in ('running','paused','alarm')
      and (a.holder=p_client_id or (a.holder is null and a.origin=p_client_id)) then
      update public.focus_alarms set holder=null, claimed_at=null, ringing_at=null,
        failed_client=p_client_id, version=version+1 where session_id=s.id and target=p_target;
    elsif phase = 'alarm' then
      if p_action = 'silence' then
        update public.focus_alarms set silenced_at=current_timepoint, version=version+1
          where session_id=s.id and target=p_target;
        phase := 'silenced';
      elsif p_action = 'ringing' and a.holder=p_client_id and a.ringing_at is null then
        update public.focus_alarms set ringing_at=current_timepoint, version=version+1
          where session_id=s.id and target=p_target;
      elsif p_action = 'claim' and a.holder is distinct from p_client_id and a.ringing_at is null
        and a.failed_client is distinct from p_client_id
        and (a.holder is null or current_timepoint >=
          case when a.holder=a.origin then deadline else a.claimed_at end + interval '30 seconds')
        and (a.origin is null or a.origin=p_client_id or a.failed_client is not null
          or current_timepoint >= deadline + interval '30 seconds') then
        update public.focus_alarms set holder=p_client_id, claimed_at=current_timepoint, version=version+1
          where session_id=s.id and target=p_target;
      end if;
    elsif phase = 'silenced' and p_action in ('extend','break','new') then
      if p_action = 'extend' then
        if p_minutes is null or p_minutes not between 1 and 600-p_target then
          raise exception 'Invalid extension' using errcode = '22023';
        end if;
        update public.focus_sessions set planned_minutes=p_target+p_minutes,
          extension_minutes=extension_minutes+p_minutes,
          paused_seconds=paused_seconds+ceil(extract(epoch from (current_timepoint-deadline)))::integer,
          status='running', paused_at=null where id=s.id returning * into s;
        deadline := s.started_at + make_interval(secs => s.paused_seconds+s.planned_minutes*60);
        insert into public.focus_alarms(session_id,target,round_no,origin,version)
          values (s.id,s.planned_minutes,a.round_no+1,p_client_id,a.version+3);
        phase := 'running';
      else
        result := public.rpc_complete_focus_session(s.id);
        if s.session_type='standard_focus' then reward := public.rpc_coin_claim_focus_reward(s.id); end if;
        if p_action='new' then
          v_next_target := case when s.session_type='standard_focus' then s.planned_minutes
            else s.planned_minutes-s.extension_minutes end;
          v_next_id := (public.rpc_start_focus_session(s.device_id,'next-'||s.id::text,
            v_next_target,s.mode,s.task_id,s.daily_plan_id,s.session_type)->>'sessionId')::uuid;
          insert into public.focus_alarms(session_id,target,origin) values(v_next_id,v_next_target,p_client_id);
        end if;
        phase := 'ended';
      end if;
      update public.focus_alarms set choice=p_action, decided_at=current_timepoint,
        next_id=v_next_id, version=version+1 where session_id=s.id and target=p_target;
    end if;
  end if;

  select * into a from public.focus_alarms where session_id=s.id and target=s.planned_minutes;
  select * into prior from public.focus_alarms where session_id=s.id and target=p_target;
  return jsonb_build_object('sessionId',s.id,'plannedMinutes',s.planned_minutes,
    'round',coalesce(a.round_no,1),'version',coalesce(a.version,1),'serverNow',current_timepoint,
    'dueAt',case when phase not in ('ended','paused') then deadline end,
    'phase',phase,'owner',phase='alarm' and coalesce(a.holder=p_client_id,false),
    'ringing',phase='alarm' and a.ringing_at is not null,
    'choice',prior.choice,'decidedAt',prior.decided_at,'nextSessionId',prior.next_id,
    'completion',result,'coinsEarned',reward->'coinsEarned','coinBalance',reward->'balance');
end;
$$;

revoke all on function public.rpc_focus_alarm(uuid,text,text,integer,integer),
  public.rpc_start_timed_focus(text,integer,public.focus_mode,uuid,uuid,text,text,public.device_platform)
  from public,anon;
grant execute on function public.rpc_focus_alarm(uuid,text,text,integer,integer),
  public.rpc_start_timed_focus(text,integer,public.focus_mode,uuid,uuid,text,text,public.device_platform)
  to authenticated;
commit;
