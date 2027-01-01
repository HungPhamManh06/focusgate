"use client";
import { useState, type ReactNode } from "react";
import { AiRobotAvatar } from "@/components/ui/ai-robot-avatar";
import { breakIdea } from "@/lib/domain/gatebot-break";

export function GateBotBreak({
  vi,
  left,
  round = 0,
  ended = false,
  children,
}: {
  vi: boolean;
  left: number;
  round?: number;
  ended?: boolean;
  children?: ReactNode;
}) {
  const [sitting, sit] = useState(false);
  const [index, change] = useState(round);
  const [state, set] = useState<"ready" | "done" | "skip">("ready");
  const [budget, limit] = useState(left);
  const idea = breakIdea(budget, index, sitting, vi);
  const t = (a: string, b: string) => (vi ? a : b);
  const ready = state === "ready" && idea && left > 0;
  const next = breakIdea(left, index, sitting, vi);
  function choose(seat: boolean) {
    limit(left);
    sit(seat);
    change((n) => (seat === sitting ? n + 1 : n));
  }
  return (
    <div className="gb-break">
      <div className="gb-message" role="status" aria-atomic="true">
        <AiRobotAvatar size={64} mood={state === "done" ? "success" : "idle"} />
        <div>
          <strong>
            GateBot ·{" "}
            {ended
              ? t("Hết giờ tập trung", "Focus complete")
              : t("Giờ nghỉ", "Break time")}
          </strong>
          <div>
            {state === "done"
              ? t(
                  "Tốt lắm! Cứ nghỉ ngơi đến khi chuông reo nhé.",
                  "Nice work! Enjoy the rest of your break.",
                )
              : state === "skip" || !ready
                ? t(
                    "Bạn cứ nghỉ ngơi, không cần làm thêm gì cả.",
                    "Take the rest of the break for yourself.",
                  )
                : idea.text +
                  (left >= idea.seconds
                    ? " · " + idea.seconds + t(" giây", " sec")
                    : t(
                        " Dừng khi hết giờ nghỉ nhé.",
                        " Stop when the break ends.",
                      ))}
          </div>
        </div>
      </div>
      <div className="gb-actions">
        {children}
        {ready && (
          <>
            {!children && (
              <button type="button" onClick={() => set("done")}>
                {t("Đã làm", "Done")}
              </button>
            )}
            <button
              type="button"
              aria-pressed={sitting}
              disabled={!breakIdea(left, index, !sitting, vi)}
              onClick={() => choose(!sitting)}
            >
              {sitting
                ? t("Đứng dậy", "Standing")
                : t("Ngồi tại chỗ", "Seated")}
            </button>
            {next && next.count > 1 && (
              <button type="button" onClick={() => choose(sitting)}>
                {t("Đổi gợi ý", "Another idea")}
              </button>
            )}
            <button type="button" onClick={() => set("skip")}>
              {t("Bỏ qua", "Skip")}
            </button>
          </>
        )}
      </div>
    </div>
  );
}
