import Link from "next/link";
import { ArrowLeft, CloudOff, RefreshCw } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export function DiscoverSyncPending({
  locale,
  featureName,
}: {
  locale: "en" | "vi";
  featureName?: string;
}) {
  const isVi = locale === "vi";
  return (
    <Card className="overflow-hidden">
      <CardContent className="relative flex flex-col items-start gap-4 py-10 sm:items-center sm:text-center">
        <span className="flex size-12 items-center justify-center rounded-2xl bg-accent-soft text-accent ring-1 ring-accent/20">
          <CloudOff className="size-5" strokeWidth={1.8} />
        </span>
        <div className="max-w-lg">
          <h2 className="font-display text-[24px] leading-tight text-ink">
            {isVi ? "Đang chờ đồng bộ cơ sở dữ liệu" : "Waiting for database sync"}
          </h2>
          <p className="mt-2 text-[13.5px] leading-relaxed text-muted">
            {isVi
              ? `${featureName ? `${featureName} ` : "Tính năng này "}sẽ sẵn sàng ngay khi cơ sở dữ liệu được cập nhật. Không có dữ liệu nào bị mất và bạn không cần làm gì thêm.`
              : `${featureName ? `${featureName} ` : "This feature "}will be ready as soon as the database update is applied. Nothing is lost and there is nothing you need to do.`}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/discover" className={buttonVariants({ variant: "primary", size: "sm" })}>
            <ArrowLeft className="size-3.5" />
            {isVi ? "Về Khám phá" : "Back to Discover"}
          </Link>
          <Link href="/discover" className={buttonVariants({ variant: "outline", size: "sm" })}>
            <RefreshCw className="size-3.5" />
            {isVi ? "Thử tải lại" : "Reload"}
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}
