"use client";

import { Coins, Dices, History } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { saveGameLoopState, type GameLoopState } from "@/lib/domain/game-loop-engine";
import { playGateLockSfx, playGateUnlockSfx, playTabSwitchSfx } from "@/lib/domain/gate-sfx";
import {
  appendTaiXiuHistory,
  loadTaiXiuHistory,
  rollTaiXiuDice,
  settleTaiXiuBet,
  TAI_XIU_MIN_BET,
  type DieValue,
  type TaiXiuDice,
  type TaiXiuHistoryEntry,
  type TaiXiuResolved,
  type TaiXiuSide,
} from "@/lib/domain/tai-xiu-engine";
import { cn } from "@/lib/utils";

const DROP_MS = 1400;
const COVER_MS = 430;
const SUSPENSE_SECONDS = 15;
const REVEAL_MS = 750;

type Phase = "idle" | "dropping" | "covering" | "suspense" | "betting" | "revealing" | "result";

const PIP_LAYOUT: Record<DieValue, readonly number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const BET_PRESETS = [5, 10, 25, 50] as const;
const DIE_TILT = [-7, 4, -3] as const;

// Cube faces: opposite faces always add up to 7.
const DIE_FACES: ReadonlyArray<{ value: DieValue; transform: string }> = [
  { value: 1, transform: "translateZ(28px)" },
  { value: 6, transform: "rotateY(180deg) translateZ(28px)" },
  { value: 3, transform: "rotateY(90deg) translateZ(28px)" },
  { value: 4, transform: "rotateY(-90deg) translateZ(28px)" },
  { value: 5, transform: "rotateX(90deg) translateZ(28px)" },
  { value: 2, transform: "rotateX(-90deg) translateZ(28px)" },
];

// Rotation that brings each face towards the viewer.
const FACE_TO_CUBE: Record<DieValue, string> = {
  1: "rotateX(0deg) rotateY(0deg)",
  6: "rotateY(180deg)",
  3: "rotateY(-90deg)",
  4: "rotateY(90deg)",
  5: "rotateX(-90deg)",
  2: "rotateX(90deg)",
};

function Die3D({
  value,
  index,
  dropping,
}: {
  value: DieValue;
  index: number;
  dropping: boolean;
}) {
  const delay = `${index * 90}ms`;
  return (
    <span className="fg-die-scene">
      <span className="fg-die-fall" style={{ animationDelay: delay }}>
        <span
          className={cn("fg-die-tumble", dropping && "fg-die-tumble-active")}
          style={{ animationDelay: delay }}
        >
          <span
            className="fg-die-cube"
            style={{
              transform: `${FACE_TO_CUBE[value]} rotateZ(${DIE_TILT[index] ?? 0}deg)`,
            }}
          >
            {DIE_FACES.map((face) => {
              const facePips = PIP_LAYOUT[face.value];
              return (
                <span
                  key={face.value}
                  className="fg-die-face"
                  style={{ transform: face.transform }}
                >
                  {Array.from({ length: 9 }, (_, cell) => (
                    <span key={cell} className="flex items-center justify-center">
                      {facePips.includes(cell) ? <span className="fg-die-pip" /> : null}
                    </span>
                  ))}
                </span>
              );
            })}
          </span>
        </span>
      </span>
    </span>
  );
}

export function GateBuddyDiceGame({
  state,
  isVi,
  onStateChange,
}: {
  state: GameLoopState;
  isVi: boolean;
  onStateChange: (next: GameLoopState) => void;
}) {
  const [phase, setPhase] = useState<Phase>("idle");
  const [roundDice, setRoundDice] = useState<TaiXiuDice>([1, 1, 1]);
  const [roundKey, setRoundKey] = useState(0);
  const [countdown, setCountdown] = useState(SUSPENSE_SECONDS);
  const [result, setResult] = useState<TaiXiuResolved | null>(null);
  const [betText, setBetText] = useState("10");
  const [session, setSession] = useState({ rounds: 0, wins: 0, net: 0 });
  const [history, setHistory] = useState<TaiXiuHistoryEntry[]>([]);

  const dropTimerRef = useRef<number | null>(null);
  const coverTimerRef = useRef<number | null>(null);
  const revealTimerRef = useRef<number | null>(null);

  useEffect(() => {
    setHistory(loadTaiXiuHistory());
  }, []);

  const clearTimers = useCallback(() => {
    if (dropTimerRef.current !== null) window.clearTimeout(dropTimerRef.current);
    if (coverTimerRef.current !== null) window.clearTimeout(coverTimerRef.current);
    if (revealTimerRef.current !== null) window.clearTimeout(revealTimerRef.current);
    dropTimerRef.current = null;
    coverTimerRef.current = null;
    revealTimerRef.current = null;
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  // 15-second suspense window between "bowl down" and "you may guess".
  useEffect(() => {
    if (phase !== "suspense") return;
    if (countdown <= 0) {
      setPhase("betting");
      return;
    }
    const id = window.setTimeout(() => setCountdown((sec) => sec - 1), 1000);
    return () => window.clearTimeout(id);
  }, [phase, countdown]);

  const coins = state.coins;
  const parsedBet = betText.trim() === "" ? Number.NaN : Math.floor(Number(betText));
  const betTooLow = !Number.isFinite(parsedBet) || parsedBet < TAI_XIU_MIN_BET;
  const betTooHigh = Number.isFinite(parsedBet) && parsedBet > coins;
  const canStart =
    coins >= TAI_XIU_MIN_BET && (phase === "idle" || phase === "result");
  const canBet =
    phase === "betting" && coins >= TAI_XIU_MIN_BET && !betTooLow && !betTooHigh;
  const controlsLocked = phase !== "betting" || coins < TAI_XIU_MIN_BET;

  function startRound() {
    if (!canStart) return;
    clearTimers();
    setRoundDice(rollTaiXiuDice());
    setResult(null);
    setRoundKey((key) => key + 1);
    setPhase("dropping");
    playTabSwitchSfx();

    dropTimerRef.current = window.setTimeout(() => {
      dropTimerRef.current = null;
      setPhase("covering");
    }, DROP_MS);
    coverTimerRef.current = window.setTimeout(() => {
      coverTimerRef.current = null;
      setCountdown(SUSPENSE_SECONDS);
      setPhase("suspense");
    }, DROP_MS + COVER_MS);
  }

  function handleGuess(side: TaiXiuSide) {
    if (!canBet) return;
    const outcome = settleTaiXiuBet(state, side, parsedBet, roundDice);
    if (!outcome.ok) return;

    setResult(outcome.round);
    setPhase("revealing");

    revealTimerRef.current = window.setTimeout(() => {
      revealTimerRef.current = null;
      setPhase("result");
      saveGameLoopState(outcome.state);
      onStateChange(outcome.state);
      if (outcome.round.won) playGateUnlockSfx();
      else playGateLockSfx();

      setSession((prev) => ({
        rounds: prev.rounds + 1,
        wins: prev.wins + (outcome.round.won ? 1 : 0),
        net: prev.net + outcome.round.net,
      }));

      const nowMs = Date.now();
      const nextHistory = appendTaiXiuHistory({
        id: `tx-${nowMs}-${outcome.round.sum}`,
        sum: outcome.round.sum,
        result: outcome.round.result,
        atMs: nowMs,
      });
      setHistory(nextHistory);

      setBetText((current) => {
        const value = Math.floor(Number(current));
        if (!Number.isFinite(value) || value <= outcome.state.coins) return current;
        return String(Math.max(0, outcome.state.coins));
      });
    }, REVEAL_MS);
  }

  const covered = phase === "covering" || phase === "suspense" || phase === "betting";
  const bowlTransform = covered ? "translate(-50%, 0px)" : "translate(-50%, -250px)";
  const bowlDuration =
    phase === "covering"
      ? `${COVER_MS}ms`
      : phase === "revealing" || phase === "result"
        ? `${REVEAL_MS}ms`
        : "0ms";
  const bowlWobble = phase === "suspense" || phase === "betting";

  const taiCount = history.filter((entry) => entry.result === "tai").length;
  const xiuCount = history.length - taiCount;

  return (
    <div className="rounded-2xl border border-line bg-surface-2/45 p-3.5 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="flex items-center gap-1.5 text-[12.5px] font-semibold text-ink">
            <Dices className="size-4 text-accent" aria-hidden />
            {isVi ? "Xúc Xắc May Rủi" : "Lucky Dice"}
            <span className="font-normal text-muted">· Tài Xỉu</span>
          </p>
          <p className="mt-0.5 text-[11px] text-muted">
            {isVi
              ? "Mỗi ván: xúc xắc rơi xuống, bát úp lại, chờ 15 giây rồi bạn mới chọn TÀI (11–18) hoặc XỈU (3–10) và đặt cược. Đoán đúng nhận gấp đôi tiền cược, đoán sai mất tiền cược."
              : "Each round: the dice fall, a bowl covers them, and after 15 seconds you pick TÀI (11–18) or XỈU (3–10) and place a stake. Guess right to double it; guess wrong to lose it."}
          </p>
        </div>
        <span className="inline-flex items-center gap-1 rounded-full border border-line bg-surface px-2.5 py-1 font-mono text-[11.5px] font-semibold text-ink tabular-nums">
          <Coins className="size-3.5 text-amber-500" aria-hidden />
          {coins}
        </span>
      </div>

      {/* 3D dice stage with falling dice + bowl */}
      <div className="relative mt-3 h-[220px] overflow-hidden rounded-2xl border border-line bg-gradient-to-b from-rose-500/10 via-surface to-surface">
        <span
          aria-hidden="true"
          className="absolute bottom-[14px] left-1/2 h-5 w-56 -translate-x-1/2 rounded-[50%] bg-black/25 blur-md"
        />
        <div
          key={roundKey}
          className="absolute inset-x-0 bottom-[22px] flex items-end justify-center gap-2.5"
        >
          {roundDice.map((value, index) => (
            <Die3D key={index} value={value} index={index} dropping={phase === "dropping"} />
          ))}
        </div>

        {/* Bowl that slams down over the dice, hides them for 15s, then lifts */}
        <div
          aria-hidden="true"
          className="pointer-events-none absolute bottom-[8px] left-1/2 z-20"
          style={{
            transform: bowlTransform,
            transition: `transform ${bowlDuration} cubic-bezier(0.34, 1.25, 0.64, 1)`,
          }}
        >
          <div
            className={cn(
              "relative h-[140px] w-[252px] rounded-t-full rounded-b-[18px] border-2 border-amber-200/70 bg-gradient-to-b from-amber-100 via-amber-500 to-amber-800 shadow-[0_18px_28px_-14px_rgba(0,0,0,0.65),inset_0_10px_18px_rgba(255,255,255,0.28),inset_0_-16px_24px_rgba(69,26,3,0.55)]",
              bowlWobble && "fg-bowl-wobble",
            )}
          >
            <span className="absolute -top-3 left-1/2 h-5 w-10 -translate-x-1/2 rounded-full border border-amber-100/70 bg-gradient-to-b from-amber-100 to-amber-600 shadow-sm" />
            <span className="absolute inset-x-4 top-3 h-2 rounded-full bg-white/35 blur-[1.5px]" />
          </div>
        </div>
      </div>

      {/* Phase status */}
      <div className="mt-2 flex min-h-[26px] flex-wrap items-center justify-center gap-2 text-center text-[12px] font-semibold">
        {phase === "idle" ? (
          <span className="text-muted">
            {isVi
              ? "Bấm “Lắc xúc xắc” để bắt đầu ván mới."
              : "Press “Roll the dice” to start a new round."}
          </span>
        ) : null}
        {phase === "dropping" || phase === "covering" ? (
          <span className="text-muted">
            {isVi ? "Xúc xắc đang rơi xuống..." : "Dice are falling..."}
          </span>
        ) : null}
        {phase === "suspense" ? (
          <span className="text-warning">
            {isVi
              ? `Bát đang úp — bạn sẽ được đoán sau ${Math.max(0, countdown)} giây`
              : `Bowl is down — you can guess in ${Math.max(0, countdown)}s`}
          </span>
        ) : null}
        {phase === "betting" ? (
          <span className="text-success">
            {isVi
              ? "Bát đã úp xong — chọn TÀI hoặc XỈU và đặt cược!"
              : "Bowl is down — pick TÀI or XỈU and place your stake!"}
          </span>
        ) : null}
        {phase === "revealing" ? (
          <span className="text-muted">
            {isVi ? "Đang mở bát..." : "Lifting the bowl..."}
          </span>
        ) : null}
        {phase === "result" && result ? (
          <>
            <span
              className={cn(
                "rounded-full px-2 py-0.5 text-[11px] font-bold",
                result.result === "tai"
                  ? "bg-warning-soft text-warning"
                  : "bg-accent-soft text-accent",
              )}
            >
              {result.result === "tai" ? "TÀI" : "XỈU"} · {result.sum}
            </span>
            <span className={result.won ? "text-success" : "text-danger"}>
              {result.won
                ? isVi
                  ? `Đoán đúng! +${result.net} 🪙`
                  : `Correct! +${result.net} 🪙`
                : isVi
                  ? `Chưa đúng. ${result.net} 🪙`
                  : `Not this time. ${result.net} 🪙`}
            </span>
          </>
        ) : null}
      </div>

      {phase === "suspense" ? (
        <div className="mx-auto mt-1 h-1.5 w-full max-w-[320px] overflow-hidden rounded-full bg-line/60">
          <div
            className="h-full rounded-full bg-warning transition-[width] duration-1000 ease-linear"
            style={{ width: `${(Math.max(0, countdown) / SUSPENSE_SECONDS) * 100}%` }}
          />
        </div>
      ) : null}

      {/* Start / new round */}
      {phase === "idle" || phase === "result" ? (
        coins >= TAI_XIU_MIN_BET ? (
          <div className="mt-3">
            <button
              type="button"
              onClick={startRound}
              className="flex w-full items-center justify-center gap-1.5 rounded-2xl border border-accent bg-accent px-4 py-2.5 text-[13px] font-bold text-accent-ink transition-all hover:opacity-90 active:scale-[0.99]"
            >
              <Dices className="size-4" aria-hidden />
              {phase === "result"
                ? isVi
                  ? "Lắc ván mới"
                  : "Roll a new round"
                : isVi
                  ? "Lắc xúc xắc"
                  : "Roll the dice"}
            </button>
          </div>
        ) : (
          <p className="mt-3 text-center text-[11.5px] font-medium text-warning">
            {isVi
              ? "Bạn chưa có xu để chơi. Hoàn thành công việc hoặc mở hộp quà để kiếm thêm 🪙."
              : "You have no coins to play. Finish tasks or open crates to earn more 🪙."}
          </p>
        )
      ) : null}

      {/* Stake controls */}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <label htmlFor="tai-xiu-bet" className="text-[11.5px] font-medium text-ink-soft">
          {isVi ? "Tiền cược" : "Stake"}
        </label>
        <input
          id="tai-xiu-bet"
          type="number"
          min={TAI_XIU_MIN_BET}
          max={Math.max(TAI_XIU_MIN_BET, coins)}
          step={1}
          inputMode="numeric"
          disabled={controlsLocked}
          value={betText}
          onChange={(event) => setBetText(event.target.value)}
          className="w-24 rounded-xl border border-line bg-surface px-2.5 py-1.5 text-right font-mono text-[12.5px] font-semibold text-ink tabular-nums outline-none focus:border-accent disabled:opacity-50"
        />
        {BET_PRESETS.map((amount) => {
          const disabled = controlsLocked || amount > coins;
          return (
            <button
              key={amount}
              type="button"
              disabled={disabled}
              onClick={() => setBetText(String(amount))}
              className={cn(
                "rounded-full border px-2.5 py-1 font-mono text-[10.5px] font-semibold tabular-nums transition-all active:scale-95 disabled:cursor-not-allowed",
                parsedBet === amount
                  ? "border-accent bg-accent text-accent-ink"
                  : "border-line bg-surface text-ink-soft hover:border-accent/45",
                disabled && "opacity-45",
              )}
            >
              {amount}
            </button>
          );
        })}
        <button
          type="button"
          disabled={controlsLocked || coins < TAI_XIU_MIN_BET}
          onClick={() => setBetText(String(coins))}
          className={cn(
            "rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition-all active:scale-95 disabled:cursor-not-allowed",
            parsedBet === coins && coins > 0
              ? "border-accent bg-accent text-accent-ink"
              : "border-line bg-surface text-ink-soft hover:border-accent/45",
            (controlsLocked || coins < TAI_XIU_MIN_BET) && "opacity-45",
          )}
        >
          {isVi ? "Tất tay" : "All in"}
        </button>
      </div>

      {phase === "betting" && betTooHigh ? (
        <p className="mt-2 text-[11px] font-medium text-danger">
          {isVi
            ? `Bạn chỉ có ${coins} 🪙 — hãy giảm tiền cược xuống.`
            : `You only have ${coins} 🪙 — lower the stake.`}
        </p>
      ) : null}
      {phase === "betting" && !betTooHigh && betTooLow ? (
        <p className="mt-2 text-[11px] font-medium text-danger">
          {isVi
            ? "Tiền cược phải là số nguyên từ 1 🪙 trở lên."
            : "The stake must be a whole number of at least 1 🪙."}
        </p>
      ) : null}

      {/* Guess buttons */}
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <button
          type="button"
          disabled={!canBet}
          onClick={() => handleGuess("tai")}
          className="rounded-2xl border-2 border-warning/45 bg-warning-soft/70 px-4 py-3 text-left transition-all hover:border-warning active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="block font-display text-[24px] font-bold leading-none text-warning">
            TÀI
          </span>
          <span className="mt-1 block text-[10.5px] font-semibold tracking-wide text-muted uppercase">
            {isVi ? "Tổng 11–18" : "Sum 11–18"}
          </span>
        </button>
        <button
          type="button"
          disabled={!canBet}
          onClick={() => handleGuess("xiu")}
          className="rounded-2xl border-2 border-accent/45 bg-accent-soft/70 px-4 py-3 text-left transition-all hover:border-accent active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span className="block font-display text-[24px] font-bold leading-none text-accent">
            XỈU
          </span>
          <span className="mt-1 block text-[10.5px] font-semibold tracking-wide text-muted uppercase">
            {isVi ? "Tổng 3–10" : "Sum 3–10"}
          </span>
        </button>
      </div>

      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
        <span className="tabular-nums">
          {isVi
            ? `Phiên chơi: ${session.rounds} ván · thắng ${session.wins} · lãi ròng ${session.net > 0 ? "+" : ""}${session.net} 🪙`
            : `Session: ${session.rounds} rounds · ${session.wins} won · net ${session.net > 0 ? "+" : ""}${session.net} 🪙`}
        </span>
        {session.rounds > 0 ? (
          <button
            type="button"
            disabled={phase !== "idle" && phase !== "result"}
            onClick={() => setSession({ rounds: 0, wins: 0, net: 0 })}
            className="rounded-full border border-line px-2.5 py-0.5 text-[10.5px] font-semibold text-ink-soft transition-colors hover:border-accent/45 disabled:opacity-45"
          >
            {isVi ? "Đặt lại phiên" : "Reset session"}
          </button>
        ) : null}
      </div>

      {/* Past Tài / Xỉu results */}
      <div className="mt-3 rounded-xl border border-line bg-surface/70 p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-1.5 text-[11.5px] font-semibold text-ink">
            <History className="size-3.5 text-muted" aria-hidden />
            {isVi ? "Lịch sử kết quả" : "Result history"}
          </p>
          <span className="text-[10.5px] text-muted tabular-nums">
            {history.length > 0
              ? isVi
                ? `Tài ${taiCount} · Xỉu ${xiuCount} · ${history.length} ván gần nhất`
                : `Tài ${taiCount} · Xỉu ${xiuCount} · last ${history.length}`
              : isVi
                ? "Chưa có ván nào"
                : "No rounds yet"}
          </span>
        </div>
        {history.length === 0 ? (
          <p className="mt-2 text-[11px] text-muted">
            {isVi
              ? "Kết quả các ván đã chơi sẽ được lưu tại đây, mới nhất ở đầu."
              : "Finished rounds are saved here, newest first."}
          </p>
        ) : (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {history.map((entry) => (
              <span
                key={entry.id}
                className={cn(
                  "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[10.5px] font-semibold tabular-nums",
                  entry.result === "tai"
                    ? "border-warning/40 bg-warning-soft/70 text-warning"
                    : "border-accent/40 bg-accent-soft/70 text-accent",
                )}
              >
                {entry.result === "tai" ? "TÀI" : "XỈU"}
                <span className="text-ink-soft">{entry.sum}</span>
              </span>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
