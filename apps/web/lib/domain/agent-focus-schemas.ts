import { z } from "zod";

/**
 * Shared schemas and pure response/timing helpers for the native Focus + Energy
 * agent API (`/api/agent/energy`, `/api/agent/focus/overview`).
 *
 * Kept free of server-only imports so node tests can exercise them directly.
 */

export const AGENT_ENERGY_LEVELS = ["high", "medium", "low"] as const;
export type AgentEnergyLevel = (typeof AGENT_ENERGY_LEVELS)[number];

export const AGENT_ENERGY_DAYS_MIN = 1;
export const AGENT_ENERGY_DAYS_MAX = 30;
export const AGENT_ENERGY_DAYS_DEFAULT = 7;

export const AGENT_FOCUS_OVERVIEW_DAYS_MIN = 1;
export const AGENT_FOCUS_OVERVIEW_DAYS_MAX = 90;
export const AGENT_FOCUS_OVERVIEW_DAYS_DEFAULT = 30;

export const AGENT_ENERGY_LEVEL_ERROR =
  "Energy level must be one of: high, medium, low.";

const energyLevelSchema = z.enum(AGENT_ENERGY_LEVELS, {
  errorMap: () => ({ message: AGENT_ENERGY_LEVEL_ERROR }),
});

/**
 * POST /api/agent/energy body.
 *
 * Accepts the canonical `{ level }` plus the legacy web/action alias
 * `{ energyLevel }`. An optional `note` is accepted and ignored until the
 * server exposes note storage for energy check-ins.
 */
export const agentEnergyCheckinSchema = z
  .object({
    level: energyLevelSchema.optional(),
    energyLevel: energyLevelSchema.optional(),
    note: z.string().trim().max(280).optional(),
  })
  .superRefine((value, ctx) => {
    if (!value.level && !value.energyLevel) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: "Energy level is required (high, medium, or low).",
        path: ["level"],
      });
    }
  })
  .transform((value) => ({
    level: (value.level ?? value.energyLevel) as AgentEnergyLevel,
    ...(value.note ? { note: value.note } : {}),
  }));

export type AgentEnergyCheckinInput = z.infer<typeof agentEnergyCheckinSchema>;

export interface AgentDaysQueryOptions {
  min: number;
  max: number;
  fallback: number;
}

/**
 * Parses a `?days=` query value, clamping numeric input into [min, max] and
 * falling back to the default for missing/non-numeric values.
 */
export function parseAgentDaysQuery(
  raw: string | null | undefined,
  options: AgentDaysQueryOptions,
): number {
  const min = Math.max(1, Math.trunc(options.min));
  const max = Math.max(min, Math.trunc(options.max));
  const fallback = Math.max(min, Math.min(max, Math.trunc(options.fallback)));
  if (raw === null || raw === undefined) return fallback;
  const trimmed = String(raw).trim();
  if (!/^-?\d+$/.test(trimmed)) return fallback;
  const parsed = Number.parseInt(trimmed, 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

export function parseEnergyDaysQuery(raw: string | null | undefined): number {
  return parseAgentDaysQuery(raw, {
    min: AGENT_ENERGY_DAYS_MIN,
    max: AGENT_ENERGY_DAYS_MAX,
    fallback: AGENT_ENERGY_DAYS_DEFAULT,
  });
}

export function parseFocusOverviewDaysQuery(
  raw: string | null | undefined,
): number {
  return parseAgentDaysQuery(raw, {
    min: AGENT_FOCUS_OVERVIEW_DAYS_MIN,
    max: AGENT_FOCUS_OVERVIEW_DAYS_MAX,
    fallback: AGENT_FOCUS_OVERVIEW_DAYS_DEFAULT,
  });
}

export interface AgentEnergyToday {
  localDate: string;
  energyLevel: AgentEnergyLevel;
}

export interface AgentEnergyHistoryEntry {
  localDate: string;
  energyLevel: AgentEnergyLevel;
}

export interface AgentCoinInfo {
  balance: number;
  version: number;
  updatedAtMs: number;
}

function toNonNegativeInt(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return 0;
  return Math.max(0, Math.trunc(value));
}

function mapHistory(
  history: readonly AgentEnergyHistoryEntry[],
): AgentEnergyHistoryEntry[] {
  return history.map((entry) => ({
    localDate: entry.localDate,
    energyLevel: entry.energyLevel,
  }));
}

function mapCoins(coins: AgentCoinInfo | null): AgentCoinInfo | null {
  if (!coins) return null;
  return {
    balance: toNonNegativeInt(coins.balance),
    version: toNonNegativeInt(coins.version),
    updatedAtMs: toNonNegativeInt(coins.updatedAtMs),
  };
}

export interface AgentEnergyGetPayload {
  level: AgentEnergyLevel | null;
  today: AgentEnergyToday | null;
  coinsEarned: number;
  coinsEarnedToday: number;
  coins: AgentCoinInfo | null;
  days: number;
  history: AgentEnergyHistoryEntry[];
}

/**
 * Shape returned by GET /api/agent/energy.
 * `level` and `coinsEarned` top-level aliases keep older native screens working
 * while `today`, `coinsEarnedToday`, `coins` and `history` carry the full state.
 */
export function buildAgentEnergyGetPayload(input: {
  today: AgentEnergyToday | null;
  history: readonly AgentEnergyHistoryEntry[];
  coinsEarnedToday: number;
  coins: AgentCoinInfo | null;
  days: number;
}): AgentEnergyGetPayload {
  const coinsEarnedToday = toNonNegativeInt(input.coinsEarnedToday);
  return {
    level: input.today?.energyLevel ?? null,
    today: input.today
      ? { localDate: input.today.localDate, energyLevel: input.today.energyLevel }
      : null,
    coinsEarned: coinsEarnedToday,
    coinsEarnedToday,
    coins: mapCoins(input.coins),
    days: Math.max(1, Math.trunc(input.days)),
    history: mapHistory(input.history),
  };
}

export interface AgentEnergySavedCheckin {
  localDate: string;
  energyLevel: AgentEnergyLevel;
  updatedAtMs?: number;
  rewardApplied?: boolean;
  coinsEarned?: number;
  balance?: number;
  version?: number;
  walletUpdatedAtMs?: number;
}

export interface AgentEnergyPostPayload {
  level: AgentEnergyLevel;
  today: AgentEnergyToday;
  energyLevel: AgentEnergyLevel;
  localDate: string;
  updatedAtMs?: number;
  rewardApplied: boolean;
  coinsEarned: number;
  coinsEarnedToday: number;
  balance?: number;
  version?: number;
  walletUpdatedAtMs?: number;
  coins: AgentCoinInfo | null;
  days: number;
  history: AgentEnergyHistoryEntry[];
}

/**
 * Shape returned by POST /api/agent/energy: the saved check-in (with reward
 * fields) plus fresh history and the running daily coin total.
 */
export function buildAgentEnergyPostPayload(input: {
  saved: AgentEnergySavedCheckin;
  history: readonly AgentEnergyHistoryEntry[];
  coinsEarnedToday: number;
  days: number;
}): AgentEnergyPostPayload {
  const coinsEarned = toNonNegativeInt(input.saved.coinsEarned);
  const coinsEarnedToday = Math.max(
    coinsEarned,
    toNonNegativeInt(input.coinsEarnedToday),
  );
  const hasBalance =
    typeof input.saved.balance === "number" && Number.isFinite(input.saved.balance);
  const hasVersion =
    typeof input.saved.version === "number" && Number.isFinite(input.saved.version);
  const coins: AgentCoinInfo | null = hasBalance
    ? {
        balance: toNonNegativeInt(input.saved.balance),
        version: hasVersion ? toNonNegativeInt(input.saved.version) : 0,
        updatedAtMs: toNonNegativeInt(input.saved.walletUpdatedAtMs),
      }
    : null;

  return {
    level: input.saved.energyLevel,
    today: {
      localDate: input.saved.localDate,
      energyLevel: input.saved.energyLevel,
    },
    energyLevel: input.saved.energyLevel,
    localDate: input.saved.localDate,
    ...(typeof input.saved.updatedAtMs === "number"
      ? { updatedAtMs: input.saved.updatedAtMs }
      : {}),
    rewardApplied: Boolean(input.saved.rewardApplied),
    coinsEarned,
    coinsEarnedToday,
    ...(hasBalance ? { balance: input.saved.balance } : {}),
    ...(hasVersion ? { version: input.saved.version } : {}),
    ...(typeof input.saved.walletUpdatedAtMs === "number"
      ? { walletUpdatedAtMs: input.saved.walletUpdatedAtMs }
      : {}),
    coins,
    days: Math.max(1, Math.trunc(input.days)),
    history: mapHistory(input.history),
  };
}

export interface AgentFocusTiming {
  elapsedSeconds: number;
  remainingSeconds: number;
  endsAt: string;
}

/**
 * Server-equivalent timing for an active focus session. Paused sessions freeze
 * elapsed time at `pausedAt`; `endsAt` is when the session would finish if it
 * ran (or resumed) from the same reference point.
 */
export function computeAgentFocusTiming(
  session: {
    startedAt: string;
    plannedMinutes: number;
    status: string;
    pausedAt?: string | null;
    pausedSeconds?: number;
  },
  nowMs: number = Date.now(),
): AgentFocusTiming {
  const startedMs = new Date(session.startedAt).getTime();
  const safeStartedMs = Number.isFinite(startedMs) ? startedMs : nowMs;
  const pausedAtMs =
    session.status === "paused" && session.pausedAt
      ? new Date(session.pausedAt).getTime()
      : NaN;
  const referenceMs = Number.isFinite(pausedAtMs) ? pausedAtMs : nowMs;
  const priorPausedSeconds = Math.max(
    0,
    Math.trunc(session.pausedSeconds ?? 0) || 0,
  );
  const elapsedSeconds = Math.max(
    0,
    Math.floor((referenceMs - safeStartedMs) / 1000) - priorPausedSeconds,
  );
  const plannedSeconds = Math.max(0, Math.round(session.plannedMinutes * 60));
  const remainingSeconds = Math.max(0, plannedSeconds - elapsedSeconds);
  return {
    elapsedSeconds,
    remainingSeconds,
    endsAt: new Date(referenceMs + remainingSeconds * 1000).toISOString(),
  };
}
