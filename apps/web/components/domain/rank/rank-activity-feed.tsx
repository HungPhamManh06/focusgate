import type { RankXpEvent } from "@focusgate/shared-contracts";
import { ArrowRight, History } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate } from "@/lib/data/format";
import { cn } from "@/lib/utils";
import { formatRankXp, rankDomainLabel, rankXpSourceLabel } from "./rank-labels";

/** One ledger event: domain, signed XP, source, note and local time. */
export function RankEventRow({
  event,
  isVi,
  timezone,
}: {
  event: RankXpEvent;
  isVi: boolean;
  timezone: string;
}) {
  const positive = event.xp > 0;

  return (
    <li className="rounded-xl border border-line bg-surface-2/35 px-3.5 py-2.5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="flex flex-wrap items-center gap-1.5 text-[12.5px]">
          <span
            className={cn(
              "font-semibold tabular-nums",
              positive ? "text-success" : event.xp < 0 ? "text-danger" : "text-muted",
            )}
          >
            {formatRankXp(event.xp, isVi)}
          </span>
          <span aria-hidden className="text-muted">
            —
          </span>
          <span className="text-ink-soft">{rankXpSourceLabel(event.source, isVi)}</span>
        </p>
        <span className="shrink-0 rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-medium text-muted">
          {rankDomainLabel(event.domain, isVi)}
        </span>
      </div>
      {event.note ? (
        <p className="mt-1 line-clamp-2 text-[11px] text-muted">{event.note}</p>
      ) : null}
      <p className="mt-1 text-[10.5px] text-muted tabular-nums">
        {formatDate(
          event.occurredAt,
          { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" },
          timezone,
          isVi ? "vi" : "en",
        )}
      </p>
    </li>
  );
}

/** Plain list, reused by the dashboard feed and the full history page. */
export function RankEventList({
  events,
  isVi,
  timezone,
}: {
  events: RankXpEvent[];
  isVi: boolean;
  timezone: string;
}) {
  return (
    <ul className="space-y-2">
      {events.map((event) => (
        <RankEventRow key={event.id} event={event} isVi={isVi} timezone={timezone} />
      ))}
    </ul>
  );
}

/**
 * The ten newest events from `overview.recentEvents`. The ledger itself is
 * never loaded here; the full history lives behind a keyset-paged route.
 */
export function RankActivityFeed({
  events,
  isVi,
  timezone,
}: {
  events: RankXpEvent[];
  isVi: boolean;
  timezone: string;
}) {
  return (
    <Card>
      <CardHeader>
        <div>
          <CardTitle>{isVi ? "Hoạt động XP gần đây" : "Recent XP activity"}</CardTitle>
          <p className="mt-1 text-[12px] text-muted">
            {isVi
              ? "10 sự kiện mới nhất, do máy chủ ghi nhận."
              : "The ten newest events, written by the server."}
          </p>
        </div>
        <Link
          href="/rank/history"
          className={buttonVariants({ variant: "ghost", size: "sm" })}
        >
          {isVi ? "Xem toàn bộ" : "View all"}
          <ArrowRight className="size-3" />
        </Link>
      </CardHeader>
      <CardContent className="pt-4">
        {events.length === 0 ? (
          <EmptyState
            icon={History}
            title={isVi ? "Chưa có sự kiện XP" : "No XP events yet"}
            description={
              isVi
                ? "XP chỉ được cấp khi hoàn thành nhiệm vụ hoặc phiên tập trung hợp lệ. Sự kiện đầu tiên sẽ hiện ở đây."
                : "XP is only awarded for a completed plan task or a verified focus session. Your first event will appear here."
            }
            className="px-5 py-7"
          />
        ) : (
          <RankEventList events={events} isVi={isVi} timezone={timezone} />
        )}
      </CardContent>
    </Card>
  );
}
