-- =============================================================================
-- FocusGate – 0031 LIFE RANK: universal Season Boss damage + 1.5x weakness bonus
--
-- Previously, `fn_rank_process_focus_completion` only damaged the active Season
-- Boss when the completed focus session's domain matched `rank_bosses.domain`.
-- Users who focused for hours in other life areas saw 0% boss progress.
--
-- Updated rule:
--   1. Every verified, task-linked focus session (completed, is_valid,
--      credited_minutes > 0, task_id IS NOT NULL) deals 1x damage
--      (`credited_minutes` HP) to the active Season Boss.
--   2. Sessions in the Boss's weakness domain (`v_boss.domain = p_domain`) deal
--      1.5x damage (`round(credited_minutes * 1.5)::integer`).
--   3. Anti-abuse, idempotency (`focus:<session_id>`), HP clamping (`<= target`),
--      and single-payout defeat rewards stay unchanged inside
--      `fn_rank_boss_contribute`.
-- =============================================================================

begin;

create or replace function public.fn_rank_ensure_boss(p_user_id uuid, p_season_id uuid)
returns public.rank_bosses
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    c_target constant integer := 600;
    c_xp_reward constant integer := 150;
    v_boss public.rank_bosses%rowtype;
    v_domain text;
    v_domains text[] := array['knowledge', 'english', 'career', 'health', 'personal'];
    v_idx integer;
    v_title_en text;
    v_title_vi text;
    v_desc_en text;
    v_desc_vi text;
begin
    if p_user_id is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    perform set_config('focusgate.rank', 'on', true);
    perform pg_advisory_xact_lock(
        hashtextextended('rank-boss:' || p_user_id::text, 0)
    );

    select * into v_boss from public.rank_bosses
     where user_id = p_user_id and season_id = p_season_id;
    if found then
        return v_boss;
    end if;

    -- A boss that belongs to a finished season is closed, never carried over.
    update public.rank_bosses
       set status = 'expired', updated_at = now()
     where user_id = p_user_id
       and status = 'active'
       and season_id <> p_season_id;

    v_idx := (
        abs(hashtextextended(p_user_id::text || ':' || p_season_id::text || ':boss', 0))
        % array_length(v_domains, 1)
    )::integer;
    v_domain := v_domains[v_idx + 1];

    case v_domain
        when 'knowledge' then
            v_title_en := 'The Archive Warden';
            v_title_vi := 'Người Canh Thư Viện';
            v_desc_en := 'Every verified focus minute deals damage. Knowledge focus deals 1.5x weakness damage.';
            v_desc_vi := 'Mọi phút tập trung hợp lệ đều gây sát thương. Tập trung Kiến thức gây ×1.5 sát thương khắc hệ.';
        when 'english' then
            v_title_en := 'The Tongue Tyrant';
            v_title_vi := 'Bạo Chúa Ngôn Ngữ';
            v_desc_en := 'Every verified focus minute deals damage. English focus deals 1.5x weakness damage.';
            v_desc_vi := 'Mọi phút tập trung hợp lệ đều gây sát thương. Tập trung Tiếng Anh gây ×1.5 sát thương khắc hệ.';
        when 'career' then
            v_title_en := 'The Ivory Foreman';
            v_title_vi := 'Cai Thầu Ngà';
            v_desc_en := 'Every verified focus minute deals damage. Career focus deals 1.5x weakness damage.';
            v_desc_vi := 'Mọi phút tập trung hợp lệ đều gây sát thương. Tập trung Sự nghiệp gây ×1.5 sát thương khắc hệ.';
        when 'health' then
            v_title_en := 'The Iron Guardian';
            v_title_vi := 'Vệ Binh Sắt';
            v_desc_en := 'Every verified focus minute deals damage. Health focus deals 1.5x weakness damage.';
            v_desc_vi := 'Mọi phút tập trung hợp lệ đều gây sát thương. Tập trung Sức khỏe gây ×1.5 sát thương khắc hệ.';
        else
            v_title_en := 'The Hollow Twin';
            v_title_vi := 'Bản Thể Rỗng';
            v_desc_en := 'Every verified focus minute deals damage. Personal focus deals 1.5x weakness damage.';
            v_desc_vi := 'Mọi phút tập trung hợp lệ đều gây sát thương. Tập trung Cá nhân gây ×1.5 sát thương khắc hệ.';
    end case;

    insert into public.rank_bosses
        (user_id, season_id, title_en, title_vi, description_en, description_vi,
         domain, target, xp_reward, starts_at, ends_at, timezone_snapshot)
    select
        p_user_id, rs.id, v_title_en, v_title_vi, v_desc_en, v_desc_vi,
        v_domain, c_target, c_xp_reward, rs.starts_at, rs.ends_at, rs.timezone_snapshot
      from public.rank_seasons rs
     where rs.id = p_season_id and rs.user_id = p_user_id
    on conflict (user_id, season_id) do nothing
    returning * into v_boss;

    if not found then
        select * into v_boss from public.rank_bosses
         where user_id = p_user_id and season_id = p_season_id;
    end if;

    return v_boss;
end;
$$;

create or replace function public.fn_rank_process_focus_completion(
    p_user_id uuid,
    p_domain text,
    p_source_id uuid,
    p_credited_minutes integer,
    p_occurred_at timestamptz
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_season public.rank_seasons%rowtype;
    v_quest record;
    v_boss public.rank_bosses%rowtype;
    v_local_date date;
    v_damage integer;
begin
    if p_user_id is null or p_source_id is null then
        return;
    end if;
    if p_credited_minutes is null or p_credited_minutes <= 0 then
        return;
    end if;

    v_season := public.fn_rank_ensure_season(p_user_id);

    -- Materialise current assignments and boss before checking targets.
    perform public.fn_rank_ensure_quests(p_user_id, v_season.id, 'daily');
    perform public.fn_rank_ensure_quests(p_user_id, v_season.id, 'weekly');
    perform public.fn_rank_ensure_boss(p_user_id, v_season.id);

    for v_quest in
        select q.id, q.metric, q.timezone_snapshot
          from public.rank_quests q
         where q.user_id = p_user_id
           and q.season_id = v_season.id
           and q.status = 'active'
           and q.domain = p_domain
           and q.metric in ('focus_minutes', 'sessions', 'days')
           and now() < q.expires_at
         order by q.id
    loop
        if v_quest.metric = 'focus_minutes' then
            perform public.fn_rank_quest_contribute(
                v_quest.id, p_user_id, 'focus:' || p_source_id::text, p_credited_minutes
            );
        elsif v_quest.metric = 'sessions' then
            perform public.fn_rank_quest_contribute(
                v_quest.id, p_user_id, 'focus:' || p_source_id::text, 1
            );
        else
            v_local_date := (p_occurred_at at time zone v_quest.timezone_snapshot)::date;
            perform public.fn_rank_quest_contribute(
                v_quest.id, p_user_id, 'day:' || v_local_date::text, 1
            );
        end if;
    end loop;

    select * into v_boss from public.rank_bosses
     where user_id = p_user_id
       and season_id = v_season.id
       and status = 'active'
       and now() < ends_at;

    if found then
        v_damage := case
            when v_boss.domain = p_domain then
                greatest(p_credited_minutes, round(p_credited_minutes * 1.5)::integer)
            else
                p_credited_minutes
        end;

        perform public.fn_rank_boss_contribute(
            v_boss.id, p_user_id, 'focus:' || p_source_id::text, v_damage
        );
    end if;
end;
$$;

-- Refresh descriptions on currently active bosses so existing accounts see the new rule.
do $$
begin
    perform set_config('focusgate.rank', 'on', true);

    update public.rank_bosses
       set description_en = case domain
               when 'knowledge' then 'Every verified focus minute deals damage. Knowledge focus deals 1.5x weakness damage.'
               when 'english' then 'Every verified focus minute deals damage. English focus deals 1.5x weakness damage.'
               when 'career' then 'Every verified focus minute deals damage. Career focus deals 1.5x weakness damage.'
               when 'health' then 'Every verified focus minute deals damage. Health focus deals 1.5x weakness damage.'
               else 'Every verified focus minute deals damage. Personal focus deals 1.5x weakness damage.'
           end,
           description_vi = case domain
               when 'knowledge' then 'Mọi phút tập trung hợp lệ đều gây sát thương. Tập trung Kiến thức gây ×1.5 sát thương khắc hệ.'
               when 'english' then 'Mọi phút tập trung hợp lệ đều gây sát thương. Tập trung Tiếng Anh gây ×1.5 sát thương khắc hệ.'
               when 'career' then 'Mọi phút tập trung hợp lệ đều gây sát thương. Tập trung Sự nghiệp gây ×1.5 sát thương khắc hệ.'
               when 'health' then 'Mọi phút tập trung hợp lệ đều gây sát thương. Tập trung Sức khỏe gây ×1.5 sát thương khắc hệ.'
               else 'Mọi phút tập trung hợp lệ đều gây sát thương. Tập trung Cá nhân gây ×1.5 sát thương khắc hệ.'
           end,
           updated_at = now()
     where status = 'active';
end $$;

revoke all on function public.fn_rank_ensure_boss(uuid, uuid)
    from public, anon, authenticated;
revoke all on function public.fn_rank_process_focus_completion(uuid, text, uuid, integer, timestamptz)
    from public, anon, authenticated;

commit;
