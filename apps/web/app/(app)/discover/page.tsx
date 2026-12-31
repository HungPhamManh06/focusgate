import Link from "next/link";
import {
  ArrowRight,
  Clapperboard,
  Compass,
  Lock,
  Mail,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { Card, CardContent } from "@/components/ui/card";
import { buttonVariants } from "@/components/ui/button";
import { isDiscoverUnavailableError } from "@/lib/data/discover-errors";
import { listTimeCapsules } from "@/lib/data/time-capsules";
import { listVictoryNotes } from "@/lib/data/victory-jar";
import { getV2Settings } from "@/lib/data/v2-settings";
import { cn } from "@/lib/utils";

export const dynamic = "force-dynamic";

type LoadState<T> =
  | { status: "ok"; data: T }
  | { status: "sync"; data: null }
  | { status: "error"; data: null };

async function safeLoad<T>(loader: () => Promise<T>): Promise<LoadState<T>> {
  try {
    return { status: "ok", data: await loader() };
  } catch (error) {
    if (isDiscoverUnavailableError(error)) return { status: "sync", data: null };
    return { status: "error", data: null };
  }
}

export default async function DiscoverPage() {
  const [v2Settings, capsulesState, notesState] = await Promise.all([
    getV2Settings().catch(() => null),
    safeLoad(() => listTimeCapsules()),
    safeLoad(() => listVictoryNotes()),
  ]);
  const locale = v2Settings?.language ?? "en";
  const isVi = locale === "vi";

  const readyLetters =
    capsulesState.status === "ok"
      ? capsulesState.data.filter((capsule) => capsule.state === "ready").length
      : 0;
  const sealedLetters =
    capsulesState.status === "ok"
      ? capsulesState.data.filter((capsule) => capsule.state === "sealed").length
      : 0;
  const openedLetters =
    capsulesState.status === "ok"
      ? capsulesState.data.filter((capsule) => capsule.state === "opened").length
      : 0;
  const noteCount = notesState.status === "ok" ? notesState.data.length : 0;
  const pinnedCount =
    notesState.status === "ok" ? notesState.data.filter((note) => note.isPinned).length : 0;

  const cards = [
    {
      key: "replay",
      href: "/discover/replay",
      icon: Clapperboard,
      tone: "accent" as const,
      tag: isVi ? "Không cần đồng bộ" : "Works now",
      title: isVi ? "Thước phim 7 ngày" : "7-Day Replay",
      titleEn: "7-Day Replay",
      description: isVi
        ? "Biến 7 hoặc 30 ngày đã qua thành một câu chuyện ngắn từ dữ liệu máy chủ đã xác minh — kèm ảnh PNG chỉ chứa số liệu tổng hợp."
        : "Turn the last 7 or 30 days into a short story built from server-verified data — with a PNG share card using aggregate numbers only.",
      meta:
        isVi
          ? "7 & 30 ngày · Ảnh PNG tổng hợp"
          : "7 & 30 days · Aggregate PNG card",
      primaryLabel: isVi ? "Xem thước phim" : "Watch your replay",
    },
    {
      key: "letters",
      href: "/discover/letters",
      icon: Mail,
      tone: "warning" as const,
      tag:
        capsulesState.status === "sync"
          ? isVi
            ? "Đang chờ đồng bộ"
            : "Waiting for sync"
          : isVi
            ? "Riêng tư"
            : "Private",
      title: isVi ? "Lá thư tương lai" : "Letters to the Future",
      description: isVi
        ? "Viết cho chính mình hôm nay và niêm phong đến một ngày trong tương lai hoặc một cột mốc phút tập trung hợp lệ."
        : "Write to your future self and seal it until a calendar date or a verified focus-minute milestone arrives.",
      meta:
        capsulesState.status === "ok"
          ? capsulesState.data.length === 0
            ? isVi
              ? "Chưa có lá thư nào"
              : "No letters yet"
            : isVi
              ? `${capsulesState.data.length} lá thư · ${readyLetters} sẵn sàng mở`
              : `${capsulesState.data.length} letters · ${readyLetters} ready to open`
          : capsulesState.status === "sync"
            ? isVi
              ? "Sẽ mở sau khi đồng bộ"
              : "Opens after sync"
            : isVi
              ? "Tạm thời chưa tải được"
              : "Temporarily unavailable",
      secondaryMeta:
        capsulesState.status === "ok" && capsulesState.data.length > 0
          ? isVi
            ? `${sealedLetters} đang niêm phong · ${openedLetters} đã mở`
            : `${sealedLetters} sealed · ${openedLetters} opened`
          : null,
      primaryLabel: isVi ? "Mở hộp thư" : "Open letters",
    },
    {
      key: "jar",
      href: "/discover/jar",
      icon: Sparkles,
      tone: "success" as const,
      tag:
        notesState.status === "sync"
          ? isVi
            ? "Đang chờ đồng bộ"
            : "Waiting for sync"
          : isVi
            ? "Riêng tư"
            : "Private",
      title: isVi ? "Hũ Chiến Thắng" : "Victory Jar",
      description: isVi
        ? "Thả những điều nhỏ bạn vừa làm được vào hũ, ghim điều quan trọng và bốc ngẫu nhiên một ghi chú khi cần tiếp thêm sức."
        : "Drop small wins into a private jar, pin the ones that matter, and draw a random note when you need a lift.",
      meta:
        notesState.status === "ok"
          ? noteCount === 0
            ? isVi
              ? "Hũ đang trống"
              : "Jar is empty"
            : isVi
              ? `${noteCount} ghi chú trong hũ`
              : `${noteCount} notes in the jar`
          : notesState.status === "sync"
            ? isVi
              ? "Sẽ mở sau khi đồng bộ"
              : "Opens after sync"
            : isVi
              ? "Tạm thời chưa tải được"
              : "Temporarily unavailable",
      secondaryMeta:
        notesState.status === "ok" && pinnedCount > 0
          ? isVi
            ? `${pinnedCount} đang ghim`
            : `${pinnedCount} pinned`
          : null,
      primaryLabel: isVi ? "Mở hũ" : "Open jar",
    },
  ];

  const syncWaiting = capsulesState.status === "sync" || notesState.status === "sync";

  return (
    <div className="mx-auto w-full max-w-[1180px] px-5 py-8 sm:px-8 sm:py-10">
      <PageHeader
        eyebrow={isVi ? "KHÁM PHÁ" : "DISCOVER"}
        title={isVi ? "Những cách nhìn lại không gây áp lực." : "Ways to look back without the pressure."}
        description={
          isVi
            ? "Ba công cụ nhỏ, riêng tư để nhìn lại dữ liệu thật, gửi lời nhắn cho tương lai và ghi lại những chiến thắng nhỏ. Không thêm xu, XP hay bảng xếp hạng."
            : "Three small, private ways to revisit verified data, send a note to your future self, and keep track of small wins. No extra coins, XP, or leaderboards."
        }
        actions={
          <Link href="/statistics" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            {isVi ? "Thống kê" : "Statistics"}
          </Link>
        }
      />

      <div className="mt-4 flex flex-wrap gap-3">
        <Link href="/discover/room" prefetch={false} className={buttonVariants({ variant: "accent", size: "md" })}>
          {isVi ? "Phòng GateBuddy 3D" : "GateBuddy 3D room"}
        </Link>
        <Link href="/discover/details" prefetch={false} className={buttonVariants({ variant: "outline", size: "md" })}>
          {isVi ? "Tiến độ và công cụ hôm nay" : "Today's progress and tools"}
        </Link>
      </div>

      {syncWaiting ? (
        <div className="mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-warning/30 bg-warning-soft/60 px-4 py-3 text-[12.5px] leading-relaxed text-ink-soft">
          <Lock className="size-4 shrink-0 text-warning" />
          <span>
            {isVi
              ? "Một phần cơ sở dữ liệu đang chờ đồng bộ. Thước phim vẫn dùng được ngay; thư và hũ sẽ tự sẵn sàng sau khi đồng bộ xong."
              : "Part of the database is waiting for sync. Replay works right away; letters and the jar will become available once sync finishes."}
          </span>
        </div>
      ) : null}

      <div className="mt-8 grid gap-5 lg:grid-cols-3">
        {cards.map((card) => {
          const Icon = card.icon;
          const toneClasses = {
            accent: "bg-accent-soft text-accent ring-accent/20",
            warning: "bg-warning-soft text-warning ring-warning/25",
            success: "bg-success-soft text-success ring-success/25",
          }[card.tone];

          return (
            <Card key={card.key} className="flex flex-col">
              <CardContent className="flex h-full flex-col gap-4">
                <div className="flex items-start justify-between gap-3">
                  <span
                    className={cn(
                      "flex size-11 items-center justify-center rounded-2xl ring-1",
                      toneClasses,
                    )}
                  >
                    <Icon className="size-5" strokeWidth={1.8} />
                  </span>
                  <span className="rounded-full border border-line bg-surface-2/70 px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.08em] text-muted">
                    {card.tag}
                  </span>
                </div>

                <div className="flex-1">
                  <h2 className="font-display text-[25px] leading-tight tracking-[-0.01em] text-ink">
                    {card.title}
                  </h2>
                  <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
                    {card.description}
                  </p>
                </div>

                <div className="space-y-1 border-t border-line/80 pt-4">
                  <p className="text-[12.5px] font-medium text-ink-soft">{card.meta}</p>
                  {card.secondaryMeta ? (
                    <p className="text-[11.5px] text-muted">{card.secondaryMeta}</p>
                  ) : null}
                </div>

                <Link
                  href={card.href}
                  className={cn(
                    buttonVariants({ variant: "outline", size: "md" }),
                    "w-full justify-between",
                  )}
                >
                  <span>{card.primaryLabel}</span>
                  <ArrowRight className="size-4" />
                </Link>
              </CardContent>
            </Card>
          );
        })}
      </div>

      <div className="mt-6 grid gap-3 sm:grid-cols-3">
        {[
          {
            icon: ShieldCheck,
            en: "Server-authoritative and private to your account.",
            vi: "Máy chủ quyết định tất cả và dữ liệu chỉ thuộc tài khoản của bạn.",
          },
          {
            icon: Compass,
            en: "No new rewards, no public profiles, no shared letters.",
            vi: "Không thêm phần thưởng, không hồ sơ công khai, không thư dùng chung.",
          },
          {
            icon: Sparkles,
            en: "Built for a pause — not another task to finish.",
            vi: "Để nhìn lại một chút — không phải thêm một việc phải hoàn thành.",
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <div
              key={item.en}
              className="flex items-start gap-3 rounded-2xl border border-line/70 bg-surface/60 px-4 py-3"
            >
              <Icon className="mt-0.5 size-4 shrink-0 text-accent" />
              <p className="text-[12px] leading-relaxed text-muted">
                {isVi ? item.vi : item.en}
              </p>
            </div>
          );
        })}
      </div>
    </div>
  );
}
