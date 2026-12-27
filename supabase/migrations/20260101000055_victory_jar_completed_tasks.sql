-- =============================================================================
-- FocusGate – 0055 Victory Jar: today's completed plan tasks become jar entries
--
-- Every finished task is saved into the jar as a real note, so the random draw
-- can return it. Entries are keyed by the plan-task id, so a re-completed task
-- never creates a second copy. Users can still pin or delete them.
-- =============================================================================

begin;

-- ------------------------------------------------------- 1. source columns
alter table public.victory_jar_entries
    add column if not exists source_kind text,
    add column if not exists source_key text;

create unique index if not exists ux_victory_jar_entries_user_source
    on public.victory_jar_entries (user_id, source_key)
    where source_key is not null;

-- ------------------------------------------- 2. capture on task completion
create or replace function public.fn_victory_jar_capture_task()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_title text;
begin
    if new.completed_at is null then
        return new;
    end if;

    select t.title
      into v_title
      from public.daily_plan_tasks pt
      join public.tasks t on t.id = pt.task_id
     where pt.id = new.id
       and t.user_id = new.user_id;

    if v_title is null then
        return new;
    end if;

    insert into public.victory_jar_entries (
        user_id, body, source_kind, source_key, created_at
    )
    values (
        new.user_id,
        left('✓ ' || v_title, 280),
        'task',
        'plan_task:' || new.id::text,
        coalesce(new.completed_at, now())
    )
    on conflict do nothing;

    return new;
end;
$$;

drop trigger if exists trg_victory_jar_capture_task on public.daily_plan_tasks;
create trigger trg_victory_jar_capture_task
    after update on public.daily_plan_tasks
    for each row
    when (old.completed_at is null and new.completed_at is not null)
    execute function public.fn_victory_jar_capture_task();

revoke all on function public.fn_victory_jar_capture_task() from public, anon, authenticated;

-- --------------------------------------- 3. backfill today's finished tasks
insert into public.victory_jar_entries (
    user_id, body, source_kind, source_key, created_at
)
select pt.user_id,
       left('✓ ' || t.title, 280),
       'task',
       'plan_task:' || pt.id::text,
       pt.completed_at
  from public.daily_plan_tasks pt
  join public.tasks t on t.id = pt.task_id
  join public.daily_plans p on p.id = pt.plan_id
 where pt.completed_at is not null
   and p.plan_date = current_date
on conflict do nothing;

commit;
