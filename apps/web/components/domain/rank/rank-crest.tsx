import type { RankTier } from "@focusgate/shared-contracts";
import Image from "next/image";
import { cn } from "@/lib/utils";

/**
 * Tier emblem artwork.
 *
 * The eight transparent PNGs in `apps/web/public/rank/` are the same files the
 * Android app ships under `res/drawable-nodpi/rank_*.png`, so one tier looks the
 * same everywhere. Tier names, colours and thresholds still come from
 * `rank-config.ts`; this file only maps a tier to its picture.
 */

const CREST_SRC: Record<RankTier, string> = {
  iron: "/rank/iron.png?v=2",
  bronze: "/rank/bronze.png?v=2",
  silver: "/rank/silver.png?v=2",
  gold: "/rank/gold.png?v=2",
  platinum: "/rank/platinum.png?v=2",
  emerald: "/rank/emerald.png?v=2",
  diamond: "/rank/diamond.png?v=2",
  master: "/rank/master.png?v=2",
  grandmaster: "/rank/grandmaster.png?v=2",
  challenger: "/rank/challenger.png?v=2",
};

export function RankCrest({
  tier,
  className,
}: {
  tier: RankTier;
  className?: string;
}) {
  return (
    <Image
      src={CREST_SRC[tier] ?? CREST_SRC.iron}
      alt=""
      fill
      sizes="(max-width: 640px) 96px, 128px"
      quality={100}
      unoptimized
      draggable={false}
      className={cn("object-contain select-none", className)}
    />
  );
}
