"use client";
import { useState, type ReactNode } from "react";
import { AiRobotAvatar } from "@/components/ui/ai-robot-avatar";
import {
  Armchair,
  Eye,
  GlassWater,
  Moon,
  Package,
  PersonStanding,
} from "lucide-react";
import { anotherIdea, breakIdea } from "@/lib/domain/gatebot-break";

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
  const [sitting, sit] = useState(() => left < 30);
  const [index, change] = useState(round);
  const [state, set] = useState<"ready" | "done" | "skip">("ready");
  const [budget, limit] = useState(left);
  const idea = breakIdea(budget, index, sitting, vi);
  const t = (a: string, b: string) => (vi ? a : b);
  const ready = state === "ready" && idea && left >= 20;
  const Icon =
    idea &&
    {
      water: GlassWater,
      view: Eye,
      desk: Package,
      rest: Moon,
      stretch: sitting ? Armchair : PersonStanding,
    }[idea.icon];
  const next = anotherIdea(left, sitting, idea, vi);
  function choose(seat: boolean) {
    limit(left);
    sit(seat);
    change(seat === sitting ? (next ?? 0) : 0);
  }
  return (
    <div className="gb-break">
      <div className="gb-message" role="status" aria-atomic="true">
        <span className="relative inline-flex shrink-0">
          <AiRobotAvatar
            size={60}
            mood={state === "done" || left <= 0 ? "success" : "sleepy"}
          />
          {ready && Icon && (
            <Icon
              aria-hidden="true"
              className="absolute bottom-0 right-0 size-6 rounded-full bg-sky-100 p-1 text-sky-950"
            />
          )}
        </span>
        <div>
          <strong>
            GateBot ·{" "}
            {ended
              ? t("Hết giờ tập trung", "Focus complete")
              : t("Giờ nghỉ", "Break time")}
          </strong>
          <div>
            {left <= 0
              ? t(
                  "Hết giờ nghỉ. Chọn việc tiếp theo nhé!",
                  "Break over. Pick your next task!",
                )
              : state === "done"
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
            {next !== null && (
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
