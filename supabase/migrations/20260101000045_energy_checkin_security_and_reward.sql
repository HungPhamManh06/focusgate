begin;

-- 1. Energy check-ins: remove direct authenticated write access.
drop policy if exists energy_checkins_insert on public.energy_checkins;
drop policy if exists energy_checkins_update on public.energy_checkins;

revoke insert, update on public.energy_checkins from authenticated, anon, public;

-- 2. History RPC: exclude future dates and use an explicit inclusive range.
create or replace function public.rpc_energy_checkin_history(
    p_days integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_tz text;
    v_today date;
    v_days integer := greatest(1, least(coalesce(p_days, 7), 30));
    v_cutoff date;
    v_rows jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    select timezone into v_tz from public.profiles where id = v_uid;
    if v_tz is null or v_tz = '' then v_tz := 'UTC'; end if;
    v_today := (now() at time zone v_tz)::date;
    v_cutoff := v_today - (v_days - 1);
    select coalesce(jsonb_agg(jsonb_build_object(
        'localDate', local_date,
        'energyLevel', energy_level
    ) order by local_date desc), '[]'::jsonb) into v_rows
      from public.energy_checkins
     where user_id = v_uid
       and local_date >= v_cutoff
       and local_date <= v_today;
    return v_rows;
end;
$$;

revoke all on function public.rpc_energy_checkin_history(integer) from public, anon;
grant execute on function public.rpc_energy_checkin_history(integer) to authenticated;

-- 3. Dedicated server-authoritative energy check-in + daily reward.
create or replace function public.rpc_energy_checkin_set_and_reward(
    p_local_date date,
    p_energy_level text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_tz text;
    v_today date;
    v_local_date date;
    v_energy_level text;
    v_updated_at timestamptz;
    v_inserted boolean;
    v_reward jsonb;
    v_reward_applied boolean := false;
    v_coins_earned integer := 0;
    v_balance integer := 0;
    v_version integer := 0;
    v_wallet_updated_at timestamptz;
    v_idempotency_key text;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_energy_level not in ('high', 'medium', 'low') then
        raise exception 'invalid_energy_level' using errcode = '22023';
    end if;
    if p_local_date is null then
        raise exception 'invalid_local_date' using errcode = '22023';
    end if;

    select timezone into v_tz from public.profiles where id = v_uid;
    if v_tz is null or v_tz = '' then v_tz := 'UTC'; end if;
    v_today := (now() at time zone v_tz)::date;
    if p_local_date <> v_today then
        raise exception 'invalid_local_date' using errcode = '22023';
    end if;

    insert into public.energy_checkins (user_id, local_date, energy_level)
    values (v_uid, p_local_date, p_energy_level)
    on conflict (user_id, local_date) do update
        set energy_level = excluded.energy_level,
            updated_at = now()
    returning local_date, energy_level, updated_at, (xmax = 0)
      into v_local_date, v_energy_level, v_updated_at, v_inserted;

    if v_inserted then
        v_idempotency_key := 'checkin-bonus:' || v_uid::text || ':' || v_local_date::text;
        v_reward := public.rpc_coin_apply(
            8,
            'checkin_bonus',
            'energy_checkin:' || v_local_date::text,
            v_idempotency_key
        );
        v_reward_applied := coalesce((v_reward->>'applied')::boolean, false);
        v_coins_earned := case when v_reward_applied then 8 else 0 end;
        v_balance := coalesce((v_reward->>'balance')::integer, 0);
        v_version := coalesce((v_reward->>'version')::integer, 0);
        v_wallet_updated_at := to_timestamp(coalesce((v_reward->>'updatedAtMs')::bigint, 0) / 1000.0);
    else
        insert into public.coin_wallets (user_id) values (v_uid)
        on conflict (user_id) do nothing;
        select balance, version, updated_at
          into v_balance, v_version, v_wallet_updated_at
          from public.coin_wallets
         where user_id = v_uid;
        v_reward_applied := false;
        v_coins_earned := 0;
    end if;

    return jsonb_build_object(
        'localDate', v_local_date,
        'energyLevel', v_energy_level,
        'updatedAtMs', (extract(epoch from v_updated_at) * 1000)::bigint,
        'rewardApplied', v_reward_applied,
        'coinsEarned', v_coins_earned,
        'balance', v_balance,
        'version', v_version,
        'walletUpdatedAtMs', (extract(epoch from v_wallet_updated_at) * 1000)::bigint
    );
end;
$$;

revoke all on function public.rpc_energy_checkin_set_and_reward(date, text) from public, anon;
grant execute on function public.rpc_energy_checkin_set_and_reward(date, text) to authenticated;

-- 4. Generic activity claims may not be used for check-in rewards.
create or replace function public.rpc_coin_claim_activity(
    p_reason text,
    p_ref_id text,
    p_idempotency_key text,
    p_amount integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_wallet public.coin_wallets%rowtype;
    v_existing public.coin_ledger%rowtype;
    v_today_count integer := 0;
    v_chest_count integer := 0;
    v_day_limit integer := 1;
    v_delta integer := 0;
    v_tz text;
    v_day_start timestamptz;
    v_res jsonb;
begin
    if p_reason = 'checkin_bonus' then
        raise exception 'checkin_bonus_requires_energy_checkin' using errcode = '22023';
    end if;
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_idempotency_key is null or char_length(p_idempotency_key) < 4 then
        raise exception 'invalid_idempotency_key' using errcode = '22023';
    end if;

    insert into public.coin_wallets (user_id) values (v_uid)
    on conflict (user_id) do nothing;

    -- Idempotent fast return if already processed
    select * into v_existing
      from public.coin_ledger
     where user_id = v_uid and idempotency_key = p_idempotency_key;
    if found then
        select * into v_wallet from public.coin_wallets where user_id = v_uid;
        return jsonb_build_object(
            'balance', v_wallet.balance,
            'version', v_wallet.version,
            'updatedAtMs', (extract(epoch from v_wallet.updated_at) * 1000)::bigint,
            'applied', false,
            'coinsEarned', 0
        );
    end if;

    -- Determine authoritative delta and daily cap by activity reason
    if p_reason = 'daily_chest' then
        select count(*)::integer into v_chest_count
          from public.coin_ledger
         where user_id = v_uid and reason = 'daily_chest';
        v_delta := (array[20, 30, 25, 35, 45, 60, 120])[(v_chest_count % 7) + 1];
        v_day_limit := 1;
    elsif p_reason = 'morning_chest' then
        v_delta := 40;
        v_day_limit := 1;
    elsif p_reason = 'quick_play' then
        v_delta := 10;
        v_day_limit := 3;
    elsif p_reason = 'micro_step' then
        v_delta := 5;
        v_day_limit := 15;
    elsif p_reason = 'boss_defeat' then
        v_delta := 50;
        v_day_limit := 2;
    elsif p_reason = 'flash_bounty' then
        v_delta := 45;
        v_day_limit := 2;
    elsif p_reason = 'distraction_resist' then
        v_delta := 12;
        v_day_limit := 12;
    elsif p_reason = 'health_goal' then
        v_delta := 20;
        v_day_limit := 1;
    elsif p_reason = 'checkin_bonus' then
        v_delta := 8;
        v_day_limit := 1;
    elsif p_reason = 'chill_reset' then
        v_delta := 8;
        v_day_limit := 3;
    elsif p_reason = 'crate_open' then
        v_delta := greatest(15, least(180, coalesce(p_amount, 25)));
        v_day_limit := 15;
    elsif p_reason = 'decor_purchase' then
        v_delta := case p_ref_id
            when 'bonsai' then -30
            when 'matcha' then -35
            when 'neon' then -50
            when 'rain' then -60
            when 'cat' then -75
            when 'dualscreen' then -90
            when 'trophy' then -110
            when 'galaxy' then -140
            else 0
        end;
        if v_delta = 0 then
            raise exception 'invalid_decor_item' using errcode = '22023';
        end if;
        v_day_limit := 20;
    else
        raise exception 'invalid_reason' using errcode = '22023';
    end if;

    if v_delta > 0 then
        select timezone into v_tz from public.profiles where id = v_uid;
        v_day_start := (date_trunc('day', now() at time zone coalesce(v_tz, 'UTC')) at time zone coalesce(v_tz, 'UTC'));
        select count(*)::integer into v_today_count
          from public.coin_ledger
         where user_id = v_uid
           and reason = p_reason
           and created_at >= v_day_start;
        if v_today_count >= v_day_limit then
            select * into v_wallet from public.coin_wallets where user_id = v_uid;
            return jsonb_build_object(
                'balance', v_wallet.balance,
                'version', v_wallet.version,
                'updatedAtMs', (extract(epoch from v_wallet.updated_at) * 1000)::bigint,
                'applied', false,
                'coinsEarned', 0
            );
        end if;
    end if;

    v_res := public.rpc_coin_apply(v_delta, p_reason, p_ref_id, p_idempotency_key);
    return v_res || jsonb_build_object(
        'coinsEarned', case when coalesce((v_res->>'applied')::boolean, false) then v_delta else 0 end
    );
end;
$$;

commit;
