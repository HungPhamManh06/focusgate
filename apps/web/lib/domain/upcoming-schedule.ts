import type { Task } from "@/lib/data/types";

export interface ParsedNaturalSchedule {
  cleanTitle: string;
  dueDate: string | null; // YYYY-MM-DD
}

export interface QuickRescheduleOption {
  key: "today" | "tomorrow" | "weekend" | "next_week";
  dateIso: string; // YYYY-MM-DD
  labelEn: string;
  labelVi: string;
}

export interface UpcomingDayBucket {
  dateIso: string; // YYYY-MM-DD
  isToday: boolean;
  isTomorrow: boolean;
  dayOfWeek: number; // 0 (Sun) .. 6 (Sat)
  tasks: Task[];
}

export interface UpcomingScheduleModel {
  overdue: Task[];
  days: UpcomingDayBucket[];
  later: Task[];
  unscheduled: Task[];
}

/** Add `deltaDays` to a YYYY-MM-DD string using UTC calendar arithmetic (timezone-safe). */
export function addDaysIso(baseIso: string, deltaDays: number): string {
  const [y, m, d] = baseIso.split("-").map(Number);
  const dt = new Date(Date.UTC(y || 2026, (m || 1) - 1, (d || 1) + deltaDays));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function getDayOfWeekUtc(dateIso: string): number {
  const [y, m, d] = dateIso.split("-").map(Number);
  return new Date(Date.UTC(y || 2026, (m || 1) - 1, d || 1)).getUTCDay();
}

/** Extract YYYY-MM-DD from an ISO timestamp or date string. */
export function extractDateIso(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const match = raw.match(/^(\d{4}-\d{2}-\d{2})/);
  return match?.[1] ?? null;
}

/** Compute next occurrence of a target weekday (0=Sun..6=Sat), always >= tomorrow when today matches. */
function nextWeekdayIso(todayIso: string, targetDow: number): string {
  const curDow = getDayOfWeekUtc(todayIso);
  let delta = (targetDow - curDow + 7) % 7;
  if (delta === 0) delta = 7;
  return addDaysIso(todayIso, delta);
}

/**
 * Compute standard Todoist-style quick reschedule targets from `todayIso`.
 */
export function computeQuickRescheduleOptions(todayIso: string): QuickRescheduleOption[] {
  const tomorrow = addDaysIso(todayIso, 1);
  const dow = getDayOfWeekUtc(todayIso);
  // Weekend = upcoming Saturday (or Sunday if today is Saturday)
  const weekendDelta = dow === 6 ? 1 : (6 - dow + 7) % 7 || 7;
  const weekend = addDaysIso(todayIso, weekendDelta);
  // Next week = upcoming Monday
  const nextMondayDelta = dow === 1 ? 7 : (8 - dow) % 7 || 7;
  const nextWeek = addDaysIso(todayIso, nextMondayDelta);

  return [
    { key: "today", dateIso: todayIso, labelEn: "Today", labelVi: "Hôm nay" },
    { key: "tomorrow", dateIso: tomorrow, labelEn: "Tomorrow", labelVi: "Ngày mai" },
    { key: "weekend", dateIso: weekend, labelEn: "This weekend", labelVi: "Cuối tuần" },
    { key: "next_week", dateIso: nextWeek, labelEn: "Next week", labelVi: "Tuần sau" },
  ];
}

/**
 * Parse natural Vietnamese/English date hints from a quick-add task title.
 * Examples:
 * - "Nộp báo cáo ngày mai" -> { cleanTitle: "Nộp báo cáo", dueDate: tomorrow }
 * - "Họp khách hàng thứ 5" -> { cleanTitle: "Họp khách hàng", dueDate: nextThu }
 * - "Ôn thi 05/12" -> { cleanTitle: "Ôn thi", dueDate: "2026-12-05" }
 * - "Review PR tomorrow" -> { cleanTitle: "Review PR", dueDate: tomorrow }
 */
export function parseNaturalDateFromTitle(
  rawInput: string,
  todayIso: string,
): ParsedNaturalSchedule {
  const trimmed = rawInput.trim();
  if (!trimmed) return { cleanTitle: "", dueDate: null };

  const [baseYearStr, baseMonthStr] = todayIso.split("-");
  const baseYear = Number(baseYearStr) || 2026;
  const baseMonth = Number(baseMonthStr) || 1;

  // 1. Explicit ISO date YYYY-MM-DD
  const isoMatch = trimmed.match(/(?:^|\s)(\d{4}-\d{2}-\d{2})(?=$|\s)/);
  if (isoMatch?.[1]) {
    const clean = trimmed.replace(isoMatch[0], " ").replace(/\s+/g, " ").trim();
    return { cleanTitle: clean || trimmed, dueDate: isoMatch[1] };
  }

  // 2. Explicit DD/MM or DD-MM (optionally preceded by "ngày" / "on")
  const dmMatch = trimmed.match(/(?:^|\s)(?:ngày\s+|vào\s+|on\s+)?(\d{1,2})[\/\-](\d{1,2})(?=$|\s)/i);
  if (dmMatch) {
    const day = Number(dmMatch[1]);
    const month = Number(dmMatch[2]);
    if (day >= 1 && day <= 31 && month >= 1 && month <= 12) {
      const year = month < baseMonth ? baseYear + 1 : baseYear;
      const dueDate = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
      const clean = trimmed.replace(dmMatch[0], " ").replace(/\s+/g, " ").trim();
      return { cleanTitle: clean || trimmed, dueDate };
    }
  }

  // 3. Relative Vietnamese / English keywords
  const keywordRules: Array<{ regex: RegExp; resolve: () => string }> = [
    {
      regex: /(?:^|\s)(?:vào\s+)?(?:ngày\s+kia|mốt|day\s+after\s+tomorrow)(?=$|\s)/i,
      resolve: () => addDaysIso(todayIso, 2),
    },
    {
      regex: /(?:^|\s)(?:vào\s+)?(?:ngày\s+mai|mai|tomorrow|tmr)(?=$|\s)/i,
      resolve: () => addDaysIso(todayIso, 1),
    },
    {
      regex: /(?:^|\s)(?:vào\s+)?(?:hôm\s+nay|today)(?=$|\s)/i,
      resolve: () => todayIso,
    },
    {
      regex: /(?:^|\s)(?:vào\s+)?(?:tuần\s+sau|tuần\s+tới|next\s+week)(?=$|\s)/i,
      resolve: () => nextWeekdayIso(todayIso, 1),
    },
    {
      regex: /(?:^|\s)(?:vào\s+)?(?:cuối\s+tuần|weekend)(?=$|\s)/i,
      resolve: () => {
        const dow = getDayOfWeekUtc(todayIso);
        const delta = dow === 6 ? 1 : (6 - dow + 7) % 7 || 7;
        return addDaysIso(todayIso, delta);
      },
    },
    {
      regex: /(?:^|\s)(?:vào\s+)?(?:chủ\s+nhật|cn|sunday|sun)(?=$|\s)/i,
      resolve: () => nextWeekdayIso(todayIso, 0),
    },
    {
      regex: /(?:^|\s)(?:vào\s+)?(?:thứ\s*2|thứ\s+hai|t2|monday|mon)(?=$|\s)/i,
      resolve: () => nextWeekdayIso(todayIso, 1),
    },
    {
      regex: /(?:^|\s)(?:vào\s+)?(?:thứ\s*3|thứ\s+ba|t3|tuesday|tue)(?=$|\s)/i,
      resolve: () => nextWeekdayIso(todayIso, 2),
    },
    {
      regex: /(?:^|\s)(?:vào\s+)?(?:thứ\s*4|thứ\s+tư|t4|wednesday|wed)(?=$|\s)/i,
      resolve: () => nextWeekdayIso(todayIso, 3),
    },
    {
      regex: /(?:^|\s)(?:vào\s+)?(?:thứ\s*5|thứ\s+năm|t5|thursday|thu)(?=$|\s)/i,
      resolve: () => nextWeekdayIso(todayIso, 4),
    },
    {
      regex: /(?:^|\s)(?:vào\s+)?(?:thứ\s*6|thứ\s+sáu|t6|friday|fri)(?=$|\s)/i,
      resolve: () => nextWeekdayIso(todayIso, 5),
    },
    {
      regex: /(?:^|\s)(?:vào\s+)?(?:thứ\s*7|thứ\s+bảy|t7|saturday|sat)(?=$|\s)/i,
      resolve: () => nextWeekdayIso(todayIso, 6),
    },
  ];

  for (const rule of keywordRules) {
    const m = trimmed.match(rule.regex);
    if (m) {
      const clean = trimmed.replace(m[0], " ").replace(/\s+/g, " ").trim();
      return { cleanTitle: clean || trimmed, dueDate: rule.resolve() };
    }
  }

  return { cleanTitle: trimmed, dueDate: null };
}

/**
 * Group open tasks into Todoist-style Upcoming buckets:
 * overdue, 14 upcoming days (starting today), later (>14d), and unscheduled.
 */
export function buildUpcomingSchedule(
  tasks: Task[],
  todayIso: string,
  daysCount = 14,
): UpcomingScheduleModel {
  const openTasks = tasks.filter((t) => t.status !== "completed" && t.status !== "cancelled");
  const dayMap = new Map<string, Task[]>();
  const dayIsos: string[] = [];
  for (let i = 0; i < daysCount; i += 1) {
    const iso = addDaysIso(todayIso, i);
    dayIsos.push(iso);
    dayMap.set(iso, []);
  }
  const lastWindowIso = dayIsos[dayIsos.length - 1] ?? todayIso;

  const overdue: Task[] = [];
  const later: Task[] = [];
  const unscheduled: Task[] = [];

  for (const task of openTasks) {
    const d = extractDateIso(task.dueDate);
    if (!d) {
      unscheduled.push(task);
    } else if (d < todayIso) {
      overdue.push(task);
    } else if (dayMap.has(d)) {
      dayMap.get(d)!.push(task);
    } else if (d > lastWindowIso) {
      later.push(task);
    }
  }

  const days: UpcomingDayBucket[] = dayIsos.map((iso, idx) => ({
    dateIso: iso,
    isToday: idx === 0,
    isTomorrow: idx === 1,
    dayOfWeek: getDayOfWeekUtc(iso),
    tasks: dayMap.get(iso) ?? [],
  }));

  later.sort((a, b) => (extractDateIso(a.dueDate) ?? "").localeCompare(extractDateIso(b.dueDate) ?? ""));

  return { overdue, days, later, unscheduled };
}
