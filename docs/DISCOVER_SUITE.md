# FocusGate – Discover Suite

Three private, reflection-oriented web features shipped together in one phase:

| Feature | Vietnamese | Route | Migration |
|---|---|---|---|
| 7-Day Replay | Thước phim 7 ngày | `/discover/replay` | none (read-only aggregation) |
| Letters to the Future | Lá thư tương lai | `/discover/letters` | `20260101000047_time_capsules.sql` |
| Victory Jar | Hũ Chiến Thắng | `/discover/jar` | `20260101000048_victory_jar.sql` |

Hub: `/discover`.

The suite is deliberately **non-competitive and non-rewarding**:

- No new coins, XP, unlock grants, badges, public profiles, or leaderboards.
- No two-person / shared feature; every row is scoped to `auth.uid()`.
- No dashboard cards. The features are reached from the Discover hub plus the
  sidebar / mobile dock (Discover) and More sheet, command palette, keyboard
  shortcuts, the Statistics page ("View Replay"), and the Chill Lounge ("Open
  Victory Jar").
- All writes go through server actions → `SECURITY DEFINER` RPCs. Direct table
  access is revoked even for `authenticated`.
- Both VI and EN copy are rendered from `getV2Settings().language`.

## 1. Thước phim 7 ngày (Replay)

`/discover/replay` turns the last **7 or 30 local calendar days** (today
inclusive) into a keyboard-friendly story deck. It reads server-verified data
only:

| Slide | Source | Rule |
|---|---|---|
| Cover | Window + computed title | Present when there is verified activity (a valid focus session or a completed task) |
| Focus | `focus_sessions` | Only `status = 'completed'`, `is_valid = true`, `credited_minutes`; delta vs previous equal-length window |
| Golden hour | Same verified sessions | Local-hour bucket with the most credited minutes; omitted if none |
| Tasks | Completed tasks (`tasks` filtered by `completed_at`) | Category **counts** only; top category; task titles never leave the server |
| Guard | `daily_plans` status + `protection_events` + blocked `usage_events` | Days held = shield + rescued; shows perfect/rescued/broken counts and blocked attempts |
| Rewards | Existing `coin_ledger` / `rank_xp_ledger` | Read-only roll-up of positive rows in the window; **never writes** coins or XP |
| Closing | Summary | Always last when there is activity |

- Empty periods omit empty slides; with no activity the page shows an
  inclusive empty state instead of fabricated content.
- Titles are deterministic from aggregate shape (`REPLAY_TITLES` in
  `apps/web/lib/domain/focus-replay.ts`), localized VI/EN.
- Optional tables (protection events, coin ledger, rank XP ledger) are treated
  as empty if their schema is missing; required tables fail normally.
- Story deck: focusable region, `ArrowLeft` / `ArrowRight` / `Home` / `End`
  navigation, scene tabs and a polite live region. Slide / scene-transition
  animations respect `prefers-reduced-motion`.
- **PNG share card:** rendered client-side on a 1080×1350 canvas containing
  only the period, date range, deterministic title, and aggregate verified
  numbers (focus minutes, valid sessions, tasks done, guard days, coins/XP
  recorded). No task titles, email, letter bodies, or victory notes.

## 2. Lá thư tương lai (Time Capsules / Letters)

`/discover/letters` stores private letters for the user's future self.

| Rule | Value |
|---|---|
| Body | Trimmed, 20–1200 characters |
| Unlock kinds | `date` (local calendar date, tomorrow through `today + 730 days`) **or** `focus_minutes` (30–5000) |
| Stored timezone | Profile IANA timezone snapshot at creation (`timezone`) |
| Focus progress | `SUM(credited_minutes)` of the owner's `focus_sessions` with `status = 'completed'`, `is_valid = true`, and `started_at >= capsule.created_at` |
| Open | `rpc_open_time_capsule(id)` re-checks the unlock condition server-side, sets `opened_at` once, and returns the body |
| Re-open | Idempotent: returns the same body and keeps original `opened_at` |
| Delete | Allowed at any time, including while sealed |
| List payload | **Metadata only — never includes `body`**, not even for opened letters |

- Sealed letter bodies never appear in list payloads or DOM before unlock.
  Opened bodies are returned only from the open RPC and kept in client state
  after the server confirms readiness.
- Cross-account access returns `time_capsule_not_found` / hides rows;
  `anon` cannot call any capsule RPC.
- The UI supports choosing date presets or focus-minute presets, shows local
  progress for focus-gated letters, localized validation/error messages, and
  confirms permanent deletion through `ConfirmDialog`.

## 3. Hũ Chiến Thắng (Victory Jar)

`/discover/jar` is a private jar of small wins.

| Rule | Value |
|---|---|
| Note body | Trimmed, 1–280 characters |
| List ordering | Pinned first, then newest (`created_at` desc, stable id tie-break) |
| Draw | Random entry within the owner's jar; when more than one note exists, the most recently drawn note (`last_drawn_at`) is excluded from that draw |
| Draw side effects | Increment `draw_count`, set `last_drawn_at = now()`, return `null` when the jar is empty |
| Pin | Toggle `is_pinned` on the owner's note |
| Delete | Remove the owner's note; returns `victory_note_not_found` when missing/foreign |

- The jar visual plays a short shake/reveal animation that is disabled under
  `prefers-reduced-motion`.
- No rewards, streak pressure, or sharing controls are attached to notes.

## 4. Database & RPC reference

### `time_capsules` (`0047`)

- RLS enabled; `revoke all` from `public, anon, authenticated`.
- Constraints: body length 20–1200, 1–80 char timezone, unlock shape
  (`date` ⇒ date + null target; `focus_minutes` ⇒ null date + target 30–5000).
- Index: `ix_time_capsules_user_created (user_id, created_at desc)`.

RPCs (`authenticated` execute only, `SECURITY DEFINER`, pinned `search_path`):

| RPC | Returns | Notes |
|---|---|---|
| `rpc_create_time_capsule(p_body, p_unlock_kind, p_unlock_date, p_target_focus_minutes)` | capsule metadata (no body) | Validates against profile timezone's today |
| `rpc_list_time_capsules()` | `{ capsules: [...] }` | Metadata + focus progress/state; never body |
| `rpc_open_time_capsule(p_id)` | capsule **with body** | Enforces readiness; idempotent open |
| `rpc_delete_time_capsule(p_id)` | `{ deleted: true, id }` | Owner-only |

### `victory_jar_entries` (`0048`)

- RLS enabled; `revoke all` from `public, anon, authenticated`.
- Constraints: trimmed body length 1–280; non-negative `draw_count`.
- Indexes: owner listing `(user_id, is_pinned desc, created_at desc)` and
  last-draw lookup.

RPCs (`authenticated` execute only, `SECURITY DEFINER`, pinned `search_path`):

| RPC | Returns |
|---|---|
| `rpc_add_victory_note(p_body)` | fresh entry `{ id, body, isPinned, drawCount, lastDrawnAt, createdAt }` |
| `rpc_list_victory_notes()` | `{ notes: [...] }` pinned-first then newest |
| `rpc_draw_victory_note()` | drawn entry or `null` |
| `rpc_toggle_victory_pin(p_id)` | updated entry |
| `rpc_delete_victory_note(p_id)` | `{ deleted: true, id }` |

Error tokens surfaced by actions: `invalid_capsule_body`,
`invalid_unlock_kind`, `invalid_unlock_date`, `invalid_unlock_condition`,
`invalid_focus_target`, `time_capsule_locked`, `time_capsule_not_found`,
`invalid_victory_note_body`, `victory_note_not_found`, `not_authenticated`.

## 5. Web implementation map

| Path | Role |
|---|---|
| `apps/web/lib/domain/focus-replay.ts` | Pure windowing, local-date/hour bucketing, aggregation, slide/title selection |
| `apps/web/lib/domain/time-capsule.ts` | Pure validation mirroring SQL, date helpers, state/progress derivation, localized messages |
| `apps/web/lib/domain/victory-jar.ts` | Pure note validation, ordering, draw emulation, localized messages |
| `apps/web/lib/domain/discover-action-types.ts` | Shared action result union |
| `apps/web/lib/data/focus-replay.ts` | Dual Supabase / PGlite replay read layer |
| `apps/web/lib/data/time-capsules.ts` | Dual data layer calling capsule RPCs; maps metadata-only list rows |
| `apps/web/lib/data/victory-jar.ts` | Dual data layer calling jar RPCs |
| `apps/web/lib/data/discover-errors.ts` | Detects missing-schema/RPC errors for sync-pending fallback |
| `apps/web/lib/actions/discover.ts` | Server actions with validation, localized errors, `revalidatePath` |
| `apps/web/app/(app)/discover/page.tsx` | Bilingual hub with live summaries and sync notice |
| `apps/web/app/(app)/discover/replay/page.tsx` | 7/30-day replay page |
| `apps/web/app/(app)/discover/letters/page.tsx` | Letter box page (sync fallback) |
| `apps/web/app/(app)/discover/jar/page.tsx` | Victory Jar page (sync fallback) |
| `apps/web/components/domain/discover/replay-deck.tsx` | Keyboard story deck + canvas PNG export |
| `apps/web/components/domain/discover/time-capsules-client.tsx` | Compose / open / delete letters |
| `apps/web/components/domain/discover/victory-jar-client.tsx` | Add / pin / draw / delete notes |
| `apps/web/components/domain/discover/discover-sync-pending.tsx` | "Waiting for database sync" state |

### Sync-pending fallback

`/discover`, `/discover/letters`, and `/discover/jar` check
`isDiscoverUnavailableError` (PostgREST missing function/table/schema-cache
errors, SQLSTATE `42P01` / `42883` / `PGRST20x`). When migrations `0047`/`0048`
have not been applied to the target database yet, those screens render a clear
"waiting for database sync" state instead of crashing. Replay has no new
migration and remains available.

## 6. Entry points

- Sidebar and mobile bottom dock: **Discover / Khám phá** (`/discover`) as a
  primary slot; also reachable from the mobile More sheet.
- Command palette routes: `/discover`, `/discover/replay`,
  `/discover/letters`, `/discover/jar`; quick actions for each feature.
- Keyboard shortcuts: `G` then `X` → `/discover`; sticky header titles include
  all Discover routes.
- Statistics page header → **View Replay / Thước phim**.
- Chill Lounge header → **Open Victory Jar / Hũ Chiến Thắng**.

## 7. Verification

Covered by:

- `npm run db:verify` — 389 PGlite checks, including revocation of direct
  access, RLS isolation, sealed/opened/focus-progress/timezone capsules,
  idempotent reopen/delete, jar trim/validation, pinned-first ordering,
  non-repeating draw, draw count/last-drawn timestamp, and anonymous denial.
- `apps/web/tests/discover-suite.test.ts` — replay windows/aggregation/slides,
  capsule draft validation and state helpers, jar validation/order/draw,
  command-palette routes.
- `npm run verify:all` — lint, typecheck, all web tests (481), `db:verify`.
- `npm run web:build` — production Next.js build including the four Discover
  routes.

### Manual / deployment checklist

1. Apply `20260101000047_time_capsules.sql` and
   `20260101000048_victory_jar.sql` to hosted Supabase (not yet deployed as of
   this change). Until applied, `/discover/letters` and `/discover/jar` show
   the sync-pending state.
2. Create one date-gated and one focus-gated letter; confirm sealed cards never
   reveal the body in network payload or DOM.
3. Complete a valid focus session after sealing; confirm progress increments
   only for `completed` + `valid` sessions started after creation.
4. Add 2+ jar notes, draw repeatedly, confirm no immediate repeat, pin toggle
   reorders to top, and delete works.
5. On `/discover/replay`, switch 7/30 days, navigate scenes with keyboard, and
   download the PNG; confirm no task titles appear and the card respects
   aggregate-only data.
6. Enable `prefers-reduced-motion: reduce` and confirm deck/jar animations are
   disabled.
