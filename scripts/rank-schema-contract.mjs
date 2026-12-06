/**
 * The reviewed LIFE RANK schema contract, shared by `scripts/verify-db.mjs`,
 * `scripts/verify-rank-concurrency.mjs` and their regression tests.
 *
 * The lists come from migrations `0001`–`0029` (the files are the source of
 * truth; see `supabase/migrations/*rank*.sql`). They are deliberately exact:
 * a table that exists but is not reviewed here is a failure, so a future Rank
 * table cannot be added and still pass either verifier.
 *
 * Why 13 tables but only 12 write guards:
 *
 *   * every `rank_*` table has row level security enabled — no exceptions;
 *   * `rank_quest_templates` is a system-owned catalog. It has RLS on with *no*
 *     policy and no `authenticated`/`anon` grant, so direct reads return nothing
 *     and its contents are only reachable through SECURITY DEFINER functions.
 *     A "no direct write" guard would therefore protect nothing: the table is
 *     unreadable and unwritable to both API roles already;
 *   * the other 12 tables (system definitions, user-owned rows and snapshots)
 *     are the ones a stray grant or a leaked role could write, so each one
 *     carries a guard covering INSERT, UPDATE and DELETE.
 *
 * TGtype bits: 4 = INSERT, 8 = DELETE, 16 = UPDATE. Reading `tgtype` is stable
 * across PostgreSQL versions, unlike parsing `pg_get_triggerdef()` output. A
 * guard with mask 20 covers INSERT+UPDATE and would let a user delete their own
 * ledger, unlocks or cosmetics — exactly the 0027 bug this contract prevents.
 */

/** Every `rank_*` table in `public`, as produced by migrations 0022–0029. */
export const RANK_TABLES = [
  "rank_achievement_definitions",
  "rank_achievement_unlocks",
  "rank_boss_contributions",
  "rank_bosses",
  "rank_profile_cosmetics",
  "rank_quest_contributions",
  "rank_quest_templates",
  "rank_quests",
  "rank_seasons",
  "rank_unlock_definitions",
  "rank_user_achievements",
  "rank_user_unlocks",
  "rank_xp_ledger",
];

/** Tables that must carry a `*_no_direct_write` trigger for all three verbs. */
export const RANK_GUARDED_TABLES = [
  "rank_achievement_definitions",
  "rank_achievement_unlocks",
  "rank_boss_contributions",
  "rank_bosses",
  "rank_profile_cosmetics",
  "rank_quest_contributions",
  "rank_quests",
  "rank_seasons",
  "rank_unlock_definitions",
  "rank_user_achievements",
  "rank_user_unlocks",
  "rank_xp_ledger",
];

/**
 * The one Rank table without a write guard, and why. Kept explicit so the
 * difference between the two counts is documented in code as well as in docs.
 */
export const RANK_UNGUARDED_TABLES = [
  {
    table: "rank_quest_templates",
    reason:
      "system catalog: RLS on with no policy, no grant to authenticated or anon, read only through SECURITY DEFINER functions",
  },
];

/** `tgtype & 28` — INSERT, UPDATE and DELETE together. */
export const WRITE_MASK_ALL_VERBS = 28;

/**
 * Compares the deployed `rank_*` tables with the reviewed inventory.
 *
 * @param {{relname: string, relrowsecurity: boolean}[]} rows
 * @returns {string[]} one problem per drift; empty means the inventory matches
 */
export function rankInventoryProblems(rows) {
  const present = new Set(rows.map((row) => row.relname));
  const problems = [];

  for (const table of RANK_TABLES) {
    if (!present.has(table)) {
      problems.push(`${table}: expected rank table is missing`);
    }
  }

  for (const row of rows) {
    if (!RANK_TABLES.includes(row.relname)) {
      problems.push(`${row.relname}: rank table is not in the reviewed inventory`);
    }
    if (!row.relrowsecurity) {
      problems.push(`${row.relname}: row level security is disabled`);
    }
  }

  return problems;
}

/**
 * Verifies every guarded table has one guard covering INSERT, UPDATE and
 * DELETE — and that no unguarded table grew a guard that protects nothing.
 *
 * @param {{relname: string, write_mask: number|string}[]} rows
 * @returns {string[]}
 */
export function rankGuardProblems(rows) {
  const masks = new Map(rows.map((row) => [row.relname, Number(row.write_mask)]));
  const problems = [];

  for (const table of RANK_GUARDED_TABLES) {
    if (!masks.has(table)) {
      problems.push(`${table}: no write guard`);
      continue;
    }
    if (masks.get(table) !== WRITE_MASK_ALL_VERBS) {
      problems.push(
        `${table}: write mask ${masks.get(table)} (needs INSERT+UPDATE+DELETE)`,
      );
    }
  }

  for (const table of masks.keys()) {
    if (!RANK_GUARDED_TABLES.includes(table)) {
      problems.push(`${table}: unexpected write guard on a table that does not need one`);
    }
  }

  return problems;
}

/**
 * Verifies the EXECUTE boundary of a group of Rank functions.
 *
 * @param {{signature: string, present?: boolean, authenticated: boolean, anon: boolean}[]} rows
 * @param {{apiRoleAllowed: boolean}} options `true` for client-facing RPCs,
 *   `false` for the internal reward/evaluation engine
 * @returns {string[]}
 */
export function rankExecuteGrantProblems(rows, { apiRoleAllowed }) {
  const problems = [];

  for (const row of rows) {
    if (row.present === false) {
      problems.push(`${row.signature}: missing`);
      continue;
    }
    if (row.authenticated !== apiRoleAllowed) {
      problems.push(
        `${row.signature}: authenticated=${row.authenticated} (expected ${apiRoleAllowed})`,
      );
    }
    if (row.anon !== false) {
      problems.push(`${row.signature}: anon=${row.anon} (must be false)`);
    }
  }

  return problems;
}
