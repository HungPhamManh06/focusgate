import { Flame, Shield, ShieldAlert, ShieldCheck } from "lucide-react";
import type { GuardDayStatus, GuardOverview } from "@/lib/domain/guard-integrity";

function statusMeta(status: GuardDayStatus, isVi: boolean) {
  switch (status) {
    case "shield":
      return {
        label: isVi ? "Lá chắn" : "Shield",
        className: "bg-success-soft text-success",
        Icon: ShieldCheck,
      };
    case "rescued":
      return {
        label: isVi ? "Cứu ngày" : "Rescued",
        className: "bg-accent-soft text-accent",
        Icon: Shield,
      };
    case "broken":
      return {
        label: isVi ? "Tắt sớm" : "Early off",
        className: "bg-danger-soft text-danger",
        Icon: ShieldAlert,
      };
    default:
      return {
        label: isVi ? "Chưa xong" : "None",
        className: "bg-surface-2 text-muted",
        Icon: Shield,
      };
  }
}

export function GuardIntegrityCard({
  overview,
  isVi,
}: {
  overview: GuardOverview | null;
  isVi: boolean;
}) {
  if (!overview) {
    return (
      <div className="rounded-2xl border border-line/90 bg-surface/95 px-4 py-4 text-[12.5px] text-muted shadow-xs">
        {isVi
          ? "Chưa tải được Lá chắn hôm nay. Sự kiện tắt giám sát vẫn được xếp hàng và đồng bộ sau."
          : "Today's Guard shield cannot be loaded right now. Early-off events stay queued and sync later."}
      </div>
    );
  }

  const today = statusMeta(overview.todayStatus, isVi);
  const TodayIcon = today.Icon;

  return (
    <section
      aria-label={isVi ? "Lá chắn giữ cổng" : "Guard shield"}
      className="rounded-2xl border border-line/90 bg-surface/95 p-4 shadow-xs"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="flex items-center gap-2 text-[13px] font-semibold text-ink">
            <ShieldCheck className="size-4 text-accent" aria-hidden />
            {isVi ? "Lá chắn hôm nay" : "Today's Guard shield"}
          </p>
          <p className="mt-1 text-[11.5px] leading-relaxed text-muted">
            {isVi
              ? `Giữ cổng đến khi xong việc: +${overview.bonusCoins} xu mỗi ngày Lá chắn. Tắt sớm rồi bật lại trong 15 phút được tính là cứu ngày.`
              : `Hold the gate until the plan is done: +${overview.bonusCoins} coins per Shield day. Re-arming within 15 minutes counts as a rescued day.`}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${today.className}`}
          >
            <TodayIcon className="size-3" aria-hidden />
            {isVi ? "Hôm nay: " : "Today: "}
            {today.label}
          </span>
          <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2/60 px-2.5 py-1 text-[11px] font-semibold text-ink tabular-nums">
            <Flame className="size-3 text-warning" aria-hidden />
            {overview.currentStreak} {isVi ? "ngày" : "days"}
          </span>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-7 gap-1.5">
        {overview.days.map((day) => {
          const meta = statusMeta(day.status, isVi);
          const Icon = meta.Icon;
          return (
            <div
              key={day.date}
              title={`${day.date} · ${meta.label}`}
              className={`flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-center ${meta.className}`}
            >
              <Icon className="size-3.5" aria-hidden />
              <span className="text-[9.5px] font-medium tabular-nums opacity-80">
                {day.date.slice(5)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-muted">
        <span>
          {isVi ? "Lá chắn: " : "Shield days: "}
          <strong className="text-success tabular-nums">{overview.perfectDays}</strong>
        </span>
        <span>
          {isVi ? "Cứu ngày: " : "Rescued: "}
          <strong className="text-accent tabular-nums">{overview.rescuedDays}</strong>
        </span>
        <span>
          {isVi ? "Tắt sớm: " : "Early off: "}
          <strong className="text-danger tabular-nums">{overview.brokenDays}</strong>
        </span>
      </div>
    </section>
  );
}
