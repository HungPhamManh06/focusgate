"use client";

import type { RankEquippedFrame, RankTier } from "@focusgate/shared-contracts";
import { Camera, Check, Loader2, Sparkles, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { equipRankFrameAction } from "@/app/(app)/rank/actions";
import { updateUserAvatarAction } from "@/lib/actions/profile";
import { RANK_TIERS } from "@/lib/domain/rank-config";
import type { RankSeasonRecap } from "@/lib/data/rank-recap-local";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { AvatarWithRankFrame } from "./rank/avatar-with-rank-frame";
import { rankTierLabel } from "./rank/rank-labels";
import { rankTierVisual } from "./rank/rank-visuals";

async function compressImageToWebpDataUrl(file: File): Promise<string> {
  const bitmapUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode image"));
      el.src = bitmapUrl;
    });

    const targetSize = 160;
    const canvas = document.createElement("canvas");
    canvas.width = targetSize;
    canvas.height = targetSize;
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("Canvas unavailable");

    // Center-crop to a clean square
    const side = Math.min(img.naturalWidth, img.naturalHeight);
    const sx = Math.floor((img.naturalWidth - side) / 2);
    const sy = Math.floor((img.naturalHeight - side) / 2);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(img, sx, sy, side, side, 0, 0, targetSize, targetSize);

    let dataUrl = canvas.toDataURL("image/webp", 0.85);
    if (!dataUrl.startsWith("data:image/webp;base64,")) {
      dataUrl = canvas.toDataURL("image/jpeg", 0.86);
    }
    return dataUrl;
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

export function AvatarUploadCard({
  displayName,
  initialAvatarUrl,
  initialFrame,
  completedSeasons,
  isVi,
}: {
  displayName: string;
  initialAvatarUrl: string | null;
  initialFrame: RankEquippedFrame | null;
  completedSeasons: RankSeasonRecap[];
  isVi: boolean;
}) {
  const router = useRouter();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [avatarUrl, setAvatarUrl] = useState<string | null>(initialAvatarUrl);
  const [equippedFrame, setEquippedFrame] = useState<RankEquippedFrame | null>(initialFrame);
  const [previewTier, setPreviewTier] = useState<RankTier | null>(null);
  const [dragging, setDragging] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ tone: "ok" | "err"; text: string } | null>(
    null,
  );
  const [isPending, startTransition] = useTransition();

  const activeDisplayTier = previewTier ?? equippedFrame?.tier ?? null;
  const activeSeasonNum = previewTier ? 1 : equippedFrame?.seasonNumber ?? null;

  async function processAvatarFile(file: File) {
    if (!file.type.startsWith("image/")) {
      setStatusMessage({
        tone: "err",
        text: isVi ? "Vui lòng chọn tệp hình ảnh (PNG, JPG, WebP)." : "Please select an image file.",
      });
      return;
    }

    setStatusMessage(null);
    try {
      const compressed = await compressImageToWebpDataUrl(file);
      startTransition(async () => {
        const res = await updateUserAvatarAction(compressed);
        if (!res.ok) {
          setStatusMessage({
            tone: "err",
            text: res.error ?? (isVi ? "Không thể lưu ảnh đại diện." : "Could not save avatar."),
          });
          return;
        }
        setAvatarUrl(res.avatarUrl ?? compressed);
        setStatusMessage({
          tone: "ok",
          text: isVi ? "Đã cập nhật ảnh đại diện!" : "Avatar updated!",
        });
        router.refresh();
      });
    } catch {
      setStatusMessage({
        tone: "err",
        text: isVi ? "Không thể xử lý ảnh này. Hãy thử ảnh khác." : "Could not process this image.",
      });
    }
  }

  async function handleFileChange(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    await processAvatarFile(file);
  }

  function handleRemoveAvatar() {
    setStatusMessage(null);
    startTransition(async () => {
      const res = await updateUserAvatarAction(null);
      if (!res.ok) {
        setStatusMessage({
          tone: "err",
          text: res.error ?? (isVi ? "Không thể xoá ảnh đại diện." : "Could not remove avatar."),
        });
        return;
      }
      setAvatarUrl(null);
      setStatusMessage({
        tone: "ok",
        text: isVi ? "Đã quay lại ảnh chữ cái mặc định." : "Reset to default initials.",
      });
      router.refresh();
    });
  }

  function handleEquipFrame(seasonId: string | null) {
    setStatusMessage(null);
    setPreviewTier(null);
    startTransition(async () => {
      const res = await equipRankFrameAction(seasonId);
      if (!res.ok) {
        setStatusMessage({
          tone: "err",
          text: res.error ?? (isVi ? "Không thể đổi khung Rank." : "Could not update Rank frame."),
        });
        return;
      }
      const next = res.frame
        ? { tier: res.frame.tier as RankTier, seasonNumber: res.frame.seasonNumber }
        : null;
      setEquippedFrame(next);
      setStatusMessage({
        tone: "ok",
        text: next
          ? isVi
            ? `Đã trang bị khung ${rankTierLabel(next.tier, true)} (Mùa ${next.seasonNumber}).`
            : `Equipped ${rankTierLabel(next.tier, false)} frame (Season ${next.seasonNumber}).`
          : isVi
            ? "Đã gỡ khung Rank."
            : "Rank frame removed.",
      });
      router.refresh();
    });
  }

  return (
    <Card className="mb-5">
      <CardHeader>
        <div>
          <CardTitle className="flex items-center gap-2">
            <Camera className="size-4 text-accent" aria-hidden />
            {isVi ? "Ảnh đại diện & Khung Rank" : "Profile Avatar & Rank Frame"}
          </CardTitle>
          <p className="mt-1 text-[12px] text-muted">
            {isVi
              ? "Tải ảnh đại diện của bạn (tự động cắt vuông & nén nhẹ) và chọn khung Rank đã mở khoá từ các mùa trước."
              : "Upload your profile photo (auto center-cropped & compressed) and equip Rank frames unlocked from past seasons."}
          </p>
        </div>
      </CardHeader>
      <CardContent
        className={cn(
          "pt-4 transition-colors",
          dragging && "rounded-b-2xl bg-accent-soft/35 ring-2 ring-inset ring-dashed ring-accent/60",
        )}
        onDragOver={(e) => {
          e.preventDefault();
          if (!dragging) setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) void processAvatarFile(dropped);
        }}
      >
        <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
          <div className="flex items-center gap-4">
            <AvatarWithRankFrame
              displayName={displayName}
              avatarUrl={avatarUrl}
              frameTier={activeDisplayTier}
              seasonNumber={activeSeasonNum}
              size="lg"
              showSeasonTag={Boolean(activeDisplayTier)}
            />
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/png,image/jpeg,image/webp,image/gif"
                  onChange={handleFileChange}
                  className="hidden"
                />
                <Button
                  type="button"
                  size="sm"
                  variant="primary"
                  disabled={isPending}
                  onClick={() => fileInputRef.current?.click()}
                >
                  {isPending ? (
                    <Loader2 className="size-3.5 animate-spin" />
                  ) : (
                    <Camera className="size-3.5" />
                  )}
                  {isVi ? "Tải ảnh lên" : "Upload photo"}
                </Button>
                {avatarUrl ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={isPending}
                    onClick={handleRemoveAvatar}
                  >
                    <Trash2 className="size-3.5" />
                    {isVi ? "Xoá ảnh" : "Remove"}
                  </Button>
                ) : null}
              </div>
              <p className="text-[11px] text-muted">
                {isVi
                  ? "PNG, JPG hoặc WebP · hiển thị ngay ở góc trái Sidebar."
                  : "PNG, JPG or WebP · updates immediately in the Sidebar."}
              </p>
            </div>
          </div>
        </div>

        {/* Unlocked Season Rank Frames or 10-tier preview */}
        <div className="mt-5 border-t border-line/70 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-1.5 text-[12px] font-semibold text-ink">
              <Sparkles className="size-3.5 text-accent" aria-hidden />
              {completedSeasons.length > 0
                ? isVi
                  ? "Khung Rank đã mở khoá từ các mùa trước"
                  : "Unlocked Season Rank Frames"
                : isVi
                  ? "Xem trước 10 bậc Khung Rank (mở khoá khi kết thúc Mùa 1)"
                  : "Preview all 10 Rank Frames (unlocks when Season 1 ends)"}
            </p>
            {equippedFrame ? (
              <button
                type="button"
                disabled={isPending}
                onClick={() => handleEquipFrame(null)}
                className="text-[11px] font-medium text-muted hover:text-ink"
              >
                {isVi ? "Gỡ khung đang đeo" : "Unequip frame"}
              </button>
            ) : previewTier ? (
              <button
                type="button"
                onClick={() => setPreviewTier(null)}
                className="text-[11px] font-medium text-muted hover:text-ink"
              >
                {isVi ? "Tắt xem trước" : "Clear preview"}
              </button>
            ) : null}
          </div>

          {completedSeasons.length > 0 ? (
            <div className="mt-2.5 flex flex-wrap gap-2">
              {completedSeasons.map((season) => {
                const isEquipped =
                  equippedFrame?.tier === season.tier &&
                  equippedFrame?.seasonNumber === season.seasonNumber;
                return (
                  <button
                    key={season.seasonId}
                    type="button"
                    disabled={isPending}
                    onClick={() => handleEquipFrame(isEquipped ? null : season.seasonId)}
                    className={cn(
                      "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11.5px] font-medium transition-colors",
                      isEquipped
                        ? "border-accent bg-accent/15 text-accent"
                        : "border-line bg-surface-2/60 text-ink-soft hover:border-accent/45 hover:text-ink",
                    )}
                  >
                    {isEquipped ? <Check className="size-3" /> : null}
                    <span>
                      {isVi ? `Mùa ${season.seasonNumber}` : `S${season.seasonNumber}`} ·{" "}
                      {rankTierLabel(season.tier, isVi)}
                    </span>
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="mt-3 grid grid-cols-2 gap-2.5 sm:grid-cols-5">
              {RANK_TIERS.map((entry) => {
                const active = previewTier === entry.tier;
                const visual = rankTierVisual(entry.tier);
                return (
                  <button
                    key={entry.tier}
                    type="button"
                    onClick={() => setPreviewTier(active ? null : entry.tier)}
                    className={cn(
                      "flex flex-col items-center gap-2 rounded-2xl border px-2 py-3 transition-all",
                      active
                        ? cn(visual.border, visual.soft, "shadow-xs")
                        : "border-line/70 bg-surface-2/40 hover:border-accent/40 hover:bg-surface-2/75",
                    )}
                  >
                    <AvatarWithRankFrame
                      displayName={displayName}
                      avatarUrl={avatarUrl}
                      frameTier={entry.tier}
                      size="md"
                    />
                    <span
                      className={cn(
                        "text-[11px] font-medium",
                        active ? cn("font-semibold", visual.text) : "text-ink-soft",
                      )}
                    >
                      {rankTierLabel(entry.tier, isVi)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {statusMessage ? (
          <p
            className={cn(
              "mt-3 text-[11.5px] font-medium",
              statusMessage.tone === "ok" ? "text-success" : "text-danger",
            )}
          >
            {statusMessage.text}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
