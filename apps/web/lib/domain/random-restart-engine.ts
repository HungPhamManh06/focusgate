import {
  RANDOM_RESTART_CATEGORIES,
  type MoodRecoveryLinkedFeature,
  type RandomRestartCategory,
  type RandomRestartChallenge,
} from "./random-restart-challenges.ts";

export const RANDOM_RESTART_STORAGE_KEY = "focusgate:random-restart:v1";
export const RANDOM_RESTART_RECENT_LIMIT = 8;

/** Probability of choosing each category before unavailable categories are removed. */
export const RANDOM_RESTART_CATEGORY_WEIGHTS: Readonly<
  Record<RandomRestartCategory, number>
> = {
  environment: 0.25,
  energy: 0.2,
  brain: 0.2,
  action: 0.25,
  mind: 0.1,
};

export interface PickChallengeOptions {
  recentIds?: readonly string[];
  disabledIds?: ReadonlySet<string>;
  /** Challenges that need an unavailable feature (music, 3D room, etc.) are skipped. */
  disabledFeatures?: ReadonlySet<MoodRecoveryLinkedFeature>;
  random?: () => number;
  weights?: Readonly<Partial<Record<RandomRestartCategory, number>>>;
}

function clampRandom(value: number): number {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 0.999999999;
  return value;
}

function isChallengeAvailable(
  challenge: RandomRestartChallenge,
  disabledIds?: ReadonlySet<string>,
  disabledFeatures?: ReadonlySet<MoodRecoveryLinkedFeature>,
): boolean {
  if (challenge.enabled === false) return false;
  if (disabledIds?.has(challenge.id)) return false;
  if (
    challenge.linkedFeature &&
    disabledFeatures?.has(challenge.linkedFeature)
  ) {
    return false;
  }
  return true;
}

/**
 * Pick a challenge with weighted categories. Challenges in `recentIds` are
 * skipped when at least one other challenge is available. Disabled challenges
 * never enter the pool. Returns null when no challenge is available.
 */
export function pickRandomRestartChallenge(
  challenges: readonly RandomRestartChallenge[],
  options: PickChallengeOptions = {},
): RandomRestartChallenge | null {
  const random = options.random ?? Math.random;
  const pool = challenges.filter((challenge) =>
    isChallengeAvailable(challenge, options.disabledIds, options.disabledFeatures),
  );
  if (pool.length === 0) return null;

  const recent = new Set(options.recentIds ?? []);
  const fresh = pool.filter((challenge) => !recent.has(challenge.id));
  const candidates = fresh.length > 0 ? fresh : pool;

  const byCategory = new Map<RandomRestartCategory, RandomRestartChallenge[]>();
  for (const challenge of candidates) {
    const list = byCategory.get(challenge.category);
    if (list) list.push(challenge);
    else byCategory.set(challenge.category, [challenge]);
  }

  const weightedCategories: Array<{ category: RandomRestartCategory; weight: number }> = [];
  for (const category of RANDOM_RESTART_CATEGORIES) {
    const weight = options.weights?.[category] ?? RANDOM_RESTART_CATEGORY_WEIGHTS[category];
    if (byCategory.has(category) && Number.isFinite(weight) && weight > 0) {
      weightedCategories.push({ category, weight });
    }
  }

  // Future custom categories still work: give them a small even share when no
  // configured weight exists for them.
  const knownCategories = new Set<RandomRestartCategory>(RANDOM_RESTART_CATEGORIES);
  for (const [category, list] of byCategory) {
    if (knownCategories.has(category) || list.length === 0) continue;
    weightedCategories.push({ category, weight: 1 });
  }

  if (weightedCategories.length === 0) {
    const index = Math.min(candidates.length - 1, Math.floor(clampRandom(random()) * candidates.length));
    return candidates[index] ?? null;
  }

  const totalWeight = weightedCategories.reduce((sum, entry) => sum + entry.weight, 0);
  let roll = clampRandom(random()) * totalWeight;
  let chosen = weightedCategories[weightedCategories.length - 1]!.category;
  for (const entry of weightedCategories) {
    if (roll < entry.weight) {
      chosen = entry.category;
      break;
    }
    roll -= entry.weight;
  }

  const categoryPool = byCategory.get(chosen) ?? candidates;
  const index = Math.min(categoryPool.length - 1, Math.floor(clampRandom(random()) * categoryPool.length));
  return categoryPool[index] ?? null;
}

export type RandomRestartStage = "idle" | "challenge" | "complete";

/**
 * Minimal, non-sensitive state kept in localStorage. No account, task, or
 * health data is stored here.
 */
export interface RandomRestartSession {
  version: 1;
  dateKey: string;
  stage: RandomRestartStage;
  challengeId: string | null;
  /** Set when the user presses I'M READY. Null while the challenge is previewed. */
  challengeStartedAtMs: number | null;
  recentIds: string[];
  completedToday: number;
}

export function createEmptyRandomRestartSession(dateKey: string): RandomRestartSession {
  return {
    version: 1,
    dateKey,
    stage: "idle",
    challengeId: null,
    challengeStartedAtMs: null,
    recentIds: [],
    completedToday: 0,
  };
}

function applyDateRollover(
  session: RandomRestartSession,
  dateKey: string,
): RandomRestartSession {
  if (session.dateKey === dateKey) return session;
  return {
    ...session,
    dateKey,
    completedToday: 0,
  };
}

export function parseRandomRestartSession(
  raw: string | null,
  dateKey: string,
): RandomRestartSession | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const record = value as Record<string, unknown>;
  if (record.version !== 1) return null;
  if (
    record.stage !== "idle" &&
    record.stage !== "challenge" &&
    record.stage !== "complete"
  ) {
    return null;
  }
  const stage = record.stage as RandomRestartStage;

  const challengeId =
    record.challengeId === null || typeof record.challengeId === "string"
      ? record.challengeId
      : undefined;
  if (challengeId === undefined) return null;
  if ((stage === "challenge" || stage === "complete") && !challengeId) return null;
  if (stage === "idle" && challengeId) return null;

  const challengeStartedAtMs =
    record.challengeStartedAtMs === null || record.challengeStartedAtMs === undefined
      ? null
      : typeof record.challengeStartedAtMs === "number" &&
          Number.isFinite(record.challengeStartedAtMs) &&
          record.challengeStartedAtMs > 0
        ? record.challengeStartedAtMs
        : undefined;
  if (challengeStartedAtMs === undefined) return null;
  if (stage !== "challenge" && challengeStartedAtMs !== null) return null;

  if (!Array.isArray(record.recentIds)) return null;
  if (!record.recentIds.every((id) => typeof id === "string")) return null;
  const recentIds = Array.from(
    new Set(record.recentIds as string[]),
  ).slice(0, RANDOM_RESTART_RECENT_LIMIT);

  if (
    typeof record.completedToday !== "number" ||
    !Number.isFinite(record.completedToday) ||
    record.completedToday < 0
  ) {
    return null;
  }

  const storedDateKey =
    typeof record.dateKey === "string" && record.dateKey.length > 0
      ? record.dateKey
      : dateKey;

  return applyDateRollover(
    {
      version: 1,
      dateKey: storedDateKey,
      stage,
      challengeId,
      challengeStartedAtMs,
      recentIds,
      completedToday: Math.trunc(record.completedToday),
    },
    dateKey,
  );
}

export interface RollChallengeInput {
  session: RandomRestartSession;
  challenges: readonly RandomRestartChallenge[];
  dateKey: string;
  disabledIds?: ReadonlySet<string>;
  disabledFeatures?: ReadonlySet<MoodRecoveryLinkedFeature>;
  random?: () => number;
  weights?: PickChallengeOptions["weights"];
}

export interface RollChallengeResult {
  session: RandomRestartSession;
  challenge: RandomRestartChallenge | null;
}

/** Pick the next challenge and store it as the active preview. */
export function rollNextRandomRestartChallenge(
  input: RollChallengeInput,
): RollChallengeResult {
  const base = applyDateRollover(input.session, input.dateKey);
  const challenge = pickRandomRestartChallenge(input.challenges, {
    recentIds: base.recentIds,
    disabledIds: input.disabledIds,
    disabledFeatures: input.disabledFeatures,
    random: input.random,
    weights: input.weights,
  });
  if (!challenge) return { session: base, challenge: null };

  return {
    challenge,
    session: {
      ...base,
      stage: "challenge",
      challengeId: challenge.id,
      challengeStartedAtMs: null,
      recentIds: [
        challenge.id,
        ...base.recentIds.filter((id) => id !== challenge.id),
      ].slice(0, RANDOM_RESTART_RECENT_LIMIT),
    },
  };
}

export function markRandomRestartReady(
  session: RandomRestartSession,
  nowMs: number,
): RandomRestartSession {
  if (session.stage !== "challenge" || !session.challengeId) return session;
  if (session.challengeStartedAtMs !== null) return session;
  return { ...session, challengeStartedAtMs: nowMs };
}

export function completeRandomRestartChallenge(
  session: RandomRestartSession,
  dateKey: string,
): RandomRestartSession {
  if (session.stage !== "challenge" || !session.challengeId) return session;
  const base = applyDateRollover(session, dateKey);
  return {
    ...base,
    stage: "complete",
    challengeStartedAtMs: null,
    completedToday: base.completedToday + 1,
  };
}

/** Finish the recovery flow and return to the idle card. Keeps history. */
export function returnRandomRestartToIdle(
  session: RandomRestartSession,
  dateKey: string,
): RandomRestartSession {
  const base = applyDateRollover(session, dateKey);
  return {
    ...base,
    stage: "idle",
    challengeId: null,
    challengeStartedAtMs: null,
  };
}

export interface RestartContinuationTask {
  id: string;
  title: string;
  status: "todo" | "in_progress" | "completed" | "cancelled";
  inTodayPlan: boolean;
}

/**
 * Prefer a task that is already in progress, then a task from today's plan,
 * then the first open task.
 */
export function pickPreferredContinuationTask(
  tasks: readonly RestartContinuationTask[],
): RestartContinuationTask | null {
  const open = tasks.filter(
    (task) => task.status === "todo" || task.status === "in_progress",
  );
  if (open.length === 0) return null;
  return (
    open.find((task) => task.status === "in_progress") ??
    open.find((task) => task.inTodayPlan) ??
    open[0] ??
    null
  );
}

export function findRandomRestartChallenge(
  challenges: readonly RandomRestartChallenge[],
  id: string | null | undefined,
): RandomRestartChallenge | null {
  if (!id) return null;
  return challenges.find((challenge) => challenge.id === id) ?? null;
}
