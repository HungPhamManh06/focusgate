-- Grant table privileges to authenticated for tables accessed directly by the
-- web app. Hosted Supabase grants new public tables to authenticated by
-- default; the local PGlite workspace does not, so pages such as Planner and
-- Statistics failed with "permission denied". Row Level Security still limits
-- every row to its owner.
--
-- time_capsules and victory_jar_entries are intentionally not listed: 0047 and
-- 0048 revoke all table access and expose those rows only through RPCs.

begin;

grant select, insert, update, delete on
    public.device_discovered_apps,
    public.daily_health_metrics,
    public.goals,
    public.plan_templates,
    public.recurring_task_rules,
    public.weekly_reviews,
    public.accountability_partners,
    public.partner_cheers,
    public.focus_quests,
    public.device_commands
to authenticated;

commit;
