import type { RankDomain } from "@focusgate/shared-contracts";

import type { TaskCategory } from "../data/types";

/**
 * Read-only preview of `public.fn_rank_domain_from_category` (migration 0022).
 *
 * The database stays authoritative: these helpers only let the task form say
 * "Counts toward: …" before saving. They never award XP and are covered by
 * `tests/task-rank-domain.test.ts` against the real SQL function, so the form
 * cannot silently drift from the trigger that decides the domain.
 */
export const CATEGORY_RANK_DOMAIN: Record<TaskCategory, RankDomain> = {
  study: "knowledge",
  work: "career",
  health: "health",
  personal: "personal",
  finance: "personal",
  other: "personal",
};

/** Domain a task with no override lands in. Unknown categories fall back to personal. */
export function rankDomainFromCategory(category: TaskCategory): RankDomain {
  return CATEGORY_RANK_DOMAIN[category] ?? "personal";
}

/** Mirrors `fn_rank_effective_domain`: an explicit override wins over the category. */
export function effectiveRankDomain(
  override: RankDomain | null | undefined,
  category: TaskCategory,
): RankDomain {
  return override ?? rankDomainFromCategory(category);
}
