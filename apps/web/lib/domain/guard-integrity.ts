/**
 * Guard Integrity / Shield Day pure rules.
 *
 * Android reports "monitoring_disabled" and "monitoring_rearmed" events with
 * their local date. The server derives the daily Shield status so the client
 * can never mint a reward. Personal Strict Mode stays friction, not DRM.
 */

export type GuardEventType =
  | "monitoring_disabled"
  | "monitoring_rearmed"
  | "bounded_break_started";

export interface GuardEventInput {
  eventType: GuardEventType;
  occurredAt: string;
  localDate: string;
  planId?: string | null;
}

export interface GuardPlanDayInput {
  date: string;
  planId: string;
  status: "draft" | "confirmed" | "active" | "completed" | "skipped";
}

export type GuardDayStatus = "shield" | "rescued" | "broken" | "none";

export interface GuardDaySummary {
  date: string;
  status: GuardDayStatus;
  completed: boolean;
  earlyOffCount: number;
  wasRescued: boolean;
}

export interface GuardOverview {
  today: string;
  timezone: string;
  todayStatus: GuardDayStatus;
  days: GuardDaySummary[];
  currentStreak: number;
  perfectDays: number;
  rescuedDays: number;
  brokenDays: number;
  bonusCoins: number;
}

export const GUARD_RESCUE_WINDOW_MINUTES = 15;
export const GUARD_SHIELD_BONUS_COINS = 25;

function ms(value: string): number {
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : NaN;
}

/**
 * A day is:
 * - shield: plan completed and no monitoring_disabled event that day
 * - rescued: plan completed, an early off happened, and monitoring was re-armed within 15 minutes
 * - broken: an early off was not re-armed within 15 minutes, or the plan stayed incomplete
 * - none: no plan and no unresolved early off
 */
export function classifyGuardDay(
  date: string,
  planStatus: GuardPlanDayInput["status"] | null,
  events: ReadonlyArray<GuardEventInput>,
): GuardDaySummary {
  const dayEvents = events
    .filter((event) => event.localDate === date)
    .slice()
    .sort((a, b) => ms(a.occurredAt) - ms(b.occurredAt));
  const earlyOffs = dayEvents.filter((event) => event.eventType === "monitoring_disabled");
  const reArms = dayEvents.filter((event) => event.eventType === "monitoring_rearmed");
  const windowMs = GUARD_RESCUE_WINDOW_MINUTES * 60_000;
  const completed = planStatus === "completed";

  const firstOff = earlyOffs[0];
  const offAt = firstOff ? ms(firstOff.occurredAt) : NaN;
  const rescued = Boolean(
    firstOff &&
      reArms.some((event) => {
        const rearmedAt = ms(event.occurredAt);
        return (
          Number.isFinite(offAt) &&
          Number.isFinite(rearmedAt) &&
          rearmedAt >= offAt &&
          rearmedAt - offAt <= windowMs
        );
      }),
  );

  let status: GuardDayStatus = "none";
  if (earlyOffs.length > 0 && !rescued) {
    status = "broken";
  } else if (completed && earlyOffs.length === 0) {
    status = "shield";
  } else if (completed && rescued) {
    status = "rescued";
  }

  return {
    date,
    status,
    completed,
    earlyOffCount: earlyOffs.length,
    wasRescued: rescued,
  };
}

export function buildGuardOverview(input: {
  today: string;
  timezone: string;
  dates: ReadonlyArray<string>;
  plans: ReadonlyArray<GuardPlanDayInput>;
  events: ReadonlyArray<GuardEventInput>;
}): GuardOverview {
  const planByDate = new Map(input.plans.map((plan) => [plan.date, plan.status]));
  const days = input.dates.map((date) =>
    classifyGuardDay(date, planByDate.get(date) ?? null, input.events),
  );

  // Today with no resolved state yet is "in progress" and does not break an
  // ongoing streak from yesterday. A broken day always stops the count.
  let startIndex = days.length - 1;
  if (startIndex >= 0 && days[startIndex]!.status === "none") {
    startIndex -= 1;
  }
  let currentStreak = 0;
  for (let i = startIndex; i >= 0; i -= 1) {
    const status = days[i]!.status;
    if (status === "shield" || status === "rescued") {
      currentStreak += 1;
    } else {
      break;
    }
  }

  const today = days.find((day) => day.date === input.today) ?? null;
  return {
    today: input.today,
    timezone: input.timezone,
    todayStatus: today?.status ?? "none",
    days,
    currentStreak,
    perfectDays: days.filter((day) => day.status === "shield").length,
    rescuedDays: days.filter((day) => day.status === "rescued").length,
    brokenDays: days.filter((day) => day.status === "broken").length,
    bonusCoins: GUARD_SHIELD_BONUS_COINS,
  };
}

/** Last N local dates (ascending, oldest first) for a profile timezone. */
export function recentLocalDates(timezone: string, count: number, now: Date = new Date()): string[] {
  const dates: string[] = [];
  const safeCount = Math.max(1, Math.trunc(count));
  for (let i = safeCount - 1; i >= 0; i -= 1) {
    const day = new Date(now.getTime() - i * 86_400_000);
    let label: string;
    try {
      label = new Intl.DateTimeFormat("en-CA", {
        timeZone: timezone,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(day);
    } catch {
      label = day.toISOString().slice(0, 10);
    }
    dates.push(label);
  }
  return Array.from(new Set(dates)).sort();
}
