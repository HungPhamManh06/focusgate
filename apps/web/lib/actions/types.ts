export interface ActionState {
  error?: string;
  success?: string;
  /** Server coin reward earned by this action and resulting authoritative balance. */
  coinsEarned?: number;
  coinBalance?: number;
  /**
   * A machine-readable follow-up for the client. `rank_outside_plan` means the
   * task was completed but awarded no LIFE RANK XP, so the UI can offer to add
   * it to today's plan instead of silently accepting a zero.
   */
  code?: "rank_outside_plan";
  /** Actual LIFE RANK XP outcome of a Mood Recovery challenge completion. */
  rankXpAward?: {
    xp: number;
    requestedXp: number;
    capped: boolean;
    duplicate: boolean;
    dailyCap: number;
  };
}

export const EMPTY_ACTION_STATE: ActionState = {};

export function firstIssue(error: { issues: { message: string }[] }): string {
  return error.issues[0]?.message ?? "Please check the form.";
}
