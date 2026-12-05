export function toIso(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  return String(value);
}

export function formatMinutes(total: number): string {
  const safe = Math.max(0, Math.round(total));
  const hours = Math.floor(safe / 60);
  const minutes = safe % 60;
  if (hours === 0) return `${minutes}m`;
  if (minutes === 0) return `${hours}h`;
  return `${hours}h ${String(minutes).padStart(2, "0")}m`;
}

export function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const hours = Math.floor(safe / 3600);
  const minutes = Math.floor((safe % 3600) / 60);
  const seconds = safe % 60;
  if (hours > 0) {
    return `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
  }
  return `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

function formatWithSafeZone(
  localeTag: string,
  options: Intl.DateTimeFormatOptions,
  timeZone: string,
  date: Date,
): string {
  try {
    return new Intl.DateTimeFormat(localeTag, { ...options, timeZone }).format(date);
  } catch {
    return new Intl.DateTimeFormat(localeTag, { ...options, timeZone: "UTC" }).format(date);
  }
}

export function formatDate(
  value: string | null,
  options: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" },
  timeZone = "Asia/Ho_Chi_Minh",
  locale: "en" | "vi" = "en",
): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return formatWithSafeZone(locale === "vi" ? "vi-VN" : "en-GB", options, timeZone, date);
}

export function formatDateLong(
  value: string,
  timeZone = "Asia/Ho_Chi_Minh",
  locale: "en" | "vi" = "en",
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return formatWithSafeZone(
    locale === "vi" ? "vi-VN" : "en-GB",
    { weekday: "long", day: "numeric", month: "long" },
    timeZone,
    date,
  );
}

export function formatTime(value: string, timeZone = "Asia/Ho_Chi_Minh"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return formatWithSafeZone("en-GB", { hour: "2-digit", minute: "2-digit" }, timeZone, date);
}

export function todayIso(timeZone = "Asia/Ho_Chi_Minh"): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    timeZone,
  }).formatToParts(new Date());
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  return `${get("year")}-${get("month")}-${get("day")}`;
}

export function greetingForDate(
  date: Date,
  timeZone?: string,
  locale: "en" | "vi" = "en",
): string {
  const hour = Number(
    new Intl.DateTimeFormat("en-GB", {
      hour: "numeric",
      hour12: false,
      ...(timeZone ? { timeZone } : {}),
    }).format(date),
  );
  if (locale === "vi") {
    if (hour < 5) return "Vẫn còn thức à";
    if (hour < 12) return "Chào buổi sáng";
    if (hour < 18) return "Chào buổi chiều";
    return "Chào buổi tối";
  }
  if (hour < 5) return "Still up";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export function greeting(timeZone = "Asia/Ho_Chi_Minh", locale: "en" | "vi" = "en"): string {
  return greetingForDate(new Date(), timeZone, locale);
}

export function initials(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("");
}

export function relativeDue(
  value: string | null,
  timeZone = "Asia/Ho_Chi_Minh",
  locale: "en" | "vi" = "en",
): string | null {
  if (!value) return null;
  const date = new Date(value);
  const now = new Date();
  const dayMs = 86_400_000;
  const startOf = (input: Date) =>
    new Date(
      new Intl.DateTimeFormat("en-CA", {
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        timeZone,
      }).format(input),
    ).getTime();
  const diff = Math.round((startOf(date) - startOf(now)) / dayMs);
  if (locale === "vi") {
    if (diff < 0) return `Quá hạn ${Math.abs(diff)} ngày`;
    if (diff === 0) return "Hạn hôm nay";
    if (diff === 1) return "Hạn ngày mai";
    return `Còn ${diff} ngày`;
  }
  if (diff < 0) return `${Math.abs(diff)}d overdue`;
  if (diff === 0) return "Due today";
  if (diff === 1) return "Due tomorrow";
  return `Due in ${diff}d`;
}

export function formatDurationSeconds(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  return formatMinutes(Math.round(seconds / 60));
}
