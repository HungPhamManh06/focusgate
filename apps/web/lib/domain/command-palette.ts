export interface QuickCommandRoute {
  id: string;
  href: string;
  labelEn: string;
  labelVi: string;
  keywords: string[];
}

export const COMMAND_ROUTES: ReadonlyArray<QuickCommandRoute> = [
  { id: "dashboard", href: "/", labelEn: "Dashboard", labelVi: "Tổng quan", keywords: ["home", "gate", "tong quan"] },
  { id: "tasks", href: "/tasks", labelEn: "Tasks", labelVi: "Nhiệm vụ", keywords: ["todo", "backlog", "nhiem vu"] },
  { id: "planner", href: "/planner", labelEn: "Daily Planner", labelVi: "Kế hoạch ngày", keywords: ["plan", "ke hoach", "lock"] },
  { id: "focus", href: "/focus", labelEn: "Focus Studio", labelVi: "Tập trung (Studio)", keywords: ["timer", "pomodoro", "sound", "tap trung"] },
  { id: "wallet", href: "/wallet", labelEn: "Reward Wallet", labelVi: "Ví thưởng", keywords: ["pass", "grant", "vi thuong"] },
  { id: "rank", href: "/rank", labelEn: "Life Rank & Seasons", labelVi: "Xếp hạng & Mùa giải", keywords: ["rank", "xp", "boss", "season", "xep hang", "mua giai"] },
  { id: "discover", href: "/discover", labelEn: "Discover", labelVi: "Khám phá", keywords: ["discover", "replay", "letters", "victory jar", "kham pha", "thuoc phim", "la thu", "hu chien thang"] },
  { id: "discover-replay", href: "/discover/replay", labelEn: "7-Day Replay", labelVi: "Thước phim 7 ngày", keywords: ["discover", "kham pha", "replay", "story", "thuoc phim", "7 ngay", "30 ngay"] },
  { id: "discover-letters", href: "/discover/letters", labelEn: "Letters to the Future", labelVi: "Lá thư tương lai", keywords: ["discover", "kham pha", "letter", "time capsule", "la thu", "tuong lai", "future"] },
  { id: "discover-jar", href: "/discover/jar", labelEn: "Victory Jar", labelVi: "Hũ Chiến Thắng", keywords: ["discover", "kham pha", "victory", "jar", "wins", "hu chien thang", "chien thang"] },
  { id: "relax", href: "/relax", labelEn: "Chill Lounge", labelVi: "Trạm xả hơi", keywords: ["relax", "chill", "zen", "kalimba", "sand", "xa hoi", "nghi ngoi"] },
  { id: "statistics", href: "/statistics", labelEn: "Statistics & Passport", labelVi: "Thống kê & Hộ chiếu", keywords: ["stats", "health", "passport", "thong ke"] },
  { id: "devices", href: "/devices", labelEn: "Devices & Rules", labelVi: "Thiết bị & Quy tắc", keywords: ["block", "rules", "thiet bi"] },
  { id: "settings", href: "/settings", labelEn: "Settings", labelVi: "Cài đặt", keywords: ["language", "timezone", "cai dat"] },
];

export interface ParsedQuickTask {
  title: string;
  kind: "must_do" | "should_do" | "bonus";
}

/**
 * Parses a command palette input for quick task creation.
 * Supports prefixes like `+ Task title`, `! Task title` (must_do),
 * or `* Task title` (bonus).
 */
export function parseQuickTaskQuery(raw: string): ParsedQuickTask | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (trimmed.startsWith("+")) {
    const title = trimmed.slice(1).trim();
    return title ? { title, kind: "must_do" } : null;
  }
  if (trimmed.startsWith("!")) {
    const title = trimmed.slice(1).trim();
    return title ? { title, kind: "must_do" } : null;
  }
  if (trimmed.startsWith("*")) {
    const title = trimmed.slice(1).trim();
    return title ? { title, kind: "bonus" } : null;
  }
  return { title: trimmed, kind: "must_do" };
}

export function filterCommandRoutes(query: string): QuickCommandRoute[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...COMMAND_ROUTES];
  if (q.startsWith("+") || q.startsWith("!") || q.startsWith("*")) return [];
  return COMMAND_ROUTES.filter(
    (route) =>
      route.labelEn.toLowerCase().includes(q) ||
      route.labelVi.toLowerCase().includes(q) ||
      route.keywords.some((kw) => kw.includes(q)),
  );
}
