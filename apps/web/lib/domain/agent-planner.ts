/**
 * Pure helpers shared by the Android-facing Tasks + Planner API.
 *
 * Kept free of `server-only`, Next and Supabase imports so Node tests can
 * exercise the date / recurrence validation without a live database.
 */

export const AGENT_TASK_KINDS = ["must_do", "should_do", "bonus"] as const;
export const AGENT_TASK_PRIORITIES = ["low", "medium", "high", "urgent"] as const;
export const AGENT_TASK_CATEGORIES = [
  "work",
  "study",
  "health",
  "personal",
  "finance",
  "other",
] as const;
export const AGENT_RECURRENCE_TYPES = ["daily", "weekdays", "custom"] as const;

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const SCHEDULE_TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

/** True only for a real calendar date in `YYYY-MM-DD` form (rejects 2026-02-30). */
export function isValidIsoDate(value: string): boolean {
  const match = ISO_DATE_RE.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

/**
 * Accepts either a calendar date (`YYYY-MM-DD`) or a full ISO timestamp (the
 * shape `Task.dueDate` is returned in), so clients can round-trip values.
 */
export function isValidDueDateInput(value: string): boolean {
  const trimmed = value.trim();
  if (ISO_DATE_RE.test(trimmed)) return isValidIsoDate(trimmed);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) return false;
  return !Number.isNaN(Date.parse(trimmed));
}

/** Normalizes a date-only input to noon UTC and timestamps to canonical ISO. */
export function normalizeDueDateInput(value: string | null | undefined): string | null {
  if (value === null || value === undefined) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (ISO_DATE_RE.test(trimmed)) {
    return isValidIsoDate(trimmed) ? `${trimmed}T12:00:00.000Z` : null;
  }
  const parsed = Date.parse(trimmed);
  return Number.isNaN(parsed) ? null : new Date(parsed).toISOString();
}

/** ISO weekday with Monday = 1 … Sunday = 7. */
export function isoWeekdayFromDate(dateIso: string): number {
  const [year, month, day] = dateIso.split("-").map(Number);
  const jsDay = new Date(Date.UTC(year || 1970, (month || 1) - 1, day || 1)).getUTCDay();
  return jsDay === 0 ? 7 : jsDay;
}

/** Deduplicates, sorts and filters weekdays to 1..7, falling back to Mon–Fri. */
export function normalizeDaysOfWeek(
  days: readonly number[] | null | undefined,
  fallback: readonly number[] = [1, 2, 3, 4, 5],
): number[] {
  const cleaned = Array.from(
    new Set(
      (days ?? []).filter(
        (day) => Number.isInteger(day) && day >= 1 && day <= 7,
      ),
    ),
  ).sort((a, b) => a - b);
  return cleaned.length > 0 ? cleaned : [...fallback];
}

export interface RecurringRuleSchedule {
  active: boolean;
  recurrenceType: "daily" | "weekdays" | "custom";
  daysOfWeek: number[];
}

/** Mirrors the web recurring-routine matching rules for a given ISO weekday. */
export function selectRecurringRulesForDay<T extends RecurringRuleSchedule>(
  rules: readonly T[],
  isoDay: number,
): T[] {
  return rules.filter((rule) => {
    if (!rule.active) return false;
    if (rule.recurrenceType === "daily") return true;
    if (rule.recurrenceType === "weekdays") return isoDay >= 1 && isoDay <= 5;
    return rule.daysOfWeek.includes(isoDay);
  });
}

/** Scheduled blocks are stored as trimmed `HH:MM` (24h) strings or null. */
export function isValidScheduleTime(value: string): boolean {
  return SCHEDULE_TIME_RE.test(value);
}
