# Phase 2.1 — Momentum Stabilization & Release Hardening

Stabilization notes for the Phase 2 Momentum System (Micro Focus 1-minute launch,
5/10/15/25-minute ladder, unified focus tracking, Momentum achievements).

## Database verification

- `scripts/verify-db.mjs` now applies migrations `0038_unified_focus_tracking` and
  `0039_momentum_achievements` and `0040_momentum_achievement_eligibility`.
- A registry guard fails the run when a versioned SQL file in
  `supabase/migrations` is missing from (or extra in) the verification list.
- `rank achievements` verification expects 19 achievement definitions.

## Momentum achievement eligibility

Migration `0040` tightens Momentum achievement progress:

- A short focus session counts only when `status = 'completed'` and
  `active_seconds >= planned_minutes * 60` (the full planned active duration).
- Stopping early still records real active time for daily Focus Time, but it
  adds no progress to First Spark, Getting Started or Momentum Builder.
- Achievements, badges and XP still run through the existing Rank evaluator and
  `fn_rank_award_xp`; replays never duplicate unlocks or XP.

## Platform support matrix

| Platform | Momentum UI (1m launch + ladder) | Short-session tracking | Notes |
| --- | --- | --- | --- |
| Web / Desktop browser | Yes — Mood Recovery modal, Micro tab and Random Restart handoff | Yes — server RPCs and `focus_sessions` | Primary target |
| Mobile Web | Yes — responsive layout, 44px+ touch targets, server-authoritative timer | Yes — same API and workspace | Same code as Web |
| Android | Yes — native Random Restart / Mood Recovery sheet plus the Web dashboard WebView (`WebDashboardScreen`) | Yes — shared `/api/agent/focus-session` API | Native sheet mirrors the 31-challenge pool, weighted spin, skip/complete and 1m/5m launch; XP shown is preview only |
| Windows Agent | No dedicated native Momentum UI | Standard focus via existing Web/agent flow only | Floating timer and agent do not call `/api/agent/focus-session`; open the Web dashboard for Momentum |

## Known limitations

- Android and Windows native layers do not duplicate Momentum business rules.
  Momentum is exposed through the shared Web UI and API.
- The Web UI was verified by typecheck, build and automated domain/SQL tests;
  it was not manually exercised in a browser during this phase.
- Local Android unit tests require JDK 17 (CI uses Temurin 17). A machine with
  only Java 27 cannot run this Gradle build.
