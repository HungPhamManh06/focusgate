-- =============================================================================
-- FocusGate – 0034 Shared coin wallet (GateBuddy room coins)
--
-- One coin balance per account so desktop web, the web page inside the Android
-- WebView and native Android share the same wallet. All writes go through
-- SECURITY DEFINER RPCs; the dice game is settled on the server.
-- =============================================================================

begin;

create table if not exists public.coin_wallets (
    user_id    uuid primary key references public.profiles (id) on delete cascade,
    balance    integer not null default 25 check (balance >= 0),
    version    bigint not null default 1,
    updated_at timestamptz not null default now()
);

create table if not exists public.coin_ledger (
    id              uuid primary key default gen_random_uuid(),
    user_id         uuid not null references public.profiles (id) on delete cascade,
    delta           integer not null,
    reason          text not null check (reason in (
                        'tai_xiu_bet',
                        'tai_xiu_payout',
                        'daily_chest',
                        'task_reward',
                        'crate_open',
                        'decor_purchase',
                        'quick_play',
                        'morning_chest',
                        'local_wallet_migration'
                    )),
    ref_id          text,
    idempotency_key text not null check (char_length(idempotency_key) between 4 and 200),
    created_at      timestamptz not null default now(),
    constraint coin_ledger_delta_nonzero check (delta <> 0 or reason = 'local_wallet_migration'),
    constraint coin_ledger_idempotent unique (user_id, idempotency_key)
);

create index if not exists ix_coin_ledger_user_created
    on public.coin_ledger (user_id, created_at desc);

create table if not exists public.tai_xiu_rounds (
    id         uuid primary key default gen_random_uuid(),
    user_id    uuid not null references public.profiles (id) on delete cascade,
    dice       smallint[] not null check (array_length(dice, 1) = 3),
    total      smallint not null check (total between 3 and 18),
    result     text not null check (result in ('tai', 'xiu')),
    side       text check (side is null or side in ('tai', 'xiu')),
    stake      integer check (stake is null or stake >= 1),
    status     text not null default 'open' check (status in ('open', 'settled')),
    opens_at   timestamptz not null,
    settled_at timestamptz,
    created_at timestamptz not null default now()
);

create index if not exists ix_tai_xiu_rounds_user_created
    on public.tai_xiu_rounds (user_id, created_at desc);

alter table public.coin_wallets enable row level security;
alter table public.coin_ledger enable row level security;
alter table public.tai_xiu_rounds enable row level security;

drop policy if exists coin_wallets_select on public.coin_wallets;
create policy coin_wallets_select on public.coin_wallets
    for select to authenticated using (user_id = auth.uid());

drop policy if exists coin_ledger_select on public.coin_ledger;
create policy coin_ledger_select on public.coin_ledger
    for select to authenticated using (user_id = auth.uid());

drop policy if exists tai_xiu_rounds_select on public.tai_xiu_rounds;
create policy tai_xiu_rounds_select on public.tai_xiu_rounds
    for select to authenticated using (user_id = auth.uid());

grant select on public.coin_wallets, public.coin_ledger, public.tai_xiu_rounds to authenticated;
revoke insert, update, delete on public.coin_wallets, public.coin_ledger, public.tai_xiu_rounds from authenticated;

-- Internal helper: apply a coin delta inside the caller's transaction.
-- Not executable by clients; only the validated RPCs below call it.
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
        'local_wallet_migration'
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

create or replace function public.rpc_coin_wallet_get()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_wallet public.coin_wallets%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    insert into public.coin_wallets (user_id) values (v_uid)
    on conflict (user_id) do nothing;
    select * into v_wallet from public.coin_wallets where user_id = v_uid;
    return jsonb_build_object(
        'balance', v_wallet.balance,
        'version', v_wallet.version,
        'updatedAtMs', (extract(epoch from v_wallet.updated_at) * 1000)::bigint
    );
end;
$$;

create or replace function public.rpc_coin_migrate_local(
    p_local_balance integer,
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
    v_has_migrated boolean;
    v_amount integer;
    v_result jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    insert into public.coin_wallets (user_id) values (v_uid)
    on conflict (user_id) do nothing;

    select exists(
        select 1 from public.coin_ledger
         where user_id = v_uid and reason = 'local_wallet_migration'
    ) into v_has_migrated;

    if v_has_migrated then
        select * into v_wallet from public.coin_wallets where user_id = v_uid;
        return jsonb_build_object(
            'balance', v_wallet.balance,
            'version', v_wallet.version,
            'updatedAtMs', (extract(epoch from v_wallet.updated_at) * 1000)::bigint,
            'applied', false
        );
    end if;

    -- Cap imported local coins (first migration only) so a tampered local file
    -- cannot mint huge balances.
    v_amount := greatest(0, least(coalesce(p_local_balance, 0), 5000));

    select * into v_wallet from public.coin_wallets where user_id = v_uid for update;
    v_amount := v_amount - v_wallet.balance;
    if v_amount < 0 then
        -- Server default is already higher than the local wallet: keep server balance.
        update public.coin_wallets set version = version + 1, updated_at = now()
         where user_id = v_uid returning * into v_wallet;
    else
        update public.coin_wallets
           set balance = balance + v_amount,
               version = version + 1,
               updated_at = now()
         where user_id = v_uid
         returning * into v_wallet;
    end if;

    insert into public.coin_ledger (user_id, delta, reason, ref_id, idempotency_key)
    values (v_uid, v_amount, 'local_wallet_migration', 'initial', p_idempotency_key)
    on conflict (user_id, idempotency_key) do nothing;

    select * into v_wallet from public.coin_wallets where user_id = v_uid;
    return jsonb_build_object(
        'balance', v_wallet.balance,
        'version', v_wallet.version,
        'updatedAtMs', (extract(epoch from v_wallet.updated_at) * 1000)::bigint,
        'applied', true
    );
end;
$$;

create or replace function public.rpc_tai_xiu_start()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_d1 integer := 1 + floor(random() * 6)::integer;
    v_d2 integer := 1 + floor(random() * 6)::integer;
    v_d3 integer := 1 + floor(random() * 6)::integer;
    v_total integer;
    v_result text;
    v_round public.tai_xiu_rounds%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if v_d1 > 6 then v_d1 := 6; end if;
    if v_d2 > 6 then v_d2 := 6; end if;
    if v_d3 > 6 then v_d3 := 6; end if;
    v_total := v_d1 + v_d2 + v_d3;
    v_result := case when v_total >= 11 then 'tai' else 'xiu' end;

    insert into public.tai_xiu_rounds (user_id, dice, total, result, opens_at)
    values (v_uid, array[v_d1, v_d2, v_d3]::smallint[], v_total, v_result, now() + interval '15 seconds')
    returning * into v_round;

    return jsonb_build_object(
        'roundId', v_round.id,
        'opensAtMs', (extract(epoch from v_round.opens_at) * 1000)::bigint
    );
end;
$$;

create or replace function public.rpc_tai_xiu_bet(
    p_round_id uuid,
    p_side text,
    p_stake integer,
    p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_round public.tai_xiu_rounds%rowtype;
    v_wallet public.coin_wallets%rowtype;
    v_won boolean;
    v_payout integer := 0;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_side not in ('tai', 'xiu') then
        raise exception 'invalid_side' using errcode = '22023';
    end if;
    if p_stake is null or p_stake < 1 then
        raise exception 'invalid_stake' using errcode = '22023';
    end if;
    if p_idempotency_key is null or char_length(p_idempotency_key) < 4 then
        raise exception 'invalid_idempotency_key' using errcode = '22023';
    end if;

    select * into v_round from public.tai_xiu_rounds
     where id = p_round_id and user_id = v_uid
     for update;
    if not found then
        raise exception 'round_not_found' using errcode = '22023';
    end if;
    if v_round.status <> 'open' then
        raise exception 'round_already_settled' using errcode = '22023';
    end if;
    if now() < v_round.opens_at then
        raise exception 'round_locked' using errcode = '22023';
    end if;

    insert into public.coin_wallets (user_id) values (v_uid)
    on conflict (user_id) do nothing;
    select * into v_wallet from public.coin_wallets where user_id = v_uid for update;
    if v_wallet.balance < p_stake then
        raise exception 'insufficient_coins' using errcode = '22023';
    end if;

    v_won := v_round.result = p_side;
    v_payout := case when v_won then p_stake * 2 else 0 end;

    update public.coin_wallets
       set balance = balance - p_stake + v_payout,
           version = version + 1,
           updated_at = now()
     where user_id = v_uid
     returning * into v_wallet;

    update public.tai_xiu_rounds
       set side = p_side, stake = p_stake, status = 'settled', settled_at = now()
     where id = v_round.id
     returning * into v_round;

    insert into public.coin_ledger (user_id, delta, reason, ref_id, idempotency_key)
    values (v_uid, -p_stake, 'tai_xiu_bet', v_round.id::text, p_idempotency_key);
    if v_payout > 0 then
        insert into public.coin_ledger (user_id, delta, reason, ref_id, idempotency_key)
        values (v_uid, v_payout, 'tai_xiu_payout', v_round.id::text, p_idempotency_key || '-payout');
    end if;

    return jsonb_build_object(
        'dice', to_jsonb(v_round.dice),
        'total', v_round.total,
        'result', v_round.result,
        'side', p_side,
        'stake', p_stake,
        'won', v_won,
        'payout', v_payout,
        'net', v_payout - p_stake,
        'balance', v_wallet.balance,
        'version', v_wallet.version,
        'updatedAtMs', (extract(epoch from v_wallet.updated_at) * 1000)::bigint
    );
end;
$$;

revoke all on function public.rpc_coin_wallet_get() from public, anon;
revoke all on function public.rpc_coin_migrate_local(integer, text) from public, anon;
revoke all on function public.rpc_tai_xiu_start() from public, anon;
revoke all on function public.rpc_tai_xiu_bet(uuid, text, integer, text) from public, anon;

grant execute on function public.rpc_coin_wallet_get() to authenticated;
grant execute on function public.rpc_coin_migrate_local(integer, text) to authenticated;
grant execute on function public.rpc_tai_xiu_start() to authenticated;
grant execute on function public.rpc_tai_xiu_bet(uuid, text, integer, text) to authenticated;

commit;
