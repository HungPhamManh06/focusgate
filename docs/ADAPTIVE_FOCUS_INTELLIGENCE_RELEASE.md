# Adaptive Focus Intelligence Release

## Architecture

Adaptive Focus Intelligence is built on deterministic, explainable rules. It does not use machine learning or external AI services.

Core modules:

- `apps/web/lib/domain/adaptive-focus/types.ts`
- `apps/web/lib/domain/adaptive-focus/focus-baseline.ts`
- `apps/web/lib/domain/adaptive-focus/recommendation-engine.ts`
- `apps/web/lib/domain/adaptive-focus/reason-codes.ts`
- `apps/web/lib/domain/adaptive-focus/recovery.ts`
- `apps/web/lib/domain/adaptive-focus/insights.ts`

## Data sources

- Authenticated focus session history via `getAdaptiveFocusHistory({ days })`.
- Server-backed daily energy check-ins (`energy_checkins` table, profile timezone).
- Focus candidates from `getFocusCandidates()` (priority, due date, status, kind, required minutes, today-plan membership).
- Active session state (`none`, `running`, `paused`, `unknown`).

## Recommendation flow

1. Read energy state.
2. Read today's task candidates.
3. Read active-session state.
4. Read 30-day focus history.
5. Compute baseline (median active minutes, valid-session rate, pause/interruption rates).
6. Produce duration recommendation blended with energy default and personal median.
7. Score tasks using urgency, priority, plan membership, duration fit, energy compatibility.
8. Explain with reason codes (translated VI/EN).
9. User accepts, modifies, or dismisses. Applying does not start a session.

## Adaptation logic

- Insufficient history (<5 valid completed sessions) uses conservative defaults.
- Median is robust to single outliers.
- One early stop (invalid session) is excluded from baseline.
- Completion rate and interruption rate can shorten the recommended block.
- Minimum valid duration and 180-minute cap are enforced.

## Recovery flow

`recommendRecoveryStrategy` selects among Micro Focus, Quick Focus, Momentum Ladder, and Random Restart only when at least two weak signals are present. Never auto-starts a session.

## Personal insights

`insights.ts` provides focus rhythm, session effectiveness, energy relationship, momentum, and weekly reflection. Confidence scales with sample size. Correlation language only.

## Database changes

- `20260101000042_energy_checkins.sql`: `energy_checkins` table with unique (user_id, local_date), RLS, RPCs.

## Privacy considerations

- No task descriptions or notes are used for scoring.
- No data is sent to external AI/analytics services.
- Personal history stays in authenticated application data.

## Testing

- `apps/web/tests/adaptive-focus.test.ts`
- `npm run verify:all`, web build, db:verify.

## Production acceptance

Local verification passed (typecheck 0, build pass, 411 web tests pass, 317 db checks pass). Remote production smoke test remains manual.
## Phase 3.6.2 status

- Migration 0045 added: energy table direct writes revoked, dedicated check-in + reward RPC, generic checkin_bonus rejected.
- Energy history range fixed locally and in RPC.
- Focus Insights weekly calculation, empty/error states, energy sample adequacy, momentum progression updated.
- Recovery card actions wired to existing short-focus start flow.
- Typecheck, web tests, db:verify, and web build pass.

## Phase 3.6.4.1 status

- Recovery dismissal storage is now account-scoped and never uses a shared key when no trusted user id is available.
- FocusStarter receives the authenticated profile id and passes it to recovery dismissal helpers.
- Invalid dismissal storage is ignored safely.
- Added regression tests for account-scoped dismissal, focus tracking goal success, and short-focus insights.
- Energy check-in toasts only show a server-confirmed coin amount; no hardcoded 8-coin fallback remains.
- Authoritative balance synchronization remains active for every valid balance.
- `npm run verify:all` passed; web tests 431 pass; db:verify 336 pass; web build passed.

## Phase 3.6.4 status

- Recovery dismissal count is persisted in versioned browser storage and resets after a successful recovery action or Random Restart handoff.
- Random Restart selection now has a reachable dismiss-based path and opens the existing Random Restart flow.
- Recovery early-stop detection uses session goal success, so successful Quick and Momentum sessions are not counted as failures.
- Short Focus tracking time is separate from session goal success and credit eligibility.
- Focus Insights uses tracked sessions for empty states and displays tracked versus credit-eligible counts.
- Energy Check-in synchronizes the authoritative server balance on every valid response and uses server-returned coins earned for toasts.
- Database verification now covers energy direct-write denial, RLS isolation, reward idempotency, date validation, bypass prevention, and anonymous access.
- Added goal-success and recovery-dismissal compatibility helpers.
- Typecheck, web tests (417 pass), db:verify (336 pass), and web build pass.

## Known limitations

- Remote Supabase production migration and smoke tests remain manual.
- PGlite verification is sequential and does not prove production PostgreSQL concurrency behavior.
- Android and Windows clients still do not consume the new energy RPCs (web-first).
- No rendered component tests.

## Phase 3.6.3 status

- Tracking success is now separate from credit eligibility for Short Focus sessions.
- Focus Tracking time counts completed short sessions with server-validated active time; cancelled or zero-active sessions are excluded.
- Credit eligibility remains Standard Focus only.
- Momentum Insights count Micro, Quick, and Standard sessions by tracking success and use chronological ordering without "gradually" wording.
- Recovery uses a real seven-day window, not the first 30 history rows.
- Early-stop detection no longer treats successful Quick or Momentum sessions as failures.
- Random Restart recovery action opens the existing Random Restart flow; Momentum recovery action starts the 5-minute Momentum block.
- Weekly Reflection uses tracked Focus Tracking time and localized VI/EN summaries.
- Energy Check-in uses the server-returned local date for history and cache updates.
- Energy relationship confidence is based only on High and Low samples; invalid timezones return unavailable instead of silent UTC fallback.
- Added phase-3.6.3 regression tests.
- Typecheck, web tests (417 pass), db:verify (320 pass), and web build pass.

## Known limitations

- Energy check-in history trend still uses local cache for 7-day sparkline.
- No rendered component tests.
- Remote Supabase migration not yet applied.
- Android/Windows clients do not yet consume the new energy RPCs (web-first).

## Final Release & Development Freeze

1. Commit cuối cùng: 3335076a0006bfed20019924756bb2b0b05ba5a5
2. Ngày hoàn thành: December 20, 2026.
3. Chức năng đã hoàn thiện: Short Focus semantics, recovery correctness and account isolation, focus insights for short-focus users, energy check-in with authoritative server balance, coin wallet correctness, DB security/reward verification.
4. Kiểm thử đã chạy: web unit tests 443 pass, typecheck 0, web production build pass, db:verify 336 pass, Android tests/build pass, Windows Agent tests 27 pass, verify:all pass.
5. GitHub Actions status: CI status not verified in this session (gh not authenticated).
6. Vercel status: latest production deployments Ready.
7. Database migration status: migrations exist in repository and pass PGlite verification; remote Supabase migration not confirmed applied.
8. Production smoke test status: NOT VERIFIED (remote DB, web smoke, Android/Windows device smoke not confirmed).
9. Known limitations: PGlite does not prove production PostgreSQL concurrency; Android/Windows do not consume energy RPCs; no rendered component tests; remote Supabase migration pending.
10. Điều kiện chuyển sang maintenance: code and automated checks pass; remaining items require manual production verification by the system owner.
