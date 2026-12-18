-- =============================================================================
-- FocusGate – 0036 Tài Xỉu dice integrity
--
-- A round is exactly three six-sided dice: total = d1 + d2 + d3 and
-- result = 'tai' when total >= 11 else 'xiu'. The client draws whatever faces the
-- server returns, so if a stored row (or an old settle path) disagree with its own
-- dice the player sees one outcome and is paid for another. This migration makes
-- the faces the single source of truth, on write and on settle.
-- =============================================================================

begin;

-- Rows written before this migration are left alone (NOT VALID keeps them), but every
-- new insert or update must hold three real faces whose sum and side agree.
alter table public.tai_xiu_rounds
    drop constraint if exists tai_xiu_rounds_dice_faces_valid;
alter table public.tai_xiu_rounds
    add constraint tai_xiu_rounds_dice_faces_valid
    check (
        dice[1] between 1 and 6
        and dice[2] between 1 and 6
        and dice[3] between 1 and 6
    ) not valid;

alter table public.tai_xiu_rounds
    drop constraint if exists tai_xiu_rounds_total_matches_dice;
alter table public.tai_xiu_rounds
    add constraint tai_xiu_rounds_total_matches_dice
    check (total = dice[1] + dice[2] + dice[3]) not valid;

alter table public.tai_xiu_rounds
    drop constraint if exists tai_xiu_rounds_result_matches_total;
alter table public.tai_xiu_rounds
    add constraint tai_xiu_rounds_result_matches_total
    check (result = case when total >= 11 then 'tai' else 'xiu' end) not valid;

-- Settling recomputes total/result/won from the stored faces instead of trusting them,
-- so a payout can never follow a stale or tampered total.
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
    v_total integer;
    v_result text;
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
    -- The three faces stored with the round are the only source of truth.
    if v_round.dice[1] not between 1 and 6
       or v_round.dice[2] not between 1 and 6
       or v_round.dice[3] not between 1 and 6 then
        raise exception 'invalid_dice' using errcode = '22023';
    end if;

    insert into public.coin_wallets (user_id) values (v_uid)
    on conflict (user_id) do nothing;
    select * into v_wallet from public.coin_wallets where user_id = v_uid for update;
    if v_wallet.balance < p_stake then
        raise exception 'insufficient_coins' using errcode = '22023';
    end if;

    v_total := v_round.dice[1] + v_round.dice[2] + v_round.dice[3];
    v_result := case when v_total >= 11 then 'tai' else 'xiu' end;
    v_won := v_result = p_side;
    v_payout := case when v_won then p_stake * 2 else 0 end;

    update public.coin_wallets
       set balance = balance - p_stake + v_payout,
           version = version + 1,
           updated_at = now()
     where user_id = v_uid
     returning * into v_wallet;

    update public.tai_xiu_rounds
       set side = p_side,
           stake = p_stake,
           total = v_total,
           result = v_result,
           status = 'settled',
           settled_at = now()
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

revoke all on function public.rpc_tai_xiu_bet(uuid, text, integer, text) from public, anon;
grant execute on function public.rpc_tai_xiu_bet(uuid, text, integer, text) to authenticated;

commit;
