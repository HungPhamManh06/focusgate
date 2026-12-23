import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { buttonVariants } from "@/components/ui/button";
import { DiscoverSyncPending } from "@/components/domain/discover/discover-sync-pending";
import { TimeCapsulesClient } from "@/components/domain/discover/time-capsules-client";
import { isDiscoverUnavailableError } from "@/lib/data/discover-errors";
import { listTimeCapsules } from "@/lib/data/time-capsules";
import { getV2Settings } from "@/lib/data/v2-settings";
import { getWorkspace } from "@/lib/data/workspace";
import { localDateInTimezone } from "@/lib/supabase/data-client";
import type { TimeCapsuleSummary } from "@/lib/domain/time-capsule";

export const dynamic = "force-dynamic";

export default async function DiscoverLettersPage() {
  const [workspace, v2Settings] = await Promise.all([
    getWorkspace(),
    getV2Settings().catch(() => null),
  ]);
  const locale = v2Settings?.language ?? "en";
  const isVi = locale === "vi";
  const timezone = workspace.profile.timezone;
  const todayIso = localDateInTimezone(timezone);

  let capsules: TimeCapsuleSummary[] = [];
  let unavailable = false;
  try {
    capsules = await listTimeCapsules();
  } catch (error) {
    if (isDiscoverUnavailableError(error)) {
      unavailable = true;
    } else {
      throw error;
    }
  }

  return (
    <div className="mx-auto w-full max-w-[1120px] px-5 py-8 sm:px-8 sm:py-10">
      <PageHeader
        eyebrow={isVi ? "KHÁM PHÁ · LÁ THƯ TƯƠNG LAI" : "DISCOVER · LETTERS TO THE FUTURE"}
        title={isVi ? "Viết hôm nay. Mở khi đã sẵn sàng." : "Write today. Open when the time is right."}
        description={
          isVi
            ? "Một lá thư riêng tư gửi bản thân tương lai, niêm phong đến một ngày theo lịch hoặc một cột mốc phút tập trung đã được xác minh. Nội dung chỉ hiện sau khi máy chủ kiểm tra điều kiện mở."
            : "A private letter to your future self, sealed until a calendar date or a verified focus-minute milestone. The body appears only after the server re-checks the unlock condition."
        }
        actions={
          <Link href="/discover" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <ArrowLeft className="size-3.5" />
            {isVi ? "Khám phá" : "Discover"}
          </Link>
        }
      />

      <div className="mt-6">
        {unavailable ? (
          <DiscoverSyncPending
            locale={locale}
            featureName={isVi ? "Lá thư tương lai" : "Letters to the Future"}
          />
        ) : (
          <TimeCapsulesClient
            initialCapsules={capsules}
            todayIso={todayIso}
            timezone={timezone}
            locale={locale}
          />
        )}
      </div>
    </div>
  );
}
