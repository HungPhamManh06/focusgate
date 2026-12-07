-- =============================================================================
-- FocusGate – 0030 LIFE RANK: expand tier vocabulary to TFT 10-tier ladder
--
-- Adds `emerald` (between `platinum` and `diamond`) and `challenger` (above
-- `grandmaster`) to `rank_achievement_definitions.required_tier` without
-- altering existing achievement targets (`diamond` = 2,100, `grandmaster` =
-- 3,200) or rewriting historical migrations.
-- =============================================================================

begin;

alter table public.rank_achievement_definitions
    drop constraint if exists rank_achievement_definitions_required_tier_check;

alter table public.rank_achievement_definitions
    add constraint rank_achievement_definitions_required_tier_check check (
        required_tier is null
        or required_tier in (
            'iron', 'bronze', 'silver', 'gold', 'platinum',
            'emerald', 'diamond', 'master', 'grandmaster', 'challenger'
        )
    );

commit;
