"use client";

import { useEffect, useState } from "react";
import { Dices, Gift, Scissors, Shuffle, Timer, Wind, Zap } from "lucide-react";
import { MoodRecoveryModal } from "@/components/domain/mood-recovery-modal";
import type { MoodRecoveryManualTab } from "@/components/domain/random-restart-flow";
import { localDateKeyInTimezone } from "@/lib/domain/focus-tracking";
import { trackMoodRecoveryEvent } from "@/lib/domain/mood-recovery-analytics";
import type { FocusCandidate } from "@/lib/data/focus";
import { clearStudioLaunch, requestStudioLaunch } from "./studio-launch";
import styles from "./focus-ready-studio.module.css";

const tools = [
  ["micro", Timer, "Tập trung 1 phút", "1-minute focus"],
  ["momentum", Zap, "Tiếp đà 5 phút", "5-minute focus"],
  ["ignite", Wind, "Lấy lại nhịp", "60s reset"],
  ["roulette", Dices, "Bốc thăm việc", "Task roulette"],
  ["slicer", Scissors, "Chia nhỏ công việc", "Split a task"],
  ["reward", Gift, "Thưởng & phiên 10 phút", "Reward & 10 min"],
] as const;

export function StudioRecovery({ vi, candidates, taskId, timezone, prepare, paused, onReturn }: {
  vi: boolean;
  candidates: Pick<FocusCandidate, "id" | "title" | "status" | "inTodayPlan">[];
  taskId: string;
  timezone: string;
} & (
  | { paused: true; onReturn: () => void; prepare?: never }
  | { paused?: false; onReturn?: never; prepare: (task: string | null, minutes?: number) => void }
)) {
  const [tool, choose] = useState<MoodRecoveryManualTab | "momentum" | "restart" | null>(null);
  const tasks = candidates.flatMap(({ id, title, status, inTodayPlan }) =>
    status === "todo" || status === "in_progress" ? [{ id, title, status, inTodayPlan }] : []);
  useEffect(() => {
    trackMoodRecoveryEvent("mood_recovery_impression", { source: "focus_mode" });
  }, []);
  return (
    <div className={styles.recovery}>
      <div className={styles.restart}>
        <div>
          <strong>{vi ? "Thử thách ngẫu nhiên" : "Random Restart"}</strong>
          <p>{vi ? "Dành vài phút khởi động rồi quay lại việc đã chọn." : "Warm up for a few minutes, then return to your task."}</p>
        </div>
        <button type="button" aria-haspopup="dialog" onClick={() => choose("restart")}>
          <Shuffle size={17} />{vi ? "Chọn ngẫu nhiên" : "Shuffle"}
        </button>
      </div>
      <h3>{vi ? "Tự chọn công cụ" : "Pick a tool"}</h3>
      <div className={styles.tools}>
        {tools.filter(([id]) => !paused || id === "ignite" || (id === "slicer" && taskId)).map(([id, Icon, label, en]) => (
          <button key={id} type="button" aria-haspopup="dialog" onClick={() => choose(id)}>
            <Icon size={20} />{vi ? label : en}
          </button>
        ))}
      </div>
      {tool && <MoodRecoveryModal
        todayIso={localDateKeyInTimezone(timezone)}
        tasks={tasks}
        contextTaskId={taskId || null}
        source="focus_mode"
        autoSpin={tool === "restart"}
        studio={{ tool: tool === "momentum" ? "micro" : tool, initialMinutes: tool === "momentum" ? 5 : 1, paused, prepare: prepare ?? onReturn, onStarting: requestStudioLaunch, onFailure: clearStudioLaunch }}
        onClose={() => { choose(null); onReturn?.(); }}
      />}
    </div>
  );
}
