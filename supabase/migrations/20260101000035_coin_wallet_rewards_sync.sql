-- =============================================================================
-- FocusGate – 0035 Unified Server Coin Rewards & Multi-Device Sync
--
-- Extends the shared server coin wallet (0034) so completing tasks, finishing
-- focus sessions, clearing daily plans, claiming chests, resisting distractions,
-- logging health metrics, chill resets, micro-steps and decor purchases all
-- execute on the server and stay synced across Web and Mobile.
-- =============================================================================

begin;

alter table public.coin_ledger
    drop constraint if exists coin_ledger_reason_check;

alter table public.coin_ledger
    add constraint coin_ledger_reason_check check (reason in (
        'tai_xiu_bet',
        'tai_xiu_payout',
        'daily_chest',
        'task_reward',
        'crate_open',
        'decor_purchase',
        'quick_play',
        'morning_chest',
        'local_wallet_migration',
        'focus_session',
        'plan_complete',
        'health_goal',
        'distraction_resist',
        'micro_step',
        'boss_defeat',
        'flash_bounty',
        'checkin_bonus',
        'chill_reset'
    ));

-- Keep rpc_coin_apply strictly internal (not executable by API roles).
create or replace function public.rpc_coin_apply(
    p_delta integer,
    p_reason text,
    p_ref_id text,
    p_idempotency_key text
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
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_idempotency_key is null or char_length(p_idempotency_key) < 4 then
        raise exception 'invalid_idempotency_key' using errcode = '22023';
    end if;
    if p_reason not in (
        'tai_xiu_bet', 'tai_xiu_payout', 'daily_chest', 'task_reward',
        'crate_open', 'decor_purchase', 'quick_play', 'morning_chest',
        'local_wallet_migration', 'focus_session', 'plan_complete',
        'health_goal', 'distraction_resist', 'micro_step', 'boss_defeat',
        'flash_bounty', 'checkin_bonus', 'chill_reset'
    ) then
        raise exception 'invalid_reason' using errcode = '22023';
    end if;

    insert into public.coin_wallets (user_id) values (v_uid)
    on conflict (user_id) do nothing;

    select * into v_existing from public.coin_ledger
     where user_id = v_uid and idempotency_key = p_idempotency_key;
    if found then
        select * into v_wallet from public.coin_wallets where user_id = v_uid;
        return jsonb_build_object(
            'balance', v_wallet.balance,
            'version', v_wallet.version,
            'updatedAtMs', (extract(epoch from v_wallet.updated_at) * 1000)::bigint,
            'applied', false
        );
    end if;

    select * into v_wallet from public.coin_wallets where user_id = v_uid for update;
    if v_wallet.balance + p_delta < 0 then
        raise exception 'insufficient_coins' using errcode = '22023';
    end if;

    update public.coin_wallets
       set balance = balance + p_delta,
           version = version + 1,
           updated_at = now()
     where user_id = v_uid
     returning * into v_wallet;

    insert into public.coin_ledger (user_id, delta, reason, ref_id, idempotency_key)
    values (v_uid, p_delta, p_reason, p_ref_id, p_idempotency_key);

    return jsonb_build_object(
        'balance', v_wallet.balance,
        'version', v_wallet.version,
        'updatedAtMs', (extract(epoch from v_wallet.updated_at) * 1000)::bigint,
        'applied', true
    );
end;
$$;

revoke all on function public.rpc_coin_apply(integer, text, text, text) from public, anon, authenticated;

-- 1. Verified Task Completion Reward (accepts task.id OR daily_plan_tasks.id).
create or replace function public.rpc_coin_claim_task_reward(
    p_task_or_plan_task_id uuid,
    p_multiplier numeric default 1.0,
    p_bonus integer default 0,
    p_date_iso text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_task public.tasks%rowtype;
    v_pt_completed_at timestamptz;
    v_pt_kind text;
    v_pt_task_id uuid;
    v_base integer;
    v_mult numeric;
    v_bonus integer;
    v_coins integer;
    v_date text;
    v_tz text;
    v_res jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select timezone into v_tz from public.profiles where id = v_uid;

    select pt.completed_at, pt.kind::text, pt.task_id
      into v_pt_completed_at, v_pt_kind, v_pt_task_id
      from public.daily_plan_tasks pt
     where pt.id = p_task_or_plan_task_id
       and pt.user_id = v_uid
     limit 1;

    if v_pt_task_id is not null then
        select * into v_task
          from public.tasks
         where id = v_pt_task_id
           and user_id = v_uid
         limit 1;
    end if;

    if v_task.id is null then
        select * into v_task
          from public.tasks
         where id = p_task_or_plan_task_id
           and user_id = v_uid
         limit 1;

        if v_task.id is not null then
            select pt.completed_at, pt.kind::text
              into v_pt_completed_at, v_pt_kind
              from public.daily_plan_tasks pt
             where pt.task_id = v_task.id
               and pt.user_id = v_uid
               and pt.completed_at is not null
             order by pt.completed_at desc
             limit 1;
        end if;
    end if;

    if v_task.id is null then
        raise exception 'task_not_found' using errcode = '22023';
    end if;

    if v_task.status <> 'completed' and v_pt_completed_at is null then
        raise exception 'task_not_completed' using errcode = '22023';
    end if;

    v_base := case coalesce(v_pt_kind, v_task.kind::text)
        when 'must_do' then 18
        when 'should_do' then 12
        else 10
    end;
    if v_task.priority in ('high', 'urgent') then
        v_base := v_base + 3;
    end if;
    if coalesce(v_task.estimated_minutes, 0) >= 45 then
        v_base := v_base + 4;
    end if;

    v_mult := least(3.0, greatest(1.0, coalesce(p_multiplier, 1.0)));
    v_bonus := least(60, greatest(0, coalesce(p_bonus, 0)));
    v_coins := least(180, greatest(10, round(v_base * v_mult)::integer + v_bonus));

    v_date := coalesce(
        nullif(trim(p_date_iso), ''),
        to_char((now() at time zone coalesce(v_tz, 'UTC'))::date, 'YYYY-MM-DD')
    );

    v_res := public.rpc_coin_apply(
        v_coins,
        'task_reward',
        v_task.id::text,
        'task-reward:' || v_task.id::text || ':' || v_date
    );

    return v_res || jsonb_build_object(
        'coinsEarned', case when coalesce((v_res->>'applied')::boolean, false) then v_coins else 0 end
    );
end;
$$;

-- 2. Verified Focus Session Completion Reward.
create or replace function public.rpc_coin_claim_focus_reward(
    p_session_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_session public.focus_sessions%rowtype;
    v_wallet public.coin_wallets%rowtype;
    v_coins integer := 0;
    v_res jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select * into v_session
      from public.focus_sessions
     where id = p_session_id and user_id = v_uid;

    if not found then
        raise exception 'session_not_found' using errcode = '22023';
    end if;
    if v_session.status <> 'completed' then
        raise exception 'session_not_completed' using errcode = '22023';
    end if;

    if coalesce(v_session.is_valid, false) then
        v_coins := greatest(12, least(90, coalesce(v_session.credited_minutes, v_session.planned_minutes, 5) * 2));
    elsif coalesce(v_session.actual_minutes, 0) >= 2 then
        v_coins := 5;
    end if;

    if v_coins <= 0 then
        insert into public.coin_wallets (user_id) values (v_uid)
        on conflict (user_id) do nothing;
        select * into v_wallet from public.coin_wallets where user_id = v_uid;
        return jsonb_build_object(
            'balance', v_wallet.balance,
            'version', v_wallet.version,
            'updatedAtMs', (extract(epoch from v_wallet.updated_at) * 1000)::bigint,
            'applied', false,
            'coinsEarned', 0
        );
    end if;

    v_res := public.rpc_coin_apply(
        v_coins,
        'focus_session',
        v_session.id::text,
        'focus-session:' || v_session.id::text
    );

    return v_res || jsonb_build_object(
        'coinsEarned', case when coalesce((v_res->>'applied')::boolean, false) then v_coins else 0 end
    );
end;
$$;

-- 3. Verified Daily Plan Completion Bonus (+40 Coins).
create or replace function public.rpc_coin_claim_plan_reward(
    p_plan_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_plan public.daily_plans%rowtype;
    v_coins integer := 40;
    v_res jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select * into v_plan
      from public.daily_plans
     where id = p_plan_id and user_id = v_uid;

    if not found then
        raise exception 'plan_not_found' using errcode = '22023';
    end if;
    if v_plan.status <> 'completed' then
        raise exception 'plan_not_completed' using errcode = '22023';
    end if;

    v_res := public.rpc_coin_apply(
        v_coins,
        'plan_complete',
        v_plan.id::text,
        'plan-complete:' || v_plan.id::text
    );

    return v_res || jsonb_build_object(
        'coinsEarned', case when coalesce((v_res->>'applied')::boolean, false) then v_coins else 0 end
    );
end;
$$;

-- 4. Server-capped Activity Earn & Catalog Spend RPC.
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

revoke all on function public.rpc_coin_claim_task_reward(uuid, numeric, integer, text) from public, anon;
revoke all on function public.rpc_coin_claim_focus_reward(uuid) from public, anon;
revoke all on function public.rpc_coin_claim_plan_reward(uuid) from public, anon;
revoke all on function public.rpc_coin_claim_activity(text, text, text, integer) from public, anon;

grant execute on function public.rpc_coin_claim_task_reward(uuid, numeric, integer, text) to authenticated;
grant execute on function public.rpc_coin_claim_focus_reward(uuid) to authenticated;
grant execute on function public.rpc_coin_claim_plan_reward(uuid) to authenticated;
grant execute on function public.rpc_coin_claim_activity(text, text, text, integer) to authenticated;

commit;
