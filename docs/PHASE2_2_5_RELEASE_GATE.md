# Phase 2.2.5 Release Gate

## 1. Issues fixed

- Activity tab counts now show `—` when data is unavailable.
- GateBuddy now distinguishes running, paused, empty and error states.
- Paused sessions are no longer shown as actively focusing.
- URL username and password redaction now runs before email redaction.
- Removed the unused `activeSessionLoadFailed` state.

## 2. Recovery status model

- `loaded`: query succeeded and returned data.
- `empty`: query succeeded and returned no data.
- `error`: query failed and data is unavailable.

## 3. Empty vs error behavior

- Empty arrays are used only for successful empty results.
- Failed queries show an unavailable state instead of a false empty or zero state.
- Wallet failure shows `—` or an unavailable card.
- Task count failure does not show a fake zero.

## 4. Running vs paused session semantics

- Running session: GateBuddy uses the focus mood.
- Paused session: GateBuddy uses a non-focusing waiting mood.
- Empty state: confirmed idle.
- Error state: unknown and visibly distinct from idle.

## 5. Redaction coverage

- JWT, bearer tokens, emails, API keys, passwords, Supabase keys, URL credentials and query tokens are redacted.
- Diagnostic messages are limited to 500 characters.
- No task titles, notes or personal content are logged.

## 6. Regression test results

- `npm run typecheck -w @focusgate/web`: 0 errors.
- `npm run test -w @focusgate/web`: 405 tests, 0 failed.
- `npm run web:build`: passed.
- `npm run db:verify`: 315 passed, 0 failed.

## 7. CI results

- GitHub Actions: run #301 succeeded on commit `9b6e301`.
- Android Unit Tests succeeded.
- Windows Agent unit tests succeeded.
- Windows EXE publishing was skipped because no relevant source files changed.
- Vercel checks succeeded.
- Authenticated production runtime has not been fully verified.
- Remote Supabase schema has not been fully audited.

## 8. Web build result

- Production build passed.

## 9. Android/Windows regression results

- Android and Windows checks were not run in this environment.
- No changes were made to Android or Windows source in this phase.

## 10. Vercel status

- Latest production deployment: Ready.

## 11. Authenticated production runtime status

- Unauthenticated requests redirect to `/login`.
- Full authenticated runtime verification was not performed manually.

## 12. Remote Supabase verification status

- Migration list confirms 0038, 0039 and 0040.
- Dry-run confirms the remote database is up to date.
- No schema audit beyond migration history was performed.

## 13. Remaining known limitations

- No rendered component tests exist because the repository has no React testing dependency.
- Authenticated production runtime behavior still needs manual verification.
- Remote Supabase schema was not audited beyond migration history and dry-run.