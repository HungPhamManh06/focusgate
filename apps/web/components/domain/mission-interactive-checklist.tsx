"use client";

import { TaskPinButton, usePinnedTaskId } from "@/components/domain/task-priority";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Circle,
  Coins,
  Flame,
  Loader2,
  Plus,
  Timer,
  Zap,
} from "lucide-react";
import { useState, useTransition } from "react";
import { completePlanTaskAction } from "@/lib/actions/planner";
import { quickAddTodayTaskAction } from "@/lib/actions/v5";
import { formatMinutes } from "@/lib/data/format";
import type { PlanStatus, PlanTask } from "@/lib/data/types";
import { GateUnlockCelebration } from "@/components/domain/gate-unlock-celebration";
import { KindBadge } from "@/components/domain/labels";
import { useToast } from "@/components/ui/toast";
import {
  emitGameActionEvent,
  loadGameLoopState,
  recordGameAction,
  saveGameLoopState,
} from "@/lib/domain/game-loop-engine";
import { claimActivityCoinsOnServer } from "@/lib/domain/coin-wallet-client";
import {
  loadEveningClutchState,
  saveEveningClutchState,
} from "@/lib/domain/evening-clutch-engine";
import {
  playBossCritSfx,
  playBossDefeatSfx,
  playComboTickSfx,
  playGateUnlockSfx,
} from "@/lib/domain/gate-sfx";
import { cn } from "@/lib/utils";

export function MissionInteractiveChecklist({
  tasks,
  planStatus,
  estimatedReward,
  locale = "en",
}: {
  tasks: PlanTask[];
  planStatus: PlanStatus;
  estimatedReward: number;
  locale?: "en" | "vi";
}) {
  const isVi = locale === "vi";
  const [expanded, setExpanded] = useState(false);
  const [hideDone, setHideDone] = useState(false);
  const [celebrateUnlock, setCelebrateUnlock] = useState(false);
  const [lootBurst, setLootBurst] = useState<{
    coins: number;
    isCrit: boolean;
    comboLabel: string;
    comboCount: number;
  } | null>(null);
  const [busyTaskId, setBusyTaskId] = useState<string | null>(null);
  const [optimisticDone, setOptimisticDone] = useState<Record<string, boolean>>({});
  const [quickTitle, setQuickTitle] = useState("");
  const [pendingAdd, startAddTransition] = useTransition();
  const [, startCompleteTransition] = useTransition();
  const router = useRouter();
  const toast = useToast();

  // Sort unfinished tasks first so actionable items are always at the top
  const pinnedTaskId = usePinnedTaskId();
  const sortedTasks = [...tasks].sort((a, b) => {
    const aDone = Boolean(a.completedAt) || a.status === "completed" || optimisticDone[a.id];
    const bDone = Boolean(b.completedAt) || b.status === "completed" || optimisticDone[b.id];
    if (aDone !== bDone) return aDone ? 1 : -1;
    return Number(b.taskId === pinnedTaskId) - Number(a.taskId === pinnedTaskId);
  });

  const filteredTasks = hideDone
    ? sortedTasks.filter(
        (t) => !(Boolean(t.completedAt) || t.status === "completed" || optimisticDone[t.id]),
      )
    : sortedTasks;
  const visibleTasks = expanded ? filteredTasks : filteredTasks.slice(0, 5);
  const doneCount = tasks.filter(
    (t) => Boolean(t.completedAt) || t.status === "completed" || optimisticDone[t.id],
  ).length;
  const donePercent = tasks.length > 0 ? Math.round((doneCount / tasks.length) * 100) : 0;
  const canCompleteDirectly = planStatus === "active" || planStatus === "confirmed" || planStatus === "draft";

  const handleComplete = (task: PlanTask) => {
    if (!canCompleteDirectly || busyTaskId) return;
    const remainingBefore = tasks.filter(
      (t) => !(Boolean(t.completedAt) || t.status === "completed" || optimisticDone[t.id]),
    ).length;
    setBusyTaskId(task.id);
    setOptimisticDone((prev) => ({ ...prev, [task.id]: true }));
    startCompleteTransition(async () => {
      const todayKey = new Date().toISOString().slice(0, 10);
      const gameState = loadGameLoopState(todayKey);
      const clutch = loadEveningClutchState(todayKey);
      const rouletteMatched = clutch.rouletteTaskId === task.id && Boolean(clutch.rouletteBuff);
      const isMustDo = task.kind === "must_do";
      const baseCoins = isMustDo ? 18 : 12;
      const reward = recordGameAction(gameState, todayKey, baseCoins, Math.random(), {
        taskTitle: task.title,
        isMustDo,
        clutchBuff: clutch.clutchBuffActive,
        rouletteBonus: rouletteMatched ? clutch.rouletteBuff : null,
      });

      const uiMult = Math.min(
        3,
        Math.max(
          1,
          reward.combo.multiplier *
            (reward.isCrit ? 2 : 1) *
            (clutch.clutchBuffActive ? 1.5 : 1),
        ),
      );
      const uiBonus = rouletteMatched && clutch.rouletteBuff === "bonus_coins_40" ? 40 : 0;

      const res = await completePlanTaskAction(task.id, {
        multiplier: uiMult,
        bonus: uiBonus,
        dateIso: todayKey,
      });
      setBusyTaskId(null);
      if (res.error) {
        setOptimisticDone((prev) => ({ ...prev, [task.id]: false }));
        toast.push("error", res.error);
      } else {
        let finalCoins =
          typeof res.coinBalance === "number" ? res.coinBalance : reward.state.coins;
        let finalEarned =
          typeof res.coinsEarned === "number" && res.coinsEarned > 0
            ? res.coinsEarned
            : reward.coinsEarned;

        if (reward.bossDefeatedNow) {
          const bossRes = await claimActivityCoinsOnServer({
            reason: "boss_defeat",
            refId: todayKey,
            idempotencyKey: `boss-defeat:${todayKey}:${Math.floor(reward.state.bossesDefeated)}`,
            todayIso: todayKey,
          });
          if (bossRes && bossRes.coinsEarned > 0) {
            finalCoins = bossRes.balance;
            finalEarned += bossRes.coinsEarned;
          }
        }
        if (reward.flashBountyCompleted) {
          const bountyRes = await claimActivityCoinsOnServer({
            reason: "flash_bounty",
            refId: todayKey,
            idempotencyKey: `flash-bounty:${todayKey}`,
            todayIso: todayKey,
          });
          if (bountyRes && bountyRes.coinsEarned > 0) {
            finalCoins = bountyRes.balance;
            finalEarned += bountyRes.coinsEarned;
          }
        }

        saveGameLoopState({ ...reward.state, coins: finalCoins });
        if (rouletteMatched) {
          saveEveningClutchState({
            ...clutch,
            rouletteTaskId: null,
            rouletteTaskTitle: null,
            rouletteBuff: null,
          });
        }
        emitGameActionEvent({
          stat: reward.statKey,
          statDelta: reward.statDelta,
          taskTitle: task.title,
          coinsEarned: finalEarned,
          bossDamage: reward.bossDamage,
          isCrit: reward.isCrit,
          isUltimate: reward.isUltimate,
          bossDefeated: reward.bossDefeatedNow,
          droppedCrate: reward.droppedCrate,
          flashBountyCompleted: reward.flashBountyCompleted,
          atMs: Date.now(),
        });
        const clutchTag = clutch.clutchBuffActive
          ? isVi
            ? " · Nước Rút ×1.5"
            : " · Clutch ×1.5"
          : "";
        const rouletteTag = rouletteMatched ? " · Roulette!" : "";
        setLootBurst({
          coins: finalEarned,
          isCrit: reward.isCrit,
          comboLabel: `${isVi ? reward.combo.labelVi : reward.combo.labelEn} · +${reward.statDelta} ${reward.statKey.toUpperCase()} · Boss -${reward.bossDamage}HP${clutchTag}${rouletteTag}`,
          comboCount: reward.combo.count,
        });
        window.setTimeout(() => setLootBurst(null), 3200);

        const crateTag = reward.droppedCrate
          ? isVi
            ? " · Rơi Hòm Báu!"
            : " · Loot Crate Dropped!"
          : "";

        if (reward.bossDefeatedNow) {
          playBossDefeatSfx();
        } else if (isMustDo || reward.isCrit) {
          playBossCritSfx();
        } else {
          playComboTickSfx(reward.combo.count, reward.isCrit);
        }

        if (remainingBefore <= 1) {
          playGateUnlockSfx();
          setCelebrateUnlock(true);
          toast.push(
            "success",
            isVi
              ? `Xuất sắc! "${task.title}" (+${finalEarned} xu · +${reward.statDelta} ${reward.statKey.toUpperCase()}${clutchTag}${rouletteTag}${crateTag}) — Cổng ngày đã sẵn sàng.`
              : `Awesome! "${task.title}" (+${finalEarned} coins · +${reward.statDelta} ${reward.statKey.toUpperCase()}${clutchTag}${rouletteTag}${crateTag}) — today's gate is ready.`,
            {
              label: isVi ? "Nghỉ ngắn →" : "Chill break →",
              onClick: () => router.push("/relax"),
            },
          );
        } else {
          toast.push(
            "success",
            isVi
              ? `"${task.title}" +${finalEarned} xu · +${reward.statDelta} ${reward.statKey.toUpperCase()} · Boss -${reward.bossDamage}HP${reward.isCrit ? " · CRIT!" : ""}${clutchTag}${rouletteTag}${crateTag}`
              : `"${task.title}" +${finalEarned} coins · +${reward.statDelta} ${reward.statKey.toUpperCase()} · Boss -${reward.bossDamage}HP${reward.isCrit ? " · CRIT!" : ""}${clutchTag}${rouletteTag}${crateTag}`,
          );
        }
      }
    });
  };

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const title = quickTitle.trim();
    if (!title) return;
    startAddTransition(async () => {
      const res = await quickAddTodayTaskAction(title);
      if (res.error) toast.push("error", res.error);
      else {
        setQuickTitle("");
        toast.push("success", isVi ? `Đã thêm "${title}" vào hôm nay.` : `Added "${title}" to today.`);
      }
    });
  };

  return (
    <div>
      <GateUnlockCelebration
        visible={celebrateUnlock}
        onDone={() => setCelebrateUnlock(false)}
      />
      {lootBurst ? (
        <div
          role="status"
          aria-live="polite"
          className={cn(
            "fg-animate-in mb-2 flex items-center justify-between rounded-xl border px-3 py-1.5 text-[11.5px] font-semibold",
            lootBurst.isCrit
              ? "border-amber-400/60 bg-amber-500/15 text-amber-300"
              : "border-accent/40 bg-accent-soft/70 text-accent",
          )}
        >
          <span className="inline-flex items-center gap-1">
            {lootBurst.isCrit ? (
              <>
                <Zap className="size-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {isVi
                    ? `CHÍ MẠNG ×2! +${lootBurst.coins}`
                    : `CRITICAL ×2! +${lootBurst.coins}`}
                </span>
              </>
            ) : (
              <span>+{lootBurst.coins}</span>
            )}
            <Coins className="size-3.5 shrink-0" aria-hidden="true" />
          </span>
          <span className="inline-flex items-center gap-1">
            <Flame className="size-3.5 shrink-0" aria-hidden="true" />
            <span>
              Combo {lootBurst.comboCount} · {lootBurst.comboLabel}
            </span>
          </span>
        </div>
      ) : null}
      <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
        <div className="flex flex-wrap items-center gap-2">
          <span>
            {isVi ? "Nhiệm vụ đã cam kết (" : "Committed tasks ("}
            <strong className="text-ink">{doneCount}</strong> / {tasks.length}
            {tasks.length > 0 ? ` · ${donePercent}%` : ""}{" "}
            {isVi ? "xong)" : "done)"}
          </span>
          {doneCount > 0 && doneCount < tasks.length ? (
            <button
              type="button"
              onClick={() => setHideDone((v) => !v)}
              aria-pressed={hideDone}
              className={cn(
                "rounded-full border px-2 py-0.5 text-[11px] font-medium transition-colors",
                hideDone
                  ? "border-accent/40 bg-accent-soft text-accent"
                  : "border-line bg-surface-2/60 text-muted hover:text-ink",
              )}
            >
              {hideDone
                ? isVi
                  ? "Hiện tất cả"
                  : "Show all"
                : isVi
                  ? "Ẩn việc xong"
                  : "Hide done"}
            </button>
          ) : null}
        </div>
        <span className="tabular-nums">
          {isVi ? "Thưởng ước tính:" : "Est. reward:"} {formatMinutes(estimatedReward)}
        </span>
      </div>

      {tasks.length > 0 ? (
        <div
          aria-hidden="true"
          className="mb-2.5 h-1.5 w-full overflow-hidden rounded-full bg-line/70"
        >
          <div
            className={cn(
              "h-full rounded-full transition-[width,background-color] duration-500 ease-out",
              doneCount >= tasks.length
                ? "bg-success shadow-[0_0_10px_rgba(16,185,129,0.6)]"
                : "bg-accent",
            )}
            style={{ width: `${Math.round((doneCount / tasks.length) * 100)}%` }}
          />
        </div>
      ) : null}

      <ul className="divide-y divide-line rounded-xl border border-line bg-surface">
        {visibleTasks.map((task) => {
          const done =
            Boolean(task.completedAt) || task.status === "completed" || optimisticDone[task.id];
          const taskFocusLeft = Math.max(0, task.requiredFocusMinutes - task.focusDone);
          const needsFocusFirst = !done && taskFocusLeft > 0;
          const isBusy = busyTaskId === task.id;

          return (
            <li
              key={task.id}
              className="fg-task relative group flex items-center gap-1 px-2 py-2.5 sm:gap-2 sm:px-3.5 text-[13px] transition-colors hover:bg-surface-2/45"
            >
              {!done && task.focusDone > 0 && task.requiredFocusMinutes > 0 && <span aria-hidden="true" className="absolute bottom-0 h-0.5 bg-accent" style={{width:Math.min(100,100*task.focusDone/task.requiredFocusMinutes)+"%"}}/>}
              {done ? (
                <CheckCircle2 className="fg-animate-check size-4.5 shrink-0 text-success" strokeWidth={2.2} />
              ) : needsFocusFirst ? (
                <Link
                  href={`/focus?taskId=${task.taskId}`}
                  title={
                    isVi
                      ? `Cần ${formatMinutes(taskFocusLeft)} tập trung trước — bấm để vào Focus`
                      : `Needs ${formatMinutes(taskFocusLeft)} focus first — click to focus`
                  }
                  aria-label={
                    isVi
                      ? `Cần ${formatMinutes(taskFocusLeft)} tập trung trước — vào Focus`
                      : `Needs ${formatMinutes(taskFocusLeft)} focus first — open Focus`
                  }
                  className="flex size-5 shrink-0 items-center justify-center rounded-full border border-accent/40 text-accent transition-colors hover:bg-accent hover:text-accent-ink"
                >
                  <Timer className="size-3" aria-hidden="true" />
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={isBusy || !canCompleteDirectly}
                  onClick={() => handleComplete(task)}
                  title={isVi ? "Bấm để đánh dấu hoàn thành ngay" : "Click to mark complete"}
                  aria-label={
                    isVi
                      ? `Đánh dấu hoàn thành: ${task.title}`
                      : `Mark complete: ${task.title}`
                  }
                  className="flex size-5 shrink-0 items-center justify-center rounded-full text-muted/75 transition-all hover:scale-110 hover:text-success disabled:opacity-50"
                >
                  {isBusy ? (
                    <Loader2 className="size-4 animate-spin text-accent" aria-hidden="true" />
                  ) : (
                    <Circle className="size-4.5" strokeWidth={1.9} aria-hidden="true" />
                  )}
                </button>
              )}

              <div className="min-w-0 flex-1">
                {!done && !needsFocusFirst && canCompleteDirectly ? (
                  <button
                    type="button"
                    disabled={isBusy}
                    className="block w-full text-left font-medium text-ink [overflow-wrap:anywhere] hover:text-accent"
                    onClick={() => handleComplete(task)}
                    aria-label={isVi ? `Hoàn thành ${task.title}` : `Complete ${task.title}`}
                  >
                    {task.title}
                  </button>
                ) : (
                  <p className={cn("[overflow-wrap:anywhere]", done ? "text-muted line-through" : "font-medium text-ink")}>
                    {task.title}
                  </p>
                )}
                <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
                  <KindBadge kind={task.kind} locale={locale} />
                  {!done && task.status !== "cancelled" && (
                    <Link
                      href={`/focus?taskId=${task.taskId}`}
                      className="inline-flex min-h-8 items-center gap-1 text-xs font-medium text-accent tabular-nums hover:underline"
                    >
                      <Timer className="size-3 shrink-0" aria-hidden />
                      {taskFocusLeft > 0
                        ? isVi ? `Còn ${formatMinutes(taskFocusLeft)} tập trung` : `${formatMinutes(taskFocusLeft)} focus left`
                        : task.requiredFocusMinutes > 0
                          ? isVi ? "Đủ giờ tập trung" : "Focus met"
                          : isVi ? "Tập trung" : "Focus"}
                    </Link>
                  )}
                </div>
              </div>
              {!done && task.status !== "cancelled" && <TaskPinButton id={task.taskId} title={task.title} />}
            </li>
          );
        })}
      </ul>

      <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
        {filteredTasks.length > 5 ? (
          <button
            type="button"
            onClick={() => setExpanded((v) => !v)}
            className="inline-flex items-center gap-1 text-[11.5px] font-medium text-accent hover:underline"
          >
            {expanded ? (
              <>
                <ChevronUp className="size-3.5" />
                {isVi ? "Thu gọn danh sách" : "Show fewer tasks"}
              </>
            ) : (
              <>
                <ChevronDown className="size-3.5" />
                {isVi
                  ? `Xem thêm ${filteredTasks.length - 5} nhiệm vụ khác hôm nay`
                  : `Show ${filteredTasks.length - 5} more task${filteredTasks.length - 5 === 1 ? "" : "s"}`}
              </>
            )}
          </button>
        ) : (
          <span />
        )}

        {planStatus !== "completed" && (
          <form onSubmit={handleQuickAdd} className="flex flex-1 items-center gap-1.5 sm:max-w-[280px]">
            <input
              type="text"
              value={quickTitle}
              onChange={(e) => setQuickTitle(e.target.value)}
              disabled={pendingAdd}
              placeholder={isVi ? "+ Thêm việc nhanh hôm nay..." : "+ Quick-add task to today..."}
              className="h-8 flex-1 rounded-lg border border-line bg-surface px-2.5 text-[12px] text-ink placeholder:text-muted/70 focus:border-accent focus:outline-none"
            />
            <button
              type="submit"
              disabled={pendingAdd || !quickTitle.trim()}
              className="inline-flex h-8 items-center justify-center rounded-lg bg-accent px-2.5 text-[11.5px] font-semibold text-accent-ink transition-opacity hover:opacity-90 disabled:opacity-40"
              aria-label={isVi ? "Thêm việc nhanh hôm nay" : "Add quick task"}
            >
              {pendingAdd ? (
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Plus className="size-3.5" aria-hidden="true" />
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
