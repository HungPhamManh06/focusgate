-- =============================================================================
-- FocusGate – 0028 LIFE RANK: compact reads for the app shell and native clients
--
-- Phase 8 scope (resolves the Phase 7 review finding): the app shell and the
-- native clients must be able to read the equipped badge/title without the
-- three sequential reads the production Supabase branch used to perform
-- (`rank_profile_cosmetics` → `rank_user_unlocks` → `rank_unlock_definitions`).
-- A second, equally read-only function returns the newest achievement unlocks so
-- a native summary never has to call the achievement overview (which reconciles
-- state and can unlock achievements).
--
-- Design rules enforced here:
--   1. Read-only. No evaluator, no achievement reconciliation, no XP, no writes
--      and no `focusgate.rank` bypass: this function only projects rows that
--      already exist.
--   2. No caller-supplied identity. The function takes no arguments at all and
--      derives the user from `auth.uid()`, so it cannot be pointed at another
--      account.
--   3. Ownership is still enforced by the joins: an equipped id only produces
--      display data when the matching inventory row and definition exist for
--      that same user. A dangling or foreign id yields `null`, never a title.
--   4. The payload shape is exactly what `mapRankEquippedIdentity()` already
--      validates (`{badge, title}` with `title/titleVi/icon/color`), so the web
--      layer keeps one mapping for both backends.
--   5. EXECUTE is granted to `authenticated` only; `anon` is rejected, matching
--      the other user-facing rank RPCs.
-- =============================================================================

begin;

create or replace function public.rpc_get_rank_equipped_identity()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_badge jsonb;
    v_title jsonb;
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    select jsonb_build_object(
               'title', d.title_en,
               'titleVi', d.title_vi,
               'icon', d.icon,
               'color', d.color
           )
      into v_badge
      from public.rank_profile_cosmetics c
      join public.rank_user_unlocks u on u.id = c.equipped_badge_id
      join public.rank_unlock_definitions d on d.id = u.definition_id
     where c.user_id = v_uid
       and u.user_id = v_uid
       and u.unlock_type = 'badge';

    select jsonb_build_object(
               'title', d.title_en,
               'titleVi', d.title_vi,
               'icon', d.icon,
               'color', d.color
           )
      into v_title
      from public.rank_profile_cosmetics c
      join public.rank_user_unlocks u on u.id = c.equipped_title_id
      join public.rank_unlock_definitions d on d.id = u.definition_id
     where c.user_id = v_uid
       and u.user_id = v_uid
       and u.unlock_type = 'title';

    return jsonb_build_object('badge', v_badge, 'title', v_title);
end;
$$;

comment on function public.rpc_get_rank_equipped_identity() is
    'Read-only equipped badge/title for the authenticated caller. No arguments: identity comes from auth.uid(). One round trip, no evaluator, no writes.';

revoke all on function public.rpc_get_rank_equipped_identity() from public, anon;
grant execute on function public.rpc_get_rank_equipped_identity() to authenticated;

-- ---------------------------------------------------------------------------
-- 2. Newest achievement unlocks – read-only, no evaluator
-- ---------------------------------------------------------------------------
--
-- `rpc_get_rank_achievements()` reconciles definitions against verified history
-- before answering, which is right for the achievements screen but wrong for a
-- dashboard summary: a phone polling its rank card must not be able to unlock
-- anything. This function only projects unlocks that already exist.
create or replace function public.rpc_get_rank_recent_achievements(
    p_limit integer default 5
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
    v_uid uuid := auth.uid();
    v_limit integer := least(greatest(coalesce(p_limit, 5), 1), 10);
begin
    if v_uid is null then
        raise exception 'not_authenticated' using errcode = '42501';
    end if;

    return coalesce((
        select jsonb_agg(entry order by entry ->> 'unlockedAt' desc)
          from (
              select jsonb_build_object(
                         -- Snapshot columns: exactly what this user unlocked, even
                         -- if the catalog is edited later.
                         'achievementTitle', ua.title_en,
                         'achievementTitleVi', ua.title_vi,
                         'cosmeticTitle', ud.title_en,
                         'cosmeticTitleVi', ud.title_vi,
                         'cosmeticIcon', ud.icon,
                         'cosmeticColor', ud.color,
                         'unlockedAt', ua.unlocked_at,
                         'xpGranted', ua.xp_granted
                     ) as entry
                from public.rank_user_achievements ua
                left join public.rank_achievement_unlocks au
                       on au.achievement_definition_id = ua.definition_id
                left join public.rank_unlock_definitions ud on ud.id = au.unlock_definition_id
               where ua.user_id = v_uid
               order by ua.unlocked_at desc
               limit v_limit
          ) recent
    ), '[]'::jsonb);
end;
$$;

comment on function public.rpc_get_rank_recent_achievements(integer) is
    'Newest achievement unlocks for the authenticated caller, bounded to 1..10. Read-only: never evaluates achievements or awards XP.';

revoke all on function public.rpc_get_rank_recent_achievements(integer) from public, anon;
grant execute on function public.rpc_get_rank_recent_achievements(integer) to authenticated;

commit;
