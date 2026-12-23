/**
 * "Lá thư tương lai" / Time Capsule pure rules.
 *
 * Validation mirrors the SQL constraints in migration 0047 so the form gives
 * immediate feedback. The database remains authoritative for dates, timezones
 * and opened state.
 */

export const TIME_CAPSULE_BODY_MIN = 20;
export const TIME_CAPSULE_BODY_MAX = 1200;
export const TIME_CAPSULE_TARGET_MIN = 30;
export const TIME_CAPSULE_TARGET_MAX = 5000;
export const TIME_CAPSULE_MAX_DAYS = 730;

export const CAPSULE_DATE_PRESETS = [7, 30, 90, 180, 365] as const;
export const CAPSULE_FOCUS_PRESETS = [60, 120, 300, 600] as const;

export type TimeCapsuleUnlockKind = "date" | "focus_minutes";
export type TimeCapsuleState = "sealed" | "ready" | "opened";

export interface TimeCapsuleSummary {
  id: string;
  unlockKind: TimeCapsuleUnlockKind;
  unlockDate: string | null;
  targetFocusMinutes: number | null;
  currentFocusMinutes: number | null;
  timezone: string;
  createdAt: string;
  openedAt: string | null;
  state: TimeCapsuleState;
}

export interface OpenedTimeCapsule extends TimeCapsuleSummary {
  body: string;
}

export interface TimeCapsuleDraftInput {
  body: string;
  unlockKind: TimeCapsuleUnlockKind;
  unlockDate?: string | null;
  targetFocusMinutes?: number | null;
}

export type TimeCapsuleValidationErrorCode =
  | "body_too_short"
  | "body_too_long"
  | "invalid_unlock_kind"
  | "invalid_unlock_date"
  | "date_in_past"
  | "date_too_far"
  | "invalid_focus_target"
  | "invalid_unlock_condition";

export interface ValidatedTimeCapsuleDraft {
  body: string;
  unlockKind: TimeCapsuleUnlockKind;
  unlockDate: string | null;
  targetFocusMinutes: number | null;
}

export type TimeCapsuleValidationResult =
  | { ok: true; value: ValidatedTimeCapsuleDraft }
  | { ok: false; code: TimeCapsuleValidationErrorCode };

export function normalizeTimeCapsuleBody(raw: string): string {
  return typeof raw === "string" ? raw.trim() : "";
}

export function isDateKey(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const date = new Date(Date.UTC(year, month - 1, day));
  return (
    date.getUTCFullYear() === year &&
    date.getUTCMonth() === month - 1 &&
    date.getUTCDate() === day
  );
}

export function addDaysToIsoDate(dateKey: string, days: number): string {
  if (!isDateKey(dateKey)) return dateKey;
  const date = new Date(`${dateKey}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + Math.trunc(days));
  return date.toISOString().slice(0, 10);
}

export function validateTimeCapsuleDraft(
  input: TimeCapsuleDraftInput,
  todayIso: string,
): TimeCapsuleValidationResult {
  const body = normalizeTimeCapsuleBody(input.body);
  if (body.length < TIME_CAPSULE_BODY_MIN) {
    return { ok: false, code: "body_too_short" };
  }
  if (body.length > TIME_CAPSULE_BODY_MAX) {
    return { ok: false, code: "body_too_long" };
  }

  if (input.unlockKind === "date") {
    if (input.targetFocusMinutes !== undefined && input.targetFocusMinutes !== null) {
      return { ok: false, code: "invalid_unlock_condition" };
    }
    const unlockDate = typeof input.unlockDate === "string" ? input.unlockDate : "";
    if (!isDateKey(unlockDate)) {
      return { ok: false, code: "invalid_unlock_date" };
    }
    if (unlockDate <= todayIso) {
      return { ok: false, code: "date_in_past" };
    }
    if (unlockDate > addDaysToIsoDate(todayIso, TIME_CAPSULE_MAX_DAYS)) {
      return { ok: false, code: "date_too_far" };
    }
    return {
      ok: true,
      value: {
        body,
        unlockKind: "date",
        unlockDate,
        targetFocusMinutes: null,
      },
    };
  }

  if (input.unlockKind === "focus_minutes") {
    if (input.unlockDate !== undefined && input.unlockDate !== null && input.unlockDate !== "") {
      return { ok: false, code: "invalid_unlock_condition" };
    }
    const target = Number(input.targetFocusMinutes);
    if (
      input.targetFocusMinutes === undefined ||
      input.targetFocusMinutes === null ||
      !Number.isInteger(target) ||
      target < TIME_CAPSULE_TARGET_MIN ||
      target > TIME_CAPSULE_TARGET_MAX
    ) {
      return { ok: false, code: "invalid_focus_target" };
    }
    return {
      ok: true,
      value: {
        body,
        unlockKind: "focus_minutes",
        unlockDate: null,
        targetFocusMinutes: target,
      },
    };
  }

  return { ok: false, code: "invalid_unlock_kind" };
}

export function localDateKeyInTimezone(timezone: string, date: Date = new Date()): string {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: timezone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const year = parts.find((part) => part.type === "year")?.value ?? "";
    const month = parts.find((part) => part.type === "month")?.value ?? "";
    const day = parts.find((part) => part.type === "day")?.value ?? "";
    return `${year}-${month}-${day}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/**
 * Client-side preview of a capsule state. The server RPC remains authoritative
 * when opening, but this keeps mocked/derived views consistent.
 */
export function deriveTimeCapsuleState(
  capsule: Pick<
    TimeCapsuleSummary,
    "openedAt" | "unlockKind" | "unlockDate" | "targetFocusMinutes" | "currentFocusMinutes" | "timezone"
  >,
  now: Date = new Date(),
): TimeCapsuleState {
  if (capsule.openedAt) return "opened";
  if (capsule.unlockKind === "date") {
    if (!capsule.unlockDate) return "sealed";
    return localDateKeyInTimezone(capsule.timezone, now) >= capsule.unlockDate ? "ready" : "sealed";
  }
  const current = Math.max(0, Math.round(capsule.currentFocusMinutes ?? 0));
  const target = Math.max(1, Math.round(capsule.targetFocusMinutes ?? 1));
  return current >= target ? "ready" : "sealed";
}

export interface TimeCapsuleProgress {
  currentMinutes: number;
  targetMinutes: number;
  remainingMinutes: number;
  percent: number;
}

export function computeTimeCapsuleProgress(
  capsule: Pick<TimeCapsuleSummary, "unlockKind" | "targetFocusMinutes" | "currentFocusMinutes">,
): TimeCapsuleProgress | null {
  if (capsule.unlockKind !== "focus_minutes") return null;
  const target = Math.max(1, Math.round(capsule.targetFocusMinutes ?? 1));
  const current = Math.min(target, Math.max(0, Math.round(capsule.currentFocusMinutes ?? 0)));
  return {
    currentMinutes: current,
    targetMinutes: target,
    remainingMinutes: Math.max(0, target - current),
    percent: Math.min(100, Math.max(0, Math.round((current / target) * 100))),
  };
}

export function parseTimeCapsuleState(value: unknown): TimeCapsuleState {
  return value === "opened" || value === "ready" || value === "sealed" ? value : "sealed";
}

export function parseTimeCapsuleUnlockKind(value: unknown): TimeCapsuleUnlockKind {
  return value === "focus_minutes" ? "focus_minutes" : "date";
}

export function timeCapsuleValidationMessage(
  code: TimeCapsuleValidationErrorCode,
  locale: "en" | "vi",
): string {
  const messages: Record<TimeCapsuleValidationErrorCode, { en: string; vi: string }> = {
    body_too_short: {
      en: `Write at least ${TIME_CAPSULE_BODY_MIN} characters so your future self has something to read.`,
      vi: `Hãy viết ít nhất ${TIME_CAPSULE_BODY_MIN} ký tự để bản thân tương lai có điều để đọc.`,
    },
    body_too_long: {
      en: `Keep the letter under ${TIME_CAPSULE_BODY_MAX} characters.`,
      vi: `Lá thư nên ngắn hơn ${TIME_CAPSULE_BODY_MAX} ký tự.`,
    },
    invalid_unlock_kind: {
      en: "Choose a valid unlock condition.",
      vi: "Hãy chọn một điều kiện mở thư hợp lệ.",
    },
    invalid_unlock_date: {
      en: "Choose a valid unlock date.",
      vi: "Hãy chọn ngày mở thư hợp lệ.",
    },
    date_in_past: {
      en: "The unlock date must be after today.",
      vi: "Ngày mở thư phải sau hôm nay.",
    },
    date_too_far: {
      en: `Choose an unlock date within ${TIME_CAPSULE_MAX_DAYS} days.`,
      vi: `Ngày mở thư phải nằm trong vòng ${TIME_CAPSULE_MAX_DAYS} ngày.`,
    },
    invalid_focus_target: {
      en: `Focus minutes must be between ${TIME_CAPSULE_TARGET_MIN} and ${TIME_CAPSULE_TARGET_MAX}.`,
      vi: `Số phút tập trung phải từ ${TIME_CAPSULE_TARGET_MIN} đến ${TIME_CAPSULE_TARGET_MAX}.`,
    },
    invalid_unlock_condition: {
      en: "Only one unlock condition can be active.",
      vi: "Mỗi lá thư chỉ dùng một điều kiện mở.",
    },
  };
  return messages[code][locale];
}
