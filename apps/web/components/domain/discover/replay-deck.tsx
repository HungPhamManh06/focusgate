"use client";

import {
  ChevronLeft,
  ChevronRight,
  Clapperboard,
  Clock,
  Coins,
  Download,
  ListChecks,
  ShieldCheck,
  Sparkles,
  Star,
  Timer,
} from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { useToast } from "@/components/ui/toast";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { formatDate, formatMinutes } from "@/lib/data/format";
import {
  REPLAY_CATEGORY_LABELS,
  REPLAY_TITLES,
  formatPeakHourRange,
  isNightOwlHour,
  isSunriseHour,
  type ReplaySlideId,
  type ReplaySummary,
} from "@/lib/domain/focus-replay";
import { handleTabListKeyDown } from "@/components/ui/tab-keys";
import { cn } from "@/lib/utils";

interface ReplayDeckProps {
  summary: ReplaySummary;
  locale: "en" | "vi";
}

const SLIDE_META: Record<
  ReplaySlideId,
  { en: string; vi: string; icon: typeof Timer }
> = {
  cover: { en: "Opening", vi: "Mở màn", icon: Clapperboard },
  focus: { en: "Focus", vi: "Tập trung", icon: Timer },
  golden_hour: { en: "Golden hour", vi: "Giờ vàng", icon: Clock },
  tasks: { en: "Tasks", vi: "Nhiệm vụ", icon: ListChecks },
  guard: { en: "Guard", vi: "Giữ cổng", icon: ShieldCheck },
  rewards: { en: "Rewards", vi: "Phần thưởng", icon: Coins },
  closing: { en: "Closing", vi: "Khép lại", icon: Sparkles },
};

function dateLabel(dateKey: string, locale: "en" | "vi"): string {
  return formatDate(
    `${dateKey}T12:00:00Z`,
    { day: "numeric", month: "short", year: "numeric" },
    "UTC",
    locale,
  );
}

function wrapCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let current = "";
  for (const word of words) {
    const next = current ? `${current} ${word}` : word;
    if (ctx.measureText(next).width <= maxWidth || !current) {
      current = next;
    } else {
      lines.push(current);
      current = word;
    }
  }
  if (current) lines.push(current);
  return lines;
}

export function ReplayDeck({ summary, locale }: ReplayDeckProps) {
  const isVi = locale === "vi";
  const toast = useToast();
  const [index, setIndex] = useState(0);
  const [exporting, setExporting] = useState(false);
  const deckRef = useRef<HTMLDivElement | null>(null);

  const slides = summary.slides;
  const slideCount = slides.length;
  const currentSlide = slides[index] ?? "cover";

  useEffect(() => {
    setIndex(0);
  }, [summary.periodDays, summary.endDate]);

  const goTo = useCallback(
    (next: number) => {
      if (slideCount === 0) return;
      setIndex(((next % slideCount) + slideCount) % slideCount);
    },
    [slideCount],
  );

  useEffect(() => {
    const node = deckRef.current;
    if (!node) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "ArrowRight") {
        event.preventDefault();
        goTo(index + 1);
      } else if (event.key === "ArrowLeft") {
        event.preventDefault();
        goTo(index - 1);
      } else if (event.key === "Home") {
        event.preventDefault();
        goTo(0);
      } else if (event.key === "End") {
        event.preventDefault();
        goTo(slideCount - 1);
      }
    };
    node.addEventListener("keydown", onKeyDown);
    return () => node.removeEventListener("keydown", onKeyDown);
  }, [goTo, index, slideCount]);

  const titleCopy = REPLAY_TITLES[summary.titleId][locale];
  const rangeLabel = `${dateLabel(summary.startDate, locale)} – ${dateLabel(summary.endDate, locale)}`;
  const periodLabel = isVi ? `${summary.periodDays} ngày` : `${summary.periodDays} days`;

  const deltaLabel = useMemo(() => {
    if (summary.focusDeltaPercent === null) return null;
    const value = summary.focusDeltaPercent;
    const abs = Math.abs(value);
    if (isVi) {
      if (value > 0) return `+${abs}% so với kỳ trước`;
      if (value < 0) return `−${abs}% so với kỳ trước`;
      return "Bằng kỳ trước";
    }
    if (value > 0) return `+${abs}% vs previous period`;
    if (value < 0) return `−${abs}% vs previous period`;
    return "Same as previous period";
  }, [isVi, summary.focusDeltaPercent]);

  async function exportPng() {
    if (exporting) return;
    setExporting(true);
    try {
      const width = 1080;
      const height = 1350;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas unavailable");

      const bg = ctx.createLinearGradient(0, 0, width, height);
      bg.addColorStop(0, "#171110");
      bg.addColorStop(0.55, "#0f0b0b");
      bg.addColorStop(1, "#2a1415");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      const glow = ctx.createRadialGradient(880, 180, 20, 880, 180, 560);
      glow.addColorStop(0, "rgba(239,68,68,0.32)");
      glow.addColorStop(0.55, "rgba(239,68,68,0.08)");
      glow.addColorStop(1, "rgba(239,68,68,0)");
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);

      ctx.fillStyle = "rgba(255,255,255,0.05)";
      ctx.strokeStyle = "rgba(255,255,255,0.14)";
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.roundRect(64, 64, width - 128, height - 128, 40);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = "#f8f4f2";
      ctx.font = '600 26px Georgia, "Times New Roman", serif';
      ctx.fillText("FOCUSGATE · DISCOVER", 112, 142);

      const pillText = isVi ? `${summary.periodDays} NGÀY` : `${summary.periodDays} DAYS`;
      ctx.font = '600 22px Georgia, "Times New Roman", serif';
      const pillWidth = ctx.measureText(pillText).width + 48;
      ctx.fillStyle = "rgba(239,68,68,0.22)";
      ctx.beginPath();
      ctx.roundRect(width - 112 - pillWidth, 106, pillWidth, 48, 24);
      ctx.fill();
      ctx.fillStyle = "#fca5a5";
      ctx.fillText(pillText, width - 112 - pillWidth + 24, 138);

      ctx.fillStyle = "rgba(248,244,242,0.62)";
      ctx.font = '500 28px Georgia, "Times New Roman", serif';
      ctx.fillText(rangeLabel, 112, 230);

      ctx.fillStyle = "#f8f4f2";
      ctx.font = '700 74px Georgia, "Times New Roman", serif';
      const titleLines = wrapCanvasText(ctx, titleCopy.title, width - 224);
      let cursorY = 348;
      for (const line of titleLines.slice(0, 3)) {
        ctx.fillText(line, 112, cursorY);
        cursorY += 84;
      }

      ctx.fillStyle = "rgba(248,244,242,0.72)";
      ctx.font = '400 32px Georgia, "Times New Roman", serif';
      const descLines = wrapCanvasText(ctx, titleCopy.description, width - 224);
      cursorY += 8;
      for (const line of descLines.slice(0, 3)) {
        ctx.fillText(line, 112, cursorY);
        cursorY += 46;
      }

      const metrics: Array<[string, string]> = isVi
        ? [
            ["Phút tập trung hợp lệ", formatMinutes(summary.focusMinutes)],
            ["Phiên hợp lệ", `${summary.validSessionCount}`],
            ["Việc đã xong", `${summary.tasksCompleted}`],
            ["Ngày giữ cổng", `${summary.guardHeldDays}/${summary.periodDays}`],
            ["Xu đã nhận", `+${summary.coinsEarned}`],
            ["XP đã nhận", `+${summary.xpEarned}`],
          ]
        : [
            ["Verified focus", formatMinutes(summary.focusMinutes)],
            ["Valid sessions", `${summary.validSessionCount}`],
            ["Tasks finished", `${summary.tasksCompleted}`],
            ["Guard days held", `${summary.guardHeldDays}/${summary.periodDays}`],
            ["Coins earned", `+${summary.coinsEarned}`],
            ["XP earned", `+${summary.xpEarned}`],
          ];

      const gridTop = 760;
      const cellW = 418;
      const cellH = 170;
      const gap = 24;
      metrics.forEach(([label, value], cellIndex) => {
        const col = cellIndex % 2;
        const row = Math.floor(cellIndex / 2);
        const x = 112 + col * (cellW + gap);
        const y = gridTop + row * (cellH + gap);
        ctx.fillStyle = "rgba(255,255,255,0.045)";
        ctx.strokeStyle = "rgba(255,255,255,0.10)";
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.roundRect(x, y, cellW, cellH, 26);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = "rgba(248,244,242,0.58)";
        ctx.font = '500 24px Georgia, "Times New Roman", serif';
        ctx.fillText(label, x + 30, y + 58);
        ctx.fillStyle = "#f8f4f2";
        ctx.font = '700 46px Georgia, "Times New Roman", serif';
        ctx.fillText(value, x + 30, y + 124);
      });

      ctx.fillStyle = "rgba(248,244,242,0.48)";
      ctx.font = '400 24px Georgia, "Times New Roman", serif';
      ctx.fillText(
        isVi
          ? "FocusGate · Chỉ số tổng hợp đã xác minh"
          : "FocusGate · Aggregate verified data only",
        112,
        height - 112,
      );

      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, "image/png"),
      );
      if (!blob) throw new Error("Could not render PNG");
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `focusgate-replay-${summary.periodDays}d-${summary.endDate}.png`;
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 2_000);
      toast.push(
        "success",
        isVi ? "Đã lưu ảnh thước phim (PNG)." : "Replay card saved as PNG.",
      );
    } catch {
      toast.push(
        "error",
        isVi ? "Không thể tạo ảnh PNG. Vui lòng thử lại." : "Could not create the PNG. Please try again.",
      );
    } finally {
      setExporting(false);
    }
  }

  if (!summary.hasActivity || slideCount === 0) {
    return (
      <EmptyState
        icon={Clapperboard}
        title={isVi ? "Chưa có thước phim nào trong kỳ này" : "No replay story yet for this period"}
        description={
          isVi
            ? "Một phiên tập trung hợp lệ hoặc một việc đã xong sẽ mở màn cho thước phim đầu tiên của bạn. Không có dữ liệu giả nào được thêm vào."
            : "One valid focus session or one finished task will start your first replay. We never pad it with made-up data."
        }
        action={
          <div className="flex flex-wrap gap-2">
            <Link href="/focus" className={buttonVariants({ variant: "primary", size: "sm" })}>
              <Timer className="size-3.5" />
              {isVi ? "Bắt đầu phiên" : "Start a session"}
            </Link>
            <Link href="/statistics" className={buttonVariants({ variant: "outline", size: "sm" })}>
              {isVi ? "Mở Thống kê" : "Open Statistics"}
            </Link>
          </div>
        }
      />
    );
  }

  const slideLabel = SLIDE_META[currentSlide];
  const SlideIcon = slideLabel.icon;

  let slideBody: ReactNode = null;
  if (currentSlide === "cover") {
    slideBody = (
      <div className="flex flex-col items-start gap-4">
        <span className="inline-flex items-center gap-2 rounded-full border border-accent/30 bg-accent-soft/70 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.12em] text-accent">
          <Clapperboard className="size-3.5" />
          {isVi ? "Thước phim FocusGate" : "FocusGate Replay"}
        </span>
        <div>
          <p className="text-[12px] font-medium uppercase tracking-[0.14em] text-muted">
            {rangeLabel}
          </p>
          <h2 className="mt-2 font-display text-[36px] leading-[1.04] tracking-[-0.015em] text-ink sm:text-[46px]">
            {titleCopy.title}
          </h2>
          <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-ink-soft">
            {titleCopy.description}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 pt-1">
          <span className="rounded-full border border-line bg-surface-2/70 px-3 py-1 text-[12px] font-medium text-ink-soft">
            {periodLabel}
          </span>
          <span className="rounded-full border border-line bg-surface-2/70 px-3 py-1 text-[12px] font-medium text-ink-soft">
            {isVi
              ? `${summary.activeDays} ngày có tập trung`
              : `${summary.activeDays} active ${summary.activeDays === 1 ? "day" : "days"}`}
          </span>
        </div>
      </div>
    );
  } else if (currentSlide === "focus") {
    slideBody = (
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="label-xs text-muted">{isVi ? "Phút tập trung hợp lệ" : "Verified focus time"}</p>
            <p className="mt-2 font-display text-[52px] leading-none text-ink">
              {formatMinutes(summary.focusMinutes)}
            </p>
            {deltaLabel ? (
              <p className="mt-2 text-[12.5px] font-medium text-muted">{deltaLabel}</p>
            ) : null}
          </div>
          <div className="grid grid-cols-2 gap-3 text-right sm:grid-cols-2">
            <div className="rounded-2xl border border-line/80 bg-surface-2/60 px-4 py-3">
              <p className="text-[11px] uppercase tracking-[0.1em] text-muted">
                {isVi ? "Phiên hợp lệ" : "Valid sessions"}
              </p>
              <p className="mt-1 text-[20px] font-semibold text-ink">{summary.validSessionCount}</p>
            </div>
            <div className="rounded-2xl border border-line/80 bg-surface-2/60 px-4 py-3">
              <p className="text-[11px] uppercase tracking-[0.1em] text-muted">
                {isVi ? "Tỉ lệ hợp lệ" : "Valid rate"}
              </p>
              <p className="mt-1 text-[20px] font-semibold text-ink">
                {Math.round(summary.validRate * 100)}%
              </p>
            </div>
          </div>
        </div>
        <p className="text-[13px] leading-relaxed text-muted">
          {isVi
            ? "Chỉ tính các phiên đã hoàn tất, được xác minh hợp lệ và có số phút được ghi nhận. Không bao gồm phiên nháp hay dữ liệu tự nhập."
            : "Only completed, server-validated sessions with credited minutes count. Drafts or manual entries never appear here."}
        </p>
      </div>
    );
  } else if (currentSlide === "golden_hour" && summary.peakHour !== null) {
    const night = isNightOwlHour(summary.peakHour);
    const sunrise = isSunriseHour(summary.peakHour);
    slideBody = (
      <div className="flex flex-col gap-4">
        <p className="label-xs text-muted">{isVi ? "Khung giờ tập trung mạnh nhất" : "Your strongest focus hour"}</p>
        <p className="font-display text-[52px] leading-none text-ink">
          {formatPeakHourRange(summary.peakHour)}
        </p>
        <p className="max-w-xl text-[14px] leading-relaxed text-ink-soft">
          {night
            ? isVi
              ? "Bạn tập trung tốt nhất khi thành phố đã lặng — hãy giữ một khung giờ yên tĩnh cho việc khó."
              : "You focus best when the city goes quiet — protect a calm slot for your hardest work."
            : sunrise
              ? isVi
                ? "Bạn có lợi thế buổi sáng — hãy dành những phút đầu ngày cho điều quan trọng nhất."
                : "Mornings are your quiet advantage — spend the first minutes on what matters most."
              : isVi
                ? "Đây là khung giờ bạn đã dành nhiều phút hợp lệ nhất trong kỳ. Giữ nhịp này nếu nó đang phục vụ bạn."
                : "This is when you logged the most verified minutes this period. Keep it if it is working for you."}
        </p>
      </div>
    );
  } else if (currentSlide === "tasks") {
    const topCategory = summary.topCategory;
    const topLabel = topCategory ? REPLAY_CATEGORY_LABELS[topCategory][locale] : null;
    const orderedCategories = Object.entries(summary.categoryCounts)
      .filter(([, count]) => count > 0)
      .sort((a, b) => b[1] - a[1]);
    slideBody = (
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="label-xs text-muted">{isVi ? "Việc đã hoàn tất" : "Tasks completed"}</p>
            <p className="mt-2 font-display text-[52px] leading-none text-ink">
              {summary.tasksCompleted}
            </p>
          </div>
          {topLabel ? (
            <div className="rounded-2xl border border-accent/25 bg-accent-soft/50 px-4 py-3">
              <p className="text-[11px] uppercase tracking-[0.1em] text-accent">
                {isVi ? "Nhóm nổi bật" : "Top category"}
              </p>
              <p className="mt-1 text-[16px] font-semibold text-ink">{topLabel}</p>
            </div>
          ) : null}
        </div>
        {orderedCategories.length > 0 ? (
          <div className="space-y-2">
            {orderedCategories.slice(0, 4).map(([category, count]) => (
              <div key={category} className="flex items-center gap-3">
                <span className="w-24 shrink-0 text-[12px] font-medium text-ink-soft">
                  {REPLAY_CATEGORY_LABELS[category as keyof typeof REPLAY_CATEGORY_LABELS][locale]}
                </span>
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-line/70">
                  <div
                    className="h-full rounded-full bg-accent"
                    style={{
                      width: `${Math.max(6, Math.round((count / Math.max(1, summary.tasksCompleted)) * 100))}%`,
                    }}
                  />
                </div>
                <span className="w-6 text-right text-[12px] font-semibold tabular-nums text-ink">
                  {count}
                </span>
              </div>
            ))}
          </div>
        ) : null}
        <p className="text-[12.5px] text-muted">
          {isVi
            ? "Chỉ hiển thị số lượng theo nhóm — không có tên nhiệm vụ nào xuất hiện trong thước phim hay ảnh chia sẻ."
            : "Only category counts appear — task titles never show up in the story or share card."}
        </p>
      </div>
    );
  } else if (currentSlide === "guard") {
    slideBody = (
      <div className="flex flex-col gap-4">
        <p className="label-xs text-muted">{isVi ? "Những ngày giữ cổng" : "Days you held the gate"}</p>
        <div className="flex flex-wrap items-end gap-4">
          <p className="font-display text-[52px] leading-none text-ink">
            {summary.guardHeldDays}
            <span className="ml-1 text-[20px] text-muted">/ {summary.periodDays}</span>
          </p>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          {[
            { label: isVi ? "Lá chắn hoàn hảo" : "Perfect shield", value: summary.shieldDays },
            { label: isVi ? "Cứu ngày" : "Rescued days", value: summary.rescuedDays },
            { label: isVi ? "Ngày bị vỡ" : "Broken days", value: summary.brokenDays },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-2xl border border-line/80 bg-surface-2/60 px-4 py-3"
            >
              <p className="text-[11px] uppercase tracking-[0.1em] text-muted">{item.label}</p>
              <p className="mt-1 text-[22px] font-semibold text-ink">{item.value}</p>
            </div>
          ))}
        </div>
        <p className="text-[13px] leading-relaxed text-muted">
          {summary.blockedAttempts > 0
            ? isVi
              ? `Cổng đã chặn ${summary.blockedAttempts} lần mở ứng dụng gây xao nhãng trong kỳ này.`
              : `The gate blocked ${summary.blockedAttempts} distracting app launch${summary.blockedAttempts === 1 ? "" : "es"} this period.`
            : isVi
              ? "Không có lần mở ứng dụng xao nhãng nào bị chặn trong kỳ này."
              : "No distracting app launches were blocked this period."}
        </p>
      </div>
    );
  } else if (currentSlide === "rewards") {
    slideBody = (
      <div className="flex flex-col gap-5">
        <p className="label-xs text-muted">
          {isVi ? "Phần thưởng đã ghi nhận (không phải số dư mới)" : "Recorded rewards (no new balance)"}
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="rounded-2xl border border-line/80 bg-surface-2/60 px-4 py-4">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.1em] text-muted">
              <Coins className="size-3.5" />
              {isVi ? "Xu đã nhận" : "Coins earned"}
            </div>
            <p className="mt-2 font-display text-[38px] leading-none text-ink">
              +{summary.coinsEarned}
            </p>
          </div>
          <div className="rounded-2xl border border-line/80 bg-surface-2/60 px-4 py-4">
            <div className="flex items-center gap-2 text-[11px] uppercase tracking-[0.1em] text-muted">
              <Star className="size-3.5" />
              {isVi ? "XP đã nhận" : "XP earned"}
            </div>
            <p className="mt-2 font-display text-[38px] leading-none text-ink">
              +{summary.xpEarned}
            </p>
          </div>
        </div>
        <p className="text-[13px] leading-relaxed text-muted">
          {isVi
            ? "Đây chỉ là tổng hợp từ sổ cái đã có. Thước phim không tạo thêm xu, XP hay phần thưởng nào."
            : "This is a read-only roll-up of existing ledgers. The replay never mints coins, XP, or rewards."}
        </p>
      </div>
    );
  } else {
    slideBody = (
      <div className="flex flex-col items-start gap-4">
        <span className="flex size-11 items-center justify-center rounded-2xl bg-accent-soft text-accent">
          <Sparkles className="size-5" />
        </span>
        <div>
          <p className="label-xs text-muted">{isVi ? "Hết thước phim" : "End of reel"}</p>
          <h2 className="mt-2 font-display text-[32px] leading-tight text-ink sm:text-[38px]">
            {isVi ? "Ngày mai chỉ cần thêm một khung hình nữa." : "Tomorrow only needs one more frame."}
          </h2>
          <p className="mt-3 max-w-xl text-[14px] leading-relaxed text-ink-soft">
            {isVi
              ? "Mọi con số ở đây đến từ dữ liệu đã được máy chủ xác minh. Bạn có thể tải ảnh tổng hợp để chia sẻ mà không lộ tên nhiệm vụ hay thông tin cá nhân."
              : "Every number here comes from server-verified data. You can download an aggregate card to share without exposing task titles or personal info."}
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full border border-line bg-surface px-3 py-1 text-[12px] font-medium text-ink-soft">
            {rangeLabel}
          </span>
          <span className="rounded-full border border-accent/25 bg-accent-soft/60 px-3 py-1 text-[12px] font-medium text-accent">
            {periodLabel}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={exportPng}
            disabled={exporting}
          >
            <Download className="size-3.5" />
            {exporting
              ? isVi
                ? "Đang tạo ảnh..."
                : "Rendering..."
              : isVi
                ? "Tải ảnh PNG"
                : "Download PNG"}
          </Button>
          <Link href="/statistics" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            {isVi ? "Thống kê" : "Statistics"}
          </Link>
        </div>
      </div>

      <div
        ref={deckRef}
        tabIndex={0}
        role="region"
        aria-roledescription={isVi ? "thước phim dạng câu chuyện" : "story deck"}
        aria-label={
          isVi
            ? `Thước phim ${summary.periodDays} ngày, dùng phím mũi tên trái phải để chuyển cảnh`
            : `${summary.periodDays}-day replay. Use left and right arrow keys to change scenes.`
        }
        className="group relative overflow-hidden rounded-[26px] border border-line/90 bg-surface p-6 shadow-card outline-none transition-shadow focus-visible:ring-2 focus-visible:ring-accent/45 sm:p-9"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-24 size-[320px] rounded-full opacity-70"
          style={{
            background:
              "radial-gradient(circle, color-mix(in srgb, var(--accent) 22%, transparent), transparent 68%)",
          }}
        />
        <div className="relative flex flex-col gap-6">
          <div className="flex items-center justify-between gap-3">
            <span className="inline-flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted">
              <SlideIcon className="size-4 text-accent" />
              {isVi ? slideLabel.vi : slideLabel.en}
            </span>
            <span className="font-mono text-[12px] tabular-nums text-muted">
              {String(index + 1).padStart(2, "0")} / {String(slideCount).padStart(2, "0")}
            </span>
          </div>

          <div key={currentSlide} className="fg-replay-slide min-h-[300px] sm:min-h-[280px]">
            {slideBody}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line/80 pt-4">
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={isVi ? "Cảnh trước" : "Previous scene"}
                onClick={() => goTo(index - 1)}
              >
                <ChevronLeft className="size-4" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon"
                aria-label={isVi ? "Cảnh sau" : "Next scene"}
                onClick={() => goTo(index + 1)}
              >
                <ChevronRight className="size-4" />
              </Button>
              <span className="ml-1 hidden text-[11.5px] text-muted sm:inline">
                {isVi ? "← → để chuyển cảnh" : "← → to change scenes"}
              </span>
            </div>
            <div
              role="tablist"
              aria-label={isVi ? "Các cảnh trong thước phim" : "Replay scenes"}
              className="flex flex-wrap items-center gap-1.5"
            >
              {slides.map((slide, slideIndex) => {
                const meta = SLIDE_META[slide];
                const active = slideIndex === index;
                return (
                  <button
                    key={slide}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    tabIndex={active ? 0 : -1}
                    aria-label={isVi ? meta.vi : meta.en}
                    onClick={() => goTo(slideIndex)}
                    onKeyDown={handleTabListKeyDown}
                    className={cn(
                      "relative h-2.5 rounded-full transition-all after:absolute after:-inset-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent/50",
                      active ? "w-7 bg-accent" : "w-2.5 bg-line hover:bg-muted/60",
                    )}
                  />
                );
              })}
            </div>
          </div>
        </div>
      </div>

      <p className="sr-only" aria-live="polite">
        {isVi
          ? `Cảnh ${index + 1} trên ${slideCount}: ${slideLabel.vi}`
          : `Scene ${index + 1} of ${slideCount}: ${slideLabel.en}`}
      </p>

      <Card className="border-dashed shadow-none">
        <CardContent className="flex flex-wrap items-center justify-between gap-3 px-5 py-4 text-[12.5px] text-muted">
          <span>
            {isVi
              ? "Ảnh chia sẻ chỉ chứa số liệu tổng hợp đã xác minh: không tên nhiệm vụ, không email, không nội dung nhạy cảm."
              : "The share card only contains aggregate verified numbers: no task titles, no email, no sensitive content."}
          </span>
          <span className="font-mono text-[11px] uppercase tracking-[0.08em]">
            {summary.timezone}
          </span>
        </CardContent>
      </Card>
    </div>
  );
}
