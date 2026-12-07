/**
 * Display mirror of the focus XP rule in migration `0022`
 * (`fn_rank_award_focus_session`): one 5 XP block per started 25 credited
 * minutes, since `credited_minutes` is an integer and SQL integer division
 * truncates.
 *
 * The database still owns the award: this helper only lets the focus screen say
 * what a verified session is worth, and why a short one is worth nothing.
 * `tests/rank-focus-xp.test.ts` pins it against the same expression in PGlite
 * and against a real ledger row written by the trigger.
 */
export const RANK_FOCUS_XP_BLOCK_MINUTES = 25;
export const RANK_FOCUS_XP_PER_BLOCK = 5;

export function rankFocusXp(creditedMinutes: number): number {
  if (!Number.isFinite(creditedMinutes) || creditedMinutes <= 0) return 0;
  return (
    Math.floor(creditedMinutes / RANK_FOCUS_XP_BLOCK_MINUTES) * RANK_FOCUS_XP_PER_BLOCK
  );
}
