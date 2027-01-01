create table public.roadmaps (
 user_id uuid primary key references public.profiles(id) on delete cascade,
 version integer not null default 0,
 content jsonb not null default '{}'::jsonb
);
alter table public.roadmaps enable row level security;
revoke all on public.roadmaps from public, anon, authenticated;
grant select on public.roadmaps to authenticated;
create policy roadmap_self on public.roadmaps for select to authenticated using (user_id=auth.uid());

-- Compare and swap under the account lock. Promotion and removal of the
-- corresponding draft commit together, including after a network retry.
create function public.save_roadmap(p_version integer,p_content jsonb,p_create uuid,p_title text)
returns integer language plpgsql security definer set search_path = '' as $$
declare u uuid := auth.uid(); v integer;
begin
 if u is null then raise exception 'auth required'; end if;
 insert into public.roadmaps(user_id) values(u) on conflict do nothing;
 select version into v from public.roadmaps where user_id=u for update;
 if v is distinct from p_version then return -1; end if;
 if jsonb_typeof(p_content->'items') is distinct from 'array' or length(p_content::text)>800000 then raise exception 'invalid roadmap'; end if;
 if p_create is not null then
   if nullif(trim(p_title),'') is null or length(p_title)>160 then raise exception 'invalid title'; end if;
   insert into public.tasks(id,user_id,title,category,kind,priority,estimated_minutes,required_focus_minutes,is_daily_habit)
   values(p_create,u,trim(p_title),'work','should_do','medium',25,0,false);
 end if;
 if exists(select 1 from jsonb_array_elements(p_content->'items') i
   where i->>'task' is not null and not exists(select 1 from public.tasks t where t.id=(i->>'task')::uuid and t.user_id=u))
 then raise exception 'invalid task'; end if;
 if exists(select 1 from jsonb_array_elements(p_content->'items') i where i->>'task' is not null
   group by i->>'date', i->>'task' having count(*)>1) then raise exception 'duplicate task'; end if;
 update public.roadmaps set content=p_content,version=v+1 where user_id=u;
 return v+1;
end $$;
revoke all on function public.save_roadmap(integer,jsonb,uuid,text) from public;
grant execute on function public.save_roadmap(integer,jsonb,uuid,text) to authenticated;
