import type { RandomRestartChallenge } from "./random-restart-challenges.ts";

export const RANDOM_RESTART_XP_SOURCE = "random_restart" as const;

/**
 * Phase 1 only previews XP. It does not award XP and does not write to the
 * rank ledger. A later server-side gateway can implement this interface with
 * the existing rank XP service after it verifies the challenge completion.
 */
export interface RandomRestartXpPreview {
  challengeId: string;
  xp: number;
  source: typeof RANDOM_RESTART_XP_SOURCE;
  status: "preview_only";
}

export interface RandomRestartXpGateway {
  previewReward(challenge: RandomRestartChallenge): RandomRestartXpPreview;
}

export function createRandomRestartXpPreview(
  challenge: RandomRestartChallenge,
): RandomRestartXpPreview {
  return {
    challengeId: challenge.id,
    xp: Math.max(0, Math.trunc(challenge.rewardXp)),
    source: RANDOM_RESTART_XP_SOURCE,
    status: "preview_only",
  };
}

/** Local preview adapter. It never claims that XP was granted. */
export const randomRestartXpPreviewGateway: RandomRestartXpGateway = {
  previewReward: createRandomRestartXpPreview,
};
