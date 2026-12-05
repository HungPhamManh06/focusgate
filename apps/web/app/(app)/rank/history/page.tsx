import { AlertTriangle, ArrowLeft, ArrowRight, History } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { RankEventList } from "@/components/domain/rank/rank-activity-feed";
import { getRankXpHistory } from "@/lib/data/rank";
import { loadRankWithDiagnostics } from "@/lib/data/rank-diagnostics";
import { decodeRankHistoryCursor } from "@/lib/data/rank-local";
import { getV2Settings } from "@/lib/data/v2-settings";
import { getWorkspace } from "@/lib/data/workspace";
import { isSupabaseConfigured } from "@/lib/env";

export const dynamic = "force-dynamic";

/** Default page size; the data layer clamps anything above 50. */
const PAGE_SIZE = 20;

type HistorySearchParams = Promise<Record<string, string | string[] | undefined>>;

/**
 * Full XP history, newest first.
 *
 * Pagination is the data layer's keyset cursor (`(created_at DESC, id DESC)`),
 * never OFFSET: `?cursor=` is the opaque value the previous page returned. A
 * malformed cursor is reported explicitly — it is not silently replaced with
 * the first page, which would duplicate rows the reader already saw.
 */
export default async function RankHistoryPage({
  searchParams,
}: {
  searchParams: HistorySearchParams;
}) {
  const params = await searchParams;
  const rawCursor = params.cursor;
  const cursor = typeof rawCursor === "string" && rawCursor.length > 0 ? rawCursor : null;

  const backend = isSupabaseConfigured() ? "supabase" : "local";
  const {
    getV2Settings: settings,
    getWorkspace: workspace,
  } = await loadRankWithDiagnostics("/rank/history", backend, {
    getV2Settings: () => getV2Settings(),
    getWorkspace: () => getWorkspace(),
  });
  const isVi = settings.language === "vi";
  const timezone = workspace.profile.timezone ?? "UTC";

  let cursorError = false;
  if (cursor) {
    try {
      decodeRankHistoryCursor(cursor);
    } catch {
      cursorError = true;
    }
  }

  const header = (
    <PageHeader
      eyebrow={isVi ? "LIFE RANK" : "LIFE RANK"}
      title={isVi ? "Lịch sử XP." : "XP history."}
      description={
        isVi
          ? "Từng sự kiện XP đã được máy chủ ghi nhận, mới nhất trước. 20 sự kiện mỗi trang."
          : "Every XP event the server recorded, newest first. Twenty events per page."
      }
      actions={
        <Link href="/rank" className={buttonVariants({ variant: "ghost", size: "md" })}>
          <ArrowLeft className="size-4" />
          {isVi ? "Về Rank" : "Back to rank"}
        </Link>
      }
    />
  );

  if (cursorError) {
    return (
      <div className="mx-auto w-full max-w-[900px] px-5 py-8 sm:px-8 sm:py-10">
        {header}
        <Card className="mt-6">
          <CardContent className="flex flex-col items-start gap-3 p-6">
            <span className="flex size-10 items-center justify-center rounded-xl bg-danger-soft text-danger">
              <AlertTriangle className="size-5" strokeWidth={1.8} aria-hidden />
            </span>
            <h2 className="text-[15px] font-semibold">
              {isVi ? "Liên kết trang không hợp lệ" : "This page link is not valid"}
            </h2>
            <p className="max-w-md text-[12.5px] leading-relaxed text-muted">
              {isVi
                ? "Cursor phân trang bị hỏng hoặc đã bị cắt. Mở lại trang đầu để xem các sự kiện mới nhất."
                : "The pagination cursor is malformed or was truncated. Open the first page to see the newest events."}
            </p>
            <Link href="/rank/history" className={buttonVariants({ variant: "outline", size: "sm" })}>
              <History className="size-3.5" />
              {isVi ? "Về trang đầu" : "Go to the first page"}
            </Link>
          </CardContent>
        </Card>
      </div>
    );
  }

  const { getRankXpHistory: page } = await loadRankWithDiagnostics("/rank/history", backend, {
    getRankXpHistory: () => getRankXpHistory(PAGE_SIZE, cursor),
  });

  return (
    <div className="mx-auto w-full max-w-[900px] px-5 py-8 sm:px-8 sm:py-10">
      {header}

      <div className="mt-6">
        {page.events.length === 0 ? (
          <EmptyState
            icon={History}
            title={
              cursor
                ? isVi
                  ? "Không còn sự kiện cũ hơn"
                  : "No older events"
                : isVi
                  ? "Chưa có XP nào"
                  : "No XP yet"
            }
            description={
              cursor
                ? isVi
                  ? "Trang này không có sự kiện nào. Quay lại trang mới nhất để xem lịch sử gần đây."
                  : "This page has no events. Return to the newest page for recent history."
                : isVi
                  ? "Hoàn thành nhiệm vụ trong kế hoạch hoặc một phiên tập trung hợp lệ để nhận XP đầu tiên."
                  : "Complete a plan task or a verified focus session to earn your first XP."
            }
            action={
              <Link
                href={cursor ? "/rank/history" : "/tasks"}
                className={buttonVariants({ variant: "outline", size: "sm" })}
              >
                {cursor ? (
                  <>
                    <ArrowLeft className="size-3.5" />
                    {isVi ? "Trang mới nhất" : "Newest page"}
                  </>
                ) : (
                  isVi ? "Mở nhiệm vụ" : "Open tasks"
                )}
              </Link>
            }
            className="px-5 py-8"
          />
        ) : (
          <RankEventList events={page.events} isVi={isVi} timezone={timezone} />
        )}
      </div>

      <nav
        aria-label={isVi ? "Phân trang lịch sử XP" : "XP history pagination"}
        className="mt-5 flex flex-wrap items-center justify-between gap-2"
      >
        {cursor ? (
          <Link href="/rank/history" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <ArrowLeft className="size-3.5" />
            {isVi ? "Trang mới nhất" : "Newest page"}
          </Link>
        ) : (
          <span />
        )}
        {page.nextCursor ? (
          <Link
            href={`/rank/history?cursor=${encodeURIComponent(page.nextCursor)}`}
            className={buttonVariants({ variant: "outline", size: "sm" })}
          >
            {isVi ? "Sự kiện cũ hơn" : "Older events"}
            <ArrowRight className="size-3.5" />
          </Link>
        ) : (
          <span className="text-[11px] text-muted">
            {page.events.length > 0 ? (isVi ? "Đã hết lịch sử" : "End of history") : null}
          </span>
        )}
      </nav>
    </div>
  );
}
