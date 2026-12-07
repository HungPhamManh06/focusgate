import type { RankDomain } from "@focusgate/shared-contracts";

/**
 * What a task completion actually did to LIFE RANK.
 *
 * `completeTask()` reads the ledger row the database trigger just wrote, so the
 * UI reports what was paid instead of guessing. Nothing here can award XP: the
 * trigger is still the only writer, and this module only turns its outcome into
 * one sentence.
 *
 * Kept free of runtime imports on purpose (`RANK_DAILY_XP_CAP` and the domain
 * labels are passed in) so `tests/rank-award-feedback.test.ts` can exercise it
 * with plain Node, without a bundler alias.
 */
export interface TaskRankAward {
  xp: number;
  domain: RankDomain;
  /** The ledger row predates this click (reopen → complete again). */
  alreadyCounted: boolean;
}

export interface TaskCompletionOutcome {
  viaPlan: boolean;
  award: TaskRankAward | null;
  /** The daily cap paid nothing for this completion. */
  capped: boolean;
}

/** The toast code that lets a client offer "add to today's plan". */
export const RANK_OUTSIDE_PLAN_CODE = "rank_outside_plan" as const;
export type RankOutsidePlanCode = typeof RANK_OUTSIDE_PLAN_CODE;

/**
 * Pure resolution of a completion, given what the database reports:
 *   * not in today's plan → no award, no cap claim;
 *   * a ledger row → what was paid, and whether it was paid earlier;
 *   * no row on a plan task that was open → the daily cap swallowed it;
 *   * no row on a task that was already complete → nothing to say.
 * A failed ledger read is "unknown", never "capped".
 */
export function resolveTaskCompletionOutcome(input: {
  viaPlan: boolean;
  planTaskWasComplete: boolean;
  ledger: { xp: number; domain: RankDomain } | null;
  ledgerReadFailed?: boolean;
}): TaskCompletionOutcome {
  if (!input.viaPlan) {
    return { viaPlan: false, award: null, capped: false };
  }
  if (input.ledgerReadFailed) {
    return { viaPlan: true, award: null, capped: false };
  }
  if (input.ledger) {
    return {
      viaPlan: true,
      award: { ...input.ledger, alreadyCounted: input.planTaskWasComplete },
      capped: false,
    };
  }
  return {
    viaPlan: true,
    award: null,
    capped: !input.planTaskWasComplete,
  };
}

export interface TaskCompletionCopyOptions {
  isVi: boolean;
  dailyCap: number;
  /** Earned Time granted alongside the completion, in minutes. */
  earnedMinutes?: number;
  domainLabel: (domain: RankDomain) => string;
}

/**
 * One sentence per outcome. It always says what the platform did, and never
 * implies XP that the trigger did not write.
 */
export function describeTaskCompletion(
  outcome: TaskCompletionOutcome,
  options: TaskCompletionCopyOptions,
): { message: string; code?: RankOutsidePlanCode } {
  const earned = options.earnedMinutes ?? 5;
  const base = options.isVi
    ? `Đã hoàn thành nhiệm vụ (+${earned} phút thời gian kiếm được).`
    : `Task completed (+${earned}m Earned Time).`;

  if (!outcome.viaPlan) {
    return {
      message: options.isVi
        ? `Đã hoàn thành (+${earned} phút thời gian kiếm được), nhưng nhiệm vụ không nằm trong kế hoạch hôm nay nên chưa cộng XP Rank.`
        : `Task completed (+${earned}m Earned Time), but it is not in today's plan, so no LIFE RANK XP was awarded.`,
      code: RANK_OUTSIDE_PLAN_CODE,
    };
  }

  if (outcome.capped) {
    return {
      message: options.isVi
        ? `${base} 0 XP Rank — hôm nay đã đạt hạn mức ${options.dailyCap} XP.`
        : `${base} 0 LIFE RANK XP — today's ${options.dailyCap} XP daily cap is already full.`,
    };
  }

  if (outcome.award) {
    const label = options.domainLabel(outcome.award.domain);
    if (outcome.award.alreadyCounted) {
      return {
        message: options.isVi
          ? `${base} Nhiệm vụ này đã được tính +${outcome.award.xp} XP Rank trước đó nên không cộng thêm.`
          : `${base} This task already earned +${outcome.award.xp} LIFE RANK XP earlier, so nothing was added.`,
      };
    }
    return {
      message: options.isVi
        ? `${base} +${outcome.award.xp} XP Rank → ${label}.`
        : `${base} +${outcome.award.xp} LIFE RANK XP → ${label}.`,
    };
  }

  return { message: base };
}
