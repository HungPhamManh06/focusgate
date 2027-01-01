"use client";

import Link from "next/link";
import { ArrowRight, CalendarClock, Play, Timer } from "lucide-react";
import { useState } from "react";
import { KindBadge } from "@/components/domain/labels";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { formatDate, formatMinutes, formatTime, relativeDue } from "@/lib/data/format";
import { selectInitialActivityTab } from "@/lib/domain/dashboard-state";
import type { FocusSession, Task } from "@/lib/data/types";
import { cn } from "@/lib/utils";

export function DashboardActivityTabs({
  dueSoonTasks,
  recentSessions,
  timezone,
  minValidFocusMinutes,
  locale = "en",
  dueSoonAvailable = true,
  sessionsAvailable = true,
}: {
  dueSoonTasks: Task[];
  recentSessions: FocusSession[];
  timezone: string;
  minValidFocusMinutes: number;
  locale?: "en" | "vi";
  dueSoonAvailable?: boolean;
  sessionsAvailable?: boolean;
}) {
  const isVi = locale === "vi";
  const [tab, setTab] = useState<"due" | "sessions">(
    selectInitialActivityTab(dueSoonAvailable, dueSoonTasks.length, sessionsAvailable),
  );

  return (
    <Card className="flex h-full min-w-0 flex-col">
      <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 pb-3">
        <div className="grid w-full min-w-0 grid-cols-2 rounded-xl border sm:w-auto border-line bg-surface-2/60 p-1">
          <button
            type="button"
            aria-pressed={tab === "due"}
            onClick={() => setTab("due")}
            className={cn(
              "inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg px-1 py-1.5 sm:px-3 text-[12px] font-semibold transition-colors",
              tab === "due" ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink",
            )}
          >
            <CalendarClock className="size-3.5 text-accent" />
            {isVi
              ? `Sắp đến hạn (${dueSoonAvailable ? dueSoonTasks.length : "—"})`
              : `Due soon (${dueSoonAvailable ? dueSoonTasks.length : "—"})`}
          </button>
          <button
            type="button"
            aria-pressed={tab === "sessions"}
            onClick={() => setTab("sessions")}
            className={cn(
              "inline-flex min-h-10 min-w-0 items-center justify-center gap-1.5 rounded-lg px-1 py-1.5 sm:px-3 text-[12px] font-semibold transition-colors",
              tab === "sessions" ? "bg-surface text-ink shadow-xs" : "text-muted hover:text-ink",
            )}
          >
            <Timer className="size-3.5 text-accent" />
            {isVi
              ? `Phiên gần đây (${sessionsAvailable ? recentSessions.length : "—"})`
              : `Sessions (${sessionsAvailable ? recentSessions.length : "—"})`}
          </button>
        </div>

        <Link
          href={tab === "due" ? "/tasks" : "/focus"}
          className="inline-flex items-center gap-1 text-[11.5px] font-medium text-accent hover:underline"
        >
          {isVi ? "Xem tất cả" : "View all"} <ArrowRight className="size-3" />
        </Link>
      </CardHeader>

      <CardContent className="flex-1 pt-0">
        {tab === "due" ? (
          !dueSoonAvailable ? (
            <p className="rounded-xl border border-dashed border-warning/40 bg-warning-soft p-4 text-[12.5px] text-ink-soft">
              {isVi ? "Dữ liệu việc sắp đến hạn hiện không khả dụng." : "Upcoming task data is currently unavailable."}
            </p>
          ) : dueSoonTasks.length === 0 ? (
            <p className="rounded-xl border border-dashed border-line p-4 text-[12.5px] text-muted">
              {isVi
                ? "Không có nhiệm vụ nào sắp đến hạn. Mọi thứ đang trong tầm kiểm soát!"
                : "No upcoming deadlines. Everything is under control!"}
            </p>
          ) : (
            <ul className="divide-y divide-line">
              {dueSoonTasks.map((task) => {
                const due = relativeDue(task.dueDate, timezone, locale);
                const overdue = due ? due.includes("overdue") || due.includes("Quá hạn") : false;
                return (
                  <li key={task.id} className="group flex items-center justify-between gap-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[13px] font-medium text-ink">{task.title}</p>
                      <p className={cn("text-[11px] tabular-nums", overdue ? "text-danger" : "text-muted")}>
                        {due ?? (isVi ? "Không hạn" : "No due date")}
                      </p>
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      <KindBadge kind={task.kind} locale={locale} />
                      <Link
                        href={`/focus?taskId=${task.id}`}
                        title={isVi ? "Tập trung ngay" : "Focus now"}
                        aria-label={isVi ? `Tập trung: ${task.title}` : `Focus: ${task.title}`}
                        className="inline-flex size-7 items-center justify-center rounded-lg border border-line bg-surface-2/70 text-muted transition-all hover:border-accent/40 hover:bg-accent hover:text-accent-ink active:scale-95"
                      >
                        <Play className="size-3 fill-current" />
                      </Link>
                    </div>
                  </li>
                );
              })}
            </ul>
          )
        ) : !sessionsAvailable ? (
          <p className="rounded-xl border border-dashed border-warning/40 bg-warning-soft p-4 text-[12.5px] text-ink-soft">
            {isVi ? "Lịch sử phiên hiện không khả dụng." : "Session history is currently unavailable."}
          </p>
        ) : recentSessions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line p-4 text-[12.5px] text-muted">
            {isVi
              ? `Chưa có phiên nào. Mỗi phiên cần tối thiểu ${formatMinutes(minValidFocusMinutes)} để được tính hợp lệ.`
              : `No sessions yet. Minimum ${formatMinutes(minValidFocusMinutes)} required for a valid session.`}
          </p>
        ) : (
          <ul className="divide-y divide-line">
            {recentSessions.map((session) => (
              <li key={session.id} className="flex items-center justify-between gap-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-ink">
                    {session.taskTitle ?? (isVi ? "Tập trung tự do" : "Free focus")}
                  </p>
                  <p className="text-[11px] text-muted">
                    {formatDate(session.startedAt, { month: "short", day: "numeric" }, timezone, locale)}{" "}
                    {isVi ? "lúc" : "at"} {formatTime(session.startedAt, timezone)} ·{" "}
                    {formatMinutes(session.isValid ? session.creditedMinutes : session.actualMinutes)}
                  </p>
                </div>
                <Badge tone={session.isValid ? "success" : "warning"}>
                  {session.isValid
                    ? isVi
                      ? "Hợp lệ"
                      : "Valid"
                    : isVi
                      ? "Ngắn"
                      : "Short"}
                </Badge>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
