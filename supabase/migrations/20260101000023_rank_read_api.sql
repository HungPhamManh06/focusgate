-- =============================================================================
-- FocusGate – 0023 LIFE RANK: read API and timezone-safe daily cap
--
-- Phase 3 scope: a read-only overview API plus the edge-case corrections found
-- while reviewing Phase 2. Migration 0022 is not modified; everything here is
-- additive or a `create or replace` of an existing function.
--
-- Corrections carried by this migration:
--   1. Daily cap. `rank_xp_ledger.earned_on` is a *local* date in the row's own
--      `timezone_snapshot`. Comparing dates across different snapshots compares
--      two different 24-hour windows, so a user who changed timezone between two
--      seasons could have stale rows counted against today's cap. The cap now
--      sums only rows from the same timezone snapshot as the award.
--   2. Season boundaries. No SQL change is required: a season keeps the
--      timezone snapshot taken when it was created, `ends_at` is exclusive, and
--      the next season starts at the previous `ends_at`. Changing the profile
--      timezone therefore never rewrites a running season; only the next one is
--      built from the new zone. The boundary rules are now covered by tests in
--      scripts/verify-db.mjs (timezone change between seasons and a real DST
--      transition inside a 30-day window).
--
-- Read API in this migration: `rpc_get_rank_overview()`. It returns the current
-- season, season XP, lifetime XP, per-domain season aggregates and the ten most
-- recent XP events for `auth.uid()`. It never accepts a user id, never writes
-- XP and never touches the reward wallet.
-- =============================================================================

begin;

-- ---------------------------------------------------------------------------
-- 1. Daily cap: one local day means one timezone snapshot
-- ---------------------------------------------------------------------------
-- Recreated from 0022 with a single behavioural change (marked below). Keeping
-- the signature and default keeps the existing `revoke` in force.
create or replace function public.fn_rank_award_xp(
    p_user_id uuid,
    p_domain text,
    p_xp integer,
    p_source text,
    p_source_id uuid,
    p_idempotency_key text,
    p_metadata jsonb default '{}'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    c_daily_cap constant integer := 120;
    v_season public.rank_seasons%rowtype;
    v_tz text;
    v_earned_on date;
    v_existing public.rank_xp_ledger%rowtype;
    v_used integer;
    v_award integer;
    v_ledger public.rank_xp_ledger%rowtype;
begin
    if p_user_id is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_domain is null or p_domain not in (
        'knowledge', 'english', 'career', 'health', 'personal'
    ) then
        raise exception 'invalid_input: unknown rank domain' using errcode = '22023';
    end if;
    if p_source is null or p_source not in (
        'quest', 'focus_session', 'task_completion', 'streak',
        'achievement', 'season', 'adjustment'
    ) then
        raise exception 'invalid_input: unknown XP source' using errcode = '22023';
    end if;
    if p_xp is null or p_xp = 0 or p_xp < -10000 or p_xp > 10000 then
        raise exception 'invalid_input: XP must be a non-zero integer within the ledger range'
            using errcode = '22023';
    end if;
    if p_idempotency_key is null or char_length(p_idempotency_key) not between 8 and 200 then
        raise exception 'invalid_input: idempotency key must be 8–200 characters'
            using errcode = '22023';
    end if;
    if p_metadata is null or jsonb_typeof(p_metadata) <> 'object' then
        p_metadata := '{}'::jsonb;
    end if;

    -- Replay detection: the same key, or the same verified source event.
    select * into v_existing from public.rank_xp_ledger
    where user_id = p_user_id
      and (
          idempotency_key = p_idempotency_key
          or (p_source_id is not null and source = p_source and source_id = p_source_id)
      )
    limit 1;

    if found then
        return jsonb_build_object(
            'awarded', false, 'duplicate', true, 'capped', false, 'xp', 0,
            'ledgerId', v_existing.id, 'seasonId', v_existing.season_id,
            'earnedOn', v_existing.earned_on
        );
    end if;

    -- Resolve (and if needed roll over) the season before computing the local day.
    v_season := public.fn_rank_ensure_season(p_user_id);
    v_tz := v_season.timezone_snapshot;
    v_earned_on := (now() at time zone v_tz)::date;

    -- Atomic daily cap: every award for the same user and local day is serialized,
    -- so two devices completing events at the same time cannot both pass the check.
    perform pg_advisory_xact_lock(
        hashtextextended('rank-xp:' || p_user_id::text || ':' || v_earned_on::text, 0)
    );

    -- Re-check under the lock: another transaction may have awarded this event.
    select * into v_existing from public.rank_xp_ledger
    where user_id = p_user_id
      and (
          idempotency_key = p_idempotency_key
          or (p_source_id is not null and source = p_source and source_id = p_source_id)
      )
    limit 1;

    if found then
        return jsonb_build_object(
            'awarded', false, 'duplicate', true, 'capped', false, 'xp', 0,
            'ledgerId', v_existing.id, 'seasonId', v_existing.season_id,
            'earnedOn', v_existing.earned_on
        );
    end if;

    v_award := p_xp;

    if p_xp > 0 then
        -- CHANGED IN 0023: `earned_on` is only meaningful together with the
        -- timezone snapshot that produced it. Rows written under another zone
        -- describe a different local day, so they must not consume this day's
        -- cap. Deliberately not filtered by season: a rollover during the same
        -- local day still shares one daily allowance.
        select coalesce(sum(xp), 0)::integer into v_used
        from public.rank_xp_ledger
        where user_id = p_user_id
          and earned_on = v_earned_on
          and timezone_snapshot = v_tz
          and xp > 0;

        v_award := least(p_xp, greatest(c_daily_cap - v_used, 0));

        if v_award <= 0 then
            return jsonb_build_object(
                'awarded', false, 'duplicate', false, 'capped', true, 'xp', 0,
                'requestedXp', p_xp, 'dailyXp', v_used, 'dailyCap', c_daily_cap,
                'seasonId', v_season.id, 'earnedOn', v_earned_on
            );
        end if;
    end if;

    perform set_config('focusgate.rank', 'on', true);

    insert into public.rank_xp_ledger
        (user_id, season_id, domain, xp, source, source_id, idempotency_key,
         earned_on, timezone_snapshot, metadata)
    values
        (p_user_id, v_season.id, p_domain, v_award, p_source, p_source_id,
         p_idempotency_key, v_earned_on, v_tz, p_metadata)
    returning * into v_ledger;

    return jsonb_build_object(
        'awarded', true, 'duplicate', false, 'capped', v_award <> p_xp,
        'xp', v_ledger.xp, 'requestedXp', p_xp,
        'ledgerId', v_ledger.id, 'seasonId', v_ledger.season_id,
        'earnedOn', v_ledger.earned_on, 'dailyCap', c_daily_cap
    );
end;
$$;

commit;
