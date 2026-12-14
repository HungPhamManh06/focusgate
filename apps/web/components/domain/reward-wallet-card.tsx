import Link from "next/link";
import { ArrowRight, Clock3, Lock, Ticket, Wallet as WalletIcon } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatDate, formatMinutes } from "@/lib/data/format";
import type { Wallet } from "@/lib/data/types";
import { summarizeWalletForDashboard } from "@/lib/domain/dashboard-state";
import { cn } from "@/lib/utils";

export function RewardWalletCard({
  wallet,
  timezone,
  locale = "en",
}: {
  wallet: Wallet;
  timezone: string;
  locale?: "en" | "vi";
}) {
  const isVi = locale === "vi";
  const {
    availableMinutes,
    earnedMinutes,
    consumedMinutes,
    expiredMinutes,
    activeGrants,
    expiredGrants,
    nextExpiringGrant,
  } = summarizeWalletForDashboard(wallet);

  const isUnlocked = availableMinutes > 0;

  return (
    <Card
      className={cn(
        "spotlight-card relative overflow-hidden border-line/90 shadow-card transition-all",
        isUnlocked &&
          "border-success/40 bg-gradient-to-br from-success-soft/55 via-surface to-warning-soft/35",
      )}
    >
      {/* Top pass accent bar */}
      <div
        aria-hidden
        className={cn(
          "h-[3px] w-full",
          isUnlocked
            ? "bg-gradient-to-r from-success via-emerald-400 to-amber-400"
            : "bg-gradient-to-r from-accent via-accent/60 to-transparent",
        )}
      />
      <div
        className={cn(
          "pointer-events-none absolute -right-12 -top-16 size-48 rounded-full blur-2xl",
          isUnlocked ? "bg-success/20" : "bg-accent-soft/60",
        )}
      />

      {/* Signature ticket notches on both unlocked & locked states for tactile pass feel */}
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute -left-2.5 top-[50%] size-5 -translate-y-1/2 rounded-full border bg-canvas",
          isUnlocked ? "border-success/30" : "border-line",
        )}
      />
      <span
        aria-hidden
        className={cn(
          "pointer-events-none absolute -right-2.5 top-[50%] size-5 -translate-y-1/2 rounded-full border bg-canvas",
          isUnlocked ? "border-success/30" : "border-line",
        )}
      />

      <CardContent className="relative p-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <p className={cn("label-xs", isUnlocked ? "text-success" : "text-muted")}>
              {isUnlocked
                ? isVi
                  ? "Vé tự do · Đã mở khóa"
                  : "Leisure pass · Unlocked"
                : isVi
                  ? "Ví thưởng"
                  : "Reward wallet"}
            </p>
            <span
              className={cn(
                "flex size-8 items-center justify-center rounded-xl",
                isUnlocked
                  ? "bg-success text-white shadow-sm"
                  : "bg-accent-soft text-accent",
              )}
            >
              {isUnlocked ? (
                <Ticket className="size-4" strokeWidth={1.9} />
              ) : (
                <WalletIcon className="size-4" strokeWidth={1.8} />
              )}
            </span>
          </div>

          <div className="mt-2.5">
            <div className="flex items-baseline gap-2.5">
              <p
                className={cn(
                  "font-display text-[44px] leading-none tracking-[-0.025em] tabular-nums",
                  isUnlocked && "text-success",
                )}
              >
                {formatMinutes(availableMinutes)}
              </p>
              {isUnlocked ? (
                <Badge tone="success">
                  {isVi ? "Chơi không áy náy" : "Guilt-free"}
                </Badge>
              ) : (
                <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2 px-2 py-0.5 text-[10.5px] font-medium text-muted">
                  <Lock className="size-2.5" /> {isVi ? "Đang khóa" : "Locked"}
                </span>
              )}
            </div>
            <p className="mt-1.5 text-[12.5px] text-ink-soft">
              {isUnlocked
                ? isVi
                  ? "Thời gian giải trí bạn đã tự kiếm được."
                  : "Earned leisure time ready to enjoy."
                : isVi
                  ? "Hoàn thành cổng Bắt buộc hôm nay để mở khóa vé giải trí."
                  : "Complete today's Must-do gate to unlock leisure time."}
            </p>
          </div>

          {/* Perforated ticket divider */}
          <div
            className={cn(
              "my-3.5 border-t border-dashed",
              isUnlocked ? "border-success/35" : "border-line",
            )}
          />

          {/* Compact Ledger Breakdown */}
          <dl className="grid grid-cols-3 gap-2">
            <div className="rounded-xl border border-line/70 bg-surface-2/50 px-2.5 py-2">
              <dt className="text-[10.5px] text-muted">{isVi ? "Đã nhận" : "Earned"}</dt>
              <dd className="mt-0.5 text-[13.5px] font-semibold tabular-nums">
                {formatMinutes(earnedMinutes)}
              </dd>
            </div>
            <div className="rounded-xl border border-line/70 bg-surface-2/50 px-2.5 py-2">
              <dt className="text-[10.5px] text-muted">{isVi ? "Đã dùng" : "Spent"}</dt>
              <dd className="mt-0.5 text-[13.5px] font-semibold tabular-nums">
                {formatMinutes(consumedMinutes)}
              </dd>
            </div>
            <div className="rounded-xl border border-line/70 bg-surface-2/50 px-2.5 py-2">
              <dt className="text-[10.5px] text-muted">{isVi ? "Hết hạn" : "Expired"}</dt>
              <dd className="mt-0.5 text-[13.5px] font-semibold text-ink-soft tabular-nums">
                {formatMinutes(expiredMinutes)}
              </dd>
            </div>
          </dl>

          {earnedMinutes > 0 ? (
            <div className="mt-3">
              <div className="mb-1 flex items-center justify-between text-[10.5px] tabular-nums text-muted">
                <span>{isVi ? "Quỹ tự do còn lại" : "Remaining leisure balance"}</span>
                <span className={cn("font-semibold", isUnlocked ? "text-success" : "text-ink-soft")}>
                  {Math.min(100, Math.round((availableMinutes / earnedMinutes) * 100))}%
                </span>
              </div>
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-2">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500",
                    isUnlocked ? "bg-success" : "bg-accent/60",
                  )}
                  style={{
                    width: `${Math.min(100, Math.round((availableMinutes / earnedMinutes) * 100))}%`,
                  }}
                />
              </div>
            </div>
          ) : null}

          {/* Grant Expiration Window (only shown when active grant exists) */}
          {nextExpiringGrant ? (
            <div className="mt-3 rounded-xl border border-success/25 bg-surface/90 px-3 py-2.5">
              <div className="flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 text-[11px] font-medium text-muted">
                  <Clock3 className="size-3.5 text-success" />{" "}
                  {isVi ? "Hết hạn tiếp theo" : "Next expiration"}
                </span>
                <Badge tone="success">
                  {isVi
                    ? `${activeGrants.length} gói hiệu lực`
                    : `${activeGrants.length} active`}
                </Badge>
              </div>
              <p className="mt-1 text-[12.5px] font-medium text-ink tabular-nums">
                {formatMinutes(nextExpiringGrant.remainingMinutes)} ·{" "}
                <span className="font-normal text-ink-soft">
                  {formatDate(
                    nextExpiringGrant.expiresAt,
                    {
                      weekday: "short",
                      month: "short",
                      day: "numeric",
                      hour: "2-digit",
                      minute: "2-digit",
                    },
                    timezone,
                    locale,
                  )}
                </span>
              </p>
            </div>
          ) : (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-line/80 bg-surface-2/60 px-3 py-2 text-[11.5px] text-ink-soft">
              <Lock className="size-3.5 shrink-0 text-muted" />
              <span>
                {expiredGrants.length > 0
                  ? isVi
                    ? "Thưởng cũ đã hết hạn · hoàn thành hôm nay để mở khóa gói mới."
                    : "Previous grants expired · finish today's plan for a fresh grant."
                  : isVi
                    ? "Hoàn thành kế hoạch hôm nay để nhận gói giải trí đầu tiên."
                    : "Complete today's plan to earn your first leisure grant."}
              </span>
            </div>
          )}
        </div>

        <div
          className={cn(
            "mt-4 flex items-center justify-between gap-3 border-t pt-3.5",
            isUnlocked ? "border-dashed border-success/35" : "border-line",
          )}
        >
          <Link
            href="/wallet"
            className={cn(
              "inline-flex items-center gap-1.5 text-[13px] font-medium hover:underline",
              isUnlocked ? "text-success" : "text-accent",
            )}
          >
            {isVi ? "Xem lịch sử ví" : "View wallet history"} <ArrowRight className="size-3.5" />
          </Link>
          {isUnlocked ? (
            <svg
              aria-hidden
              viewBox="0 0 64 16"
              className="h-3.5 w-14 text-success/55"
              fill="currentColor"
            >
              <rect x="0" y="1" width="2" height="14" rx="0.5" />
              <rect x="4" y="1" width="1" height="14" rx="0.5" />
              <rect x="7" y="1" width="3" height="14" rx="0.5" />
              <rect x="12" y="1" width="1.5" height="14" rx="0.5" />
              <rect x="16" y="1" width="2.5" height="14" rx="0.5" />
              <rect x="21" y="1" width="1" height="14" rx="0.5" />
              <rect x="24" y="1" width="3" height="14" rx="0.5" />
              <rect x="29" y="1" width="1.5" height="14" rx="0.5" />
              <rect x="33" y="1" width="2" height="14" rx="0.5" />
              <rect x="38" y="1" width="1" height="14" rx="0.5" />
              <rect x="41" y="1" width="3" height="14" rx="0.5" />
              <rect x="46" y="1" width="2" height="14" rx="0.5" />
              <rect x="50" y="1" width="1.5" height="14" rx="0.5" />
              <rect x="54" y="1" width="3" height="14" rx="0.5" />
              <rect x="59" y="1" width="2" height="14" rx="0.5" />
            </svg>
          ) : null}
        </div>
      </CardContent>
    </Card>
  );
}
