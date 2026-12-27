-- =============================================================================
-- FocusGate – 0053 LIFE RANK: unlinked verified focus sessions damage the boss
--
-- Migration 0049 already pays XP for every valid focus session; a session with
-- no linked task is treated as the `personal` domain. The challenge trigger
-- from 0024 still required `task_id is not null`, so Flip-to-Focus, Quick Focus
-- and other unlinked sessions never damaged the active Season Boss, even
-- though the boss card says every verified focus minute deals damage.
--
-- Rule after this migration:
--   1. Every completed, valid focus session with credited_minutes > 0 runs the
--      challenge path (personal quests and Season Boss damage).
--   2. An unlinked session uses the `personal` domain, the same rule as XP.
--   3. A task-linked session keeps using the task's effective rank domain.
--   4. Idempotency (`focus:<session_id>`), the 1.5x weakness multiplier and
--      anti-replay stay inside `fn_rank_process_focus_completion` /
--      `fn_rank_boss_contribute`; nothing is awarded twice.
-- =============================================================================

begin;

create or replace function public.fn_rank_challenge_focus_completion()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_task public.tasks%rowtype;
    v_domain text;
begin
    if not new.is_valid or new.credited_minutes <= 0 then
        return new;
    end if;

    if new.task_id is null then
        -- Same domain rule as migration 0049's focus XP trigger.
        v_domain := 'personal';
    else
        select * into v_task from public.tasks
         where id = new.task_id and user_id = new.user_id;

        if not found then
            return new;
        end if;

        v_domain := public.fn_rank_effective_domain(v_task.rank_domain, v_task.category);
    end if;

    perform public.fn_rank_process_focus_completion(
        new.user_id, v_domain, new.id, new.credited_minutes, coalesce(new.ended_at, now())
    );

    return new;
end;
$$;

drop trigger if exists trg_rank_challenge_focus_completion on public.focus_sessions;
create trigger trg_rank_challenge_focus_completion
    after update on public.focus_sessions
    for each row
    when (
        old.status is distinct from 'completed'
        and new.status = 'completed'
        and new.is_valid
        and new.credited_minutes > 0
    )
    execute function public.fn_rank_challenge_focus_completion();

revoke all on function public.fn_rank_challenge_focus_completion()
    from public, anon, authenticated;

commit;
