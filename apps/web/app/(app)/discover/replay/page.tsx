import Link from "next/link";
import { ArrowLeft, Clapperboard } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { buttonVariants } from "@/components/ui/button";
import { ReplayDeck } from "@/components/domain/discover/replay-deck";
import { getFocusReplay } from "@/lib/data/focus-replay";
import { getV2Settings } from "@/lib/data/v2-settings";
import { normalizeReplayPeriod } from "@/lib/domain/focus-replay";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

const PERIODS = [
  { value: 7 as const, label: "7 days", labelVi: "7 ngày" },
  { value: 30 as const, label: "30 days", labelVi: "30 ngày" },
];

export default async function DiscoverReplayPage({
  searchParams,
}: {
  searchParams: Promise<{ period?: string }>;
}) {
  const params = await searchParams;
  const period = normalizeReplayPeriod(params.period);
  const [v2Settings, replay] = await Promise.all([
    getV2Settings().catch(() => null),
    getFocusReplay(period),
  ]);
  const locale = v2Settings?.language ?? "en";
  const isVi = locale === "vi";

  return (
    <div className="mx-auto w-full max-w-[1120px] px-5 py-8 sm:px-8 sm:py-10">
      <PageHeader
        eyebrow={isVi ? "KHÁM PHÁ · THƯỚC PHIM" : "DISCOVER · REPLAY"}
        title={isVi ? "Một tuần của bạn, kể thành câu chuyện." : "Your week, told as a short story."}
        description={
          isVi
            ? "Thước phim được dựng từ dữ liệu máy chủ đã xác minh: phút tập trung, việc đã xong, những ngày giữ cổng và phần thưởng đã ghi nhận. Không có dữ liệu tự bịa."
            : "Built from server-verified data: focus minutes, finished tasks, guard days, and already-recorded rewards. Nothing is invented or padded."
        }
        actions={
          <>
            <Link href="/discover" className={buttonVariants({ variant: "ghost", size: "sm" })}>
              <ArrowLeft className="size-3.5" />
              {isVi ? "Khám phá" : "Discover"}
            </Link>
            <Link href="/statistics" className={buttonVariants({ variant: "outline", size: "sm" })}>
              {isVi ? "Thống kê chi tiết" : "Detailed statistics"}
            </Link>
          </>
        }
      />

      <div className="mt-6 flex flex-wrap items-center justify-between gap-3">
        <div
          aria-label={isVi ? "Chọn khoảng thời gian" : "Choose period"}
          className="inline-flex items-center gap-1 rounded-2xl border border-line/90 bg-surface p-1 shadow-xs"
        >
          {PERIODS.map((option) => {
            const active = period === option.value;
            return (
              <Link
                key={option.value}
                href={`/discover/replay?period=${option.value}`}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "inline-flex h-8 items-center gap-1.5 rounded-xl px-3.5 text-[12px] font-semibold transition-all",
                  active
                    ? "bg-ink text-canvas shadow-xs"
                    : "text-muted hover:bg-surface-2 hover:text-ink",
                )}
              >
                <Clapperboard className="size-3.5" />
                {isVi ? option.labelVi : option.label}
              </Link>
            );
          })}
        </div>
        <p className="text-[11.5px] text-muted">
          {isVi ? "Múi giờ: " : "Timezone: "}
          <span className="font-mono">{replay.timezone}</span>
        </p>
      </div>

      <div className="mt-5">
        <ReplayDeck summary={replay.summary} locale={locale} />
      </div>
    </div>
  );
}
