-- =============================================================================
-- FocusGate – 0027 LIFE RANK: release integrity fixes (Phase 7)
--
-- Integration & QA phase. Migrations 0022–0026 are already applied and stay
-- immutable; everything here is additive, a `create or replace`, or a comment
-- that records a policy. Two defects from Phase 6 are fixed:
--
--   1. XP-based achievement conditions used `l.xp > 0`, i.e. gross positive XP,
--      while Rank itself is derived from the *net* sum of the ledger
--      (`rpc_get_rank_overview` sums every row, positive or negative). A ledger
--      with +2,200 and a -300 adjustment therefore showed Platinum in the
--      dashboard but unlocked the Diamond achievement. Every XP condition now
--      goes through one helper, `fn_rank_net_xp`, so achievements and Rank
--      cannot disagree again.
--
--   2. `fn_rank_cosmetics_guard()` was declared for INSERT, UPDATE and DELETE
--      but always read `NEW`. In a DELETE trigger `NEW` is unassigned, so the
--      function raised "record new is not assigned yet" and the delete was
--      cancelled: a user whose profile, achievement or unlock was cascaded away
--      could not be cleaned up at all, and the ON DELETE CASCADE chain from
--      `rank_user_achievements` → `rank_user_unlocks` → `rank_profile_cosmetics`
--      was broken. The guard now returns `OLD` for DELETE and only validates
--      slots and stamps `updated_at` for INSERT/UPDATE — the PostgreSQL
--      semantics for a BEFORE DELETE trigger.
--
-- Policy for rows granted before this fix (documented, deliberately not
-- automated): achievements and cosmetics are permanent. An instance that was
-- unlocked by the old gross-XP rule is kept exactly as it is, with its snapshot
-- and `xp_granted`; nothing is revoked, recalculated or deleted. Only *new*
-- unlocks use the net rule. A refund of XP never removes an earned badge.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. One net-XP rule, shared by every XP condition
-- ---------------------------------------------------------------------------
-- `p_season_id = null`   → lifetime (every season)
-- `p_domain = null`      → all five domains
-- No `xp > 0` filter: a negative adjustment reduces the total, which is the
-- same rule `rpc_get_rank_overview` and the five domain cards already use.
create or replace function public.fn_rank_net_xp(
    p_user_id uuid,
    p_season_id uuid default null,
    p_domain text default null
)
returns integer
language sql
stable
as $$
    select coalesce(sum(l.xp), 0)::integer
      from public.rank_xp_ledger l
     where l.user_id = p_user_id
       and (p_season_id is null or l.season_id = p_season_id)
       and (p_domain is null or l.domain = p_domain);
$$;

revoke all on function public.fn_rank_net_xp(uuid, uuid, text)
    from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 2. Evaluator with net XP conditions
-- ---------------------------------------------------------------------------
-- The body is 0026's, with two changes:
--   * `lifetime_xp`, `season_xp`, `domain_xp` and `rank_reached` call
--     `fn_rank_net_xp` instead of summing only positive rows;
--   * the stored snapshot is clamped at zero as well as at the target, so a
--     negative net total can never violate `progress >= 0`.
--
-- Everything else is unchanged: the closed catalog, the closed condition
-- vocabulary, catalog order, the re-entrancy flag, the idempotent insert, the
-- single `fn_rank_award_xp` path (shared 120 XP/day cap) and the cosmetic
-- grant.
create or replace function public.fn_rank_evaluate_achievements(p_user_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_previous_flag text := coalesce(current_setting('focusgate.achievement_eval', true), '');
    v_season public.rank_seasons%rowtype;
    v_def public.rank_achievement_definitions%rowtype;
    v_scope_key text;
    v_season_scope uuid;
    v_progress integer;
    v_instance public.rank_user_achievements%rowtype;
    v_award jsonb;
begin
    if p_user_id is null then
        return;
    end if;
    if v_previous_flag = 'on' then
        return;
    end if;

    perform set_config('focusgate.achievement_eval', 'on', true);
    perform set_config('focusgate.rank', 'on', true);

    v_season := public.fn_rank_ensure_season(p_user_id);

    for v_def in
        select * from public.rank_achievement_definitions
         where is_active
         order by sort_order, key
    loop
        v_scope_key := case when v_def.scope = 'season' then v_season.id::text else 'lifetime' end;
        -- NULL means "lifetime" for every aggregating condition.
        v_season_scope := case when v_def.scope = 'season' then v_season.id else null end;

        if exists (
            select 1 from public.rank_user_achievements ua
             where ua.user_id = p_user_id
               and ua.definition_id = v_def.id
               and ua.scope_key = v_scope_key
        ) then
            continue;
        end if;

        v_progress := case v_def.condition_type
            when 'tasks_completed' then (
                select count(*)::integer from public.daily_plan_tasks t
                 where t.user_id = p_user_id and t.completed_at is not null
            )
            when 'focus_sessions' then (
                select count(*)::integer from public.focus_sessions s
                 where s.user_id = p_user_id
                   and s.status = 'completed'
                   and s.is_valid
                   and s.credited_minutes > 0
                   and s.task_id is not null
            )
            when 'focus_minutes' then (
                select coalesce(sum(s.credited_minutes), 0)::integer
                  from public.focus_sessions s
                 where s.user_id = p_user_id
                   and s.status = 'completed'
                   and s.is_valid
                   and s.credited_minutes > 0
                   and s.task_id is not null
            )
            when 'lifetime_xp' then
                public.fn_rank_net_xp(p_user_id)
            when 'season_xp' then
                public.fn_rank_net_xp(p_user_id, v_season.id)
            when 'domain_xp' then
                public.fn_rank_net_xp(p_user_id, v_season_scope, v_def.domain)
            when 'quests_completed' then (
                select count(*)::integer from public.rank_quests q
                 where q.user_id = p_user_id
                   and q.status = 'completed'
                   and (v_def.scope = 'lifetime' or q.season_id = v_season.id)
            )
            when 'bosses_defeated' then (
                select count(*)::integer from public.rank_bosses b
                 where b.user_id = p_user_id
                   and b.status = 'defeated'
                   and (v_def.scope = 'lifetime' or b.season_id = v_season.id)
            )
            when 'rank_reached' then
                -- Exactly the season XP the ladder is derived from: the tier
                -- threshold in `target` is compared with net season XP, never
                -- with gross positive XP.
                public.fn_rank_net_xp(p_user_id, v_season_scope)
            else 0
        end;

        if v_progress is null or v_progress < v_def.target then
            continue;
        end if;

        insert into public.rank_user_achievements
            (user_id, definition_id, season_id, scope, scope_key,
             title_en, title_vi, description_en, description_vi,
             progress, target, xp_reward)
        values
            (p_user_id, v_def.id,
             case when v_def.scope = 'season' then v_season.id else null end,
             v_def.scope, v_scope_key,
             v_def.title_en, v_def.title_vi, v_def.description_en, v_def.description_vi,
             least(greatest(v_progress, 0), v_def.target), v_def.target, v_def.xp_reward)
        on conflict (user_id, definition_id, scope_key) do nothing
        returning * into v_instance;

        if not found then
            continue;
        end if;

        if v_def.xp_reward > 0 then
            v_award := public.fn_rank_award_xp(
                p_user_id,
                coalesce(v_def.domain, 'personal'),
                v_def.xp_reward,
                'achievement',
                v_instance.id,
                'rank_achievement:' || v_instance.id::text,
                jsonb_build_object(
                    'achievementId', v_instance.id,
                    'achievementKey', v_def.key,
                    'conditionType', v_def.condition_type
                )
            );

            update public.rank_user_achievements
               set xp_granted = coalesce((v_award ->> 'xp')::integer, 0)
             where id = v_instance.id;
        end if;

        insert into public.rank_user_unlocks
            (user_id, definition_id, achievement_id, unlock_type)
        select p_user_id, m.unlock_definition_id, v_instance.id, d.type
          from public.rank_achievement_unlocks m
          join public.rank_unlock_definitions d
            on d.id = m.unlock_definition_id and d.is_active
         where m.achievement_definition_id = v_def.id
        on conflict (user_id, definition_id) do nothing;
    end loop;

    perform set_config('focusgate.achievement_eval', v_previous_flag, true);
end;
$$;

-- ---------------------------------------------------------------------------
-- 3. DELETE-safe cosmetics guard
-- ---------------------------------------------------------------------------
-- PostgreSQL semantics: a BEFORE DELETE trigger must return OLD, and NEW is not
-- assigned at all. Validating slots and stamping `updated_at` therefore belongs
-- to INSERT/UPDATE only. The backend flag check still runs for every event, so
-- a client cannot delete inventory or a cosmetic row either.
create or replace function public.fn_rank_cosmetics_guard()
returns trigger
language plpgsql
as $$
begin
    if coalesce(current_setting('focusgate.rank', true), '') <> 'on' then
        raise exception 'Equipped cosmetics are written by the FocusGate backend only.'
            using errcode = '42501';
    end if;

    -- DELETE has no NEW record. Returning OLD lets the delete (including every
    -- ON DELETE CASCADE from rank_user_achievements / rank_user_unlocks and a
    -- profile cleanup) proceed instead of failing inside the trigger.
    if tg_op = 'DELETE' then
        return old;
    end if;

    if new.equipped_badge_id is not null and not exists (
        select 1 from public.rank_user_unlocks u
         where u.id = new.equipped_badge_id
           and u.user_id = new.user_id
           and u.unlock_type = 'badge'
    ) then
        raise exception 'invalid_input: the badge slot only accepts an owned badge'
            using errcode = '22023';
    end if;

    if new.equipped_title_id is not null and not exists (
        select 1 from public.rank_user_unlocks u
         where u.id = new.equipped_title_id
           and u.user_id = new.user_id
           and u.unlock_type = 'title'
    ) then
        raise exception 'invalid_input: the title slot only accepts an owned title'
            using errcode = '22023';
    end if;

    new.updated_at := now();
    return new;
end;
$$;

-- The trigger declaration itself is unchanged (INSERT OR UPDATE OR DELETE); only
-- the function body was wrong. Re-asserting it here keeps this migration
-- self-contained on a database that already has 0026 applied.
drop trigger if exists trg_rank_profile_cosmetics_no_direct_write
    on public.rank_profile_cosmetics;
create trigger trg_rank_profile_cosmetics_no_direct_write
    before insert or update or delete on public.rank_profile_cosmetics
    for each row execute function public.fn_rank_cosmetics_guard();

-- ---------------------------------------------------------------------------
-- 4. Function privileges
-- ---------------------------------------------------------------------------
-- `create or replace` keeps existing grants; re-asserting them makes the
-- boundary explicit and survives a future drop/recreate.
revoke all on function public.fn_rank_evaluate_achievements(uuid)
    from public, anon, authenticated;
revoke all on function public.fn_rank_cosmetics_guard()
    from public, anon, authenticated;
revoke all on function public.fn_rank_net_xp(uuid, uuid, text)
    from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 5. Documentation touchpoint for the read path
-- ---------------------------------------------------------------------------
comment on function public.fn_rank_net_xp(uuid, uuid, text) is
    'Net rank XP (sum of every ledger row, negative adjustments included). The single rule shared by the achievement evaluator and rpc_get_rank_overview.';

comment on function public.fn_rank_evaluate_achievements(uuid) is
    'Internal: unlocks at most one instance per (user, definition, scope) from net verified XP/history. Never revokes an existing instance.';

commit;
