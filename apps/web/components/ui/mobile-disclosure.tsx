"use client";

import { ChevronDown } from "lucide-react";
import { useState, useSyncExternalStore, type ReactNode } from "react";
import { cn } from "@/lib/utils";

const query = "(min-width: 1024px)";
function subscribe(callback: () => void) {
  const media = window.matchMedia(query);
  media.addEventListener("change", callback);
  return () => media.removeEventListener("change", callback);
}

/** Keep secondary content available on desktop and expandable on mobile. */
export function MobileDisclosure({ title, children, className }: { title: string; children: ReactNode; className?: string }) {
  const desktop = useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
  const [expanded, setExpanded] = useState(false);
  return (
    <details
      open={desktop || expanded}
      onToggle={(event) => {
        if (!desktop) setExpanded(event.currentTarget.open);
      }}
      className={cn("group min-w-0", className)}
    >
      <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-xl border border-line bg-surface px-4 py-3 text-[15px] font-semibold text-ink focus-visible:outline-2 focus-visible:outline-accent lg:hidden [&::-webkit-details-marker]:hidden [&_svg]:transition-transform motion-reduce:[&_svg]:transition-none">
        {title}<ChevronDown className="size-4 shrink-0" aria-hidden />
      </summary>
      <div className="mt-3 lg:mt-0">{children}</div>
    </details>
  );
}
