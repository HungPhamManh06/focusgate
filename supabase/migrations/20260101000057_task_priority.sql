begin;

-- Retain the version after unpinning so a stale device cannot restore it.
create table public.task_pins (
    user_id uuid primary key references public.profiles(id) on delete cascade,
    task_id uuid references public.tasks(id) deferrable initially deferred,
    version integer not null default 0 check (version >= 0)
);
alter table public.task_pins enable row level security;
revoke all on public.task_pins from public, anon, authenticated;
grant select on public.task_pins to authenticated;
create policy task_pins_read_own on public.task_pins
    for select to authenticated using (user_id = (select auth.uid()));

create function public.rpc_set_task_priority(p_task_id uuid, p_expected_version integer)
returns jsonb language plpgsql security definer set search_path = ''
as $$
declare
    owner_id uuid := auth.uid();
    pin public.task_pins;
begin
    if owner_id is null then raise exception 'Unauthorized'; end if;
    -- Lock tasks before pins, in the same order as completion and deletion.
    if p_task_id is not null then
        perform 1 from public.tasks
        where id = p_task_id and user_id = owner_id and status in ('todo', 'in_progress')
        for share;
        if not found then raise exception 'Task is unavailable'; end if;
    end if;
    insert into public.task_pins(user_id) values (owner_id) on conflict do nothing;
    update public.task_pins set task_id = p_task_id, version = version + 1
    where user_id = owner_id and version = p_expected_version
    returning * into pin;
    if not found then raise exception 'task_priority_conflict'; end if;
    return jsonb_build_object('taskId', pin.task_id, 'version', pin.version);
end;
$$;
revoke all on function public.rpc_set_task_priority(uuid, integer) from public, anon;
grant execute on function public.rpc_set_task_priority(uuid, integer) to authenticated;

-- Clear immediately, before a recurring habit can become open again.
create function public.clear_closed_task_pin()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
    if tg_op = 'DELETE' or new.status in ('completed', 'cancelled')
       or new.user_id <> old.user_id or new.id <> old.id then
        update public.task_pins set task_id = null, version = version + 1
        where user_id = old.user_id and task_id = old.id;
    end if;
    return null;
end;
$$;
revoke all on function public.clear_closed_task_pin() from public, anon, authenticated;
create trigger clear_closed_task_pin
after delete or update of status, user_id, id on public.tasks
for each row execute function public.clear_closed_task_pin();

commit;
