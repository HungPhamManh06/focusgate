import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/ui/page-header";
import { buttonVariants } from "@/components/ui/button";
import { DiscoverSyncPending } from "@/components/domain/discover/discover-sync-pending";
import { VictoryJarClient } from "@/components/domain/discover/victory-jar-client";
import { isDiscoverUnavailableError } from "@/lib/data/discover-errors";
import { listVictoryNotes } from "@/lib/data/victory-jar";
import { getV2Settings } from "@/lib/data/v2-settings";
import { getWorkspace } from "@/lib/data/workspace";
import type { VictoryNote } from "@/lib/domain/victory-jar";

export const dynamic = "force-dynamic";

export default async function DiscoverJarPage() {
  const [workspace, v2Settings] = await Promise.all([
    getWorkspace(),
    getV2Settings().catch(() => null),
  ]);
  const locale = v2Settings?.language ?? "en";
  const isVi = locale === "vi";
  const timezone = workspace.profile.timezone;

  let notes: VictoryNote[] = [];
  let unavailable = false;
  try {
    notes = await listVictoryNotes();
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
        eyebrow={isVi ? "KHÁM PHÁ · HŨ CHIẾN THẮNG" : "DISCOVER · VICTORY JAR"}
        title={isVi ? "Giữ lại những điều bạn đã làm được." : "Keep the wins you already earned."}
        description={
          isVi
            ? "Một chiếc hũ riêng tư cho những chiến thắng nhỏ. Thả ghi chú vào, ghim điều quan trọng và bốc ngẫu nhiên một lá khi cần nhắc mình đã đi được bao xa."
            : "A private jar for small wins. Drop notes in, pin the ones that matter, and draw one at random when you need a reminder of how far you have come."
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
            featureName={isVi ? "Hũ Chiến Thắng" : "Victory Jar"}
          />
        ) : (
          <VictoryJarClient initialNotes={notes} locale={locale} timezone={timezone} />
        )}
      </div>
    </div>
  );
}
