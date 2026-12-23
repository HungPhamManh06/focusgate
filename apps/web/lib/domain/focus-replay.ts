/**
 * "Thước phim 7 ngày" / Focus Replay pure rules.
 *
 * Builds a deterministic, story-shaped summary from already verified server
 * data. No randomness, no external AI, no task titles and no reward writes.
 * Date boundaries always follow the profile timezone supplied by the server.
 */

export const REPLAY_PERIOD_OPTIONS = [7, 30] as const;
export type ReplayPeriodDays = (typeof REPLAY_PERIOD_OPTIONS)[number];

export const REPLAY_CATEGORIES = [
  "work",
  "study",
  "health",
  "personal",
  "finance",
  "other",
] as const;
export type ReplayCategory = (typeof REPLAY_CATEGORIES)[number];

export type ReplayTitleId =
  | "steady_keeper"
  | "midnight_architect"
  | "sunrise_gatekeeper"
  | "task_sniper"
  | "foundation_builder";

export type ReplaySlideId =
  | "cover"
  | "focus"
  | "golden_hour"
  | "tasks"
  | "guard"
  | "rewards"
  | "closing";

export interface ReplayFocusRecord {
  startedAt: string;
  creditedMinutes: number;
  isValid: boolean;
  status: string;
}

export interface ReplayTaskRecord {
  completedAt: string;
  category: string | null;
}

export interface ReplayGuardDayRecord {
  date: string;
  status: "shield" | "rescued" | "broken" | "none";
}

export interface ReplayCoinRecord {
  createdAt: string;
  delta: number;
}

export interface ReplayXpRecord {
  createdAt: string;
  xp: number;
}

export interface ReplayBlockedAttemptRecord {
  occurredAt: string;
}

export interface ReplayInput {
  periodDays: ReplayPeriodDays;
  /** Local calendar date (YYYY-MM-DD) of "today" in the profile timezone. */
  today: string;
  timezone: string;
  focusSessions: ReadonlyArray<ReplayFocusRecord>;
  completedTasks: ReadonlyArray<ReplayTaskRecord>;
  guardDays: ReadonlyArray<ReplayGuardDayRecord>;
  coinEntries: ReadonlyArray<ReplayCoinRecord>;
  xpEntries: ReadonlyArray<ReplayXpRecord>;
  blockedAttempts: ReadonlyArray<ReplayBlockedAttemptRecord>;
}

export interface ReplayTitleCopy {
  title: string;
  description: string;
}

export const REPLAY_TITLES: Record<
  ReplayTitleId,
  { en: ReplayTitleCopy; vi: ReplayTitleCopy }
> = {
  steady_keeper: {
    en: {
      title: "The Steady Keeper",
      description: "You showed up consistently — that is a real skill, not luck.",
    },
    vi: {
      title: "Người Giữ Nhịp Đều Đặn",
      description: "Bạn đã xuất hiện đều đặn — đó là một kỹ năng thật sự, không phải may mắn.",
    },
  },
  midnight_architect: {
    en: {
      title: "The Midnight Architect",
      description: "Your best ideas tend to wake up after the city has gone quiet.",
    },
    vi: {
      title: "Kiến Trúc Sư Đêm Khuya",
      description: "Ý tưởng của bạn thường thức dậy sau khi thành phố đã đi ngủ.",
    },
  },
  sunrise_gatekeeper: {
    en: {
      title: "The Sunrise Gatekeeper",
      description: "You start before the world gets loud — mornings are your quiet advantage.",
    },
    vi: {
      title: "Người Canh Cổng Bình Minh",
      description: "Bạn bắt đầu ngày mới trước khi thế giới kịp ồn ào — buổi sáng là lợi thế yên tĩnh của bạn.",
    },
  },
  task_sniper: {
    en: {
      title: "The Clean Finisher",
      description: "You finish what you start and keep your focus sessions sharp.",
    },
    vi: {
      title: "Tay Săn Việc Gọn Gàng",
      description: "Bạn hoàn thành việc đã bắt đầu và giữ chất lượng phiên tập trung.",
    },
  },
  foundation_builder: {
    en: {
      title: "The Foundation Builder",
      description: "Every verified minute this week is a brick under tomorrow's rhythm.",
    },
    vi: {
      title: "Người Xây Nền",
      description: "Từng phút hợp lệ hôm nay là nền móng cho nhịp điệu ngày mai.",
    },
  },
};

export const REPLAY_CATEGORY_LABELS: Record<
  ReplayCategory,
  { en: string; vi: string }
> = {
  work: { en: "Work", vi: "Công việc" },
  study: { en: "Study", vi: "Học tập" },
  health: { en: "Health", vi: "Sức khỏe" },
  personal: { en: "Personal", vi: "Cá nhân" },
  finance: { en: "Finance", vi: "Tài chính" },
  other: { en: "Other", vi: "Khác" },
};

export interface ReplayDateWindow {
  currentDates: string[];
  previousDates: string[];
  startDate: string;
  endDate: string;
  previousStartDate: string;
  previousEndDate: string;
}

export interface ReplaySummary {
  periodDays: ReplayPeriodDays;
  timezone: string;
  startDate: string;
  endDate: string;
  hasActivity: boolean;
  focusMinutes: number;
  previousFocusMinutes: number;
  focusDeltaPercent: number | null;
  validSessionCount: number;
  completedSessionCount: number;
  validRate: number;
  activeDays: number;
  peakHour: number | null;
  tasksCompleted: number;
  previousTasksCompleted: number;
  topCategory: ReplayCategory | null;
  categoryCounts: Record<ReplayCategory, number>;
  guardHeldDays: number;
  shieldDays: number;
  rescuedDays: number;
  brokenDays: number;
  blockedAttempts: number;
  coinsEarned: number;
  xpEarned: number;
  titleId: ReplayTitleId;
  slides: ReplaySlideId[];
}

function pad2(value: number): string {
  return String(value).padStart(2, "0");
}

function validDateKey(value: string): boolean {
  return /^\d{4}-\d{2}-\d{2}$/.test(value);
}

export function addDaysToDateKey(dateKey: string, days: number): string {
  if (!validDateKey(dateKey)) return dateKey;
  const date = new Date(`${dateKey}T12:00:00Z`);
  if (Number.isNaN(date.getTime())) return dateKey;
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function safeTimezone(timezone: string): string {
  try {
    new Intl.DateTimeFormat("en-CA", { timeZone: timezone }).format(new Date());
    return timezone;
  } catch {
    return "UTC";
  }
}

/** Local calendar date (YYYY-MM-DD) of an instant in the supplied timezone. */
export function localDateKeyFromTimestamp(timestamp: string, timezone: string): string | null {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: safeTimezone(timezone),
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(date);
    const year = parts.find((part) => part.type === "year")?.value ?? "";
    const month = parts.find((part) => part.type === "month")?.value ?? "";
    const day = parts.find((part) => part.type === "day")?.value ?? "";
    if (year.length !== 4 || month.length !== 2 || day.length !== 2) return null;
    return `${year}-${month}-${day}`;
  } catch {
    return date.toISOString().slice(0, 10);
  }
}

/** Local hour (0–23) of an instant in the supplied timezone. */
export function localHourFromTimestamp(timestamp: string, timezone: string): number | null {
  const date = new Date(timestamp);
  if (Number.isNaN(date.getTime())) return null;
  try {
    const formatted = new Intl.DateTimeFormat("en-GB", {
      timeZone: safeTimezone(timezone),
      hour: "2-digit",
      hourCycle: "h23",
    }).format(date);
    const hour = Number(formatted);
    if (!Number.isFinite(hour)) return null;
    return ((Math.trunc(hour) % 24) + 24) % 24;
  } catch {
    return date.getUTCHours();
  }
}

export function normalizeReplayPeriod(value: unknown): ReplayPeriodDays {
  const parsed = Number(value);
  return parsed === 30 ? 30 : 7;
}

export function normalizeReplayCategory(value: unknown): ReplayCategory {
  return typeof value === "string" && (REPLAY_CATEGORIES as readonly string[]).includes(value)
    ? (value as ReplayCategory)
    : "other";
}

/**
 * Current window is the last `periodDays` local calendar days, including today.
 * The previous window is the equally sized window directly before it.
 */
export function getReplayDateWindow(
  periodDays: ReplayPeriodDays,
  today: string,
): ReplayDateWindow {
  const safeToday = validDateKey(today) ? today : new Date().toISOString().slice(0, 10);
  const currentDates: string[] = [];
  for (let offset = periodDays - 1; offset >= 0; offset -= 1) {
    currentDates.push(addDaysToDateKey(safeToday, -offset));
  }
  const startDate = currentDates[0]!;
  const endDate = currentDates[currentDates.length - 1]!;
  const previousDates: string[] = [];
  for (let offset = periodDays; offset >= 1; offset -= 1) {
    previousDates.push(addDaysToDateKey(startDate, -offset));
  }
  return {
    currentDates,
    previousDates,
    startDate,
    endDate,
    previousStartDate: previousDates[0]!,
    previousEndDate: previousDates[previousDates.length - 1]!,
  };
}

export function formatPeakHourRange(hour: number): string {
  const normalized = ((Math.trunc(hour) % 24) + 24) % 24;
  return `${pad2(normalized)}:00 – ${pad2((normalized + 1) % 24)}:00`;
}

export function isNightOwlHour(hour: number): boolean {
  return hour === 21 || hour === 22 || hour === 23 || hour === 0 || hour === 1;
}

export function isSunriseHour(hour: number): boolean {
  return hour >= 5 && hour <= 8;
}

function chooseTitle(input: {
  periodDays: ReplayPeriodDays;
  activeDays: number;
  peakHour: number | null;
  tasksCompleted: number;
  validSessionCount: number;
  validRate: number;
}): ReplayTitleId {
  if (input.activeDays >= Math.ceil(input.periodDays * 0.7)) return "steady_keeper";
  if (input.peakHour !== null && isNightOwlHour(input.peakHour)) return "midnight_architect";
  if (input.peakHour !== null && isSunriseHour(input.peakHour)) return "sunrise_gatekeeper";
  if (
    input.tasksCompleted >= 3 &&
    input.validSessionCount >= 3 &&
    input.validRate >= 0.8
  ) {
    return "task_sniper";
  }
  return "foundation_builder";
}

function emptyCategoryCounts(): Record<ReplayCategory, number> {
  return { work: 0, study: 0, health: 0, personal: 0, finance: 0, other: 0 };
}

export function buildReplaySummary(input: ReplayInput): ReplaySummary {
  const periodDays = normalizeReplayPeriod(input.periodDays);
  const timezone = input.timezone || "UTC";
  const window = getReplayDateWindow(periodDays, input.today);
  const currentSet = new Set(window.currentDates);
  const previousSet = new Set(window.previousDates);

  let focusMinutes = 0;
  let previousFocusMinutes = 0;
  let validSessionCount = 0;
  let completedSessionCount = 0;
  let previousTasksCompleted = 0;
  const activeDates = new Set<string>();
  const hourlyMinutes = new Array<number>(24).fill(0);

  for (const session of input.focusSessions) {
    const dateKey = localDateKeyFromTimestamp(session.startedAt, timezone);
    if (!dateKey) continue;
    const inCurrent = currentSet.has(dateKey);
    const inPrevious = previousSet.has(dateKey);
    if (!inCurrent && !inPrevious) continue;
    if (session.status !== "completed") continue;

    if (inCurrent) completedSessionCount += 1;
    const credited = Number.isFinite(session.creditedMinutes)
      ? Math.max(0, Math.round(session.creditedMinutes))
      : 0;
    const valid = session.isValid === true && credited > 0;
    if (!valid) continue;

    if (inCurrent) {
      validSessionCount += 1;
      focusMinutes += credited;
      activeDates.add(dateKey);
      const hour = localHourFromTimestamp(session.startedAt, timezone);
      if (hour !== null) hourlyMinutes[hour] = (hourlyMinutes[hour] ?? 0) + credited;
    } else if (inPrevious) {
      previousFocusMinutes += credited;
    }
  }

  let peakHour: number | null = null;
  let peakMinutes = 0;
  for (let hour = 0; hour < 24; hour += 1) {
    const minutes = hourlyMinutes[hour] ?? 0;
    if (minutes > peakMinutes) {
      peakMinutes = minutes;
      peakHour = hour;
    }
  }

  const categoryCounts = emptyCategoryCounts();
  let tasksCompleted = 0;
  for (const task of input.completedTasks) {
    const dateKey = localDateKeyFromTimestamp(task.completedAt, timezone);
    if (!dateKey) continue;
    if (currentSet.has(dateKey)) {
      tasksCompleted += 1;
      const category = normalizeReplayCategory(task.category);
      categoryCounts[category] += 1;
    } else if (previousSet.has(dateKey)) {
      previousTasksCompleted += 1;
    }
  }

  let topCategory: ReplayCategory | null = null;
  if (tasksCompleted > 0) {
    let bestCount = 0;
    for (const category of REPLAY_CATEGORIES) {
      const count = categoryCounts[category];
      if (count > bestCount) {
        bestCount = count;
        topCategory = category;
      }
    }
  }

  let shieldDays = 0;
  let rescuedDays = 0;
  let brokenDays = 0;
  for (const day of input.guardDays) {
    if (!currentSet.has(day.date)) continue;
    if (day.status === "shield") shieldDays += 1;
    else if (day.status === "rescued") rescuedDays += 1;
    else if (day.status === "broken") brokenDays += 1;
  }
  const guardHeldDays = shieldDays + rescuedDays;

  let blockedAttempts = 0;
  for (const attempt of input.blockedAttempts) {
    const dateKey = localDateKeyFromTimestamp(attempt.occurredAt, timezone);
    if (dateKey && currentSet.has(dateKey)) blockedAttempts += 1;
  }

  let coinsEarned = 0;
  for (const entry of input.coinEntries) {
    const dateKey = localDateKeyFromTimestamp(entry.createdAt, timezone);
    if (!dateKey || !currentSet.has(dateKey)) continue;
    if (Number.isFinite(entry.delta) && entry.delta > 0) coinsEarned += Math.round(entry.delta);
  }

  let xpEarned = 0;
  for (const entry of input.xpEntries) {
    const dateKey = localDateKeyFromTimestamp(entry.createdAt, timezone);
    if (!dateKey || !currentSet.has(dateKey)) continue;
    if (Number.isFinite(entry.xp) && entry.xp > 0) xpEarned += Math.round(entry.xp);
  }

  const validRate = completedSessionCount > 0 ? validSessionCount / completedSessionCount : 0;
  const activeDays = activeDates.size;
  const hasActivity = validSessionCount > 0 || tasksCompleted > 0;
  const titleId = chooseTitle({
    periodDays,
    activeDays,
    peakHour,
    tasksCompleted,
    validSessionCount,
    validRate,
  });

  const slides: ReplaySlideId[] = [];
  if (hasActivity) {
    slides.push("cover");
    if (validSessionCount > 0 || focusMinutes > 0 || previousFocusMinutes > 0) {
      slides.push("focus");
    }
    if (peakHour !== null) slides.push("golden_hour");
    if (tasksCompleted > 0) slides.push("tasks");
    if (guardHeldDays > 0 || brokenDays > 0 || blockedAttempts > 0) slides.push("guard");
    if (coinsEarned > 0 || xpEarned > 0) slides.push("rewards");
    slides.push("closing");
  }

  return {
    periodDays,
    timezone,
    startDate: window.startDate,
    endDate: window.endDate,
    hasActivity,
    focusMinutes,
    previousFocusMinutes,
    focusDeltaPercent:
      previousFocusMinutes > 0
        ? Math.round(((focusMinutes - previousFocusMinutes) / previousFocusMinutes) * 100)
        : null,
    validSessionCount,
    completedSessionCount,
    validRate,
    activeDays,
    peakHour,
    tasksCompleted,
    previousTasksCompleted,
    topCategory,
    categoryCounts,
    guardHeldDays,
    shieldDays,
    rescuedDays,
    brokenDays,
    blockedAttempts,
    coinsEarned,
    xpEarned,
    titleId,
    slides,
  };
}
