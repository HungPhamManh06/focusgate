-- =============================================================================
-- FocusGate – 0046 Guard Integrity (Hold the Gate + Shield Day)
--
-- Records early monitoring-off / re-arm events from devices, exposes a
-- server-derived Shield status and awards a small one-time coin bonus for a
-- perfect Shield day (plan completed with no early off). Personal Strict Mode
-- remains friction, not DRM.
-- =============================================================================

begin;

-- ----------------------------------------------------- 1. protection_events
create table if not exists public.protection_events (
    id uuid primary key default gen_random_uuid(),
    user_id uuid not null references public.profiles (id) on delete cascade,
    device_id uuid references public.devices (id) on delete set null,
    plan_id uuid references public.daily_plans (id) on delete set null,
    event_type text not null check (event_type in (
        'monitoring_disabled',
        'monitoring_rearmed',
        'bounded_break_started'
    )),
    reason_code text,
    pending_must_do integer not null default 0 check (pending_must_do between 0 and 50),
    remaining_focus_minutes integer not null default 0 check (remaining_focus_minutes between 0 and 2000),
    local_date date not null,
    timezone text not null default 'UTC',
    occurred_at timestamptz not null default now(),
    client_key text not null check (char_length(client_key) between 6 and 120),
    created_at timestamptz not null default now(),
    constraint protection_events_idempotent unique (user_id, client_key)
);

create index if not exists ix_protection_events_user_occurred
    on public.protection_events (user_id, occurred_at desc);
create index if not exists ix_protection_events_user_local_date
    on public.protection_events (user_id, local_date);

alter table public.protection_events enable row level security;

drop policy if exists protection_events_select on public.protection_events;
create policy protection_events_select on public.protection_events
    for select to authenticated
    using (user_id = auth.uid());

grant select on public.protection_events to authenticated;
revoke insert, update, delete on public.protection_events from authenticated;

-- ----------------------------------------------------- 2. record event RPC
create or replace function public.rpc_record_protection_event(
    p_device_id uuid,
    p_event_type text,
    p_reason_code text default null,
    p_pending_must_do integer default 0,
    p_remaining_focus_minutes integer default 0,
    p_occurred_at timestamptz default now(),
    p_client_key text default null,
    p_notify_partner boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_now timestamptz := now();
    v_occurred timestamptz;
    v_tz text := 'UTC';
    v_local_date date;
    v_plan_id uuid;
    v_pending integer;
    v_remaining integer;
    v_reason text;
    v_id uuid;
    v_partner_notified integer := 0;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_event_type is null or p_event_type not in (
        'monitoring_disabled', 'monitoring_rearmed', 'bounded_break_started'
    ) then
        raise exception 'invalid_event_type' using errcode = '22023';
    end if;
    if p_client_key is null or char_length(p_client_key) < 6 or char_length(p_client_key) > 120 then
        raise exception 'invalid_client_key' using errcode = '22023';
    end if;
    if p_device_id is not null and not exists (
        select 1 from public.devices
         where id = p_device_id and user_id = v_uid and status = 'active'
    ) then
        raise exception 'invalid_device' using errcode = '22023';
    end if;

    v_occurred := coalesce(p_occurred_at, v_now);
    if v_occurred > v_now + interval '5 minutes' then
        v_occurred := v_now;
    end if;
    if v_occurred < v_now - interval '14 days' then
        v_occurred := v_now - interval '14 days';
    end if;

    select coalesce(timezone, 'UTC') into v_tz
      from public.profiles where id = v_uid;
    if v_tz is null or char_length(v_tz) = 0 then
        v_tz := 'UTC';
    end if;
    v_local_date := (v_occurred at time zone v_tz)::date;

    select id into v_plan_id
      from public.daily_plans
     where user_id = v_uid and plan_date = v_local_date
     limit 1;

    v_pending := greatest(0, least(50, coalesce(p_pending_must_do, 0)));
    v_remaining := greatest(0, least(2000, coalesce(p_remaining_focus_minutes, 0)));
    v_reason := nullif(left(trim(coalesce(p_reason_code, '')), 40), '');

    insert into public.protection_events (
        user_id, device_id, plan_id, event_type, reason_code,
        pending_must_do, remaining_focus_minutes, local_date, timezone,
        occurred_at, client_key
    ) values (
        v_uid, p_device_id, v_plan_id, p_event_type, v_reason,
        v_pending, v_remaining, v_local_date, v_tz, v_occurred, p_client_key
    )
    on conflict (user_id, client_key) do nothing
    returning id into v_id;

    if v_id is null then
        return jsonb_build_object('recorded', false, 'duplicate', true, 'partnerNotified', 0);
    end if;

    -- Opt-in partner alert: only the first early off for the day's plan.
    if coalesce(p_notify_partner, false)
       and p_event_type = 'monitoring_disabled'
       and v_pending > 0
       and not exists (
           select 1 from public.protection_events pe
            where pe.user_id = v_uid
              and pe.id <> v_id
              and pe.event_type = 'monitoring_disabled'
              and pe.local_date = v_local_date
              and coalesce(pe.plan_id, '00000000-0000-0000-0000-000000000000'::uuid)
                  = coalesce(v_plan_id, '00000000-0000-0000-0000-000000000000'::uuid)
       )
    then
        insert into public.partner_cheers (from_user_id, to_user_id, message)
        select v_uid,
               case when ap.user_id = v_uid then ap.partner_user_id else ap.user_id end,
               left('⚠️ Bạn đồng hành đã tắt giám sát khi còn ' || v_pending || ' việc hôm nay.', 160)
          from public.accountability_partners ap
         where ap.status = 'accepted'
           and (ap.user_id = v_uid or ap.partner_user_id = v_uid)
           and (case when ap.user_id = v_uid then ap.partner_user_id else ap.user_id end) is not null;
        get diagnostics v_partner_notified = row_count;
    end if;

    return jsonb_build_object(
        'recorded', true,
        'duplicate', false,
        'partnerNotified', v_partner_notified
    );
end;
$$;

-- ----------------------------------------------------- 3. Shield bonus reason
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
        'chill_reset',
        'reward_redeem',
        'reward_refund',
        'admin_topup',
        'guard_shield_bonus'
    ));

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
        'flash_bounty', 'checkin_bonus', 'chill_reset',
        'reward_redeem', 'reward_refund', 'admin_topup', 'guard_shield_bonus'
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

-- ----------------------------------------------------- 4. claim Shield bonus
create or replace function public.rpc_claim_guard_shield_bonus()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_tz text := 'UTC';
    v_today date;
    v_plan public.daily_plans%rowtype;
    v_has_early boolean := false;
    v_res jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select coalesce(timezone, 'UTC') into v_tz
      from public.profiles where id = v_uid;
    if v_tz is null or char_length(v_tz) = 0 then
        v_tz := 'UTC';
    end if;
    v_today := (now() at time zone v_tz)::date;

    select * into v_plan
      from public.daily_plans
     where user_id = v_uid and plan_date = v_today
     limit 1;
    if not found then
        return jsonb_build_object('applied', false, 'coinsEarned', 0, 'reason', 'no_plan');
    end if;
    if v_plan.status <> 'completed' then
        return jsonb_build_object('applied', false, 'coinsEarned', 0, 'reason', 'plan_not_completed');
    end if;

    select exists (
        select 1 from public.protection_events pe
         where pe.user_id = v_uid
           and pe.event_type = 'monitoring_disabled'
           and pe.local_date = v_today
           and (pe.plan_id = v_plan.id or pe.plan_id is null)
    ) into v_has_early;

    if v_has_early then
        return jsonb_build_object('applied', false, 'coinsEarned', 0, 'reason', 'early_off');
    end if;

    v_res := public.rpc_coin_apply(
        25,
        'guard_shield_bonus',
        v_plan.id::text,
        'guard-shield:' || v_plan.id::text
    );

    return v_res || jsonb_build_object(
        'coinsEarned', case when coalesce((v_res->>'applied')::boolean, false) then 25 else 0 end,
        'reason', 'ok'
    );
end;
$$;

-- ----------------------------------------------------- 5. grants
revoke all on function public.rpc_record_protection_event(uuid, text, text, integer, integer, timestamptz, text, boolean) from public, anon;
revoke all on function public.rpc_claim_guard_shield_bonus() from public, anon;

grant execute on function public.rpc_record_protection_event(uuid, text, text, integer, integer, timestamptz, text, boolean) to authenticated;
grant execute on function public.rpc_claim_guard_shield_bonus() to authenticated;

commit;
