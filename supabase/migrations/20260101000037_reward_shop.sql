-- =============================================================================
-- FocusGate – 0037 Real-Life Reward Shop (đổi xu lấy món ngoài đời)
--
-- Biến xu GateBuddy thành cái van chặn chi tiêu vặt: muốn mua một món ngoài đời
-- (vd gói snack 5.000đ) thì phải đổi bằng xu đã cày được (mặc định 1 xu = 1đ).
--
-- Chốt cấu hình với chủ app:
--   * tỷ lệ 1 xu = 1đ (chỉnh được bằng rpc_reward_shop_set_ratio),
--   * KHÔNG có thời gian nguội: đổi xong là phiếu "đang chờ mua" ngay,
--   * KHÔNG hạn mức tuần: chỉ bị chặn bởi số xu thật đang có,
--   * KHÔNG bắt buộc phiên focus trong ngày.
--   (Thời gian nguội / hạn mức có thể bật lại sau bằng một migration nhỏ; cột
--    chưa thêm để schema khớp đúng hành vi đang chạy.)
--
-- Không có đồng nào chạy qua app: xu chỉ là "giấy phép" và phiếu là biên lai.
-- Mọi thay đổi số dư đi qua public.rpc_coin_apply (khoá for update + idempotency).
-- =============================================================================

begin;

-- ---------------------------------------------------------------- 1. settings
create table if not exists public.reward_shop_settings (
    user_id       uuid primary key references public.profiles (id) on delete cascade,
    coins_per_vnd integer not null default 1 check (coins_per_vnd between 1 and 20),
    updated_at    timestamptz not null default now()
);

-- ------------------------------------------------------------------- 2. items
create table if not exists public.reward_shop_items (
    id         uuid primary key default gen_random_uuid(),
    user_id    uuid not null references public.profiles (id) on delete cascade,
    title      text not null check (char_length(btrim(title)) between 1 and 80),
    emoji      text not null default '🎁' check (char_length(emoji) between 1 and 16),
    category   text not null default 'snack'
               check (category in ('snack', 'drink', 'fun', 'item', 'other')),
    price_vnd  integer not null check (price_vnd between 1 and 20000000),
    archived   boolean not null default false,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
);

create index if not exists ix_reward_shop_items_user
    on public.reward_shop_items (user_id, archived, created_at desc);

-- ------------------------------------------------------------- 3. redemptions
-- Snapshot the item at redeem time: editing or archiving an item must never
-- rewrite a receipt the user already paid coins for.
create table if not exists public.reward_redemptions (
    id              uuid primary key default gen_random_uuid(),
    user_id         uuid not null references public.profiles (id) on delete cascade,
    item_id         uuid references public.reward_shop_items (id) on delete set null,
    title           text not null,
    emoji           text not null,
    category        text not null,
    price_vnd       integer not null check (price_vnd >= 1),
    coins_charged   integer not null check (coins_charged >= 1),
    status          text not null default 'open'
                    check (status in ('open', 'bought', 'cancelled')),
    bought_at       timestamptz,
    cancelled_at    timestamptz,
    cancel_reason   text,
    idempotency_key text not null check (char_length(idempotency_key) between 4 and 200),
    created_at      timestamptz not null default now(),
    constraint reward_redemptions_idempotent unique (user_id, idempotency_key),
    constraint reward_redemptions_bought_has_stamp
        check (status <> 'bought' or bought_at is not null),
    constraint reward_redemptions_cancelled_has_stamp
        check (status <> 'cancelled' or cancelled_at is not null)
);

create index if not exists ix_reward_redemptions_user_created
    on public.reward_redemptions (user_id, created_at desc);

-- ------------------------------------------------------------ 4. RLS + grants
alter table public.reward_shop_settings enable row level security;
alter table public.reward_shop_items enable row level security;
alter table public.reward_redemptions enable row level security;

drop policy if exists reward_shop_settings_select on public.reward_shop_settings;
create policy reward_shop_settings_select on public.reward_shop_settings
    for select to authenticated using (user_id = auth.uid());

drop policy if exists reward_shop_items_select on public.reward_shop_items;
create policy reward_shop_items_select on public.reward_shop_items
    for select to authenticated using (user_id = auth.uid());

drop policy if exists reward_redemptions_select on public.reward_redemptions;
create policy reward_redemptions_select on public.reward_redemptions
    for select to authenticated using (user_id = auth.uid());

grant select on public.reward_shop_settings, public.reward_shop_items, public.reward_redemptions
    to authenticated;
revoke insert, update, delete
    on public.reward_shop_settings, public.reward_shop_items, public.reward_redemptions
    from authenticated;

-- ------------------------------------------------------- 5. new ledger reasons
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
        'reward_refund'
    ));

-- rpc_coin_apply keeps the same contract, with the two reward-shop reasons added.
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
        'reward_redeem', 'reward_refund'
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

-- ------------------------------------------------------------- 6. read model
-- Shared receipt shape so web + Android render the same fields.
create or replace function public.rpc_reward_shop_receipt_json(r public.reward_redemptions)
returns jsonb
language sql
stable
as $$
    select jsonb_build_object(
        'id', r.id,
        'itemId', r.item_id,
        'title', r.title,
        'emoji', r.emoji,
        'category', r.category,
        'priceVnd', r.price_vnd,
        'coinsCharged', r.coins_charged,
        'status', r.status,
        'boughtAtMs', case when r.bought_at is null then null
                           else (extract(epoch from r.bought_at) * 1000)::bigint end,
        'cancelledAtMs', case when r.cancelled_at is null then null
                              else (extract(epoch from r.cancelled_at) * 1000)::bigint end,
        'cancelReason', r.cancel_reason,
        'createdAtMs', (extract(epoch from r.created_at) * 1000)::bigint
    );
$$;

create or replace function public.rpc_reward_shop_get()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_ratio integer;
    v_wallet public.coin_wallets%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    insert into public.reward_shop_settings (user_id) values (v_uid)
    on conflict (user_id) do nothing;
    select coins_per_vnd into v_ratio from public.reward_shop_settings where user_id = v_uid;

    insert into public.coin_wallets (user_id) values (v_uid)
    on conflict (user_id) do nothing;
    select * into v_wallet from public.coin_wallets where user_id = v_uid;

    return jsonb_build_object(
        'coinsPerVnd', v_ratio,
        'balance', v_wallet.balance,
        'version', v_wallet.version,
        'items', coalesce((
            select jsonb_agg(jsonb_build_object(
                       'id', i.id,
                       'title', i.title,
                       'emoji', i.emoji,
                       'category', i.category,
                       'priceVnd', i.price_vnd,
                       'coins', greatest(1, ceil(i.price_vnd::numeric / v_ratio)::integer)
                   ) order by i.created_at desc)
              from public.reward_shop_items i
             where i.user_id = v_uid and not i.archived
        ), '[]'::jsonb),
        'openClaims', coalesce((
            select jsonb_agg(public.rpc_reward_shop_receipt_json(r) order by r.created_at desc)
              from public.reward_redemptions r
             where r.user_id = v_uid and r.status = 'open'
        ), '[]'::jsonb),
        'recentClaims', coalesce((
            select jsonb_agg(public.rpc_reward_shop_receipt_json(r) order by r.created_at desc)
              from (
                  select * from public.reward_redemptions
                   where user_id = v_uid and status <> 'open'
                   order by created_at desc
                   limit 20
              ) r
        ), '[]'::jsonb),
        'stats', jsonb_build_object(
            'coinsSpent', coalesce((
                select sum(r.coins_charged) from public.reward_redemptions r
                 where r.user_id = v_uid and r.status <> 'cancelled'
            ), 0),
            'vndSpent', coalesce((
                select sum(r.price_vnd) from public.reward_redemptions r
                 where r.user_id = v_uid and r.status <> 'cancelled'
            ), 0),
            'coinsThisMonth', coalesce((
                select sum(r.coins_charged) from public.reward_redemptions r
                 where r.user_id = v_uid and r.status <> 'cancelled'
                   and r.created_at >= date_trunc('month', now())
            ), 0),
            'boughtCount', (
                select count(*)::integer from public.reward_redemptions r
                 where r.user_id = v_uid and r.status = 'bought'
            ),
            'cancelledCount', (
                select count(*)::integer from public.reward_redemptions r
                 where r.user_id = v_uid and r.status = 'cancelled'
            )
        )
    );
end;
$$;

-- ------------------------------------------------------------ 7. catalog CRUD
create or replace function public.rpc_reward_shop_upsert_item(
    p_id uuid,
    p_title text,
    p_emoji text,
    p_category text,
    p_price_vnd integer
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_title text := btrim(coalesce(p_title, ''));
    v_emoji text := coalesce(nullif(btrim(coalesce(p_emoji, '')), ''), '🎁');
    v_category text := coalesce(nullif(btrim(coalesce(p_category, '')), ''), 'snack');
    v_item public.reward_shop_items%rowtype;
    v_active integer;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if char_length(v_title) < 1 or char_length(v_title) > 80 then
        raise exception 'invalid_title' using errcode = '22023';
    end if;
    if p_price_vnd is null or p_price_vnd < 1 or p_price_vnd > 20000000 then
        raise exception 'invalid_price' using errcode = '22023';
    end if;
    if v_category not in ('snack', 'drink', 'fun', 'item', 'other') then
        raise exception 'invalid_category' using errcode = '22023';
    end if;

    if p_id is null then
        select count(*)::integer into v_active
          from public.reward_shop_items
         where user_id = v_uid and not archived;
        if v_active >= 60 then
            raise exception 'too_many_items' using errcode = '22023';
        end if;

        insert into public.reward_shop_items (user_id, title, emoji, category, price_vnd)
        values (v_uid, v_title, v_emoji, v_category, p_price_vnd)
        returning * into v_item;
    else
        update public.reward_shop_items
           set title = v_title,
               emoji = v_emoji,
               category = v_category,
               price_vnd = p_price_vnd,
               updated_at = now()
         where id = p_id and user_id = v_uid
         returning * into v_item;
        if v_item.id is null then
            raise exception 'item_not_found' using errcode = '22023';
        end if;
    end if;

    return jsonb_build_object(
        'id', v_item.id,
        'title', v_item.title,
        'emoji', v_item.emoji,
        'category', v_item.category,
        'priceVnd', v_item.price_vnd,
        'archived', v_item.archived
    );
end;
$$;

create or replace function public.rpc_reward_shop_archive_item(p_id uuid, p_archived boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_item public.reward_shop_items%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    update public.reward_shop_items
       set archived = coalesce(p_archived, true), updated_at = now()
     where id = p_id and user_id = v_uid
     returning * into v_item;
    if v_item.id is null then
        raise exception 'item_not_found' using errcode = '22023';
    end if;
    return jsonb_build_object('id', v_item.id, 'archived', v_item.archived);
end;
$$;

create or replace function public.rpc_reward_shop_set_ratio(p_coins_per_vnd integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_ratio integer := least(20, greatest(1, coalesce(p_coins_per_vnd, 1)));
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    insert into public.reward_shop_settings (user_id, coins_per_vnd, updated_at)
    values (v_uid, v_ratio, now())
    on conflict (user_id)
    do update set coins_per_vnd = excluded.coins_per_vnd, updated_at = now();
    return jsonb_build_object('coinsPerVnd', v_ratio);
end;
$$;

-- ----------------------------------------------------------------- 8. redeem
create or replace function public.rpc_reward_shop_redeem(
    p_item_id uuid,
    p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_item public.reward_shop_items%rowtype;
    v_ratio integer;
    v_coins integer;
    v_existing public.reward_redemptions%rowtype;
    v_receipt public.reward_redemptions%rowtype;
    v_wallet jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    if p_idempotency_key is null or char_length(p_idempotency_key) < 4 then
        raise exception 'invalid_idempotency_key' using errcode = '22023';
    end if;

    -- Replay of a request whose response was lost: same receipt, no second debit.
    select * into v_existing from public.reward_redemptions
     where user_id = v_uid and idempotency_key = p_idempotency_key;
    if found then
        return jsonb_build_object(
            'balance', (select balance from public.coin_wallets where user_id = v_uid),
            'coinsCharged', v_existing.coins_charged,
            'applied', false,
            'redemption', public.rpc_reward_shop_receipt_json(v_existing)
        );
    end if;

    select * into v_item from public.reward_shop_items
     where id = p_item_id and user_id = v_uid and not archived;
    if not found then
        raise exception 'item_not_found' using errcode = '22023';
    end if;

    insert into public.reward_shop_settings (user_id) values (v_uid)
    on conflict (user_id) do nothing;
    select coins_per_vnd into v_ratio from public.reward_shop_settings where user_id = v_uid;

    -- 5.000đ at 1 xu/đ => 5.000 xu; ceil() keeps tiny prices from costing 0.
    v_coins := greatest(1, ceil(v_item.price_vnd::numeric / v_ratio)::integer);

    v_wallet := public.rpc_coin_apply(
        -v_coins,
        'reward_redeem',
        v_item.id::text,
        p_idempotency_key
    );

    insert into public.reward_redemptions (
        user_id, item_id, title, emoji, category, price_vnd, coins_charged, idempotency_key
    )
    values (
        v_uid, v_item.id, v_item.title, v_item.emoji, v_item.category,
        v_item.price_vnd, v_coins, p_idempotency_key
    )
    returning * into v_receipt;

    return jsonb_build_object(
        'balance', (v_wallet ->> 'balance')::integer,
        'version', (v_wallet ->> 'version')::bigint,
        'updatedAtMs', (v_wallet ->> 'updatedAtMs')::bigint,
        'coinsCharged', v_coins,
        'applied', (v_wallet ->> 'applied')::boolean,
        'redemption', public.rpc_reward_shop_receipt_json(v_receipt)
    );
end;
$$;

-- ------------------------------------------------------------ 9. bought/cancel
create or replace function public.rpc_reward_shop_mark_bought(p_redemption_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_row public.reward_redemptions%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select * into v_row from public.reward_redemptions
     where id = p_redemption_id and user_id = v_uid
     for update;
    if not found then
        raise exception 'redemption_not_found' using errcode = '22023';
    end if;
    if v_row.status = 'bought' then
        return jsonb_build_object('applied', false, 'redemption', public.rpc_reward_shop_receipt_json(v_row));
    end if;
    if v_row.status <> 'open' then
        raise exception 'redemption_not_open' using errcode = '22023';
    end if;

    update public.reward_redemptions
       set status = 'bought', bought_at = now()
     where id = v_row.id
     returning * into v_row;

    return jsonb_build_object('applied', true, 'redemption', public.rpc_reward_shop_receipt_json(v_row));
end;
$$;

create or replace function public.rpc_reward_shop_cancel(
    p_redemption_id uuid,
    p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_row public.reward_redemptions%rowtype;
    v_wallet jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select * into v_row from public.reward_redemptions
     where id = p_redemption_id and user_id = v_uid
     for update;
    if not found then
        raise exception 'redemption_not_found' using errcode = '22023';
    end if;
    if v_row.status = 'bought' then
        raise exception 'redemption_already_bought' using errcode = '22023';
    end if;
    if v_row.status = 'cancelled' then
        return jsonb_build_object(
            'balance', (select balance from public.coin_wallets where user_id = v_uid),
            'refunded', 0,
            'applied', false,
            'redemption', public.rpc_reward_shop_receipt_json(v_row)
        );
    end if;

    update public.reward_redemptions
       set status = 'cancelled',
           cancelled_at = now(),
           cancel_reason = nullif(btrim(coalesce(p_reason, '')), '')
     where id = v_row.id
     returning * into v_row;

    -- Refund exactly once: the ledger key is derived from the receipt id, so a
    -- retried cancel can never mint coins twice.
    v_wallet := public.rpc_coin_apply(
        v_row.coins_charged,
        'reward_refund',
        v_row.id::text,
        'refund:' || v_row.id::text
    );

    return jsonb_build_object(
        'balance', (v_wallet ->> 'balance')::integer,
        'refunded', v_row.coins_charged,
        'applied', true,
        'redemption', public.rpc_reward_shop_receipt_json(v_row)
    );
end;
$$;

-- ------------------------------------------------------------------ 10. grants
revoke all on function public.rpc_reward_shop_get() from public, anon;
revoke all on function public.rpc_reward_shop_receipt_json(public.reward_redemptions) from public, anon, authenticated;
revoke all on function public.rpc_reward_shop_upsert_item(uuid, text, text, text, integer) from public, anon;
revoke all on function public.rpc_reward_shop_archive_item(uuid, boolean) from public, anon;
revoke all on function public.rpc_reward_shop_set_ratio(integer) from public, anon;
revoke all on function public.rpc_reward_shop_redeem(uuid, text) from public, anon;
revoke all on function public.rpc_reward_shop_mark_bought(uuid) from public, anon;
revoke all on function public.rpc_reward_shop_cancel(uuid, text) from public, anon;

grant execute on function public.rpc_reward_shop_get() to authenticated;
grant execute on function public.rpc_reward_shop_upsert_item(uuid, text, text, text, integer) to authenticated;
grant execute on function public.rpc_reward_shop_archive_item(uuid, boolean) to authenticated;
grant execute on function public.rpc_reward_shop_set_ratio(integer) to authenticated;
grant execute on function public.rpc_reward_shop_redeem(uuid, text) to authenticated;
grant execute on function public.rpc_reward_shop_mark_bought(uuid) to authenticated;
grant execute on function public.rpc_reward_shop_cancel(uuid, text) to authenticated;

commit;

-- =============================================================================
-- Rollback (chạy tay nếu cần quay lại; migration cũ không bị sửa):
--
-- begin;
--   drop function if exists public.rpc_reward_shop_cancel(uuid, text);
--   drop function if exists public.rpc_reward_shop_mark_bought(uuid);
--   drop function if exists public.rpc_reward_shop_redeem(uuid, text);
--   drop function if exists public.rpc_reward_shop_set_ratio(integer);
--   drop function if exists public.rpc_reward_shop_archive_item(uuid, boolean);
--   drop function if exists public.rpc_reward_shop_upsert_item(uuid, text, text, text, integer);
--   drop function if exists public.rpc_reward_shop_get();
--   drop function if exists public.rpc_reward_shop_receipt_json(public.reward_redemptions);
--   drop table if exists public.reward_redemptions;
--   drop table if exists public.reward_shop_items;
--   drop table if exists public.reward_shop_settings;
--   -- Sổ cái: xoá 2 reason mới rồi siết lại constraint (chỉ chạy khi không còn dòng nào)
--   delete from public.coin_ledger where reason in ('reward_redeem', 'reward_refund');
--   alter table public.coin_ledger drop constraint if exists coin_ledger_reason_check;
--   alter table public.coin_ledger add constraint coin_ledger_reason_check check (reason in (
--       'tai_xiu_bet','tai_xiu_payout','daily_chest','task_reward','crate_open','decor_purchase',
--       'quick_play','morning_chest','local_wallet_migration','focus_session','plan_complete',
--       'health_goal','distraction_resist','micro_step','boss_defeat','flash_bounty',
--       'checkin_bonus','chill_reset'));
-- commit;
-- =============================================================================
