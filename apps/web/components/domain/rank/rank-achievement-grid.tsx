"use client";

import { useMemo, useState } from "react";
import type { RankAchievementEntry } from "@focusgate/shared-contracts";
import { Search, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { achievementDescription, achievementTitle } from "./rank-achievement-format";
import { RankAchievementCard } from "./rank-achievement-card";

type FilterId =
  | "all"
  | "unlocked"
  | "locked"
  | "productivity"
  | "focus"
  | "domain"
  | "challenges"
  | "rank";

const FILTERS: { id: FilterId; en: string; vi: string }[] = [
  { id: "all", en: "All", vi: "Tất cả" },
  { id: "unlocked", en: "Unlocked", vi: "Đã mở" },
  { id: "locked", en: "Locked", vi: "Chưa mở" },
  { id: "productivity", en: "Productivity", vi: "Năng suất" },
  { id: "focus", en: "Focus", vi: "Tập trung" },
  { id: "domain", en: "Domain", vi: "Lĩnh vực" },
  { id: "challenges", en: "Quest & Boss", vi: "Nhiệm vụ & Trùm" },
  { id: "rank", en: "Rank", vi: "Thứ hạng" },
];

function matches(entry: RankAchievementEntry, filter: FilterId): boolean {
  const { definition, progress } = entry;
  switch (filter) {
    case "all":
      return true;
    case "unlocked":
      return progress.status === "unlocked";
    case "locked":
      return progress.status === "locked";
    case "domain":
      return definition.domain !== null;
    case "challenges":
      return definition.category === "quest" || definition.category === "boss";
    case "productivity":
    case "focus":
    case "rank":
      return definition.category === filter;
    default:
      return true;
  }
}

/**
 * The achievement catalog with client-side filters.
 *
 * Filtering is presentation only: every state it filters on comes from the
 * server payload. Nothing here can mark an achievement earned.
 */
export function RankAchievementGrid({
  achievements,
  isVi,
}: {
  achievements: RankAchievementEntry[];
  isVi: boolean;
}) {
  const [filter, setFilter] = useState<FilterId>("all");
  const [query, setQuery] = useState("");
  const normalizedQuery = query.trim().toLowerCase();

  const counts = useMemo(() => {
    const map = {} as Record<FilterId, number>;
    for (const item of FILTERS) {
      map[item.id] = achievements.filter((entry) => matches(entry, item.id)).length;
    }
    return map;
  }, [achievements]);

  const visible = useMemo(
    () =>
      achievements.filter((entry) => {
        if (!matches(entry, filter)) return false;
        if (!normalizedQuery) return true;
        const haystack = [
          achievementTitle(entry.definition, isVi),
          achievementDescription(entry.definition, isVi),
          entry.definition.title,
          entry.definition.titleVi ?? "",
        ]
          .join(" ")
          .toLowerCase();
        return haystack.includes(normalizedQuery);
      }),
    [achievements, filter, normalizedQuery, isVi],
  );

  return (
    <div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div
          role="group"
          aria-label={isVi ? "Lọc thành tựu" : "Filter achievements"}
          className="-mx-1 flex flex-wrap gap-1.5 px-1"
        >
          {FILTERS.map((item) => {
            const active = filter === item.id;
            const count = counts[item.id];
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(item.id)}
                className={cn(
                  "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium transition-all active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                  active
                    ? "border-accent/40 bg-accent-soft text-accent"
                    : "border-line bg-surface text-muted hover:border-accent/30 hover:text-ink",
                )}
              >
                {isVi ? item.vi : item.en}
                <span className="tabular-nums opacity-70">{count}</span>
              </button>
            );
          })}
        </div>

        <div className="relative w-full shrink-0 sm:w-56">
          <Search
            className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted"
            aria-hidden
          />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Escape" && query) {
                event.preventDefault();
                setQuery("");
              }
            }}
            placeholder={isVi ? "Tìm thành tựu…" : "Search achievements…"}
            aria-label={isVi ? "Tìm thành tựu" : "Search achievements"}
            className="h-8 w-full rounded-full border border-line bg-surface pr-8 pl-8 text-[12px] text-ink placeholder:text-muted focus:border-accent/50 focus:outline-none"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              aria-label={isVi ? "Xóa từ khóa" : "Clear search"}
              className="absolute top-1/2 right-2.5 -translate-y-1/2 text-muted hover:text-ink"
            >
              <X className="size-3.5" aria-hidden />
            </button>
          ) : null}
        </div>
      </div>

      <p aria-live="polite" className="mt-3 text-[11px] text-muted">
        {isVi
          ? `${visible.length} thành tựu`
          : `${visible.length} achievement${visible.length === 1 ? "" : "s"}`}
      </p>

      {visible.length === 0 ? (
        <div className="mt-2 rounded-[16px] border border-dashed border-line bg-surface-2/40 px-5 py-10 text-center">
          <p className="text-[12.5px] font-medium text-ink-soft">
            {isVi ? "Không có thành tựu nào ở mục này." : "No achievements in this filter."}
          </p>
          <p className="mt-1 text-[11px] text-muted">
            {isVi
              ? "Hoàn thành nhiệm vụ và phiên tập trung hợp lệ để mở thêm."
              : "Complete plan tasks and valid focus sessions to unlock more."}
          </p>
        </div>
      ) : (
        <ul className="mt-2 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {visible.map((entry) => (
            <li key={entry.definition.id}>
              <RankAchievementCard entry={entry} isVi={isVi} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
