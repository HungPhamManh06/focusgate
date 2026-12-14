"use client";

import { Check, SlidersHorizontal, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { setRankBossTargetAction } from "@/app/(app)/rank/actions";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const PRESETS_MINUTES = [300, 600, 900, 1200, 1800] as const;

export function RankBossTargetEditor({
  currentTarget,
  currentProgress,
  isVi,
}: {
  currentTarget: number;
  currentProgress: number;
  isVi: boolean;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [value, setValue] = useState(String(currentTarget));
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const minAllowed = Math.max(60, currentProgress + 1);
  const parsed = Number.parseInt(value.trim(), 10);
  const isValid = Number.isFinite(parsed) && parsed >= minAllowed && parsed <= 6000;
  const estSprints = isValid ? Math.max(1, Math.ceil((parsed - currentProgress) / 25)) : null;

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  function handleSave(nextTarget: number) {
    setError(null);
    startTransition(async () => {
      const res = await setRankBossTargetAction(nextTarget);
      if (!res.ok) {
        setError(
          res.error ??
            (isVi
              ? "Không thể cập nhật mục tiêu đánh Boss."
              : "Could not update Boss target."),
        );
        return;
      }
      setOpen(false);
      router.refresh();
    });
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => {
          setValue(String(currentTarget));
          setError(null);
          setOpen(true);
        }}
        className="inline-flex items-center gap-1 rounded-full border border-line bg-surface-2/75 px-2.5 py-0.5 text-[10.5px] font-medium text-ink-soft transition-colors hover:border-accent/45 hover:text-ink"
      >
        <SlidersHorizontal className="size-3" aria-hidden />
        {isVi ? "Đặt mục tiêu" : "Set goal"}
      </button>
    );
  }

  return (
    <div className="mt-3 rounded-xl border border-line bg-surface-2/75 p-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-[11px] font-semibold text-ink">
          {isVi ? "Tự đặt thời gian đánh Boss (phút)" : "Set Boss focus target (min)"}
          {estSprints ? (
            <span className="ml-1.5 font-mono text-[10px] font-medium tabular-nums text-accent">
              {isVi ? `≈ ${estSprints} phiên 25p` : `≈ ${estSprints} × 25m`}
            </span>
          ) : null}
        </p>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label={isVi ? "Đóng" : "Close"}
          className="rounded-md p-0.5 text-muted transition-colors hover:text-ink"
        >
          <X className="size-3.5" />
        </button>
      </div>

      <div className="mt-2 flex flex-wrap gap-1.5">
        {PRESETS_MINUTES.map((minutes) => {
          const disabled = minutes <= currentProgress || isPending;
          const active = parsed === minutes;
          return (
            <button
              key={minutes}
              type="button"
              disabled={disabled}
              onClick={() => {
                setValue(String(minutes));
                setError(null);
              }}
              className={cn(
                "rounded-full border px-2 py-0.5 text-[10.5px] font-medium tabular-nums transition-colors",
                active
                  ? "border-accent bg-accent/15 text-accent"
                  : "border-line bg-surface text-ink-soft hover:border-accent/40 hover:text-ink",
                disabled && "cursor-not-allowed opacity-40",
              )}
            >
              {minutes}p ({minutes / 60}h)
            </button>
          );
        })}
      </div>

      <form
        className="mt-2.5 flex items-center gap-2"
        onSubmit={(e) => {
          e.preventDefault();
          if (!isValid) {
            setError(
              isVi
                ? `Nhập từ ${minAllowed} đến 6000 phút (phải lớn hơn tiến độ hiện tại ${currentProgress} phút).`
                : `Enter between ${minAllowed} and 6000 min (must exceed current progress of ${currentProgress} min).`,
            );
            return;
          }
          handleSave(parsed);
        }}
      >
        <input
          type="number"
          inputMode="numeric"
          min={minAllowed}
          max={6000}
          step={15}
          value={value}
          onChange={(e) => {
            setValue(e.target.value);
            if (error) setError(null);
          }}
          disabled={isPending}
          aria-label={isVi ? "Số phút mục tiêu đánh Boss" : "Boss target minutes"}
          className="h-8 w-full min-w-0 rounded-lg border border-line bg-surface px-2.5 text-[12px] font-medium text-ink tabular-nums outline-none focus:border-accent"
        />
        <Button type="submit" size="sm" variant="primary" disabled={isPending || !isValid}>
          <Check className="size-3.5" aria-hidden />
          {isPending ? (isVi ? "Đang lưu…" : "Saving…") : isVi ? "Lưu" : "Save"}
        </Button>
      </form>

      {error ? (
        <p className="mt-1.5 text-[10.5px] text-danger">{error}</p>
      ) : (
        <p className="mt-1.5 text-[10px] text-muted">
          {isVi
            ? `Tối thiểu ${minAllowed.toLocaleString("vi-VN")} phút · tối đa 6.000 phút (100 giờ).`
            : `Min ${minAllowed.toLocaleString("en-US")} min · max 6,000 min (100h).`}
        </p>
      )}
    </div>
  );
}
