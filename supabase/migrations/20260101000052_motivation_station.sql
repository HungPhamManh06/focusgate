-- =============================================================================
-- FocusGate – 0052 Motivation Station (trạm động lực)
--
-- Nơi lưu lại những video / ảnh / câu nói truyền cảm hứng (YouTube, TikTok,
-- Facebook, Instagram, link ảnh) để mở lại đúng lúc cần, thay vì trôi mất
-- trong feed. Kèm theo: thẻ nhắc 1 lần/ngày khi mở phòng, sau phiên focus và
-- từ nút "thèm mua gì đó" trong Đổi thưởng ngoài đời.
--
-- Chốt cấu hình với chủ app:
--   * nội dung v1 = DÁN LINK (không upload) ⇒ không tốn dung lượng Supabase,
--   * upload ẢNH (phase 6) dùng bucket private `motivation-media` dựng ngay
--     trong file này, giới hạn 5 MB/ảnh và 500 MB tổng/người dùng,
--   * chỉ mình chủ tài khoản thấy nội dung của mình (RLS theo user),
--   * video luôn là link (YouTube nhúng được; TikTok/FB/IG chỉ mở ngoài).
--
-- Không có ghi trực tiếp: client chỉ `select` được bảng; mọi thay đổi đi qua
-- RPC `security definer` bên dưới.
-- =============================================================================

begin;

-- ---------------------------------------------------------------- 1. items
create table if not exists public.motivation_items (
    id             uuid primary key default gen_random_uuid(),
    user_id        uuid not null references public.profiles (id) on delete cascade,
    title          text not null check (char_length(btrim(title)) between 1 and 120),
    -- Link (https) hoặc file đã upload: đúng một trong hai, không bao giờ cả hai.
    url            text,
    storage_path   text,
    kind           text not null check (kind in ('video', 'image', 'link')),
    provider       text not null default 'other'
                   check (provider in ('youtube', 'tiktok', 'facebook', 'instagram', 'upload', 'other')),
    note           text,
    tags           text[] not null default '{}'::text[],
    pinned         boolean not null default false,
    archived       boolean not null default false,
    view_count     integer not null default 0 check (view_count >= 0),
    last_viewed_at timestamptz,
    created_at     timestamptz not null default now(),
    updated_at     timestamptz not null default now(),
    constraint motivation_items_source check (
        (url is not null and url ~* '^https://' and char_length(url) <= 2048)
        or (
            storage_path is not null
            and storage_path ~ '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$'
        )
    ),
    constraint motivation_items_note_len check (note is null or char_length(note) <= 500),
    constraint motivation_items_tags_len check (cardinality(tags) <= 8),
    constraint motivation_items_upload_is_image check (
        storage_path is null or (kind = 'image' and provider = 'upload' and url is null)
    )
);

create index if not exists ix_motivation_items_user
    on public.motivation_items (user_id, archived, pinned desc, created_at desc);

create index if not exists ix_motivation_items_tags
    on public.motivation_items using gin (tags);

-- One row per link / per uploaded file: pasting the same URL twice is refused.
create unique index if not exists ux_motivation_items_url
    on public.motivation_items (user_id, url)
    where url is not null;

create unique index if not exists ux_motivation_items_storage_path
    on public.motivation_items (user_id, storage_path)
    where storage_path is not null;

-- ------------------------------------------------------------- 2. settings
create table if not exists public.motivation_settings (
    user_id            uuid primary key references public.profiles (id) on delete cascade,
    nudge_enabled      boolean not null default true,
    last_nudge_on      date,
    last_nudge_item_id uuid references public.motivation_items (id) on delete set null,
    updated_at         timestamptz not null default now()
);

-- ------------------------------------------------------------ 3. RLS + grants
alter table public.motivation_items enable row level security;
alter table public.motivation_settings enable row level security;

drop policy if exists motivation_items_select on public.motivation_items;
create policy motivation_items_select on public.motivation_items
    for select to authenticated using (user_id = auth.uid());

drop policy if exists motivation_settings_select on public.motivation_settings;
create policy motivation_settings_select on public.motivation_settings
    for select to authenticated using (user_id = auth.uid());

grant select on public.motivation_items, public.motivation_settings to authenticated;
revoke insert, update, delete on public.motivation_items, public.motivation_settings from authenticated;

-- ------------------------------------------------------------ 4. item shape
create or replace function public.rpc_motivation_item_json(r public.motivation_items)
returns jsonb
language sql
stable
as $$
    select jsonb_build_object(
        'id', r.id,
        'title', r.title,
        'url', r.url,
        'storagePath', r.storage_path,
        'kind', r.kind,
        'provider', r.provider,
        'note', r.note,
        'tags', to_jsonb(r.tags),
        'pinned', r.pinned,
        'viewCount', r.view_count,
        'lastViewedAtMs', case when r.last_viewed_at is null then null
                              else (extract(epoch from r.last_viewed_at) * 1000)::bigint end,
        'createdAtMs', (extract(epoch from r.created_at) * 1000)::bigint
    );
$$;

-- ---------------------------------------------------------------- 5. read
create or replace function public.rpc_motivation_get(
    p_kind text default null,
    p_tag text default null,
    p_query text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_kind text := nullif(btrim(coalesce(p_kind, '')), '');
    v_tag text := nullif(lower(btrim(coalesce(p_tag, ''))), '');
    v_query text := nullif(btrim(coalesce(p_query, '')), '');
    v_items jsonb;
    v_stats jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select coalesce(
               jsonb_agg(public.rpc_motivation_item_json(i) order by i.pinned desc, i.created_at desc),
               '[]'::jsonb
           )
      into v_items
      from public.motivation_items i
     where i.user_id = v_uid
       and not i.archived
       and (v_kind is null or i.kind = v_kind)
       and (v_tag is null or v_tag = any (i.tags))
       and (
           v_query is null
           or i.title ilike '%' || v_query || '%'
           or coalesce(i.note, '') ilike '%' || v_query || '%'
       );

    select jsonb_build_object(
               'total', count(*)::integer,
               'videos', (count(*) filter (where m.kind = 'video'))::integer,
               'images', (count(*) filter (where m.kind = 'image'))::integer,
               'links', (count(*) filter (where m.kind = 'link'))::integer,
               'pinned', (count(*) filter (where m.pinned))::integer,
               'views', coalesce(sum(m.view_count), 0)::integer,
               'lastViewedAtMs', case
                                     when max(m.last_viewed_at) is null then null
                                     else (extract(epoch from max(m.last_viewed_at)) * 1000)::bigint
                                 end,
               'tags', coalesce((
                   select jsonb_agg(distinct t order by t)
                     from public.motivation_items x
                     cross join unnest(x.tags) as t
                    where x.user_id = v_uid and not x.archived
               ), '[]'::jsonb)
           )
      into v_stats
      from public.motivation_items m
     where m.user_id = v_uid
       and not m.archived;

    return jsonb_build_object('items', v_items, 'stats', v_stats);
end;
$$;

-- --------------------------------------------------------------- 6. upsert
create or replace function public.rpc_motivation_upsert_item(
    p_id uuid,
    p_title text,
    p_url text,
    p_kind text,
    p_provider text,
    p_note text,
    p_tags text[],
    p_pinned boolean,
    p_storage_path text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_title text := btrim(coalesce(p_title, ''));
    v_url text := nullif(btrim(coalesce(p_url, '')), '');
    v_storage text := nullif(btrim(coalesce(p_storage_path, '')), '');
    v_kind text := coalesce(nullif(btrim(coalesce(p_kind, '')), ''), 'link');
    v_provider text := coalesce(nullif(btrim(coalesce(p_provider, '')), ''), 'other');
    v_note text := nullif(btrim(coalesce(p_note, '')), '');
    v_tags text[];
    v_item public.motivation_items%rowtype;
    v_active integer;
    v_dupe uuid;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    if char_length(v_title) < 1 or char_length(v_title) > 120 then
        raise exception 'invalid_title' using errcode = '22023';
    end if;
    if v_note is not null and char_length(v_note) > 500 then
        raise exception 'invalid_note' using errcode = '22023';
    end if;
    if v_kind not in ('video', 'image', 'link') then
        raise exception 'invalid_kind' using errcode = '22023';
    end if;
    if v_provider not in ('youtube', 'tiktok', 'facebook', 'instagram', 'upload', 'other') then
        raise exception 'invalid_provider' using errcode = '22023';
    end if;

    -- Link ≤> https; file ≤> path trong bucket của chính mình. Không nhận cả hai.
    if v_url is not null and v_storage is not null then
        raise exception 'invalid_source' using errcode = '22023';
    end if;
    if v_url is null and v_storage is null then
        raise exception 'invalid_url' using errcode = '22023';
    end if;
    if v_url is not null then
        if v_url !~* '^https://' or char_length(v_url) > 2048 then
            raise exception 'invalid_url' using errcode = '22023';
        end if;
    end if;
    if v_storage is not null then
        if v_storage !~ ('^' || v_uid::text || '/[A-Za-z0-9][A-Za-z0-9._/-]{0,199}$') then
            raise exception 'invalid_storage_path' using errcode = '22023';
        end if;
        if v_kind <> 'image' or v_provider <> 'upload' then
            raise exception 'invalid_source' using errcode = '22023';
        end if;
    end if;

    -- Tag: trim, lowercase, bỏ rỗng, tối đa 8 thẻ × 20 ký tự.
    select coalesce(array_agg(distinct lower(btrim(t))), '{}'::text[])
      into v_tags
      from unnest(coalesce(p_tags, '{}'::text[])) as t
     where btrim(t) <> '';
    if cardinality(v_tags) > 8 then
        raise exception 'too_many_tags' using errcode = '22023';
    end if;
    if exists (select 1 from unnest(v_tags) as t where char_length(t) > 20) then
        raise exception 'invalid_tag' using errcode = '22023';
    end if;

    select id into v_dupe
      from public.motivation_items
     where user_id = v_uid
       and (p_id is null or id <> p_id)
       and (
           (v_url is not null and url = v_url)
           or (v_storage is not null and storage_path = v_storage)
       )
     limit 1;
    if v_dupe is not null then
        raise exception 'duplicate_url' using errcode = '22023';
    end if;

    if p_id is null then
        select count(*)::integer into v_active
          from public.motivation_items
         where user_id = v_uid and not archived;
        if v_active >= 500 then
            raise exception 'too_many_items' using errcode = '22023';
        end if;

        insert into public.motivation_items (
            user_id, title, url, storage_path, kind, provider, note, tags, pinned
        )
        values (
            v_uid, v_title, v_url, v_storage, v_kind, v_provider, v_note, v_tags,
            coalesce(p_pinned, false)
        )
        returning * into v_item;
    else
        update public.motivation_items
           set title = v_title,
               url = v_url,
               storage_path = v_storage,
               kind = v_kind,
               provider = v_provider,
               note = v_note,
               tags = v_tags,
               pinned = coalesce(p_pinned, pinned),
               updated_at = now()
         where id = p_id and user_id = v_uid
         returning * into v_item;
        if v_item.id is null then
            raise exception 'item_not_found' using errcode = '22023';
        end if;
    end if;

    return public.rpc_motivation_item_json(v_item);
end;
$$;

-- ------------------------------------------------------ 7. archive / pin / view
create or replace function public.rpc_motivation_archive_item(p_id uuid, p_archived boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_item public.motivation_items%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    update public.motivation_items
       set archived = coalesce(p_archived, true), updated_at = now()
     where id = p_id and user_id = v_uid
     returning * into v_item;
    if v_item.id is null then
        raise exception 'item_not_found' using errcode = '22023';
    end if;
    return public.rpc_motivation_item_json(v_item);
end;
$$;

create or replace function public.rpc_motivation_set_pinned(p_id uuid, p_pinned boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_item public.motivation_items%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    update public.motivation_items
       set pinned = coalesce(p_pinned, true), updated_at = now()
     where id = p_id and user_id = v_uid and not archived
     returning * into v_item;
    if v_item.id is null then
        raise exception 'item_not_found' using errcode = '22023';
    end if;
    return public.rpc_motivation_item_json(v_item);
end;
$$;

create or replace function public.rpc_motivation_mark_viewed(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_item public.motivation_items%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    update public.motivation_items
       set view_count = view_count + 1,
           last_viewed_at = now()
     where id = p_id and user_id = v_uid and not archived
     returning * into v_item;
    if v_item.id is null then
        raise exception 'item_not_found' using errcode = '22023';
    end if;
    return jsonb_build_object(
        'viewCount', v_item.view_count,
        'lastViewedAtMs', (extract(epoch from v_item.last_viewed_at) * 1000)::bigint
    );
end;
$$;

-- ------------------------------------------------- 8. random card + nudge
create or replace function public.rpc_motivation_random(p_kind text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_kind text := nullif(btrim(coalesce(p_kind, '')), '');
    v_item public.motivation_items%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    select * into v_item
      from public.motivation_items
     where user_id = v_uid
       and not archived
       and (v_kind is null or kind = v_kind)
     order by random()
     limit 1;
    if v_item.id is null then
        return 'null'::jsonb;
    end if;
    return public.rpc_motivation_item_json(v_item);
end;
$$;

-- Một thẻ mỗi ngày: mở app trên máy khác trong cùng ngày vẫn thấy đúng thẻ đó.
create or replace function public.rpc_motivation_nudge()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_settings public.motivation_settings%rowtype;
    v_item public.motivation_items%rowtype;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    insert into public.motivation_settings (user_id) values (v_uid)
    on conflict (user_id) do nothing;

    select * into v_settings
      from public.motivation_settings
     where user_id = v_uid
     for update;

    if not v_settings.nudge_enabled then
        return jsonb_build_object('item', 'null'::jsonb, 'shownToday', false, 'nudgeEnabled', false);
    end if;

    if v_settings.last_nudge_on = current_date and v_settings.last_nudge_item_id is not null then
        select * into v_item
          from public.motivation_items
         where id = v_settings.last_nudge_item_id
           and user_id = v_uid
           and not archived;
        if v_item.id is not null then
            return jsonb_build_object(
                'item', public.rpc_motivation_item_json(v_item),
                'shownToday', true,
                'nudgeEnabled', true
            );
        end if;
        -- Thẻ cũ đã bị ẩn: bốc thẻ mới nhưng vẫn tính là đã nhắc hôm nay.
    end if;

    select * into v_item
      from public.motivation_items
     where user_id = v_uid and not archived
     order by random()
     limit 1;

    if v_item.id is null then
        return jsonb_build_object('item', 'null'::jsonb, 'shownToday', false, 'nudgeEnabled', true);
    end if;

    update public.motivation_settings
       set last_nudge_on = current_date,
           last_nudge_item_id = v_item.id,
           updated_at = now()
     where user_id = v_uid;

    return jsonb_build_object(
        'item', public.rpc_motivation_item_json(v_item),
        'shownToday', coalesce(v_settings.last_nudge_on = current_date, false),
        'nudgeEnabled', true
    );
end;
$$;

create or replace function public.rpc_motivation_set_nudge(p_enabled boolean)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_enabled boolean := coalesce(p_enabled, true);
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;
    insert into public.motivation_settings (user_id, nudge_enabled, updated_at)
    values (v_uid, v_enabled, now())
    on conflict (user_id)
    do update set nudge_enabled = excluded.nudge_enabled, updated_at = now();
    return jsonb_build_object('nudgeEnabled', v_enabled);
end;
$$;

-- ------------------------------------------------- 9. storage usage (phase 6)
-- Đếm dung lượng ảnh đã upload của chính mình. Trong PGlite (local/CI) không có
-- schema `storage`, nên hàm trả về 0 thay vì lỗi.
create or replace function public.rpc_motivation_storage_usage()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_used bigint := 0;
    v_files integer := 0;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    if to_regclass('storage.objects') is not null then
        execute $q$
            select coalesce(sum((metadata ->> 'size')::bigint), 0), count(*)::integer
              from storage.objects
             where bucket_id = 'motivation-media'
               and (storage.foldername(name))[1] = $1::text
        $q$ into v_used, v_files using v_uid;
    end if;

    return jsonb_build_object(
        'usedBytes', coalesce(v_used, 0),
        'fileCount', coalesce(v_files, 0),
        'capBytes', 524288000,   -- 500 MB tổng cho ảnh upload
        'maxFileBytes', 5242880  -- 5 MB mỗi ảnh
    );
end;
$$;

-- --------------------------------------------------- 10. media bucket (phase 6)
-- Private bucket, chỉ chủ tài khoản đọc/ghi trong thư mục `<user_id>/…`.
-- Bọc trong guard vì PGlite (local + CI) không có schema `storage`.
do $$
begin
    if to_regclass('storage.buckets') is not null then
        insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
        values (
            'motivation-media',
            'motivation-media',
            false,
            5242880,
            array['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
        )
        on conflict (id) do update
            set public = false,
                file_size_limit = excluded.file_size_limit,
                allowed_mime_types = excluded.allowed_mime_types;

        execute 'drop policy if exists motivation_media_select on storage.objects';
        execute $p$
            create policy motivation_media_select on storage.objects
                for select to authenticated
                using (
                    bucket_id = 'motivation-media'
                    and (storage.foldername(name))[1] = auth.uid()::text
                )
        $p$;

        execute 'drop policy if exists motivation_media_insert on storage.objects';
        execute $p$
            create policy motivation_media_insert on storage.objects
                for insert to authenticated
                with check (
                    bucket_id = 'motivation-media'
                    and (storage.foldername(name))[1] = auth.uid()::text
                )
        $p$;

        execute 'drop policy if exists motivation_media_delete on storage.objects';
        execute $p$
            create policy motivation_media_delete on storage.objects
                for delete to authenticated
                using (
                    bucket_id = 'motivation-media'
                    and (storage.foldername(name))[1] = auth.uid()::text
                )
        $p$;
    end if;
end $$;

-- ---------------------------------------------------------------- 11. grants
revoke all on function public.rpc_motivation_item_json(public.motivation_items) from public, anon, authenticated;
revoke all on function public.rpc_motivation_get(text, text, text) from public, anon;
revoke all on function public.rpc_motivation_upsert_item(uuid, text, text, text, text, text, text[], boolean, text) from public, anon;
revoke all on function public.rpc_motivation_archive_item(uuid, boolean) from public, anon;
revoke all on function public.rpc_motivation_set_pinned(uuid, boolean) from public, anon;
revoke all on function public.rpc_motivation_mark_viewed(uuid) from public, anon;
revoke all on function public.rpc_motivation_random(text) from public, anon;
revoke all on function public.rpc_motivation_nudge() from public, anon;
revoke all on function public.rpc_motivation_set_nudge(boolean) from public, anon;
revoke all on function public.rpc_motivation_storage_usage() from public, anon;

grant execute on function public.rpc_motivation_get(text, text, text) to authenticated;
grant execute on function public.rpc_motivation_upsert_item(uuid, text, text, text, text, text, text[], boolean, text) to authenticated;
grant execute on function public.rpc_motivation_archive_item(uuid, boolean) to authenticated;
grant execute on function public.rpc_motivation_set_pinned(uuid, boolean) to authenticated;
grant execute on function public.rpc_motivation_mark_viewed(uuid) to authenticated;
grant execute on function public.rpc_motivation_random(text) to authenticated;
grant execute on function public.rpc_motivation_nudge() to authenticated;
grant execute on function public.rpc_motivation_set_nudge(boolean) to authenticated;
grant execute on function public.rpc_motivation_storage_usage() to authenticated;

commit;

-- =============================================================================
-- Rollback (chạy tay nếu cần quay lại; migration khác không bị sửa):
--
-- begin;
--   drop function if exists public.rpc_motivation_storage_usage();
--   drop function if exists public.rpc_motivation_set_nudge(boolean);
--   drop function if exists public.rpc_motivation_nudge();
--   drop function if exists public.rpc_motivation_random(text);
--   drop function if exists public.rpc_motivation_mark_viewed(uuid);
--   drop function if exists public.rpc_motivation_set_pinned(uuid, boolean);
--   drop function if exists public.rpc_motivation_archive_item(uuid, boolean);
--   drop function if exists public.rpc_motivation_upsert_item(uuid, text, text, text, text, text, text[], boolean, text);
--   drop function if exists public.rpc_motivation_get(text, text, text);
--   drop function if exists public.rpc_motivation_item_json(public.motivation_items);
--   drop table if exists public.motivation_settings;
--   drop table if exists public.motivation_items;
--   -- Storage (chỉ khi có schema storage):
--   -- delete from storage.objects where bucket_id = 'motivation-media';
--   -- delete from storage.buckets where id = 'motivation-media';
-- commit;
-- =============================================================================
