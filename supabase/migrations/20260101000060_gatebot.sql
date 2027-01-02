-- Private to the account RPC. No direct PostgREST reads, even while sync is on.
create table public.gatebot_preferences (
  user_id uuid primary key references public.profiles on delete cascade,
  epoch integer not null default 1,
  prefs jsonb not null default '{"sync":false,"cloud":false,"learning":true,"quietStart":23,"quietEnd":6,"disabled":[],"showTask":false}',
  active_client text, active_at timestamptz
);
create table public.gatebot_conversations (
  user_id uuid references public.profiles on delete cascade,
  id uuid default gen_random_uuid(), title text not null check(length(title) between 1 and 160),
  pinned boolean not null default false, updated_at timestamptz not null default now(),
  primary key(user_id,id)
);
create table public.gatebot_messages (
  user_id uuid, thread_id uuid, id uuid default gen_random_uuid(),
  at_ms bigint not null, role text not null check(role in ('user','assistant')),
  body text not null check(length(body) between 1 and 16000),
  primary key(user_id,id), unique(user_id,thread_id,at_ms),
  foreign key(user_id,thread_id) references public.gatebot_conversations on delete cascade
);
create table public.gatebot_memories (
  user_id uuid references public.profiles on delete cascade,
  id uuid default gen_random_uuid(), thread_id uuid, body text not null check(length(body) between 1 and 600),
  primary key(user_id,id),
  foreign key(user_id,thread_id) references public.gatebot_conversations
);
create table public.gatebot_requests (
  user_id uuid references public.profiles on delete cascade,
  id uuid, created_at timestamptz not null default now(),
  binding text, confirm_key text, primary key(user_id,id)
);
create index gatebot_request_age on public.gatebot_requests(user_id,created_at);
create table public.gatebot_reminders (
  user_id uuid references public.profiles on delete cascade,
  id uuid default gen_random_uuid(), slot text not null, day date not null,
  sent_at timestamptz not null default now(), feedback text,
  primary key(user_id,id), unique(user_id,day,slot)
);
do $$
declare t text;
begin
  foreach t in array array['gatebot_preferences','gatebot_conversations','gatebot_messages',
    'gatebot_memories','gatebot_requests','gatebot_reminders'] loop
    execute format('alter table public.%I enable row level security',t);
    execute format('revoke all on public.%I from public, anon, authenticated',t);
  end loop;
end $$;

-- A single row lock serializes consent changes, sync writes, action claims and reminders.
create function public.gatebot(p jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  u uuid := auth.uid();
  op text := p->>'op';
  target uuid := (p->>'id')::uuid;
  room uuid := (p->>'threadId')::uuid;
  cfg public.gatebot_preferences;
  settings jsonb;
  syncing boolean;
  stamp bigint := floor(extract(epoch from clock_timestamp())*1000);
  result jsonb;
  token uuid;
  key_value text;
  local_time timestamp;
  current_slot text;
  h int; quiet_from int; quiet_to int;
  activity timestamptz;
  client text;
  channel text;
  last_seen public.gatebot_reminders;
begin
  if u is null or op is null or length(p::text)>120000 then raise exception 'invalid GateBot request'; end if;
  insert into public.gatebot_preferences(user_id) values(u) on conflict do nothing;
  select * into cfg from public.gatebot_preferences where user_id=u for update;
  settings := cfg.prefs;
  syncing := (settings->>'sync')::boolean;
  if op in ('prefs','thread','memory','messages','search','append') and
     (p->>'epoch')::integer is distinct from cfg.epoch then raise exception 'stale GateBot state'; end if;
  if op in ('thread','messages','search','append') and not syncing then raise exception 'sync disabled'; end if;

  if op='prefs' then
    settings := settings || (p->'prefs');
    if jsonb_typeof(settings) is distinct from 'object' or
      settings - array['cloud','sync','learning','showTask','quietStart','quietEnd','disabled'] <> '{}'::jsonb or
      exists(select from jsonb_each(settings) k where k.key in ('cloud','sync','learning','showTask') and jsonb_typeof(k.value)<>'boolean')
      or jsonb_typeof(settings->'disabled') <> 'array' or length((settings->'disabled')::text)>256
      or coalesce((settings->>'quietStart')::int,-1) not between 0 and 23
      or coalesce((settings->>'quietEnd')::int,-1) not between 0 and 23
      then raise exception 'invalid settings'; end if;
    if (p->>'deleteMemories')::boolean and not coalesce((p->>'deleteHistory')::boolean,false) then
      delete from public.gatebot_memories where user_id=u;
    end if;
    if (p->>'deleteHistory')::boolean then
      if (p->>'deleteMemories')::boolean then
        delete from public.gatebot_memories where user_id=u and thread_id is not null;
      end if;
      update public.gatebot_memories set thread_id=null where user_id=u and thread_id is not null;
      delete from public.gatebot_conversations where user_id=u;
    end if;
    update public.gatebot_preferences set prefs=settings,epoch=epoch+1 where user_id=u;
  elsif op='memory' then
    if (p->>'remove')::boolean then
      delete from public.gatebot_memories where user_id=u and id=target;
    elsif target is not null then
      update public.gatebot_memories set body=trim(p->>'text') where user_id=u and id=target;
    else
      if room is not null and not syncing then raise exception 'sync disabled'; end if;
      if (select count(*) from public.gatebot_memories where user_id=u)>=200 then raise exception 'memory full'; end if;
      insert into public.gatebot_memories(user_id,thread_id,body) values(u,room,trim(p->>'text'));
    end if;
    update public.gatebot_preferences set epoch=epoch+1 where user_id=u;
  elsif op='thread' then
    if (p->>'remove')::boolean then
      if (p->>'deleteMemories')::boolean then
        delete from public.gatebot_memories where user_id=u and thread_id=target;
      end if;
      update public.gatebot_memories set thread_id=null where user_id=u and thread_id=target;
      delete from public.gatebot_conversations where user_id=u and id=target;
      update public.gatebot_preferences set epoch=epoch+1 where user_id=u;
    else
      update public.gatebot_conversations set title=coalesce(trim(p->>'title'),title),
        pinned=coalesce((p->>'pinned')::boolean,pinned)
        where user_id=u and id=target;
    end if;
  elsif op='messages' then
    return jsonb_build_object('messages',coalesce((select jsonb_agg(jsonb_build_object(
      'id',m.id,'at',m.at_ms,'role',m.role,'text',m.body) order by m.at_ms) from
      (select * from public.gatebot_messages where user_id=u and thread_id=target
        and (p->>'before' is null or at_ms<(p->>'before')::bigint)
        order by at_ms desc limit 50) m),'[]'::jsonb));
  elsif op='append' then
    if room is null then
      insert into public.gatebot_conversations(user_id,title) values(u,left(trim(p->>'message'),100)) returning id into room;
    else
      update public.gatebot_conversations set updated_at=now() where user_id=u and id=room;
      if not found then raise exception 'stale GateBot state'; end if;
    end if;
    stamp := greatest(stamp,(select max(at_ms)+1 from public.gatebot_messages where user_id=u and thread_id=room));
    insert into public.gatebot_messages(user_id,thread_id,at_ms,role,body) values
      (u,room,stamp,'user',p->>'message'),(u,room,stamp+1,'assistant',p->>'reply');
    return jsonb_build_object('conversationId',room);
  elsif op='begin' then
    delete from public.gatebot_requests where user_id=u and created_at < now()-interval '1 day';
    if (select count(*) from public.gatebot_requests where user_id=u and created_at>now()-interval '1 minute')>=40
      then raise exception 'slow down'; end if;
    if p->>'epoch' is not null and (p->>'epoch')::integer<>cfg.epoch then raise exception 'stale GateBot state'; end if;
    if room is not null and (not syncing or not exists(select from public.gatebot_conversations where user_id=u and id=room))
      then raise exception 'stale GateBot state'; end if;
    insert into public.gatebot_requests(user_id,id) values(u,target) on conflict do nothing;
    if not found then raise exception 'duplicate GateBot action'; end if;
    if p->>'confirmationId' is not null then
      update public.gatebot_requests set binding=null where user_id=u and id=(p->>'confirmationId')::uuid
        and binding=p->>'binding' and created_at>now()-interval '5 minutes' returning confirm_key into key_value;
      if key_value is null then raise exception 'stale GateBot confirmation'; end if;
    end if;
    return jsonb_build_object('epoch',cfg.epoch,'prefs',settings,'confirmed',key_value,
      'memories',case when coalesce((p->>'privateMode')::boolean,false) or not (settings->>'learning')::boolean then '[]'::jsonb else
      coalesce((select jsonb_agg(body) from public.gatebot_memories where user_id=u),'[]'::jsonb) end);
  elsif op='ask' then
    token := gen_random_uuid();
    insert into public.gatebot_requests(user_id,id,binding,confirm_key)
      values(u,token,p->>'binding',p->>'confirmKey');
    return jsonb_build_object('confirmationId',token);
  elsif op='stats' then
    select now() at time zone coalesce(timezone,'UTC') into local_time from public.profiles where id=u;
    with sessions as (
      select (f.started_at at time zone pr.timezone) as started, f.actual_minutes as minutes
      from public.focus_sessions f join public.profiles pr on pr.id=f.user_id
      where f.user_id=u and f.is_valid and f.status='completed' and f.started_at>now()-interval '15 days'
    ), recent as (
      select *, case when extract(hour from started)<12 then 0 when extract(hour from started)<18 then 1 else 2 end as period
      from sessions where started::date between local_time::date-6 and local_time::date
    ), tasks as (
      select t.completed_at from public.daily_plan_tasks t join public.daily_plans d on d.id=t.plan_id
      where d.user_id=u and d.plan_date between local_time::date-6 and local_time::date
    )
    select jsonb_build_object(
      'today',coalesce(sum(minutes) filter(where started::date=local_time::date),0),
      'minutes',coalesce(sum(minutes),0),
      'previous',coalesce((select sum(minutes) from sessions where started::date between local_time::date-13 and local_time::date-7),0),
      'sessions',count(*),'tasks',(select count(*) from tasks),'completed',(select count(completed_at) from tasks),
      'best',case when count(*)>=5 and (settings->>'learning')::boolean then
        (select period from recent group by period order by sum(minutes) desc,period limit 1) end
      ) into result from recent;
    return result;
  elsif op='feedback' then
    if p->>'choice' in ('open','later','dismiss') then
      update public.gatebot_reminders set feedback=p->>'choice',sent_at=now()
        where user_id=u and id=target and feedback is null;
    end if;
    return '{}'::jsonb;
  elsif op='pulse' then
    result := jsonb_build_object('prefs',settings,'epoch',cfg.epoch);
    activity := least(now(),to_timestamp((p->>'activeAt')::numeric/1000));
    client := p->>'clientId';
    channel := p->>'platform';
    if client is null or length(client)>128 then return result; end if;
    if activity > coalesce(cfg.active_at,'-infinity') and activity>now()-interval '2 minutes' then
      update public.gatebot_preferences set active_client=client,active_at=activity where user_id=u returning * into cfg;
    end if;
    if activity <= now()-interval '2 minutes' then
      if channel <> 'android' or (settings->'disabled') ? 'notification' or cfg.active_at>now()-interval '2 minutes' then return result; end if;
    elsif cfg.active_client is distinct from client then return result;
    elsif channel='web' and (settings->'disabled') ?& array['mascot','island'] then return result;
    elsif channel='android' and (settings->'disabled') ? 'island' then return result;
    end if;
    select now() at time zone coalesce(timezone,'UTC') into local_time from public.profiles where id=u;
    h := extract(hour from local_time);
    quiet_from := (settings->>'quietStart')::int;
    quiet_to := (settings->>'quietEnd')::int;
    if (quiet_from<quiet_to and h>=quiet_from and h<quiet_to)
       or (quiet_from>quiet_to and (h>=quiet_from or h<quiet_to))
       or exists(select from public.focus_sessions where user_id=u and status::text in ('running','paused')) then return result; end if;
    current_slot := case when h<12 then 'morning' when h<18 then 'afternoon' else 'evening' end;
    if current_slot='afternoon' and not exists(
      select from public.daily_plan_tasks t join public.daily_plans d on d.id=t.plan_id
      where d.user_id=u and d.plan_date=local_time::date and t.completed_at is null
    ) then return result; end if;
    delete from public.gatebot_reminders where user_id=u and day<local_time::date-14;
    select * into last_seen from public.gatebot_reminders where user_id=u order by sent_at desc limit 1;
    if last_seen.feedback='later' and last_seen.day=local_time::date then
      if last_seen.sent_at>now()-interval '15 minutes' then return result; end if;
      if last_seen.slot=current_slot then
        update public.gatebot_reminders set sent_at=now(), feedback=null,id=gen_random_uuid()
          where user_id=u and id=last_seen.id returning id into token;
        return result || jsonb_build_object('id',token,'slot',current_slot);
      end if;
    end if;
    if last_seen.sent_at>now()-interval '90 minutes' or
      ((settings->>'learning')::boolean and (select count(*) from public.gatebot_reminders where user_id=u
        and feedback='dismiss' and sent_at>now()-interval '24 hours')>=2)
      then return result; end if;
    insert into public.gatebot_reminders(user_id,slot,day) values(u,current_slot,local_time::date)
      on conflict do nothing returning id into token;
    return result || jsonb_build_object('id',token,'slot',current_slot);
  elsif op not in ('state','search') then raise exception 'invalid GateBot request';
  end if;

  select * into cfg from public.gatebot_preferences where user_id=u;
  return jsonb_build_object('epoch',cfg.epoch,'prefs',cfg.prefs,
    'memories',coalesce((select jsonb_agg(jsonb_build_object('id',m.id,'threadId',m.thread_id,'text',m.body))
      from public.gatebot_memories m where m.user_id=u),'[]'::jsonb),
    'threads',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'title',c.title,'pinned',c.pinned,
      'updatedAt',floor(extract(epoch from c.updated_at)*1000)) order by c.pinned desc,c.updated_at desc)
      from public.gatebot_conversations c where c.user_id=u and (cfg.prefs->>'sync')::boolean
      and (op<>'search' or strpos(lower(c.title),lower(p->>'query'))>0 or exists(
        select from public.gatebot_messages m where m.user_id=u and m.thread_id=c.id
          and strpos(lower(m.body),lower(p->>'query'))>0))),'[]'::jsonb));
end $$;
revoke all on function public.gatebot(jsonb) from public,anon;
grant execute on function public.gatebot(jsonb) to authenticated;
