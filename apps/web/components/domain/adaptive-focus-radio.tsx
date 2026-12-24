"use client";

import { Radio, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import {
  clampStationSelection,
  formatRadioCountdown,
  getActiveLayerIndex,
  getRadioStation,
  getSecondsToNextLayer,
  getUnlockedStations,
  RADIO_LAYER_STAGES,
  type RadioStationId,
} from "@/lib/domain/focus-radio";
import { cn } from "@/lib/utils";

const STORAGE_KEY = "focusgate:focus-radio:station";

export function AdaptiveFocusRadio({
  elapsedSeconds,
  totalFocusMinutes = 0,
}: {
  elapsedSeconds: number;
  totalFocusMinutes?: number;
}) {
  const isVi = useLocale() === "vi";
  const [stationId, setStationId] = useState<RadioStationId>("rainy_hearth");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY) as RadioStationId | null;
      setStationId(clampStationSelection(saved, totalFocusMinutes));
    } catch {
      setStationId(clampStationSelection(null, totalFocusMinutes));
    }
  }, [totalFocusMinutes]);

  useEffect(() => {
    setStationId((prev) => clampStationSelection(prev, totalFocusMinutes));
  }, [totalFocusMinutes]);

  const station = getRadioStation(stationId) ?? getRadioStation("rainy_hearth")!;
  const activeIndex = getActiveLayerIndex(elapsedSeconds);
  const secondsToNext = getSecondsToNextLayer(elapsedSeconds);
  const unlocked = getUnlockedStations(totalFocusMinutes);

  function pickStation(id: RadioStationId) {
    const clamped = clampStationSelection(id, totalFocusMinutes);
    setStationId(clamped);
    try {
      window.localStorage.setItem(STORAGE_KEY, clamped);
    } catch {
      // ignore
    }
  }

  return (
    <div className="rounded-xl border border-line bg-surface-2/60 px-4 py-3">
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-[12px] font-medium text-ink">
          <Radio className="size-3.5 text-accent" />
          <span>{isVi ? "Radio tập trung" : "Focus Radio"}</span>
        </div>
        <span className="text-[11px] tabular-nums text-muted">
          {isVi ? `Lớp ${activeIndex + 1}/4` : `Layer ${activeIndex + 1}/4`}
        </span>
      </div>

      <p className="mt-1 text-[11px] text-muted">
        {isVi ? station.nameVi : station.name}
        {" · "}
        {isVi
          ? RADIO_LAYER_STAGES[activeIndex]?.labelVi
          : RADIO_LAYER_STAGES[activeIndex]?.label}
      </p>

      {secondsToNext > 0 ? (
        <p className="mt-1 text-[11px] text-muted">
          {isVi ? "Lớp tiếp theo sau " : "Next layer in "}
          <span className="font-semibold text-ink tabular-nums">
            {formatRadioCountdown(secondsToNext)}
          </span>
        </p>
      ) : (
        <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-success">
          <Sparkles className="size-3" />
          {isVi ? "Đã mở hết 4 lớp" : "All 4 layers active"}
        </p>
      )}

      <div className="mt-2 flex flex-wrap gap-1.5">
        {getUnlockedStations(0).map((s) => {
          const isUnlocked = unlocked.some((u) => u.id === s.id);
          const isActive = s.id === station.id;
          return (
            <button
              key={s.id}
              type="button"
              disabled={!isUnlocked}
              onClick={() => pickStation(s.id)}
              aria-pressed={isActive}
              className={cn(
                "rounded-lg border px-2.5 py-1 text-[11px] font-medium transition-colors",
                isActive
                  ? "border-accent bg-accent text-accent-ink"
                  : isUnlocked
                    ? "border-line bg-surface text-muted hover:text-ink"
                    : "cursor-not-allowed border-line bg-surface text-muted/50",
              )}
            >
              {isVi ? s.nameVi : s.name}
              {!isUnlocked ? (
                <span className="ml-1 text-[10px]">
                  ({s.unlockMinutes}m)
                </span>
              ) : null}
            </button>
          );
        })}
      </div>
    </div>
  );
}
