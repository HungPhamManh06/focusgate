-- Admin/test coin top-up: set the caller's wallet balance to an arbitrary
-- value. This is intended for admin/testing flows only.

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
        'admin_topup'
    ));

create or replace function public.rpc_coin_set_balance(
    p_balance integer,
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
    v_delta integer;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_idempotency_key is null or char_length(p_idempotency_key) < 4 then
        raise exception 'invalid_idempotency_key' using errcode = '22023';
    end if;
    if p_balance is null or p_balance < 0 or p_balance > 100000000 then
        raise exception 'invalid_balance' using errcode = '22023';
    end if;

    insert into public.coin_wallets (user_id) values (v_uid)
    on conflict (user_id) do nothing;

    select * into v_existing
      from public.coin_ledger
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
    v_delta := p_balance - v_wallet.balance;

    update public.coin_wallets
       set balance = p_balance,
           version = version + 1,
           updated_at = now()
     where user_id = v_uid
     returning * into v_wallet;

    insert into public.coin_ledger (user_id, delta, reason, ref_id, idempotency_key)
    values (v_uid, v_delta, 'admin_topup', 'admin', p_idempotency_key)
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

revoke all on function public.rpc_coin_set_balance(integer, text) from public, anon;
grant execute on function public.rpc_coin_set_balance(integer, text) to authenticated;
