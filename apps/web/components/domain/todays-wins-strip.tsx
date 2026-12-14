import Link from "next/link";
import { ArrowRight, CheckCircle2, Trophy, Wind } from "lucide-react";

export function TodaysWinsStrip({
  completedTitles,
  locale = "en",
}: {
  completedTitles: string[];
  locale?: "en" | "vi";
}) {
  if (completedTitles.length === 0) return null;
  const isVi = locale === "vi";

  return (
    <div
      style={{
        backgroundImage:
          "radial-gradient(320px circle at 0% 50%, color-mix(in srgb, var(--success) 12%, transparent), transparent 72%)",
      }}
      className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-success/25 bg-success-soft/40 px-4 py-2.5 text-[11.5px] backdrop-blur-md"
    >
      <div className="flex flex-wrap items-center gap-2">
        <span className="inline-flex items-center gap-1.5 font-semibold text-success">
          <Trophy className="size-3.5" />
          {isVi
            ? `Chiến thắng hôm nay (${completedTitles.length}):`
            : `Today's wins (${completedTitles.length}):`}
        </span>
        {completedTitles.slice(0, 4).map((title, idx) => (
          <span
            key={`${title}-${idx}`}
            title={title}
            className="inline-flex max-w-[180px] items-center gap-1 truncate rounded-full border border-success/25 bg-surface/90 px-2.5 py-0.5 text-[11px] text-ink-soft"
          >
            <CheckCircle2 className="size-3 shrink-0 text-success" />
            <span className="truncate">{title}</span>
          </span>
        ))}
        {completedTitles.length > 4 ? (
          <span
            title={completedTitles.slice(4).join(" · ")}
            className="cursor-default text-[11px] font-medium text-success tabular-nums"
          >
            +{completedTitles.length - 4}
          </span>
        ) : null}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {completedTitles.length >= 2 ? (
          <Link
            href="/relax"
            className="inline-flex items-center gap-1 rounded-full border border-line bg-surface/85 px-2.5 py-0.5 text-[11px] font-medium text-ink-soft transition-colors hover:border-accent/40 hover:text-ink"
          >
            <Wind className="size-3 text-accent" />
            <span>{isVi ? "Xả hơi" : "Chill"}</span>
          </Link>
        ) : null}
        <Link
          href="/rank"
          className="inline-flex items-center gap-1 rounded-full border border-success/30 bg-surface/85 px-2.5 py-0.5 text-[11px] font-semibold text-success transition-colors hover:bg-success hover:text-white"
        >
          <span>{isVi ? "Xem Rank" : "View Rank"}</span>
          <ArrowRight className="size-3" />
        </Link>
      </div>
    </div>
  );
}
