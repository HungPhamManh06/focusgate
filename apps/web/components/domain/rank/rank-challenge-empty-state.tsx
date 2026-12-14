import { ArrowRight, Target } from "lucide-react";
import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";

/**
 * Shown when the server returned no challenges for a section. This is a genuine
 * empty state, not a failure state: a failed read throws to the route boundary
 * instead of rendering this.
 */
export function RankChallengeEmptyState({
  period,
  isVi,
}: {
  period: "daily" | "weekly";
  isVi: boolean;
}) {
  const messages =
    period === "daily"
      ? {
          title: isVi ? "Chưa có nhiệm vụ hôm nay" : "No quests today",
          descriptionVi:
            "Nhiệm vụ được máy chủ giao theo ngày lịch địa phương. Tải lại trang là an toàn — không tạo thêm nhiệm vụ.",
          descriptionEn:
            "Quests are assigned by the server on your local calendar day. Reloading is safe — it never creates extra quests.",
        }
      : {
          title: isVi ? "Chưa có thử thách tuần" : "No weekly challenge",
          descriptionVi:
            "Thử thách tuần bắt đầu từ thứ Hai theo múi giờ của bạn.",
          descriptionEn: "Weekly challenges start on Monday in your timezone.",
        };

  return (
    <div className="flex flex-col items-center gap-3">
      <EmptyState
        icon={Target}
        title={messages.title}
        description={isVi ? messages.descriptionVi : messages.descriptionEn}
        className="px-5 py-7"
      />
      <Link href="/tasks" className={buttonVariants({ variant: "outline", size: "sm" })}>
        {isVi ? "Mở nhiệm vụ" : "Open tasks"} <ArrowRight className="size-3.5" />
      </Link>
    </div>
  );
}
