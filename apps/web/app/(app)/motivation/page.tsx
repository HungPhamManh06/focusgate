import { MotivationLibraryClient } from "@/components/domain/motivation-station/motivation-library-client";
import { PageHeader } from "@/components/ui/page-header";
import { getMotivationStation } from "@/lib/data/motivation";
import { getV2Settings } from "@/lib/data/v2-settings";

export const dynamic = "force-dynamic";

export default async function MotivationPage() {
  const [settings, snapshot] = await Promise.all([
    getV2Settings().catch(() => null),
    getMotivationStation().catch(() => null),
  ]);
  const isVi = (settings?.language ?? "vi") === "vi";

  return (
    <div className="mx-auto w-full max-w-[1180px] px-5 py-8 sm:px-8 sm:py-10">
      <PageHeader
        eyebrow={isVi ? "TRẠM ĐỘNG LỰC" : "MOTIVATION STATION"}
        title={isVi ? "Vì sao bạn bắt đầu." : "Why you started."}
        description={
          isVi
            ? "Một chỗ để giữ những video, ảnh và lời nhắc khiến bạn muốn cố thêm: dán link là xong, mở lại trong 30 giây, không trôi theo thuật toán."
            : "One place for the videos, images and notes that make you want to keep going: paste a link, reopen it in 30 seconds, never lost to the algorithm."
        }
      />

      <div className="mt-6">
        <MotivationLibraryClient isVi={isVi} initial={snapshot} />
      </div>
    </div>
  );
}
