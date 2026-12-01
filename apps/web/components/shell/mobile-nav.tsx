"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";
import { isNavActive, navItems } from "./nav-items";

export function MobileNav({ language = "en" }: { language?: "en" | "vi" }) {
  const pathname = usePathname();
  const isVi = language === "vi";

  return (
    <nav
      aria-label="Primary"
      className="pointer-events-none fixed inset-x-0 bottom-0 z-40 px-3 pb-[calc(env(safe-area-inset-bottom)+10px)] lg:hidden"
    >
      <ul className="pointer-events-auto mx-auto grid max-w-md grid-cols-6 rounded-[22px] border border-line/85 bg-surface/92 px-1 py-1 shadow-xl ring-1 ring-black/5 backdrop-blur-xl dark:ring-white/10">
        {navItems.map((item) => {
          const active = isNavActive(item, pathname);
          return (
            <li key={item.href}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                aria-label={item.label}
                className={cn(
                  "relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 rounded-2xl py-1.5 text-[10.5px] font-medium transition-all active:scale-95",
                  active ? "text-accent" : "text-muted hover:text-ink",
                )}
              >
                {active ? (
                  <span
                    aria-hidden
                    className="absolute top-0.5 h-1 w-4 rounded-full bg-accent/90"
                  />
                ) : null}
                <span
                  className={cn(
                    "flex h-7 w-9 items-center justify-center rounded-full transition-all",
                    active && "bg-accent-soft shadow-xs",
                  )}
                >
                  <item.icon className="size-[17px]" strokeWidth={active ? 2.1 : 1.8} />
                </span>
                <span className={cn("truncate", active && "font-semibold")}>
                  {isVi ? item.shortLabelVi : item.shortLabel}
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
