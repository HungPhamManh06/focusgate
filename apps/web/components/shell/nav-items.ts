import {
  BarChart3,
  CalendarClock,
  Compass,
  Flame,
  LayoutDashboard,
  ListTodo,
  Route,
  Timer,
  Trophy,
  Wallet,
  Wind,
  type LucideIcon,
} from "lucide-react";

export type NavGroupId = "workspace" | "rewards" | "discover";

export interface NavItem {
  href: string;
  label: string;
  labelVi: string;
  shortLabel: string;
  shortLabelVi: string;
  icon: LucideIcon;
  exact?: boolean;
  group: NavGroupId;
  /** Shown in the 5-slot mobile dock; the rest live behind the "More" sheet. */
  mobilePrimary?: boolean;
}

export const navGroupsMeta: ReadonlyArray<{ id: NavGroupId; label: string; labelVi: string }> = [
  { id: "workspace", label: "Workspace", labelVi: "Không gian làm việc" },
  { id: "rewards", label: "Rewards & stats", labelVi: "Phần thưởng & số liệu" },
  { id: "discover", label: "Discover", labelVi: "Khám phá" },
];

export const navItems: NavItem[] = [
  { href: "/", label: "Dashboard", labelVi: "Tổng quan", shortLabel: "Today", shortLabelVi: "Hôm nay", icon: LayoutDashboard, exact: true, group: "workspace", mobilePrimary: true },
  { href: "/tasks", label: "Tasks", labelVi: "Nhiệm vụ", shortLabel: "Tasks", shortLabelVi: "Việc", icon: ListTodo, group: "workspace", mobilePrimary: true },
  { href: "/roadmap", label: "Roadmap", labelVi: "Roadmap", shortLabel: "Roadmap", shortLabelVi: "Roadmap", icon: Route, group: "workspace" },
  { href: "/planner", label: "Planner", labelVi: "Kế hoạch", shortLabel: "Plan", shortLabelVi: "Kế hoạch", icon: CalendarClock, group: "workspace", mobilePrimary: true },
  { href: "/focus", label: "Focus", labelVi: "Tập trung", shortLabel: "Focus", shortLabelVi: "Tập trung", icon: Timer, group: "workspace", mobilePrimary: true },
  { href: "/wallet", label: "Wallet", labelVi: "Ví thưởng", shortLabel: "Wallet", shortLabelVi: "Ví", icon: Wallet, group: "rewards" },
  { href: "/rank", label: "Rank", labelVi: "Xếp hạng", shortLabel: "Rank", shortLabelVi: "Hạng", icon: Trophy, group: "rewards" },
  { href: "/statistics", label: "Statistics", labelVi: "Thống kê", shortLabel: "Stats", shortLabelVi: "Thống kê", icon: BarChart3, group: "rewards" },
  { href: "/discover", label: "Discover", labelVi: "Khám phá", shortLabel: "Discover", shortLabelVi: "Khám phá", icon: Compass, group: "discover" },
  { href: "/relax", label: "Chill Lounge", labelVi: "Trạm xả hơi", shortLabel: "Chill", shortLabelVi: "Xả hơi", icon: Wind, group: "discover" },
  { href: "/motivation", label: "Motivation", labelVi: "Trạm động lực", shortLabel: "Spark", shortLabelVi: "Động lực", icon: Flame, group: "discover" },
];

export const mobilePrimaryNavItems = ["/", "/tasks", "/focus", "/planner"].flatMap((href) =>
  navItems.filter((item) => item.href === href),
);
export const mobileSecondaryNavItems = navItems.filter((item) => !item.mobilePrimary && item.href !== "/roadmap");

export function itemsInNavGroup(group: NavGroupId): NavItem[] {
  return navItems.filter((item) => item.group === group);
}

export function isNavActive(item: NavItem, pathname: string): boolean {
  if (item.exact) return pathname === item.href;
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}
