"use client";

import { ControlCenter } from "@/components/shell/control-center";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowUpRight,
  Laptop,
  Lock,
  LockOpen,
  LogOut,
  Minimize2,
  Bot,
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
import {
  PRIMARY_THEME_PRESETS,
  THEME_PRESETS,
  applyThemePreset,
  readCurrentThemePreset,
  type ThemePresetId,
} from "@/lib/theme-presets";
import { isNavActive, itemsInNavGroup, navGroupsMeta } from "./nav-items";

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
  const [activePreset, setActivePreset] = useState<ThemePresetId>("crimson");

  useEffect(() => {
    const syncPreset = () => setActivePreset(readCurrentThemePreset());
    window.addEventListener("focusgate:preset-change", syncPreset);
    return () => window.removeEventListener("focusgate:preset-change", syncPreset);
  }, []);

  useEffect(() => {
    try {
      const savedCollapsed = window.localStorage.getItem("focusgate-sidebar-collapsed") === "1";
      setCollapsed(savedCollapsed);
      document.documentElement.style.setProperty("--sidebar-w", savedCollapsed ? "76px" : "250px");
      const savedCompact = window.localStorage.getItem("focusgate-compact-window") === "1";
      setCompactWin(savedCompact);
      if (savedCompact) document.documentElement.setAttribute("data-compact-window", "1");

      setActivePreset(readCurrentThemePreset());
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

  function applyQuickTheme(id: ThemePresetId) {
    applyThemePreset(id);
    setActivePreset(id);
  }

  const shortcuts: Record<string, string> = {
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

  return (
    <aside data-collapsed={collapsed} className="fg-sidebar fg-glass sticky top-0 hidden h-screen flex-col border-r border-line bg-surface transition-all duration-200 lg:flex">
      <div className={cn("pb-4 pt-6", collapsed ? "px-3" : "px-5")}>
        <div className={cn("flex items-center", collapsed ? "justify-center" : "justify-between")}>
          <Link href="/" aria-label="FocusGate home" className="min-w-0">
            {collapsed ? (
              <span className="flex size-9 items-center justify-center rounded-xl bg-accent font-display text-[17px] font-bold text-accent-ink">
                F
              </span>
            ) : (
              <Logo hideTagline />
            )}
          </Link>
          {!collapsed ? (
            <button
              type="button"
              onClick={toggleCollapsed}
              title={isVi ? "Thu gọn thanh bên" : "Collapse sidebar"}
              aria-label={isVi ? "Thu gọn thanh bên" : "Collapse sidebar"}
              className="flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink pointer-coarse:size-11"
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
            <kbd className="rounded-md border border-line bg-surface px-1.5 py-0.5 font-mono text-[11px] font-semibold text-muted">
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
        {navGroupsMeta.map((group, groupIndex) => (
          <div key={group.id} className={cn(groupIndex > 0 && "mt-3")}>
            {!collapsed ? (
              <p className="label-xs px-3 pb-1.5 text-muted">
                {isVi ? group.labelVi : group.label}
              </p>
            ) : groupIndex > 0 ? (
              <div aria-hidden="true" className="mx-2 mb-2 border-t border-line" />
            ) : null}
            <ul className="space-y-0.5">
              {itemsInNavGroup(group.id).map((item) => {
                const active = isNavActive(item, pathname);
                const label = isVi ? item.labelVi : item.label;
                const shortcut = shortcuts[item.href];
                const linkTitle = shortcut ? `${label} (${shortcut})` : label;
                return (
                  <li key={item.href}>
                    <Link
                      href={item.href}
                      title={linkTitle}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "group relative flex h-10 items-center rounded-xl text-[13px] transition-colors",
                        collapsed ? "justify-center px-0" : "gap-3 px-3",
                        active
                          ? "bg-accent-soft font-medium text-accent"
                          : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                      )}
                    >
                      {active && !collapsed ? (
                        <span
                          aria-hidden="true"
                          className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-accent shadow-[0_0_8px_var(--accent)]"
                        />
                      ) : null}
                      <item.icon
                        className={cn(
                          "size-[16px] shrink-0",
                          active ? "text-accent" : "text-muted group-hover:text-ink-soft",
                        )}
                        strokeWidth={1.8}
                        aria-hidden="true"
                      />
                      {!collapsed ? label : null}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <div className="mt-3 border-t border-line pt-2">
          {!collapsed ? (
            <p className="label-xs px-3 pb-1.5 text-muted">{isVi ? "Hệ thống" : "System"}</p>
          ) : null}
          <ul className="space-y-0.5">
            <li>
              <Link
                href="/devices"
                title={collapsed ? (isVi ? "Thiết bị" : "Devices") : undefined}
                aria-current={pathname === "/devices" ? "page" : undefined}
                className={cn(
                  "group relative flex h-10 items-center rounded-xl text-[13px] transition-colors",
                  collapsed ? "justify-center px-0" : "gap-3 px-3",
                  pathname === "/devices"
                    ? "bg-accent-soft font-medium text-accent"
                    : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                )}
              >
                {pathname === "/devices" && !collapsed ? (
                  <span
                    aria-hidden="true"
                    className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-accent shadow-[0_0_8px_var(--accent)]"
                  />
                ) : null}
                <Laptop
                  className={cn(
                    "size-[16px] shrink-0",
                    pathname === "/devices" ? "text-accent" : "text-muted group-hover:text-ink-soft",
                  )}
                  strokeWidth={1.8}
                  aria-hidden="true"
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
                  "group flex h-10 items-center rounded-xl text-[13px] transition-colors",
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
                  aria-hidden="true"
                />
                {!collapsed ? (isVi ? "Cài đặt" : "Settings") : null}
              </Link>
            </li>
          </ul>
        </div>
      </nav>

      <div className={cn("space-y-2 pb-3 pt-2", collapsed ? "px-2.5" : "px-3.5")}>
        <div className={collapsed ? "hidden" : ""}><SidebarAmbientPlayer isVi={isVi} /></div>
        {!collapsed ? (
          <>
            <button type="button" className="fg-buddy flex w-full items-center gap-2 px-3 py-2 text-xs font-semibold text-ink"
              onClick={() => window.dispatchEvent(new CustomEvent("focusgate:open-ai"))}>
              <Bot className="size-4 text-accent" aria-hidden="true" /> GateBuddy
              <span className="ml-auto text-[10px] text-muted">Alt + A</span>
            </button>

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

            <div className="flex items-center justify-between gap-2 rounded-xl border border-line bg-surface-2/60 px-3 py-1">
              <span className="text-[12px] font-medium text-muted">
                {isVi ? "Bảng màu" : "Theme"}
              </span>
              <div className="flex items-center gap-0.5">
                {PRIMARY_THEME_PRESETS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => applyQuickTheme(t.id)}
                    title={isVi ? t.label : t.labelEn}
                    aria-label={isVi ? t.label : t.labelEn}
                    aria-pressed={activePreset === t.id}
                    className={cn(
                      "flex size-7 items-center justify-center rounded-full transition-colors hover:bg-surface pointer-coarse:size-9",
                      activePreset === t.id && "bg-accent-soft ring-1 ring-accent/60",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="size-3.5 rounded-full border border-white/40"
                      style={{ backgroundColor: t.accent }}
                    />
                  </button>
                ))}
                <Link href="/settings" aria-label={isVi ? "Tất cả chủ đề" : "All themes"} className="ml-1 text-[11px] text-muted">
                  +{THEME_PRESETS.length - PRIMARY_THEME_PRESETS.length}
                </Link>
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
                  <p className="mt-0.5 flex min-w-0 items-center gap-1 text-[11px]">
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
                "flex size-8 items-center justify-center rounded-lg transition-colors pointer-coarse:size-11",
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
                  className="flex size-8 items-center justify-center rounded-lg text-muted transition-colors hover:bg-surface-2 hover:text-ink pointer-coarse:size-11"
                >
                  <LogOut className="size-4" />
                </button>
              </form>
            ) : null}
            <ControlCenter />
            <ThemeToggle language={language} />
          </div>
        </div>
      </div>
    </aside>
  );
}
