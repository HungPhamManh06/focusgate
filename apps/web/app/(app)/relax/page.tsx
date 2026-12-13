import { PageHeader } from "@/components/ui/page-header";
import { ChillLoungeClient } from "@/components/domain/relax/chill-lounge-client";
import { getV2Settings } from "@/lib/data/v2-settings";

export const dynamic = "force-dynamic";

export default async function RelaxPage() {
  const settings = await getV2Settings().catch(() => null);
  const isVi = (settings?.language ?? "vi") === "vi";

  return (
    <div className="mx-auto w-full max-w-[1180px] px-5 py-8 sm:px-8 sm:py-10">
      <PageHeader
        eyebrow={isVi ? "TRẠM XẢ HƠI" : "CHILL LOUNGE"}
        title={isVi ? "Nghỉ nhẹ. Tái tạo năng lượng." : "Pause lightly. Recharge."}
        description={
          isVi
            ? "Góc giải trí lành mạnh trong 3–5 phút nghỉ ngắn: vẽ cát Zen, bóp bóng, hít thở 4-7-8, mini-game nhẹ, đàn Kalimba, đốt nỗi lo và chơi cùng GateBuddy."
            : "Healthy 3–5 minute mental resets: Zen sand, bubble wrap, 4-7-8 breathing, calm mini-games, pentatonic Kalimba, worry dissolver, and GateBuddy."
        }
      />

      <div className="mt-6">
        <ChillLoungeClient isVi={isVi} />
      </div>
    </div>
  );
}
