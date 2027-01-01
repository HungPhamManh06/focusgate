"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Laptop, Settings, Sparkles, X } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { DialogShell } from "@/components/ui/dialog-shell";
import {
  THEME_PRESETS,
  applyThemePreset,
  readCurrentThemePreset,
  type ThemePresetId,
} from "@/lib/theme-presets";
import { cn } from "@/lib/utils";
import { navGroupsMeta, isNavActive, mobilePrimaryNavItems, mobileSecondaryNavItems } from "./nav-items";

const SYSTEM_LINKS = [
  { href: "/devices", label: "Devices", labelVi: "Thiết bị", icon: Laptop },
  { href: "/settings", label: "Settings", labelVi: "Cài đặt", icon: Settings },
] as const;

export function MobileNav({ language = "en" }: { language?: "en" | "vi" }) {
  const pathname = usePathname();
  const isVi = language === "vi";
  const [moreOpen, setMoreOpen] = useState(false);
  const [activePreset, setActivePreset] = useState<ThemePresetId>("crimson");
  const titleId = useId();
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    setActivePreset(readCurrentThemePreset());
    const sync = () => setActivePreset(readCurrentThemePreset());
    window.addEventListener("focusgate:preset-change", sync);
    return () => window.removeEventListener("focusgate:preset-change", sync);
  }, []);

  useEffect(() => {
    setMoreOpen(false);
  }, [pathname]);

  const moreIsActive =
    mobileSecondaryNavItems.some((item) => isNavActive(item, pathname)) ||
    SYSTEM_LINKS.some((item) => pathname === item.href || pathname.startsWith(`${item.href}/`));

  return (
    <>
      <nav
        aria-label={isVi ? "Điều hướng chính" : "Primary"}
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-2 pb-[calc(env(safe-area-inset-bottom)+10px)] lg:hidden"
      >
        <div className="fg-glass fg-dock pointer-events-auto mx-auto max-w-md overflow-hidden rounded-2xl border border-line bg-surface shadow-lift backdrop-blur-lg">
          <ul className="grid grid-cols-5 items-stretch px-1 py-1">
            {mobilePrimaryNavItems.map((item) => {
              const active = isNavActive(item, pathname);
              return (
                <li key={item.href} className="min-w-0">
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex min-h-[52px] min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 text-[12px] font-medium leading-none transition-colors motion-reduce:transition-none",
                      "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                      active
                        ? "bg-accent-soft text-accent ring-1 ring-inset ring-accent/35"
                        : "text-ink-soft hover:text-ink",
                    )}
                  >
                    <span className="flex h-6 w-8 items-center justify-center">
                      <item.icon
                        className="size-5"
                        strokeWidth={active ? 2.2 : 1.8}
                        aria-hidden="true"
                      />
                    </span>
                    <span className="max-w-full whitespace-normal text-center leading-tight">
                      {isVi ? item.shortLabelVi : item.shortLabel}
                    </span>
                    {active ? (
                      <span
                        aria-hidden="true"
                        className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-accent"
                      />
                    ) : null}
                  </Link>
                </li>
              );
            })}
            <li className="min-w-0">
              <button
                type="button"
                onClick={() => setMoreOpen(true)}
                aria-haspopup="dialog"
                aria-expanded={moreOpen}
                aria-current={moreIsActive ? "page" : undefined}
                className={cn(
                  "relative flex min-h-[52px] w-full min-w-0 flex-col items-center justify-center gap-0.5 rounded-xl px-0.5 py-1 text-[12px] font-medium leading-none transition-colors motion-reduce:transition-none",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  moreIsActive
                    ? "bg-accent-soft text-accent ring-1 ring-inset ring-accent/35"
                    : "text-ink-soft hover:text-ink",
                )}
              >
                <span className="flex h-6 w-8 items-center justify-center">
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    aria-hidden="true"
                    className="size-5"
                  >
                    <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
                    <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
                    <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
                  </svg>
                </span>
                <span className="min-w-0 whitespace-normal break-words">{isVi ? "Thêm" : "More"}</span>
              </button>
            </li>
          </ul>
        </div>
      </nav>

      <DialogShell
        open={moreOpen}
        onClose={() => setMoreOpen(false)}
        ariaLabelledBy={titleId}
        initialFocusRef={closeButtonRef}
        overlayClassName="z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4 lg:hidden"
        className="fg-glass fg-animate-panel flex max-h-[85dvh] w-full max-w-md flex-col overflow-hidden rounded-t-[28px] border border-line/90 bg-surface shadow-lift sm:rounded-[24px]"
      >
        <div className="flex shrink-0 items-center justify-between border-b border-line px-4 py-3">
          <h2 id={titleId} className="font-display text-[22px] leading-none text-ink">
            {isVi ? "Thêm" : "More"}
          </h2>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={() => setMoreOpen(false)}
            aria-label={isVi ? "Đóng menu" : "Close menu"}
            className="flex size-11 items-center justify-center rounded-full text-muted transition-colors hover:bg-surface-2 hover:text-ink"
          >
            <X className="size-5" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-4 py-3">
          <ul className="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-2">
            <li className="col-span-full">
              <button type="button" onClick={() => {
                setMoreOpen(false);
                window.dispatchEvent(new CustomEvent("focusgate:open-ai"));
              }} className="flex min-h-11 w-full items-center gap-2.5 rounded-xl px-3 py-2 text-left text-[13px] font-medium text-ink-soft hover:bg-surface-2">
                <Sparkles className="size-4 shrink-0 text-accent" aria-hidden /> GateBuddy AI
              </button>
            </li>
          </ul>
          {navGroupsMeta.map((group) => {
            const items = mobileSecondaryNavItems.filter((item) => item.group === group.id);
            if (!items.length) return null;
            return (
              <section key={group.id} className="mt-4">
                <h3 className="mb-1 px-3 text-sm font-semibold text-ink">{group.id === "discover" ? (isVi ? "Hoạt động" : "Activities") : isVi ? group.labelVi : group.label}</h3>
                <ul className="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-2">
                  {items.map((item) => {
                    const active = isNavActive(item, pathname);
                    return (
                      <li key={item.href}>
                        <Link
                          href={item.href}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "flex min-h-11 items-center gap-2.5 rounded-xl px-3 py-2 text-[13px] font-medium transition-colors",
                            active
                              ? "bg-accent-soft text-accent"
                              : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                          )}
                        >
                          <item.icon className="size-4 shrink-0" aria-hidden="true" />
                          <span className="min-w-0 whitespace-normal break-words">
                            {isVi ? item.labelVi : item.label}
                          </span>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </section>
            );
          })}
          <h3 className="mb-1 mt-4 px-3 text-sm font-semibold text-ink">{isVi ? "Hệ thống" : "System"}</h3>
          <ul className="grid grid-cols-1 gap-1.5 min-[360px]:grid-cols-2">
            {SYSTEM_LINKS.map((item) => {
              const active = pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "flex min-h-11 items-center gap-2.5 rounded-xl border border-line/70 px-3 py-2 text-[13px] font-medium transition-colors",
                      active
                        ? "bg-accent-soft text-accent"
                        : "text-ink-soft hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    <item.icon className="size-4 shrink-0" aria-hidden="true" />
                    <span className="min-w-0 whitespace-normal break-words">{isVi ? item.labelVi : item.label}</span>
                  </Link>
                </li>
              );
            })}
          </ul>

          <section className="mt-4 border-t border-line pt-3" aria-label={isVi ? "Giao diện" : "Theme"}>
            <p className="label-xs px-1 pb-2 text-muted">
              {isVi ? "Giao diện" : "Theme"}
            </p>
            <div className="grid grid-cols-2 gap-1.5">
              {THEME_PRESETS.map((preset) => {
                const selected = activePreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    onClick={() => {
                      applyThemePreset(preset.id);
                      setActivePreset(preset.id);
                    }}
                    aria-pressed={selected}
                    className={cn(
                      "flex min-h-11 items-center gap-2 rounded-xl border px-2.5 py-2 text-left text-[12px] font-medium transition-colors",
                      selected
                        ? "border-accent/50 bg-accent-soft text-ink"
                        : "border-line/70 text-ink-soft hover:bg-surface-2 hover:text-ink",
                    )}
                  >
                    <span
                      aria-hidden="true"
                      className="flex size-5 shrink-0 items-center justify-center rounded-full border border-line/80"
                      style={{ backgroundColor: preset.bg }}
                    >
                      <span
                        className="size-2.5 rounded-full"
                        style={{ backgroundColor: preset.accent }}
                      />
                    </span>
                    <span className="min-w-0 whitespace-normal break-words">{isVi ? preset.label : preset.labelEn}</span>
                  </button>
                );
              })}
            </div>
          </section>
        </div>
        <div className="h-[env(safe-area-inset-bottom)] shrink-0" aria-hidden="true" />
      </DialogShell>
    </>
  );
}
