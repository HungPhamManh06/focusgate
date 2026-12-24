"use client";

import Link from "next/link";
import { NotebookPen, Play, Search, Wind } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale, type AppLocale } from "@/components/i18n/language-provider";
import { PageHeader } from "@/components/ui/page-header";
import { greetingForDate } from "@/lib/data/format";

function computeLocalHeaderState(locale: AppLocale) {
  const now = new Date();
  const datePart = new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  }).format(now);
  const timePart = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
  return {
    dateLabel: `${datePart} · ${timePart}`,
    greetingText: greetingForDate(now, undefined, locale),
  };
}

export function LiveGreetingHeader({
  firstName,
  initialDateLabel,
  initialGreeting,
  description,
}: {
  firstName: string;
  initialDateLabel: string;
  initialGreeting: string;
  description: string;
}) {
  const locale = useLocale();
  const isVi = locale === "vi";
  const [header, setHeader] = useState({
    dateLabel: initialDateLabel,
    greetingText: initialGreeting,
  });
  const [customName, setCustomName] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem("focusgate-custom-greeting")?.trim();
      if (saved) setCustomName(saved);
    } catch {
      // ignore
    }
    const sync = () => {
      const next = computeLocalHeaderState(locale);
      setHeader((prev) =>
        prev.dateLabel === next.dateLabel && prev.greetingText === next.greetingText
          ? prev
          : next,
      );
    };

    sync();
    const timer = window.setInterval(sync, 30_000);
    return () => window.clearInterval(timer);
  }, [locale]);

  return (
    <PageHeader
      compactMobile
      className="lg:flex-col lg:items-start"
      eyebrow={header.dateLabel}
      title={`${header.greetingText}, ${customName || firstName}.`}
      description={description}
      actions={
        <div className="flex flex-wrap items-center gap-1.5">
          <Link
            href="/focus"
            className="inline-flex h-8 items-center gap-1.5 rounded-full bg-accent px-3 text-[11.5px] font-semibold text-accent-ink shadow-xs transition-all hover:opacity-90 active:scale-95"
          >
            <Play className="size-3 fill-current" />
            <span>{isVi ? "Tập trung" : "Focus"}</span>
          </Link>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("focusgate:open-command-palette"))}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line/90 bg-surface/80 px-3 text-[11.5px] font-medium text-ink-soft backdrop-blur-md transition-all hover:border-accent/40 hover:text-ink active:scale-95"
          >
            <Search className="size-3.5 text-accent" />
            <span>{isVi ? "Lệnh nhanh" : "Command"}</span>
            <kbd className="hidden rounded bg-surface-2 px-1 py-0.5 font-mono text-[11px] text-muted sm:inline">
              Ctrl K
            </kbd>
          </button>
          <button
            type="button"
            onClick={() => window.dispatchEvent(new CustomEvent("focusgate:open-brain-dump"))}
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line/90 bg-surface/80 px-3 text-[11.5px] font-medium text-ink-soft backdrop-blur-md transition-all hover:border-accent/40 hover:text-ink active:scale-95"
          >
            <NotebookPen className="size-3.5 text-accent" />
            <span>{isVi ? "Nháp" : "Notes"}</span>
          </button>
          <Link
            href="/relax"
            className="inline-flex h-8 items-center gap-1.5 rounded-full border border-line/90 bg-surface/80 px-3 text-[11.5px] font-medium text-ink-soft backdrop-blur-md transition-all hover:border-accent/40 hover:text-ink active:scale-95"
          >
            <Wind className="size-3.5 text-accent" />
            <span>{isVi ? "Xả hơi" : "Chill"}</span>
          </Link>
        </div>
      }
    />
  );
}
