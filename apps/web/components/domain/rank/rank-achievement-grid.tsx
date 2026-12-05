"use client";

import { useMemo, useState } from "react";
import type { RankAchievementEntry } from "@focusgate/shared-contracts";
import { cn } from "@/lib/utils";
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

  const counts = useMemo(
    () => ({
      all: achievements.length,
      unlocked: achievements.filter((entry) => entry.progress.status === "unlocked").length,
      locked: achievements.filter((entry) => entry.progress.status === "locked").length,
    }),
    [achievements],
  );

  const visible = useMemo(
    () => achievements.filter((entry) => matches(entry, filter)),
    [achievements, filter],
  );

  return (
    <div>
      <div
        role="group"
        aria-label={isVi ? "Lọc thành tựu" : "Filter achievements"}
        className="-mx-1 flex flex-wrap gap-1.5 px-1"
      >
        {FILTERS.map((item) => {
          const active = filter === item.id;
          const count =
            item.id === "all"
              ? counts.all
              : item.id === "unlocked"
                ? counts.unlocked
                : item.id === "locked"
                  ? counts.locked
                  : null;
          return (
            <button
              key={item.id}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(item.id)}
              className={cn(
                "inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent",
                active
                  ? "border-accent/40 bg-accent-soft text-accent"
                  : "border-line bg-surface text-muted hover:border-accent/30 hover:text-ink",
              )}
            >
              {isVi ? item.vi : item.en}
              {count !== null ? (
                <span className="tabular-nums opacity-70">{count}</span>
              ) : null}
            </button>
          );
        })}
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
