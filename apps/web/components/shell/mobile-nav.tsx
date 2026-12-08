"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";
import { isNavActive, navItems } from "./nav-items";

export function MobileNav({ language = "en" }: { language?: "en" | "vi" }) {
  const pathname = usePathname();
  const isVi = language === "vi";
  const listRef = useRef<HTMLUListElement | null>(null);

  // Seven destinations do not fit a 320px pill without truncating labels, so
  // the bar scrolls horizontally and the active destination is centred on
  // navigation instead of being hidden off-screen.
  useEffect(() => {
    const list = listRef.current;
    if (!list) return;

    const centreActive = () => {
      const active = list.querySelector<HTMLElement>('[aria-current="page"]');
      if (!active) return;
      const target = active.offsetLeft - (list.clientWidth - active.offsetWidth) / 2;
      list.scrollTo({ left: Math.max(0, target), behavior: "smooth" });
    };

    centreActive();
    window.addEventListener("resize", centreActive);
    return () => window.removeEventListener("resize", centreActive);
  }, [pathname]);

  return (
    <nav
      aria-label="Primary"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-2 pb-[calc(env(safe-area-inset-bottom)+10px)] lg:hidden"
    >
      <ul
        ref={listRef}
        className="pointer-events-auto mx-auto flex max-w-md snap-x snap-mandatory gap-0.5 overflow-x-auto rounded-[32px] border border-line/90 bg-surface/80 px-1.5 py-1.5 shadow-[0_12px_36px_rgba(0,0,0,0.32)] ring-1 ring-inset ring-white/15 backdrop-blur-2xl [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        
        {navItems.map((item) => {
          const active = isNavActive(item, pathname);
          return (
            <li key={item.href} className="shrink-0 grow basis-[58px] snap-center">
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                aria-label={isVi ? item.labelVi : item.label}
                className={cn(
                  "relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 rounded-[24px] px-1 py-1.5 text-[10px] font-medium whitespace-nowrap transition-all active:scale-95",
                  active
                    ? "bg-accent-soft text-accent ring-1 ring-inset ring-accent/35"
                    : "text-muted hover:text-ink",
                )}
              >
                <span className="flex h-6 w-8 items-center justify-center">
                  <item.icon className="size-[18px]" strokeWidth={active ? 2.2 : 1.8} />
                </span>
                <span className={cn(active && "font-semibold")}>
                  {isVi ? item.shortLabelVi : item.shortLabel}
                </span>
                {active ? (
                  <span
                    aria-hidden="true"
                    className="mt-0.5 size-1 rounded-full bg-accent shadow-[0_0_8px_var(--accent)]"
                  />
                ) : null}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
