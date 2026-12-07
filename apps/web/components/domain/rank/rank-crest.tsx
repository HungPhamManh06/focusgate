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
  iron: "/rank/iron.png",
  bronze: "/rank/bronze.png",
  silver: "/rank/silver.png",
  gold: "/rank/gold.png",
  platinum: "/rank/platinum.png",
  emerald: "/rank/emerald.png",
  diamond: "/rank/diamond.png",
  master: "/rank/master.png",
  grandmaster: "/rank/grandmaster.png",
  challenger: "/rank/challenger.png",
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
