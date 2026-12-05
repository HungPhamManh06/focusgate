-- =============================================================================
-- FocusGate – 0029 LIFE RANK: strictly write-free native read RPCs
--
-- Final Phase hardening: `GET /api/agent/rank` must be completely read-only at
-- the database layer. `rpc_get_rank_overview()` and `rpc_get_rank_challenges()`
-- lazily materialize a user's season, daily/weekly quests, and season boss when
-- visited from the Web dashboard; native clients (Android / Windows) refreshing
-- their summary card must never insert `rank_seasons`, `rank_quests`, or
-- `rank_bosses` rows.
--
-- These two RPCs project only rows that already exist for `auth.uid()`,
-- perform zero INSERT/UPDATE/DELETE statements, and grant EXECUTE to
-- `authenticated` only.
-- =============================================================================

begin;

create or replace function public.rpc_get_rank_overview_readonly()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    c_recent_limit constant integer := 10;
    v_uid uuid := auth.uid();
    v_season public.rank_seasons;
    v_season_xp integer := 0;
    v_lifetime_xp integer := 0;
    v_last_created timestamptz;
    v_domains jsonb;
    v_events jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select *
      into v_season
      from public.rank_seasons
     where user_id = v_uid
       and starts_at <= now()
       and ends_at > now()
     order by starts_at desc
     limit 1;

    if v_season.id is not null then
        select coalesce(sum(xp), 0)::integer
          into v_season_xp
          from public.rank_xp_ledger
         where user_id = v_uid
           and season_id = v_season.id;
    end if;

    select coalesce(sum(xp), 0)::integer, max(created_at)
      into v_lifetime_xp, v_last_created
      from public.rank_xp_ledger
     where user_id = v_uid;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'domain', d.domain,
                       'xp', coalesce(a.xp, 0),
                       'eventCount', coalesce(a.event_count, 0)
                   )
                   order by d.ord
               ),
               '[]'::jsonb
           )
      into v_domains
      from (values
                ('knowledge', 0), ('english', 1), ('career', 2),
                ('health', 3), ('personal', 4)
           ) as d(domain, ord)
      left join (
          select domain,
                 sum(xp)::integer as xp,
                 count(*) filter (where xp > 0)::integer as event_count
            from public.rank_xp_ledger
           where user_id = v_uid
             and v_season.id is not null
             and season_id = v_season.id
           group by domain
      ) a on a.domain = d.domain;

    select coalesce(
               jsonb_agg(
                   jsonb_build_object(
                       'id', e.id,
                       'domain', e.domain,
                       'xp', e.xp,
                       'source', e.source,
                       'sourceId', e.source_id,
                       'occurredAt', e.created_at,
                       'note', e.metadata ->> 'note'
                   )
                   order by e.created_at desc, e.id desc
               ),
               '[]'::jsonb
           )
      into v_events
      from (
          select id, domain, xp, source, source_id, created_at, metadata
            from public.rank_xp_ledger
           where user_id = v_uid
           order by created_at desc, id desc
           limit c_recent_limit
      ) e;

    return jsonb_build_object(
        'season', case when v_season.id is null then null else jsonb_build_object(
            'id', v_season.id,
            'seasonNumber', v_season.season_number,
            'label', v_season.label,
            'startsAt', v_season.starts_at,
            'endsAt', v_season.ends_at,
            'timezone', v_season.timezone_snapshot,
            'status', v_season.status,
            'lengthDays', (
                (v_season.ends_at at time zone v_season.timezone_snapshot)::date
                - (v_season.starts_at at time zone v_season.timezone_snapshot)::date
            )
        ) end,
        'seasonXp', v_season_xp,
        'lifetimeXp', v_lifetime_xp,
        'domains', v_domains,
        'recentEvents', v_events,
        'updatedAt', coalesce(v_last_created, v_season.starts_at, now())
    );
end;
$$;

comment on function public.rpc_get_rank_overview_readonly() is
    'Pure read-only rank overview for native clients. Never creates seasons or writes any table.';

revoke all on function public.rpc_get_rank_overview_readonly() from public, anon;
grant execute on function public.rpc_get_rank_overview_readonly() to authenticated;

create or replace function public.rpc_get_rank_challenges_readonly()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    c_history_limit constant integer := 12;
    v_uid uuid := auth.uid();
    v_season public.rank_seasons;
    v_boss public.rank_bosses%rowtype;
    v_tz text := 'UTC';
    v_daily jsonb;
    v_weekly jsonb;
    v_history jsonb;
    v_daily_xp integer := 0;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select *
      into v_season
      from public.rank_seasons
     where user_id = v_uid
       and starts_at <= now()
       and ends_at > now()
     order by starts_at desc
     limit 1;

    if v_season.id is not null then
        v_tz := v_season.timezone_snapshot;

        select *
          into v_boss
          from public.rank_bosses
         where user_id = v_uid
           and season_id = v_season.id
         order by created_at desc
         limit 1;

        select coalesce(sum(xp), 0)::integer
          into v_daily_xp
          from public.rank_xp_ledger
         where user_id = v_uid
           and earned_on = (now() at time zone v_tz)::date
           and timezone_snapshot = v_tz
           and xp > 0;
    else
        select coalesce(nullif(timezone, ''), 'UTC')
          into v_tz
          from public.profiles
         where id = v_uid;
        v_tz := coalesce(v_tz, 'UTC');
    end if;

    select coalesce(
               jsonb_agg(
                   public.fn_rank_quest_payload(q)
                   order by q.starts_at, q.target, q.id
               ),
               '[]'::jsonb
           )
      into v_daily
      from public.rank_quests q
     where q.user_id = v_uid
       and q.period = 'daily'
       and q.status in ('active', 'completed')
       and q.starts_at <= now()
       and q.expires_at > now();

    select coalesce(
               jsonb_agg(
                   public.fn_rank_quest_payload(q)
                   order by q.starts_at, q.target, q.id
               ),
               '[]'::jsonb
           )
      into v_weekly
      from public.rank_quests q
     where q.user_id = v_uid
       and q.period = 'weekly'
       and q.status in ('active', 'completed')
       and q.starts_at <= now()
       and q.expires_at > now();

    select coalesce(
               jsonb_agg(
                   public.fn_rank_quest_payload(q)
                   order by coalesce(q.completed_at, q.expires_at) desc, q.id desc
               ),
               '[]'::jsonb
           )
      into v_history
      from (
          select *
            from public.rank_quests
           where user_id = v_uid
             and status in ('completed', 'expired')
             and expires_at <= now()
           order by coalesce(completed_at, expires_at) desc, id desc
           limit c_history_limit
      ) q;

    return jsonb_build_object(
        'seasonId', coalesce(v_season.id::text, 'none'),
        'timezone', v_tz,
        'daily', v_daily,
        'weekly', v_weekly,
        'boss', case when v_boss.id is null then null else jsonb_build_object(
            'id', v_boss.id,
            'title', v_boss.title_en,
            'titleVi', v_boss.title_vi,
            'description', v_boss.description_en,
            'descriptionVi', v_boss.description_vi,
            'domain', v_boss.domain,
            'metric', v_boss.metric,
            'target', v_boss.target,
            'progress', v_boss.progress,
            'xpReward', v_boss.xp_reward,
            'status', v_boss.status,
            'startsAt', v_boss.starts_at,
            'endsAt', v_boss.ends_at,
            'defeatedAt', v_boss.defeated_at,
            'xpGranted', v_boss.xp_granted
        ) end,
        'history', v_history,
        'dailyXp', v_daily_xp,
        'dailyCap', 120,
        'updatedAt', now()
    );
end;
$$;

comment on function public.rpc_get_rank_challenges_readonly() is
    'Pure read-only rank challenges and boss projection for native clients. Never creates seasons, quests, or bosses.';

revoke all on function public.rpc_get_rank_challenges_readonly() from public, anon;
grant execute on function public.rpc_get_rank_challenges_readonly() to authenticated;

commit;
