import type { RankXpEvent } from "@focusgate/shared-contracts";
import { ArrowRight, CheckCircle2, History } from "lucide-react";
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
    <li
      className={cn(
        "rounded-xl border border-line border-l-2 bg-surface-2/35 px-3.5 py-2.5 transition-colors hover:border-accent/30 hover:bg-surface-2/60",
        positive ? "border-l-success" : event.xp < 0 ? "border-l-danger" : "border-l-line-strong",
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <p className="flex flex-wrap items-center gap-1.5 text-[12px]">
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
          <span className="text-muted">{rankXpSourceLabel(event.source, isVi)}</span>
        </p>
        <span className="shrink-0 rounded-full border border-line bg-surface px-2 py-0.5 text-[10px] font-medium text-muted">
          {rankDomainLabel(event.domain, isVi)}
        </span>
      </div>
      {event.note ? (
        <p className="mt-1 line-clamp-2 text-[13.5px] font-medium leading-snug text-ink">
          {event.note}
        </p>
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
  dailyXp,
  dailyCap,
}: {
  events: RankXpEvent[];
  isVi: boolean;
  timezone: string;
  dailyXp?: number;
  dailyCap?: number;
}) {
  const reachedDailyCap =
    typeof dailyXp === "number" && typeof dailyCap === "number" && dailyCap > 0 && dailyXp >= dailyCap;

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
        {reachedDailyCap ? (
          <div className="mb-3 flex items-start gap-2.5 rounded-xl border border-success/30 bg-success-soft/40 px-3.5 py-2.5 text-[12px]">
            <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
            <div className="min-w-0">
              <p className="font-semibold text-ink">
                {isVi
                  ? `Đã đạt giới hạn ${dailyXp}/${dailyCap} XP hôm nay`
                  : `Daily cap reached (${dailyXp}/${dailyCap} XP)`}
              </p>
              <p className="mt-0.5 text-[11.5px] leading-relaxed text-ink-soft">
                {isVi
                  ? "Các nhiệm vụ bạn hoàn thành thêm hôm nay vẫn được lưu vào kế hoạch và chuỗi thói quen, nhưng sẽ không cộng thêm sự kiện XP mới cho đến 00:00 ngày mai."
                  : "Extra tasks completed today still count toward your plan and streaks, but new XP events resume tomorrow."}
              </p>
            </div>
          </div>
        ) : null}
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
