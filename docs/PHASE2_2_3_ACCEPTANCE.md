# Phase 2.2.3 Acceptance

## 1. Dashboard and Focus data sources

Dashboard `/`:
- Core: `getWorkspace`, `getTodayPlan`, `getTodayFocusSummary`
- Recoverable: `getWallet`, `getUpcomingTasks`, `getRecentSessions`, `getTaskCounts`, `getV2Settings`, `getStalledTasks`, `listTasks`
- Active session: `getActiveSession`
- Optional: next move, schedules, calendar, statistics, health, rank overview, rank challenges

Focus `/focus`:
- Core: `getWorkspace`, `getActiveSession`, `getFocusCandidates`, `getTodaySessions`, `getTodayFocusSummary`, `getTodayPlan`
- Optional: `getV2Settings`, `getRankChallengeOverview`, `listRecentFocusNotes`

## 2. Expected states

- `success`: query succeeded and data is available.
- `empty`: query succeeded and no data exists.
- `error`: query failed; UI must show unavailable state, not a fake empty or zero value.

## 3. Error handling

- Authentication errors follow the existing login redirect flow.
- Network errors are retryable and must not show fake data.
- Permission/RLS errors are distinct from schema mismatch.
- Schema mismatch errors show a diagnostic message and reference.
- Unknown errors are classified as unexpected.

## 4. Dashboard verification

1. Load `/` with successful data and confirm all sections render.
2. Confirm a successful zero task count shows the empty state.
3. Confirm a failed task query shows task data unavailable.
4. Confirm a failed wallet query shows `—` or unavailable, not 0.
5. Confirm a failed active session query shows "Could not verify" and disables dependent actions.
6. Confirm a running or paused session is preserved and shown.
7. Click Retry and confirm data reloads without creating a session.

## 5. Focus verification

1. Load `/focus` with no active session.
2. Load `/focus` with a running session.
3. Load `/focus` with a paused session.
4. Confirm active session query failure shows the error state.
5. Click Retry and confirm no duplicate session is created.

## 6. Diagnostics and logging

- Every error occurrence keeps one stable diagnostic reference in logs and UI.
- Logs must not contain JWTs, bearer tokens, API keys, passwords, emails, or user task content.
- Logs include category, code, status, reference, route and step.

## 7. Retry

- Retry uses `router.refresh()`.
- Retry does not create, complete, cancel or resume sessions.
- Retry prevents rapid duplicate clicks and shows a pending state.

## 8. Production smoke-test checklist

- [ ] CI verified.
- [ ] Local database/PGlite verified.
- [ ] Vercel deployment check passed.
- [ ] Authenticated production runtime verified.
- [ ] Remote Supabase schema verified.

## 9. Unverified items

- Authenticated production runtime behavior for retry and degraded states still requires manual verification.
- Remote Supabase schema verification is documented by migration list and dry-run only.
- No new migration was added in this phase.