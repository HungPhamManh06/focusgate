"use client";

import Link from "next/link";
import { ArrowRight, Flame, Moon, Sun, Timer, Wind, Zap } from "lucide-react";
import { useEffect, useState } from "react";
import { useLocale } from "@/components/i18n/language-provider";
import { useToast } from "@/components/ui/toast";
import { applyAuthoritativeServerBalance, syncServerWalletToLocal } from "@/lib/domain/coin-wallet-client";
import { parseEnergyCheckinCoinResult } from "@/lib/domain/energy-checkin-response";
import { playTaskTickSfx } from "@/lib/domain/gate-sfx";
import { cn } from "@/lib/utils";
import { getTodayEnergyAction, setTodayEnergyAction, getEnergyHistoryAction } from "@/lib/actions/energy";

type EnergyLevel = "high" | "medium" | "low";

const HISTORY_KEY = "focusgate:energy-history";

export function EnergyCheckinPill() {
  const isVi = useLocale() === "vi";
  const toast = useToast();
  const now = new Date();
  const browserTodayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const [todayIso, setTodayIso] = useState(browserTodayIso);
  const todayKey = `focusgate:energy:${todayIso}`;
  const [energy, setEnergy] = useState<EnergyLevel | null>(null);
  const [history, setHistory] = useState<Array<{ date: string; score: number }>>([]);
  const [hasCheckedIn, setHasCheckedIn] = useState(false);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    // Server is authoritative for today's check-in and history.
    void getTodayEnergyAction().then((res) => {
      if (res.localDate) setTodayIso(res.localDate);
      if (res.energyLevel) {
        setEnergy(res.energyLevel);
        setHasCheckedIn(true);
        try {
          window.localStorage.setItem(`focusgate:energy:${res.localDate ?? todayIso}`, res.energyLevel);
        } catch {
          // ignore
        }
      } else {
        setEnergy(null);
        setHasCheckedIn(false);
      }
    });
    void getEnergyHistoryAction(7).then((res) => {
      if ("history" in res) {
        const mapped = res.history.map((h) => ({
          date: h.localDate,
          score: h.energyLevel === "high" ? 3 : h.energyLevel === "medium" ? 2 : 1,
        }));
        setHistory(mapped.slice(-7));
        try {
          window.localStorage.setItem(HISTORY_KEY, JSON.stringify(mapped.slice(-7)));
        } catch {
          // ignore
        }
      }
    });
  }, [todayKey]);

  async function pick(next: EnergyLevel) {
    if (pending) return;
    const isFirstCheckinToday = !hasCheckedIn && energy === null;
    setPending(true);
    // Optimistic UI.
    setEnergy(next);
    setHasCheckedIn(true);
    try {
      const res = await setTodayEnergyAction({ energyLevel: next });
      if (res.error) {
        // Roll back.
        setEnergy(energy);
        setHasCheckedIn(hasCheckedIn);
        toast.push("error", isVi ? "Không lưu được năng lượng. Thử lại." : "Could not save energy. Try again.");
        return;
      }
      const serverDate = res.localDate ?? todayIso;
      const score = next === "high" ? 3 : next === "medium" ? 2 : 1;
      setHistory((prev) => {
        const updated = [...prev.filter((p) => p.date !== serverDate), { date: serverDate, score }].slice(-7);
        try {
          window.localStorage.setItem(`focusgate:energy:${serverDate}`, next);
          window.localStorage.setItem(HISTORY_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });

      const coinResult = parseEnergyCheckinCoinResult(res);

      if (coinResult.shouldApplyAuthoritativeBalance && coinResult.balance !== null) {
        applyAuthoritativeServerBalance(serverDate, coinResult.balance);
      } else {
        void syncServerWalletToLocal(serverDate);
      }

      if (coinResult.rewardApplied) {
        playTaskTickSfx();
        if (coinResult.coinsEarned !== null) {
          toast.push(
            "success",
            isVi
              ? `Điểm danh năng lượng đầu ngày thành công! +${coinResult.coinsEarned} xu`
              : `Daily energy check-in complete! +${coinResult.coinsEarned} coins`,
          );
        } else {
          toast.push(
            "success",
            isVi ? "Điểm danh năng lượng đầu ngày thành công!" : "Daily energy check-in complete!",
          );
        }
      } else if (isFirstCheckinToday) {
        toast.push(
          "success",
          isVi ? "Đã lưu năng lượng hôm nay." : "Saved today's energy.",
        );
      }
    } finally {
      setPending(false);
    }
  }

  const tip =
    energy === "high"
      ? isVi
        ? "Gợi ý: Đánh thẳng phiên Deep Work 50p cho việc khó nhất."
        : "Tip: Tackle your hardest task with a 50m Deep Work block."
      : energy === "medium"
        ? isVi
          ? "Gợi ý: Nhịp Pomodoro 25p đều đặn sẽ giữ phong độ tốt nhất."
          : "Tip: Steady 25m Pomodoro blocks will keep you moving."
        : energy === "low"
          ? isVi
            ? "Gợi ý: Chia nhỏ thành Sprint 15p để dễ khởi động."
            : "Tip: Start small with a 15m Sprint to build momentum."
          : null;

  return (
    <div className="mt-3 flex flex-col gap-2 rounded-2xl border border-line bg-surface/85 px-4 py-2.5 text-[11.5px] backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-medium text-muted">
            {isVi ? "Năng lượng hôm nay:" : "Today's energy:"}
          </span>
          {(
            [
              { id: "high", icon: Flame, label: isVi ? "Cao" : "High" },
              { id: "medium", icon: Sun, label: isVi ? "Vừa" : "Steady" },
              { id: "low", icon: Moon, label: isVi ? "Thấp" : "Low" },
            ] as const
          ).map((opt) => {
            const Icon = opt.icon;
            const active = energy === opt.id;
            return (
              <button
                key={opt.id}
                type="button"
                aria-pressed={active}
                disabled={pending}
                onClick={() => void pick(opt.id)}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 font-medium transition-all active:scale-95",
                  active
                    ? "border-accent bg-accent-soft text-accent"
                    : "border-line bg-surface-2/60 text-muted hover:text-ink",
                )}
              >
                <Icon className="size-3" />
                {opt.label}
              </button>
            );
          })}
        </div>
        <div className="flex items-center gap-3">
          {history.length >= 2 ? (
            <div className="inline-flex items-center gap-1.5">
              <span className="text-[11px] font-medium text-muted tabular-nums">7d</span>
              <svg
                width="56"
                height="18"
                viewBox="0 0 56 18"
                aria-label={isVi ? "Xu hướng năng lượng 7 ngày" : "7-day energy trend"}
                className="shrink-0"
              >
                <polyline
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  points={history
                    .map((p, idx) => {
                      const x = history.length === 1 ? 28 : 4 + (idx / (history.length - 1)) * 48;
                      const y = 15 - ((p.score - 1) / 2) * 11;
                      return `${x.toFixed(1)},${y.toFixed(1)}`;
                    })
                    .join(" ")}
                />
              </svg>
            </div>
          ) : null}
          {tip ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Link
                href={
                  energy === "high"
                    ? "/focus?preset=50"
                    : energy === "medium"
                      ? "/focus?preset=25"
                      : "/focus?preset=15"
                }
                className="inline-flex items-center gap-1 rounded-full bg-accent px-2.5 py-0.5 text-[11px] font-semibold text-accent-ink transition-opacity hover:opacity-95"
              >
                {energy === "high" ? (
                  <>
                    <Zap className="size-3" aria-hidden="true" />
                    {isVi ? "Deep Work 50p" : "Deep Work 50m"}
                  </>
                ) : energy === "medium" ? (
                  <>
                    <Timer className="size-3" aria-hidden="true" />
                    {isVi ? "Pomodoro 25p" : "Pomodoro 25m"}
                  </>
                ) : isVi ? (
                  "Sprint 15p"
                ) : (
                  "15m Sprint"
                )}
                <ArrowRight className="size-3" aria-hidden="true" />
              </Link>
              {energy === "low" ? (
                <Link
                  href="/relax"
                  className="inline-flex items-center gap-1 rounded-full border border-accent/30 bg-accent-soft px-2.5 py-0.5 text-[11px] font-semibold text-accent transition-colors hover:bg-accent hover:text-accent-ink"
                >
                  <Wind className="size-3" />
                  {isVi ? "Xả hơi 5p" : "5m Chill"}
                </Link>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
      {tip ? (
        <p className="text-[11px] text-ink-soft">{tip}</p>
      ) : null}
    </div>
  );
}