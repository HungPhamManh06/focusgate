"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  Laptop,
  Lock,
  LockOpen,
  LogOut,
  Minimize2,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  Settings,
} from "lucide-react";
import { useEffect, useState } from "react";
import { formatMinutes } from "@/lib/data/format";
import { isSidebarWalletActive } from "@/lib/domain/dashboard-state";
import type { RankEquippedFrame } from "@focusgate/shared-contracts";
import { cn } from "@/lib/utils";
import { AvatarWithRankFrame } from "@/components/domain/rank/avatar-with-rank-frame";
import { Logo } from "@/components/ui/logo";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { SidebarAmbientPlayer } from "@/components/shell/sidebar-ambient-player";
import { ActivityBellDrawer } from "@/components/shell/activity-bell-drawer";
import { isNavActive, navItems } from "./nav-items";

const QUICK_THEMES = [
  { id: "crimson", label: "Crimson", isDark: false, dot: "#b91c1c" },
  { id: "espresso", label: "Soft Moss", isDark: true, dot: "#86efac" },
  { id: "obsidian", label: "Obsidian OLED", isDark: true, dot: "#09090d" },
  { id: "matcha", label: "Kyoto Matcha", isDark: false, dot: "#2d6a4f" },
  { id: "nordic", label: "Nordic Slate", isDark: false, dot: "#2563eb" },
  { id: "wellness", label: "Liquid Glass", isDark: true, dot: "#1546a0" },
  { id: "velvet", label: "Velvet Shield", isDark: true, dot: "#7b7cff" },
  { id: "smarthome", label: "VisionOS Glass", isDark: true, dot: "#2dd4bf" },
] as const;

export function Sidebar({
  displayName,
  availableMinutes,
  walletError = false,
  authEmail = null,
  language = "en",
  gateUnlocked = false,
  mustDoRemaining = 0,
  equippedTitle = null,
  equippedBadge = null,
  avatarUrl = null,
  equippedFrame = null,
}: {
  displayName: string;
  availableMinutes: number | null;
  walletError?: boolean;
  authEmail?: string | null;
  language?: "en" | "vi";
  gateUnlocked?: boolean;
  mustDoRemaining?: number;
  /** Equipped LIFE RANK title, already localized by the server layout. */
  equippedTitle?: string | null;
  equippedBadge?: { icon: string; color: string; title: string } | null;
  avatarUrl?: string | null;
  equippedFrame?: RankEquippedFrame | null;
}) {
  const pathname = usePathname();
  const hasAvailableTime = isSidebarWalletActive(availableMinutes);
  const isVi = language === "vi";
  const [collapsed, setCollapsed] = useState(false);
  const [compactWin, setCompactWin] = useState(false);
  const [activePreset, setActivePreset] = useState<string>("crimson");

  useEffect(() => {
    try {
      const savedCollapsed = window.localStorage.getItem("focusgate-sidebar-collapsed") === "1";
      setCollapsed(savedCollapsed);
      document.documentElement.style.setProperty("--sidebar-w", savedCollapsed ? "76px" : "250px");
      const savedCompact = window.localStorage.getItem("focusgate-compact-window") === "1";
      setCompactWin(savedCompact);
      if (savedCompact) document.documentElement.setAttribute("data-compact-window", "1");

      const savedPreset = window.localStorage.getItem("focusgate-preset");
      if (savedPreset) {
        setActivePreset(savedPreset);
        if (
          savedPreset === "matcha" ||
          savedPreset === "nordic" ||
          savedPreset === "obsidian" ||
          savedPreset === "wellness" ||
          savedPreset === "velvet" ||
          savedPreset === "smarthome"
        ) {
          document.documentElement.setAttribute("data-preset", savedPreset);
        }
      } else if (document.documentElement.classList.contains("dark")) {
        setActivePreset("espresso");
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "[" || event.metaKey || event.ctrlKey || event.altKey) return;
      const tag = (event.target as HTMLElement | null)?.tagName?.toLowerCase();
      if (tag === "input" || tag === "textarea" || tag === "select" || (event.target as HTMLElement | null)?.isContentEditable) {
        return;
      }
      event.preventDefault();
      toggleCollapsed();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      document.documentElement.style.setProperty("--sidebar-w", next ? "76px" : "250px");
      try {
        window.localStorage.setItem("focusgate-sidebar-collapsed", next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }

  function applyQuickTheme(item: (typeof QUICK_THEMES)[number]) {
    setActivePreset(item.id);
    document.documentElement.classList.toggle("dark", item.isDark);
    if (
      item.id === "matcha" ||
      item.id === "nordic" ||
      item.id === "obsidian" ||
      item.id === "wellness" ||
      item.id === "velvet" ||
      item.id === "smarthome"
    ) {
      document.documentElement.setAttribute("data-preset", item.id);
    } else {
      document.documentElement.removeAttribute("data-preset");
    }
    try {
      window.localStorage.setItem("focusgate-preset", item.id);
      window.localStorage.setItem("focusgate-theme", item.isDark ? "dark" : "light");
    } catch {
      // ignore
    }
  }

  return (
    <aside className="sticky top-0 hidden h-screen flex-col border-r border-line bg-surface transition-all duration-200 lg:flex">
      <div className={cn("pb-4 pt-6", collapsed ? "px-3" : "px-5")}>
        <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-between")}>
          <Link href="/" aria-label="FocusGate home" className="min-w-0">
            {collapsed ? (
              <span className="flex size-9 items-center justify-center rounded-xl bg-accent font-display text-[17px] font-bold text-accent-ink">
                F
              </span>
            ) : (
              <Logo />
            )}
          </Link>
          {!collapsed ? (
            <button
              type="button"
              onClick={toggleCollapsed}
              title={isVi ? "Thu gọn thanh bên" : "Collapse sidebar"}
              aria-label={isVi ? "Thu gọn thanh bên" : "Collapse sidebar"}
              className="flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
            >
              <PanelLeftClose className="size-4" />
            </button>
          ) : null}
        </div>

        {collapsed ? (
          <button
            type="button"
            onClick={toggleCollapsed}
            title={isVi ? "Mở rộng thanh bên" : "Expand sidebar"}
            aria-label={isVi ? "Mở rộng thanh bên" : "Expand sidebar"}
            className="mt-3 flex h-9 w-full items-center justify-center rounded-xl border border-line bg-surface-2/70 text-muted transition-colors hover:border-accent/40 hover:text-ink"
          >
            <PanelLeftOpen className="size-4" />
          </button>
        ) : (
          <button
            type="button"
            onClick={() => {
              window.dispatchEvent(
                new KeyboardEvent("keydown", { key: "k", ctrlKey: true, bubbles: true }),
              );
            }}
            className="mt-4 flex w-full items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/70 px-3 py-2 text-[12px] text-muted transition-all hover:border-accent/35 hover:text-ink active:scale-[0.98]"
          >
            <span className="flex items-center gap-2">
              <Search className="size-3.5" />
              {isVi ? "Lệnh nhanh..." : "Quick command..."}
            </span>
            <kbd className="rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted">
              Ctrl K
            </kbd>
          </button>
        )}

        {!collapsed ? (
          <Link
            href="/planner"
            className={cn(
              "mt-2.5 flex items-center gap-2 rounded-xl border px-3 py-1.5 text-[11px] font-semibold transition-colors",
              gateUnlocked
                ? "border-success/35 bg-success-soft/60 text-success"
                : "border-accent/25 bg-accent-soft/60 text-accent",
            )}
          >
            {gateUnlocked ? <LockOpen className="size-3.5 shrink-0" /> : <Lock className="size-3.5 shrink-0" />}
            <span className="truncate">
              {gateUnlocked
                ? isVi
                  ? "Cổng hôm nay đã mở"
                  : "Gate unlocked today"
                : mustDoRemaining > 0
                  ? isVi
                    ? `Còn ${mustDoRemaining} việc Bắt buộc`
                    : `${mustDoRemaining} Must-Do left`
                  : isVi
                    ? "Chưa lập Cổng hôm nay"
                    : "Build today's gate"}
            </span>
          </Link>
        ) : null}
      </div>

      <nav aria-label="Primary" className="flex-1 overflow-y-auto px-3">
        {!collapsed ? (
          <p className="label-xs px-3 pb-2.5 text-muted">
            {isVi ? "Không gian làm việc" : "Workspace"}
          </p>
        ) : null}
        <ul className="space-y-0.5">
          {navItems.map((item) => {
            const active = isNavActive(item, pathname);
            const label = isVi ? item.labelVi : item.label;
            const shortcutMap: Record<string, string> = {
              "/": "G D",
              "/tasks": "G T",
              "/planner": "G P",
              "/focus": "G F",
              "/wallet": "G W",
              "/rank": "G R",
              "/discover": "G X",
              "/relax": "G C",
              "/statistics": "G S",
            };
            const shortcut = shortcutMap[item.href];
            const linkTitle = shortcut ? `${label} (${shortcut})` : label;
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  title={linkTitle}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "group relative flex h-9 items-center rounded-xl text-[13px] transition-colors",
                    collapsed ? "justify-center px-0" : "gap-3 px-3",
                    active
                      ? "bg-accent-soft font-medium text-accent"
                      : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                  )}
                >
                  {active && !collapsed ? (
                    <span
                      aria-hidden
                      className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-accent shadow-[0_0_8px_var(--accent)]"
                    />
                  ) : null}
                  <item.icon
                    className={cn(
                      "size-[16px] shrink-0",
                      active ? "text-accent" : "text-muted group-hover:text-ink-soft",
                    )}
                    strokeWidth={1.8}
                  />
                  {!collapsed ? label : null}
                </Link>
              </li>
            );
          })}
          <li>
            <Link
              href="/devices"
              title={collapsed ? (isVi ? "Thiết bị" : "Devices") : undefined}
              aria-current={pathname === "/devices" ? "page" : undefined}
              className={cn(
                "group relative flex h-9 items-center rounded-xl text-[13px] transition-colors",
                collapsed ? "justify-center px-0" : "gap-3 px-3",
                pathname === "/devices"
                  ? "bg-accent-soft font-medium text-accent"
                  : "text-ink-soft hover:bg-surface-2 hover:text-ink",
              )}
            >
              {pathname === "/devices" && !collapsed ? (
                <span
                  aria-hidden
                  className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-accent shadow-[0_0_8px_var(--accent)]"
                />
              ) : null}
              <Laptop
                className={cn(
                  "size-[16px] shrink-0",
                  pathname === "/devices" ? "text-accent" : "text-muted group-hover:text-ink-soft",
                )}
                strokeWidth={1.8}
              />
              {!collapsed ? (isVi ? "Thiết bị" : "Devices") : null}
            </Link>
          </li>
          <li>
            <Link
              href="/settings"
              title={collapsed ? (isVi ? "Cài đặt" : "Settings") : undefined}
              aria-current={pathname === "/settings" ? "page" : undefined}
              className={cn(
                "group flex h-9 items-center rounded-xl text-[13px] transition-colors",
                collapsed ? "justify-center px-0" : "gap-3 px-3",
                pathname === "/settings"
                  ? "bg-accent-soft font-medium text-accent"
                  : "text-ink-soft hover:bg-surface-2 hover:text-ink",
              )}
            >
              <Settings
                className={cn(
                  "size-[16px] shrink-0",
                  pathname === "/settings" ? "text-accent" : "text-muted group-hover:text-ink-soft",
                )}
                strokeWidth={1.8}
              />
              {!collapsed ? (isVi ? "Cài đặt" : "Settings") : null}
            </Link>
          </li>
        </ul>
      </nav>

      <div className={cn("space-y-2 pb-3 pt-2", collapsed ? "px-2.5" : "px-3.5")}>
        {!collapsed ? (
          <>
            <SidebarAmbientPlayer isVi={isVi} />
            <Link
              href="/wallet"
              className="flex items-center justify-between rounded-xl border border-line bg-surface-2/80 px-3 py-2 transition-colors hover:border-accent/40 hover:bg-surface-2"
            >
              <span className="flex items-center gap-2 text-[11.5px] font-medium text-muted">
                <span
                  className={cn(
                    "size-2 rounded-full",
                    hasAvailableTime ? "bg-success" : "bg-muted/40",
                  )}
                />
                {isVi ? "Ví thưởng" : "Reward wallet"}
              </span>
              <span className="inline-flex items-center gap-1 font-mono text-[12.5px] font-semibold text-ink tabular-nums">
                {walletError || availableMinutes === null
                  ? "—"
                  : formatMinutes(availableMinutes)}
                <ArrowUpRight className="size-3 text-accent" />
              </span>
            </Link>

            <div className="flex items-center justify-between rounded-xl border border-line bg-surface-2/60 px-3 py-1.5">
              <span className="text-[11px] font-medium text-muted">
                {isVi ? "Bảng màu" : "Theme"}
              </span>
              <div className="flex items-center gap-1.5">
                {QUICK_THEMES.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => applyQuickTheme(t)}
                    title={t.label}
                    aria-label={t.label}
                    className={cn(
                      "size-3.5 rounded-full border border-white/40 transition-transform hover:scale-125",
                      activePreset === t.id && "ring-2 ring-accent ring-offset-1 ring-offset-surface",
                    )}
                    style={{ backgroundColor: t.dot }}
                  />
                ))}
              </div>
            </div>
          </>
        ) : null}

        <div
          className={cn(
            "border-t border-line pt-3",
            collapsed ? "flex flex-col items-center gap-2" : "space-y-2.5",
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <Link
              href="/settings"
              title={
                isVi
                  ? `${displayName} · Đổi ảnh đại diện & khung Rank`
                  : `${displayName} · Edit avatar & Rank frame`
              }
              className="shrink-0 rounded-full transition-transform hover:scale-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent"
            >
              <AvatarWithRankFrame
                displayName={displayName}
                avatarUrl={avatarUrl}
                frameTier={equippedFrame?.tier ?? null}
                seasonNumber={equippedFrame?.seasonNumber ?? null}
                size="sm"
              />
            </Link>
            {!collapsed ? (
              <div className="min-w-0 flex-1">
                <p className="truncate text-[12.5px] font-semibold text-ink">{displayName}</p>
                <p className="truncate text-[11px] text-muted">
                  {authEmail ?? (isVi ? "Không gian cục bộ" : "Local workspace")}
                </p>
                {equippedTitle || equippedBadge ? (
                  <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[10.5px]">
                    {equippedBadge ? (
                      <span
                        role="img"
                        aria-label={equippedBadge.title}
                        className="shrink-0 text-[11px] leading-none"
                        style={{ color: equippedBadge.color }}
                      >
                        {equippedBadge.icon}
                      </span>
                    ) : null}
                    {equippedTitle ? (
                      <span className="truncate font-medium text-accent">{equippedTitle}</span>
                    ) : null}
                  </p>
                ) : null}
              </div>
            ) : null}
          </div>
          <div
            className={cn(
              "flex shrink-0 items-center",
              collapsed
                ? "flex-col gap-1"
                : "justify-between rounded-xl border border-line/70 bg-surface-2/60 px-1.5 py-1",
            )}
          >
            <button
              type="button"
              onClick={() => {
                const next = !compactWin;
                setCompactWin(next);
                if (next) document.documentElement.setAttribute("data-compact-window", "1");
                else document.documentElement.removeAttribute("data-compact-window");
                try {
                  window.localStorage.setItem("focusgate-compact-window", next ? "1" : "0");
                } catch {
                  // ignore
                }
              }}
              title={isVi ? "Chế độ Cửa sổ Thu gọn" : "Compact Side-Window mode"}
              aria-label={isVi ? "Chế độ Cửa sổ Thu gọn" : "Compact Side-Window mode"}
              className={cn(
                "flex size-8 items-center justify-center rounded-lg transition-colors",
                compactWin
                  ? "bg-accent-soft text-accent"
                  : "text-muted hover:bg-surface-2 hover:text-ink",
              )}
            >
              <Minimize2 className="size-3.5" />
            </button>
            <ActivityBellDrawer collapsed={collapsed} />
            {authEmail && !collapsed ? (
              <form action="/auth/signout" method="post">
                <button
                  type="submit"
                  title={isVi ? "Đăng xuất" : "Sign out"}
                  aria-label={isVi ? "Đăng xuất" : "Sign out"}
                  className="flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink"
                >
                  <LogOut className="size-4" />
                </button>
              </form>
            ) : null}
            <ThemeToggle language={language} />
          </div>
        </div>
      </div>
    </aside>
  );
}
