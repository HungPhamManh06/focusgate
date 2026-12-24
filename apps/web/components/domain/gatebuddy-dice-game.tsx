"use client";

import {
  Activity,
  Coins,
  Dices,
  HelpCircle,
  Info,
  Move,
  RotateCcw,
  ScrollText,
  Trophy,
  Users,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { CSSProperties, KeyboardEvent as ReactKeyboardEvent, PointerEvent as ReactPointerEvent } from "react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  betTaiXiuRound,
  fetchCoinWallet,
  migrateLocalCoins,
  setCoinBalance,
  startTaiXiuRound,
  type ServerTaiXiuRound,
} from "@/lib/domain/coin-wallet-client";
import { saveGameLoopState, type GameLoopState } from "@/lib/domain/game-loop-engine";
import {
  playDicePourAndSlamSfx,
  playTabSwitchSfx,
  playTaiXiuLossSfx,
  playTaiXiuWinSfx,
} from "@/lib/domain/gate-sfx";
import {
  appendTaiXiuHistory,
  loadTaiXiuHistory,
  nextTaiXiuRoundSequence,
  peekTaiXiuRoundSequence,
  placeTaiXiuBet,
  rollTaiXiuDice,
  settleTaiXiuEscrow,
  settleTaiXiuServerRound,
  TAI_XIU_MIN_BET,
  type DieValue,
  type TaiXiuDice,
  type TaiXiuHistoryEntry,
  type TaiXiuResolved,
  type TaiXiuSide,
} from "@/lib/domain/tai-xiu-engine";
import { cn } from "@/lib/utils";

const DROP_MS = 480;
const COVER_MS = 210;
const SUSPENSE_SECONDS = 15;
const REVEAL_FLING_MS = 320;
const BASE_ROUND_ID = 934042;
const SPIN_MASK_FACES: TaiXiuDice = [1, 3, 5];

type Phase = "idle" | "dropping" | "covering" | "suspense" | "betting" | "revealing" | "result";
type DrawerKind = "none" | "roadmap" | "rules" | "stats" | "history";

const PIP_LAYOUT: Record<DieValue, readonly number[]> = {
  1: [4],
  2: [0, 8],
  3: [0, 4, 8],
  4: [0, 2, 6, 8],
  5: [0, 2, 4, 6, 8],
  6: [0, 2, 3, 5, 6, 8],
};

const CHIP_VALUES = [1, 5, 10, 25, 50, 100, 250, 500] as const;

// Triangle formation inside the circular top-down dish + organic rotation angles
const TRIANGLE_SLOTS: ReadonlyArray<{
  posClass: string;
  tiltZ: number;
  pitchX: number;
  rollY: number;
  dropOx: string;
  dropOy: string;
}> = [
  { posClass: "left-1/2 top-[27%] -translate-x-1/2 -translate-y-1/2", tiltZ: -10, pitchX: 5, rollY: -4, dropOx: "-6px", dropOy: "-36px" },
  { posClass: "left-[33%] top-[64%] -translate-x-1/2 -translate-y-1/2", tiltZ: 14, pitchX: -4, rollY: 5, dropOx: "-20px", dropOy: "-22px" },
  { posClass: "left-[67%] top-[64%] -translate-x-1/2 -translate-y-1/2", tiltZ: -16, pitchX: 4, rollY: 4, dropOx: "18px", dropOy: "-28px" },
];

// Cube faces: opposite faces always add up to 7.
const DIE_FACES: ReadonlyArray<{ value: DieValue; transform: string }> = [
  { value: 1, transform: "translateZ(var(--die-half))" },
  { value: 6, transform: "rotateY(180deg) translateZ(var(--die-half))" },
  { value: 3, transform: "rotateY(90deg) translateZ(var(--die-half))" },
  { value: 4, transform: "rotateY(-90deg) translateZ(var(--die-half))" },
  { value: 5, transform: "rotateX(90deg) translateZ(var(--die-half))" },
  { value: 2, transform: "rotateX(-90deg) translateZ(var(--die-half))" },
];

// Rotation that brings each face straight up (+Z) toward the top-down camera.
const FACE_TO_CUBE: Record<DieValue, string> = {
  1: "rotateX(0deg) rotateY(0deg)",
  6: "rotateY(180deg)",
  3: "rotateY(-90deg)",
  4: "rotateY(90deg)",
  5: "rotateX(-90deg)",
  2: "rotateX(90deg)",
};

function Die3DTopDown({
  value,
  index,
  pouring,
  spinning,
}: {
  value: DieValue;
  index: number;
  pouring: boolean;
  spinning: boolean;
}) {
  const slot = TRIANGLE_SLOTS[index] ?? TRIANGLE_SLOTS[0]!;
  const delay = `${index * 45}ms`;
  const styleVars = {
    "--drop-ox": slot.dropOx,
    "--drop-oy": slot.dropOy,
    animationDelay: delay,
  } as CSSProperties;
  const shownValue = spinning ? (SPIN_MASK_FACES[index] ?? 1) : value;

  return (
    <div className={cn("absolute z-10", slot.posClass)}>
      <span className="fg-die-scene">
        <span
          aria-hidden="true"
          className={cn("fg-die-shadow", pouring && "fg-die-shadow-active")}
          style={styleVars}
        />
        <span
          className={cn("fg-die-fall", pouring && "fg-die-fall-active")}
          style={styleVars}
        >
          <span
            className={cn("fg-die-tumble", spinning && "fg-die-tumble-active")}
            style={{ animationDelay: delay }}
          >
            <span
              className="fg-die-cube"
              style={{
                transform: `rotateX(${slot.pitchX}deg) rotateY(${slot.rollY}deg) rotateZ(${slot.tiltZ}deg) ${FACE_TO_CUBE[shownValue]}`,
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
    </div>
  );
}

const COIN_BURST_VECTORS: ReadonlyArray<{ cx: string; cy: string; crot: string; delay: string }> = [
  { cx: "-54px", cy: "-62px", crot: "-220deg", delay: "0ms" },
  { cx: "-28px", cy: "-84px", crot: "190deg", delay: "40ms" },
  { cx: "0px", cy: "-94px", crot: "260deg", delay: "75ms" },
  { cx: "30px", cy: "-82px", crot: "-180deg", delay: "35ms" },
  { cx: "56px", cy: "-60px", crot: "210deg", delay: "95ms" },
  { cx: "-42px", cy: "-40px", crot: "145deg", delay: "120ms" },
  { cx: "44px", cy: "-38px", crot: "-165deg", delay: "110ms" },
  { cx: "12px", cy: "-68px", crot: "290deg", delay: "140ms" },
];

function WinCoinBurstOverlay({
  payout,
  net,
  isVi,
}: {
  payout: number;
  net: number;
  isVi: boolean;
}) {
  return (
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 z-50">
      {/* Diagonal golden shimmer inside wing */}
      <div className="absolute inset-0 overflow-hidden rounded-2xl sm:rounded-3xl">
        <span className="fg-tx-shimmer-sweep absolute inset-y-0 left-0 w-16 bg-gradient-to-r from-transparent via-amber-200/35 to-transparent" />
      </div>

      {/* Bursting gold coins */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2">
        {COIN_BURST_VECTORS.map((vec, idx) => (
          <span
            key={idx}
            className="fg-tx-coin-arc absolute flex size-5 items-center justify-center rounded-full border border-amber-100 bg-gradient-to-br from-yellow-200 via-amber-400 to-amber-700 text-[11px] font-black text-amber-950 shadow-[0_2px_8px_rgba(245,158,11,0.75)] sm:size-6 sm:text-[11px]"
            style={
              {
                "--cx": vec.cx,
                "--cy": vec.cy,
                "--crot": vec.crot,
                animationDelay: vec.delay,
              } as CSSProperties
            }
          >
            $
          </span>
        ))}
      </div>

      {/* Hero floating +payout banner above the winning side */}
      <div className="fg-tx-win-float absolute -top-2 left-1/2 whitespace-nowrap rounded-full border border-amber-200 bg-gradient-to-b from-amber-300 via-amber-500 to-amber-700 px-3 py-1 text-center shadow-[0_6px_22px_rgba(251,191,36,0.75)]">
        <span className="block font-mono text-[13px] font-black tracking-wide text-amber-950 tabular-nums sm:text-[15px]">
          +{payout}
        </span>
        <span className="block text-[11px] font-extrabold tracking-wider text-amber-950/90 uppercase">
          {isVi ? `Lãi +${net}` : `Net +${net}`}
        </span>
      </div>
    </div>
  );
}

function CrestMiniDice() {
  return (
    <span className="relative hidden h-9 w-11 shrink-0 sm:inline-block" aria-hidden="true">
      {[
        { top: 0, left: 2, rot: -16, pips: [0, 4, 8] },
        { top: 2, left: 20, rot: 12, pips: [0, 2, 6, 8] },
        { top: 14, left: 11, rot: -4, pips: [0, 2, 4, 6, 8] },
      ].map((d, i) => (
        <span
          key={i}
          className="absolute grid size-5 grid-cols-3 grid-rows-3 rounded-[4px] border border-red-200/50 bg-gradient-to-br from-red-500 to-red-900 p-[2px] shadow-md"
          style={{ top: d.top, left: d.left, transform: `rotate(${d.rot}deg)` }}
        >
          {Array.from({ length: 9 }, (_, idx) => (
            <span key={idx} className="flex items-center justify-center">
              {d.pips.includes(idx) ? <span className="size-[3px] rounded-full bg-white" /> : null}
            </span>
          ))}
        </span>
      ))}
    </span>
  );
}

/** Demo 50/50 bettor counters. Kept in their own component so the tick
 * does not re-render the whole game board every 550ms. */
function SimBettorCounters({ phase, isVi }: { phase: Phase; isVi: boolean }) {
  const [counts, setCounts] = useState({ tai: 1942, xiu: 1958 });

  useEffect(() => {
    if (phase === "idle") return;
    if (phase === "dropping" || phase === "covering") {
      const base = 120 + Math.floor(Math.random() * 55);
      const delta = Math.floor(Math.random() * 18) - 9;
      setCounts({ tai: base, xiu: Math.max(80, base + delta) });
      return;
    }
    if (phase !== "suspense" && phase !== "betting") return;
    const id = window.setInterval(() => {
      setCounts((prev) => {
        const diff = prev.tai - prev.xiu;
        const stepTai = 40 + Math.floor(Math.random() * 60) + (diff < -20 ? 14 : 0);
        const stepXiu = 40 + Math.floor(Math.random() * 60) + (diff > 20 ? 14 : 0);
        return { tai: prev.tai + stepTai, xiu: prev.xiu + stepXiu };
      });
    }, 900);
    return () => window.clearInterval(id);
  }, [phase]);

  return (
    <>
      <span
        className="inline-flex items-center gap-1 rounded-full border border-[#a1783c]/45 bg-[#140b07] px-2 py-0.5 font-mono text-[11px] font-bold text-[#f3d492] tabular-nums sm:text-[11px]"
        title={isVi ? "Số người đang đặt TÀI (~50%)" : "Live players on TÀI (~50%)"}
      >
        {counts.tai.toLocaleString("en-US")}
        <Users className="size-3 text-amber-400" />
      </span>
      <span
        className="inline-flex items-center gap-1 rounded-full border border-[#a1783c]/45 bg-[#140b07] px-2 py-0.5 font-mono text-[11px] font-bold text-[#cbd5e1] tabular-nums sm:text-[11px]"
        title={isVi ? "Số người đang đặt XỈU (~50%)" : "Live players on XỈU (~50%)"}
      >
        <Users className="size-3 text-slate-300" />
        {counts.xiu.toLocaleString("en-US")}
      </span>
    </>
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
  const [roundDice, setRoundDice] = useState<TaiXiuDice>([6, 5, 3]);
  const [roundNumber, setRoundNumber] = useState(() => peekTaiXiuRoundSequence());
  const [roundKey, setRoundKey] = useState(0);
  const [countdown, setCountdown] = useState(SUSPENSE_SECONDS);
  const [result, setResult] = useState<TaiXiuResolved | null>(null);
  const [betText, setBetText] = useState("10");
  const [selectedSide, setSelectedSide] = useState<TaiXiuSide | null>(null);
  const [session, setSession] = useState({ rounds: 0, wins: 0, net: 0 });
  const [history, setHistory] = useState<TaiXiuHistoryEntry[]>([]);
  const [activeDrawer, setActiveDrawer] = useState<DrawerKind>("none");
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [bowlOffset, setBowlOffset] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [isDraggingBowl, setIsDraggingBowl] = useState(false);
  const [isFlingingBowl, setIsFlingingBowl] = useState(false);
  const [displayedCoins, setDisplayedCoins] = useState(state.coins);
  const displayedCoinsRef = useRef(state.coins);
  const latestStateRef = useRef(state);
  latestStateRef.current = state;
  const bowlOffsetRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const [serverWallet, setServerWallet] = useState(false);
  const [serverBusy, setServerBusy] = useState(false);
  const serverRoundRef = useRef<string | null>(null);
  const serverRoundPromiseRef = useRef<Promise<ServerTaiXiuRound | null> | null>(null);
  /** Server balance for the pending round (null while the round runs on the local wallet). */
  const pendingServerBalanceRef = useRef<number | null>(null);
  /** Wallet right after the stake was taken, before the payout is credited. */
  const pendingEscrowRef = useRef<number | null>(null);
  const [coinDelta, setCoinDelta] = useState<{ amount: number; key: number } | null>(null);
  const [autoAdvanceSec, setAutoAdvanceSec] = useState(0);
  const postBetDeadlineRef = useRef<number | null>(null);
  const [topupText, setTopupText] = useState("1000");
  const [toppingUp, setToppingUp] = useState(false);

  const dropTimerRef = useRef<number | null>(null);
  const coverTimerRef = useRef<number | null>(null);
  const revealTimerRef = useRef<number | null>(null);
  const dishStageRef = useRef<HTMLDivElement | null>(null);
  const pendingRoundRef = useRef<TaiXiuResolved | null>(null);
  const hasRevealedRef = useRef(false);
  const dragOriginRef = useRef<{
    ptrX: number;
    ptrY: number;
    startX: number;
    startY: number;
  } | null>(null);

  useEffect(() => {
    setHistory(loadTaiXiuHistory());
  }, []);

  // Shared server wallet: when signed in, import the local balance once and use
  // the server balance from then on. Retry a few times so a slow first request
  // does not silently leave the game on the local wallet.
  useEffect(() => {
    let cancelled = false;
    async function attempt() {
      for (let i = 0; i < 4 && !cancelled; i += 1) {
        const wallet = await migrateLocalCoins(latestStateRef.current.coins);
        if (cancelled) return;
        if (wallet) {
          setServerWallet(true);
          const current = latestStateRef.current;
          if (wallet.balance !== current.coins) {
            const next = { ...current, coins: wallet.balance };
            saveGameLoopState(next);
            onStateChange(next);
          }
          return;
        }
        await new Promise<void>((resolve) => window.setTimeout(resolve, 1000));
      }
    }
    void attempt();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Refresh from the shared wallet when the tab regains focus between rounds,
  // or retry migration when the first attempt failed.
  useEffect(() => {
    const onFocus = () => {
      if (phase !== "idle" && phase !== "result") return;
      if (serverWallet) {
        void fetchCoinWallet().then((wallet) => {
          if (!wallet) return;
          const current = latestStateRef.current;
          if (wallet.balance !== current.coins) {
            const next = { ...current, coins: wallet.balance };
            saveGameLoopState(next);
            onStateChange(next);
          }
        });
      } else {
        void migrateLocalCoins(latestStateRef.current.coins).then((wallet) => {
          if (!wallet) return;
          setServerWallet(true);
          const current = latestStateRef.current;
          if (wallet.balance !== current.coins) {
            const next = { ...current, coins: wallet.balance };
            saveGameLoopState(next);
            onStateChange(next);
          }
        });
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [serverWallet, phase, onStateChange]);

  const clearTimers = useCallback(() => {
    if (dropTimerRef.current !== null) window.clearTimeout(dropTimerRef.current);
    if (coverTimerRef.current !== null) window.clearTimeout(coverTimerRef.current);
    if (revealTimerRef.current !== null) window.clearTimeout(revealTimerRef.current);
    dropTimerRef.current = null;
    coverTimerRef.current = null;
    revealTimerRef.current = null;
  }, []);

  useEffect(() => clearTimers, [clearTimers]);

  // Never lose a pending win: if the game unmounts before the bowl is lifted, credit it.
  useEffect(() => {
    return () => {
      const round = pendingRoundRef.current;
      if (!round) return;
      pendingRoundRef.current = null;
      const serverBalance = pendingServerBalanceRef.current;
      const escrow = pendingEscrowRef.current;
      pendingServerBalanceRef.current = null;
      pendingEscrowRef.current = null;
      const current = latestStateRef.current;
      const next: GameLoopState = {
        ...current,
        coins: Math.max(0, serverBalance ?? (escrow ?? current.coins) + round.payout),
      };
      saveGameLoopState(next);
      onStateChange(next);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // The floating wallet delta ("-10" / "+20") fades away on its own.
  useEffect(() => {
    if (!coinDelta) return;
    const id = window.setTimeout(() => setCoinDelta(null), 1_200);
    return () => window.clearTimeout(id);
  }, [coinDelta]);

  // Smooth coin count-up animation when wallet balance changes
  useEffect(() => {
    const startVal = displayedCoinsRef.current;
    const endVal = state.coins;
    if (startVal === endVal) return;

    const duration = 620;
    const startAt = performance.now();
    let rafId = 0;

    const tick = (now: number) => {
      const progress = Math.min(1, (now - startAt) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      const current = Math.round(startVal + (endVal - startVal) * eased);
      displayedCoinsRef.current = current;
      setDisplayedCoins(current);
      if (progress < 1) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        displayedCoinsRef.current = endVal;
        setDisplayedCoins(endVal);
      }
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [state.coins]);

  // 15-second suspense window between "bowl down" and "you may guess".
  useEffect(() => {
    if (phase !== "suspense") return;
    if (countdown <= 0) {
      setCountdown(SUSPENSE_SECONDS);
      setPhase("betting");
      return;
    }
    const id = window.setTimeout(() => setCountdown((sec) => sec - 1), 1000);
    return () => window.clearTimeout(id);
  }, [phase, countdown]);

  // Fallback: open the bowl automatically before the post-bet window ends.
  useEffect(() => {
    if (phase !== "revealing") return;
    const deadline = postBetDeadlineRef.current;
    const delay = deadline
      ? Math.max(0, deadline - Date.now() - 2_000)
      : 10_000;
    const id = window.setTimeout(() => {
      finalizeReveal(bowlOffsetRef.current);
    }, delay);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase]);

  const coins = state.coins;
  const parsedBet = betText.trim() === "" ? Number.NaN : Math.floor(Number(betText));
  const betTooLow = !Number.isFinite(parsedBet) || parsedBet < TAI_XIU_MIN_BET;
  const betTooHigh = Number.isFinite(parsedBet) && parsedBet > coins;
  const canStart = coins >= TAI_XIU_MIN_BET && (phase === "idle" || phase === "result");
  const canBet =
    phase === "betting" && coins >= TAI_XIU_MIN_BET && !betTooLow && !betTooHigh && !serverBusy;
  const canAdjustStake =
    (phase === "idle" || phase === "result" || phase === "suspense" || phase === "betting") &&
    coins >= TAI_XIU_MIN_BET;

  // Betting window: 15 seconds to place a bet. When it ends, auto-confirm a
  // pending guess or reveal the dice without a bet, then move on.
  useEffect(() => {
    if (phase !== "betting") return;
    if (countdown <= 0) {
      if (selectedSide && canBet) {
        void handleGuess(selectedSide);
      } else {
        postBetDeadlineRef.current = Date.now() + 15_000;
        setResult(null);
        setPhase("result");
      }
      return;
    }
    const id = window.setTimeout(() => setCountdown((sec) => sec - 1), 1000);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, countdown, selectedSide, canBet]);

  // Auto-advance to the next round when the 15-second post-bet window ends.
  useEffect(() => {
    if (phase !== "result") {
      setAutoAdvanceSec(0);
      return;
    }
    if (postBetDeadlineRef.current === null) {
      postBetDeadlineRef.current = Date.now() + 15_000;
    }
    const deadline = postBetDeadlineRef.current;
    const updateRemaining = () => {
      const remaining = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setAutoAdvanceSec(remaining);
      return remaining;
    };
    updateRemaining();
    const tickId = window.setInterval(updateRemaining, 1000);
    const delay = Math.max(0, deadline - Date.now());
    const id = window.setTimeout(() => {
      startRound();
    }, delay);
    return () => {
      window.clearInterval(tickId);
      window.clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phase, roundKey]);

  function updateBowl(next: { x: number; y: number }) {
    bowlOffsetRef.current = next;
    setBowlOffset(next);
  }

  function startRound() {
    if (!canStart) return;
    clearTimers();
    pendingRoundRef.current = null;
    pendingServerBalanceRef.current = null;
    pendingEscrowRef.current = null;
    hasRevealedRef.current = false;
    postBetDeadlineRef.current = null;
    dragOriginRef.current = null;
    setIsDraggingBowl(false);
    setIsFlingingBowl(false);
    updateBowl({ x: 0, y: 0 });
    setRoundDice(rollTaiXiuDice());
    setRoundNumber(nextTaiXiuRoundSequence());
    setResult(null);
    setSelectedSide(null);
    serverRoundRef.current = null;
    serverRoundPromiseRef.current = null;
    if (serverWallet) {
      const promise = startTaiXiuRound();
      serverRoundPromiseRef.current = promise;
      void promise.then((round) => {
        serverRoundRef.current = round?.roundId ?? null;
      });
    }
    setRoundKey((key) => key + 1);
    setPhase("dropping");
    if (soundEnabled) playDicePourAndSlamSfx();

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

  function finalizeReveal(directionVec?: { x: number; y: number }) {
    if (hasRevealedRef.current) return;
    const round = pendingRoundRef.current;
    if (!round) return;

    hasRevealedRef.current = true;
    dragOriginRef.current = null;
    setIsDraggingBowl(false);
    setIsFlingingBowl(true);

    const dx = directionVec?.x ?? 0;
    const dy = directionVec?.y ?? 0;
    const dist = Math.hypot(dx, dy);
    const ux = dist > 4 ? dx / dist : 0.35;
    const uy = dist > 4 ? dy / dist : -0.94;
    updateBowl({ x: Math.round(ux * 210), y: Math.round(uy * 210) });

    if (soundEnabled) playTabSwitchSfx();

    revealTimerRef.current = window.setTimeout(() => {
      revealTimerRef.current = null;
      setIsFlingingBowl(false);
      setResult(round);
      setPhase("result");

      // Credit the win: 2x the stake lands back in the wallet (the stake itself was already
      // taken when the bet was placed). The server balance wins whenever we have it.
      const current = latestStateRef.current;
      const serverBalance = pendingServerBalanceRef.current;
      const escrow = pendingEscrowRef.current;
      pendingRoundRef.current = null;
      pendingServerBalanceRef.current = null;
      pendingEscrowRef.current = null;
      const finalState: GameLoopState = {
        ...current,
        coins: Math.max(0, serverBalance ?? (escrow ?? current.coins) + round.payout),
      };
      saveGameLoopState(finalState);
      onStateChange(finalState);
      if (round.won) {
        setCoinDelta({ amount: round.payout, key: Date.now() });
        if (soundEnabled) playTaiXiuWinSfx();
      } else if (soundEnabled) {
        playTaiXiuLossSfx();
      }

      setSession((prev) => ({
        rounds: prev.rounds + 1,
        wins: prev.wins + (round.won ? 1 : 0),
        net: prev.net + round.net,
      }));

      const nowMs = Date.now();
      const nextHistory = appendTaiXiuHistory({
        id: `tx-${nowMs}-${round.sum}`,
        sum: round.sum,
        result: round.result,
        atMs: nowMs,
      });
      setHistory(nextHistory);

      setBetText((text) => {
        const value = Math.floor(Number(text));
        if (!Number.isFinite(value) || value <= finalState.coins) return text;
        return String(Math.max(0, finalState.coins));
      });
    }, REVEAL_FLING_MS);
  }

  function applyPendingGuess(round: TaiXiuResolved, side: TaiXiuSide, serverBalance: number | null = null) {
    pendingRoundRef.current = round;
    pendingServerBalanceRef.current = serverBalance;
    hasRevealedRef.current = false;
    setIsDraggingBowl(false);
    setIsFlingingBowl(false);
    updateBowl({ x: 0, y: 0 });
    setSelectedSide(side);
    setResult(null);
    postBetDeadlineRef.current = Date.now() + 15_000;
    setPhase("revealing");
    if (soundEnabled) playTabSwitchSfx();
  }

  async function handleGuess(side: TaiXiuSide) {
    if (!canBet || serverBusy) return;
    const escrowState = placeTaiXiuBet(latestStateRef.current, parsedBet);
    if (!escrowState) return;
    const localOutcome = settleTaiXiuEscrow(escrowState.coins, side, parsedBet, roundDice);
    if (!localOutcome) return;
    // Escrow: the stake leaves the wallet the moment the bet is placed, so the win can be
    // paid back as 2x the stake when the bowl is lifted.
    pendingEscrowRef.current = escrowState.coins;
    saveGameLoopState(escrowState);
    onStateChange(escrowState);
    setCoinDelta({ amount: -parsedBet, key: Date.now() });

    setServerBusy(true);
    try {
      let roundId = serverRoundRef.current;
      if (serverWallet) {
        if (!roundId && serverRoundPromiseRef.current) {
          const round = await serverRoundPromiseRef.current;
          roundId = round?.roundId ?? null;
          serverRoundRef.current = roundId;
        }
        if (!roundId) {
          const round = await startTaiXiuRound();
          roundId = round?.roundId ?? null;
          serverRoundRef.current = roundId;
        }
      }

      if (!serverWallet || !roundId) {
        if (serverWallet) setServerWallet(false);
        applyPendingGuess(localOutcome.round, side);
        return;
      }

      const idempotencyKey = `tx-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      const res = await betTaiXiuRound({ roundId, side, stake: parsedBet, idempotencyKey });
      if (!res) {
        // Server rejected or unreachable: reconcile when possible, otherwise
        // fall back to the local wallet for this round.
        const wallet = await fetchCoinWallet();
        if (wallet) {
          const current = latestStateRef.current;
          if (wallet.balance !== current.coins) {
            const next = { ...current, coins: wallet.balance };
            saveGameLoopState(next);
            onStateChange(next);
          }
          return;
        }
        setServerWallet(false);
        applyPendingGuess(localOutcome.round, side);
        return;
      }

      // The faces returned by the server are the round. Everything the player sees
      // (sum, Tài/Xỉu, win, payout) is recomputed from them, so the dice under the
      // bowl always add up to the headline result and to the coin change.
      const settlement = settleTaiXiuServerRound(res.balance, side, parsedBet, res.dice);
      if (!settlement) {
        // Broken payload: never show a made-up round, just re-read the wallet.
        const wallet = await fetchCoinWallet();
        if (wallet) {
          const current = latestStateRef.current;
          if (wallet.balance !== current.coins) {
            const next = { ...current, coins: wallet.balance };
            saveGameLoopState(next);
            onStateChange(next);
          }
        }
        return;
      }
      setRoundDice(settlement.round.dice);
      applyPendingGuess(settlement.round, side, settlement.coins);
    } catch {
      setServerWallet(false);
      applyPendingGuess(localOutcome.round, side);
    } finally {
      setServerBusy(false);
    }
  }

  function getDishRevealThreshold(): number {
    const size = dishStageRef.current?.clientWidth || 180;
    return Math.round(size * 0.68);
  }

  function handleBowlPointerDown(e: ReactPointerEvent<HTMLDivElement>) {
    if (phase !== "revealing" || isFlingingBowl || hasRevealedRef.current) return;
    e.preventDefault();
    e.stopPropagation();
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    dragOriginRef.current = {
      ptrX: e.clientX,
      ptrY: e.clientY,
      startX: bowlOffsetRef.current.x,
      startY: bowlOffsetRef.current.y,
    };
    setIsDraggingBowl(true);
  }

  function handleBowlPointerMove(e: ReactPointerEvent<HTMLDivElement>) {
    if (!isDraggingBowl || !dragOriginRef.current || phase !== "revealing" || isFlingingBowl) {
      return;
    }
    const nextX = dragOriginRef.current.startX + (e.clientX - dragOriginRef.current.ptrX);
    const nextY = dragOriginRef.current.startY + (e.clientY - dragOriginRef.current.ptrY);
    const threshold = getDishRevealThreshold();

    if (Math.hypot(nextX, nextY) >= threshold) {
      finalizeReveal({ x: nextX, y: nextY });
      return;
    }
    updateBowl({ x: nextX, y: nextY });
  }

  function handleBowlKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    if (phase !== "revealing" || isFlingingBowl || hasRevealedRef.current) return;
    const step = 26;
    let nextX = bowlOffsetRef.current.x;
    let nextY = bowlOffsetRef.current.y;
    if (e.key === "ArrowLeft") nextX -= step;
    else if (e.key === "ArrowRight") nextX += step;
    else if (e.key === "ArrowUp") nextY -= step;
    else if (e.key === "ArrowDown") nextY += step;
    else if (e.key === "Enter" || e.key === " ") {
      e.preventDefault();
      finalizeReveal(bowlOffsetRef.current);
      return;
    } else return;
    e.preventDefault();
    if (Math.hypot(nextX, nextY) >= getDishRevealThreshold()) {
      finalizeReveal({ x: nextX, y: nextY });
    } else {
      updateBowl({ x: nextX, y: nextY });
    }
  }

  function handleBowlPointerUp(e: ReactPointerEvent<HTMLDivElement>) {
    if (!isDraggingBowl) return;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    dragOriginRef.current = null;
    setIsDraggingBowl(false);

    if (phase === "revealing" && !isFlingingBowl) {
      const releaseThreshold = getDishRevealThreshold() * 0.82;
      const current = bowlOffsetRef.current;
      if (Math.hypot(current.x, current.y) >= releaseThreshold) {
        finalizeReveal(current);
      }
    }
  }

  function handleSelectSide(side: TaiXiuSide) {
    if (phase !== "suspense" && phase !== "betting") return;
    setSelectedSide(side);
    if (soundEnabled) playTabSwitchSfx();
  }

  function handleConfirmOrPrimary() {
    if (phase === "idle" || phase === "result") {
      startRound();
      return;
    }
    if (phase === "betting" && selectedSide) {
      handleGuess(selectedSide);
      return;
    }
    if (phase === "revealing") {
      finalizeReveal(bowlOffsetRef.current);
    }
  }

  function handleCancelSelection() {
    if (phase === "suspense" || phase === "betting") {
      setSelectedSide(null);
      setBetText(String(Math.min(10, Math.max(TAI_XIU_MIN_BET, coins))));
    } else if ((phase === "idle" || phase === "result") && session.rounds > 0) {
      setSession({ rounds: 0, wins: 0, net: 0 });
    }
  }

  async function handleTopupTestCoins() {
    const target = Math.floor(Number(topupText));
    if (!Number.isFinite(target) || target < 0) return;
    setToppingUp(true);
    try {
      const res = await setCoinBalance({
        balance: target,
        idempotencyKey: `dice-set-balance-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      });
      if (res) {
        const cur = latestStateRef.current;
        if (res.balance !== cur.coins) {
          const next = { ...cur, coins: res.balance };
          saveGameLoopState(next);
          onStateChange(next);
        }
      }
    } finally {
      setToppingUp(false);
    }
  }

  const covered =
    phase === "covering" ||
    phase === "suspense" ||
    phase === "betting" ||
    (phase === "revealing" && !isFlingingBowl);
  const dragDistance = Math.hypot(bowlOffset.x, bowlOffset.y);
  const approxDishSize = dishStageRef.current?.clientWidth || 180;
  const peekPercent = Math.min(99, Math.round((dragDistance / (approxDishSize * 0.68)) * 100));

  // Top-down Z-axis + 360° user-controlled Nặn Bát drag offset
  const bowlTransform = (() => {
    if (phase === "revealing") {
      if (isFlingingBowl) {
        return `translate3d(${bowlOffset.x}px, ${bowlOffset.y}px, 140px) scale(1.22)`;
      }
      const tiltZ = Math.max(-12, Math.min(12, bowlOffset.x * 0.08));
      const liftZ = Math.min(34, dragDistance * 0.24);
      return `translate3d(${bowlOffset.x}px, ${bowlOffset.y}px, ${liftZ}px) rotateZ(${tiltZ}deg) scale(${dragDistance > 4 ? 1.03 : 1})`;
    }
    if (covered) {
      return "translate3d(0px, 0px, 0px) scale(1)";
    }
    return `translate3d(${bowlOffset.x}px, ${bowlOffset.y - 14}px, 190px) scale(1.48)`;
  })();

  const bowlTransition = (() => {
    if (phase === "covering") {
      return `transform ${COVER_MS}ms cubic-bezier(0.16, 1, 0.3, 1), opacity ${Math.round(COVER_MS * 0.4)}ms ease-out`;
    }
    if (phase === "revealing") {
      if (isDraggingBowl) return "none";
      if (isFlingingBowl) {
        return `transform ${REVEAL_FLING_MS}ms cubic-bezier(0.22, 1, 0.36, 1), opacity ${REVEAL_FLING_MS}ms ease`;
      }
      return "transform 200ms cubic-bezier(0.22, 1, 0.36, 1)";
    }
    if (phase === "result") {
      return `transform ${REVEAL_FLING_MS}ms ease, opacity ${REVEAL_FLING_MS}ms ease`;
    }
    return "none";
  })();
  const bowlWobble = phase === "suspense" || phase === "betting";

  const taiCount = history.filter((entry) => entry.result === "tai").length;
  const xiuCount = history.length - taiCount;
  const roundDisplayId = `#${BASE_ROUND_ID + roundNumber}`;
  const roadBeads = history.slice(0, 18).reverse();

  const centerPlaqueText = (() => {
    if (phase === "dropping") return isVi ? "ĐANG ĐỔ XÚC XẮC..." : "POURING DICE...";
    if (phase === "covering") return isVi ? "ĐANG ÚP BÁT..." : "COVERING BOWL...";
    if (phase === "suspense")
      return isVi ? `CHỜ MỞ CƯỢC · ${countdown}s` : `OPEN IN ${countdown}s`;
    if (phase === "betting")
      return selectedSide
        ? isVi
          ? `CHỌN ${selectedSide === "tai" ? "TÀI" : "XỈU"} · ${Number.isFinite(parsedBet) ? parsedBet : 0}`
          : `${selectedSide.toUpperCase()} · ${Number.isFinite(parsedBet) ? parsedBet : 0}`
        : isVi
          ? "CHỌN TÀI HOẶC XỈU"
          : "PICK TÀI OR XỈU";
    if (phase === "revealing") {
      return dragDistance > 6
        ? isVi
          ? `ĐANG NẶN BÁT · ${peekPercent}%`
          : `PEEKING · ${peekPercent}%`
        : isVi
          ? "KÉO BÁT MỌI HƯỚNG ĐỂ NẶN"
          : "DRAG BOWL IN ANY DIRECTION";
    }
    if (phase === "result") {
      if (!result) {
        const sum = roundDice.reduce((a, b) => a + b, 0);
        return isVi ? `KHÔNG CƯỢC · ${sum}` : `NO BET · ${sum}`;
      }
      // A win credits the payout (2x the stake) on top of the escrow balance; a loss keeps
      // the stake that already left the wallet when the bet was placed.
      const sign = result.won ? `+${result.payout}` : `-${result.stake}`;
      return `${sign} · ${result.result === "tai" ? "TÀI" : "XỈU"} ${result.sum}`;
    }
    return isVi ? "CHẠM BÁT ĐỂ LẮC" : "TAP DISH TO ROLL";
  })();

  const toggleDrawer = (kind: DrawerKind) => {
    setActiveDrawer((cur) => (cur === kind ? "none" : kind));
  };

  return (
    <div className="relative overflow-hidden rounded-[26px] border border-[#b68947]/55 bg-[#0c0705] p-2.5 shadow-[0_24px_60px_-16px_rgba(0,0,0,0.9)] sm:p-4">
      {/* Warm casino radial ambient light */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_50%_20%,rgba(245,180,68,0.18),transparent_60%),radial-gradient(ellipse_at_50%_100%,rgba(127,29,29,0.22),transparent_55%)]"
      />

      {/* TOP CREST: Dice + TÀI XỈU Gold Title + Coins & Wallet */}
      <div className="relative z-10 flex flex-col items-center">
        <div className="flex w-full items-center justify-between gap-2 px-1">
          <span className="inline-flex items-center gap-1 rounded-full border border-[#d4af6a]/40 bg-[#1a100b]/90 px-2.5 py-1 text-[11px] font-semibold text-[#f3d492]">
            <Dices className="size-3.5 text-amber-400" aria-hidden />
            <span className="hidden sm:inline">{isVi ? "Xúc Xắc May Rủi" : "Lucky Dice"}</span>
            <span className="sm:hidden">Tài Xỉu</span>
          </span>

          <div className="flex items-center gap-1.5">
            <CrestMiniDice />
            <h3 className="bg-gradient-to-b from-[#fff7dc] via-[#f7cd76] to-[#c7862d] bg-clip-text font-display text-[22px] font-black tracking-wider text-transparent drop-shadow-[0_2px_10px_rgba(245,158,11,0.5)] sm:text-[28px]">
              TÀI XỈU
            </h3>
            <span className="hidden items-center sm:inline-flex" aria-hidden="true">
              <span className="flex size-7 items-center justify-center rounded-full border border-amber-200/70 bg-gradient-to-b from-amber-300 to-amber-600 shadow-md">
                <Coins className="size-4 text-amber-950" />
              </span>
            </span>
          </div>

          <span
            key={phase === "result" && result?.won ? `wallet-win-${roundKey}` : "wallet-idle"}
            className={cn(
              "inline-flex items-center gap-1 rounded-full border border-[#d4af6a]/55 bg-gradient-to-b from-[#2c1a0f] to-[#140b06] px-2.5 py-1 font-mono text-[11.5px] font-bold text-[#fde68a] tabular-nums shadow-inner",
              phase === "result" && result?.won && "fg-tx-wallet-pulse border-amber-300",
            )}
          >
            <Coins className="size-3.5 text-amber-400" aria-hidden />
            {displayedCoins}
            {coinDelta ? (
              <span
                key={coinDelta.key}
                className={cn(
                  "fg-tx-bet-float ml-0.5 inline-block text-[11px] font-black tabular-nums",
                  coinDelta.amount > 0 ? "text-emerald-400" : "text-rose-400",
                )}
              >
                {coinDelta.amount > 0 ? `+${coinDelta.amount}` : coinDelta.amount}
              </span>
            ) : phase === "result" && result?.won ? (
              <span className="ml-0.5 text-[11px] font-black text-emerald-400">
                +{result.payout}
              </span>
            ) : null}
          </span>
        </div>


        {/* Test coin top-up */}
        <div className="mt-1 flex items-center justify-center gap-1.5">
          <input
            type="number"
            min={1}
            value={topupText}
            onChange={(e) => setTopupText(e.target.value)}
            className="w-20 rounded-full border border-[#a1783c]/45 bg-[#140b07] px-2 py-0.5 font-mono text-[11px] font-bold text-[#f3d492] tabular-nums outline-none focus:border-amber-300"
            aria-label={isVi ? "Số xu test nạp" : "Test coins to add"}
            disabled={toppingUp}
          />
          <button
            type="button"
            onClick={() => void handleTopupTestCoins()}
            disabled={toppingUp}
            className="rounded-full border border-[#a1783c]/55 bg-[#2a190d] px-2.5 py-0.5 text-[11px] font-extrabold tracking-wider text-[#f3d492] uppercase transition-all hover:border-amber-300 active:scale-95 disabled:opacity-50"
          >
            {toppingUp ? (isVi ? "Đang đặt..." : "Setting...") : isVi ? "Đặt số dư" : "Set balance"}
          </button>
        </div>

        {/* Round badge plaque (#934042) */}
        <div className="-mb-2.5 mt-0.5 rounded-t-xl border border-b-0 border-[#c99b56]/70 bg-gradient-to-b from-[#1f120c] to-[#0e0704] px-4 py-0.5 font-mono text-[11px] font-bold tracking-wider text-[#f3d492] shadow-md">
          {roundDisplayId}
        </div>
      </div>

      {/* MAIN METALLIC BRONZE/GOLD OVAL CASINO TABLE */}
      <div className="relative z-10 mt-1 rounded-[32px] border-2 border-[#e3be7a]/75 bg-gradient-to-b from-[#5c3e21] via-[#342112] to-[#4a3119] p-1.5 shadow-[0_18px_38px_rgba(0,0,0,0.85),inset_0_2px_4px_rgba(255,235,180,0.55),inset_0_-4px_8px_rgba(20,10,4,0.85)] sm:rounded-[48px] sm:p-2.5">
        {/* Inner polished dark bronze chassis */}
        <div className="relative rounded-[26px] border border-[#966a33]/70 bg-gradient-to-b from-[#2a1a10] via-[#130b07] to-[#1f130b] px-2 pt-3 pb-2.5 shadow-[inset_0_8px_24px_rgba(0,0,0,0.75)] sm:rounded-[40px] sm:px-5 sm:pt-4 sm:pb-3">
          {/* Top-left & Top-right Perimeter Medallion Icon Buttons */}
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => toggleDrawer("roadmap")}
                title={isVi ? "Bảng Soi Cầu Tài/Xỉu" : "Bead Roadmap"}
                aria-label={isVi ? "Bảng Soi Cầu" : "Roadmap"}
                className={cn(
                  "flex size-7 items-center justify-center rounded-full border-2 shadow-md transition-all active:scale-90 sm:size-8",
                  activeDrawer === "roadmap"
                    ? "border-amber-300 bg-amber-500 text-amber-950"
                    : "border-[#d8b068]/80 bg-[#1a100a] text-[#f5d58e] hover:border-amber-300",
                )}
              >
                <Activity className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => toggleDrawer("rules")}
                title={isVi ? "Luật chơi Tài Xỉu" : "Game rules"}
                aria-label={isVi ? "Luật chơi" : "Rules"}
                className={cn(
                  "flex size-7 items-center justify-center rounded-full border-2 shadow-md transition-all active:scale-90 sm:size-8",
                  activeDrawer === "rules"
                    ? "border-amber-300 bg-amber-500 text-amber-950"
                    : "border-[#d8b068]/80 bg-[#1a100a] text-[#f5d58e] hover:border-amber-300",
                )}
              >
                <HelpCircle className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => toggleDrawer("stats")}
                title={isVi ? "Thống kê phiên" : "Session info"}
                aria-label={isVi ? "Thống kê phiên" : "Session info"}
                className={cn(
                  "flex size-7 items-center justify-center rounded-full border-2 shadow-md transition-all active:scale-90 sm:size-8",
                  activeDrawer === "stats"
                    ? "border-amber-300 bg-amber-500 text-amber-950"
                    : "border-[#d8b068]/80 bg-[#1a100a] text-[#f5d58e] hover:border-amber-300",
                )}
              >
                <Info className="size-3.5" />
              </button>
            </div>

            {/* TOP CENTER COUNTDOWN NOTCH & LIVE 50/50 BETTOR COUNTERS */}
            <div className="flex items-center gap-1 sm:gap-3">
              <SimBettorCounters phase={phase} isVi={isVi} />

              <div className="flex min-w-[44px] items-center justify-center rounded-b-xl border border-t-0 border-[#c99b56]/70 bg-gradient-to-b from-[#2b1a0e] to-[#120a05] px-2.5 py-0.5 shadow-inner sm:px-3">
                <span
                  className={cn(
                    "font-mono text-[14px] font-black tabular-nums sm:text-[17px]",
                    phase === "suspense"
                      ? "text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.65)]"
                      : phase === "betting"
                        ? "text-emerald-400"
                        : "text-[#f3d492]",
                  )}
                >
                  {phase === "suspense"
                    ? countdown
                    : phase === "betting"
                      ? "CƯỢC"
                      : phase === "result"
                        ? result
                          ? result.sum
                          : roundDice.reduce((a, b) => a + b, 0)
                        : "—"}
                </span>
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => toggleDrawer("stats")}
                title={isVi ? "Thành tích thắng" : "Session wins"}
                aria-label={isVi ? "Thành tích thắng" : "Wins"}
                className="flex size-7 items-center justify-center rounded-full border-2 border-[#d8b068]/80 bg-[#1a100a] text-[#f5d58e] shadow-md transition-all hover:border-amber-300 active:scale-90 sm:size-8"
              >
                <Trophy className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => toggleDrawer("history")}
                title={isVi ? "Lịch sử kết quả" : "Result history"}
                aria-label={isVi ? "Lịch sử" : "History"}
                className={cn(
                  "flex size-7 items-center justify-center rounded-full border-2 shadow-md transition-all active:scale-90 sm:size-8",
                  activeDrawer === "history"
                    ? "border-amber-300 bg-amber-500 text-amber-950"
                    : "border-[#d8b068]/80 bg-[#1a100a] text-[#f5d58e] hover:border-amber-300",
                )}
              >
                <ScrollText className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setSoundEnabled((v) => !v)}
                title={soundEnabled ? (isVi ? "Tắt âm thanh" : "Mute SFX") : isVi ? "Bật âm thanh" : "Unmute SFX"}
                aria-label={soundEnabled ? "Mute SFX" : "Unmute SFX"}
                className="flex size-7 items-center justify-center rounded-full border-2 border-[#d8b068]/80 bg-[#1a100a] text-[#f5d58e] shadow-md transition-all hover:border-amber-300 active:scale-90 sm:size-8"
              >
                {soundEnabled ? <Volume2 className="size-3.5" /> : <VolumeX className="size-3.5 text-rose-400" />}
              </button>
            </div>
          </div>

          {/* 3-COLUMN CASINO STAGE: [TÀI WING] — [TOP-DOWN BOWL & DISH] — [XỈU WING] */}
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-1.5 sm:gap-4">
            {/* LEFT WING: TÀI */}
            <div
              className={cn(
                "group relative flex flex-col items-center rounded-2xl border px-1.5 py-2.5 text-center transition-all sm:rounded-3xl sm:px-3 sm:py-3.5",
                selectedSide === "tai" || (phase === "result" && result?.result === "tai")
                  ? "border-amber-300 bg-gradient-to-b from-[#6e481a]/90 via-[#3b230d]/95 to-[#1f1208] shadow-[0_0_26px_rgba(251,191,36,0.42)]"
                  : "border-[#966a33]/55 bg-gradient-to-b from-[#3d2815]/80 via-[#22150c]/90 to-[#140b06] hover:border-amber-400/70",
              )}
            >
              {phase === "result" && result?.won && result.side === "tai" ? (
                <WinCoinBurstOverlay key={`win-tai-${roundKey}`} payout={result.payout} net={result.net} isVi={isVi} />
              ) : null}

              <button
                type="button"
                disabled={phase !== "suspense" && phase !== "betting"}
                onClick={() => handleSelectSide("tai")}
                className="flex w-full flex-col items-center text-center focus:outline-none disabled:cursor-default"
              >
                <span
                  className={cn(
                    "font-display pt-1 text-[28px] font-black tracking-wide leading-[1.14] sm:text-[44px]",
                    selectedSide === "tai" || (phase === "result" && result?.result === "tai")
                      ? "bg-gradient-to-b from-[#fffbeb] via-[#fde047] to-[#d97706] bg-clip-text text-transparent drop-shadow-[0_0_16px_rgba(251,191,36,0.7)]"
                      : "bg-gradient-to-b from-[#fef08a] via-[#e5b557] to-[#8a5d1c] bg-clip-text text-transparent",
                  )}
                >
                  TÀI
                </span>
                <span className="mt-1 rounded-full border border-amber-400/35 bg-[#1b0a0c] px-2 py-0.5 text-[11px] font-bold tracking-wider text-[#fcd34d] sm:px-3 sm:text-[11px]">
                  11 – 18
                </span>

                <div className="mt-2 w-full space-y-1.5">
                  <div className="rounded-full border border-[#a1783c]/45 bg-[#120906] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#f3d492] tabular-nums sm:text-[11.5px]">
                    ×2 {isVi ? "XU" : "PAYOUT"}
                  </div>
                  <div
                    className={cn(
                      "rounded-full border px-2 py-1 font-mono text-[11px] font-bold tabular-nums sm:text-[12px]",
                      phase === "result" && result?.side === "tai"
                        ? result.won
                          ? "border-emerald-300/80 bg-emerald-950/75 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.45)]"
                          : "border-rose-400/60 bg-rose-950/60 text-rose-300"
                        : selectedSide === "tai"
                          ? "border-amber-400/70 bg-amber-950/70 text-amber-200"
                          : "border-[#5d3d22]/70 bg-[#1a0d08] text-[#cbb089]",
                    )}
                  >
                    {phase === "result" && result?.side === "tai"
                      ? result.won
                        ? `+${result.payout}`
                        : `-${result.stake}`
                      : selectedSide === "tai" && Number.isFinite(parsedBet)
                        ? `${parsedBet}`
                        : "0"}
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={phase !== "suspense" && phase !== "betting"}
                onClick={() => {
                  if (phase === "betting" && selectedSide === "tai" && canBet) {
                    handleGuess("tai");
                  } else {
                    handleSelectSide("tai");
                  }
                }}
                className={cn(
                  "mt-2 inline-flex w-full items-center justify-center rounded-full border px-2 py-1 text-[11px] font-extrabold tracking-wider uppercase transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 sm:text-[11px]",
                  selectedSide === "tai"
                    ? "border-amber-200 bg-gradient-to-b from-amber-300 to-amber-600 text-amber-950 shadow-sm"
                    : "border-[#a1783c]/55 bg-[#2a190d] text-[#f3d492] hover:border-amber-400/70",
                )}
              >
                {phase === "betting" && selectedSide === "tai"
                  ? isVi
                    ? "ĐẶT CƯỢC"
                    : "BET TÀI"
                  : selectedSide === "tai"
                    ? isVi
                      ? "ĐÃ CHỌN"
                      : "PICKED"
                    : isVi
                      ? "CHỌN TÀI"
                      : "PICK TÀI"}
              </button>
            </div>

            {/* CENTER: TOP-DOWN CIRCULAR DISH, 3 RED DICE & TOP-DOWN BOWL */}
            <div className="relative z-30 flex flex-col items-center">
              <div
                onClick={canStart ? startRound : undefined}
                role={canStart ? "button" : undefined}
                tabIndex={canStart ? 0 : undefined}
                onKeyDown={
                  canStart
                    ? (e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          startRound();
                        }
                      }
                    : undefined
                }
                aria-label={isVi ? "Đĩa xúc xắc nhìn từ trên xuống" : "Top-down dice dish"}
                className={cn(
                  "relative z-40 rounded-full bg-gradient-to-b from-[#fce6a4] via-[#b88644] to-[#4a3014] p-[6px] shadow-[0_14px_34px_rgba(0,0,0,0.9),inset_0_2px_4px_rgba(255,255,255,0.7)] sm:p-[8px]",
                  canStart && "cursor-pointer transition-transform hover:scale-[1.015] active:scale-[0.985]",
                )}
              >
                {/* Top-down circular plate (no overflow-hidden so Z-axis top-down drops/bowl lift freely!) */}
                <div
                  ref={dishStageRef}
                  className="fg-tx-dish-stage relative size-[146px] rounded-full bg-[radial-gradient(circle_at_48%_42%,#2e1b16_0%,#140a08_64%,#060202_100%)] shadow-[inset_0_10px_28px_rgba(0,0,0,0.95),inset_0_0_0_2px_rgba(218,165,92,0.4)] sm:size-[204px]"
                >
                  {/* Subtle concentric ceramic plate ring */}
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-4 rounded-full border border-[#d4af6a]/15"
                  />

                  {/* 3 Red Dice arranged in triangle, pouring top-down (+Z -> 0) */}
                  <div key={roundKey} className="absolute inset-0" style={{ transformStyle: "preserve-3d" }}>
                    {roundDice.map((value, index) => (
                      <Die3DTopDown
                        key={index}
                        value={value}
                        index={index}
                        pouring={phase === "dropping" || phase === "covering"}
                        spinning={phase === "dropping" || phase === "covering"}
                      />
                    ))}
                  </div>

                  {/* TOP-DOWN OVERTURNED BOWL (drops along Z-axis from above + draggable 360° in Nặn Bát!) */}
                  <div
                    role={phase === "revealing" ? "slider" : undefined}
                    aria-label={phase === "revealing" ? (isVi ? "Kéo bát theo hướng bất kỳ để nặn" : "Drag bowl in any direction to peek") : undefined}
                    aria-valuemin={phase === "revealing" ? 0 : undefined}
                    aria-valuemax={phase === "revealing" ? 100 : undefined}
                    aria-valuenow={phase === "revealing" ? peekPercent : undefined}
                    aria-hidden={phase !== "revealing"}
                    tabIndex={phase === "revealing" ? 0 : undefined}
                    onKeyDown={handleBowlKeyDown}
                    onPointerDown={handleBowlPointerDown}
                    onPointerMove={handleBowlPointerMove}
                    onPointerUp={handleBowlPointerUp}
                    onPointerCancel={handleBowlPointerUp}
                    className={cn(
                      "absolute inset-1.5 z-20 flex items-center justify-center rounded-full select-none",
                      phase === "revealing" && !isFlingingBowl
                        ? cn(
                            "pointer-events-auto touch-none",
                            isDraggingBowl ? "cursor-grabbing" : "cursor-grab",
                          )
                        : "pointer-events-none",
                    )}
                    style={{
                      transform: bowlTransform,
                      opacity: covered ? 1 : 0,
                      transition: bowlTransition,
                    }}
                  >
                    <div
                      className={cn(
                        "relative flex size-full items-center justify-center rounded-full border-[3px] bg-[radial-gradient(circle_at_36%_32%,#845b2f_0%,#4e3219_38%,#28170b_74%,#130904_100%)] shadow-[0_14px_26px_rgba(0,0,0,0.85),inset_0_6px_14px_rgba(255,232,175,0.28),inset_0_-12px_20px_rgba(0,0,0,0.7)]",
                        phase === "revealing"
                          ? "border-amber-300 shadow-[0_18px_36px_rgba(0,0,0,0.9),0_0_22px_rgba(251,191,36,0.45),inset_0_6px_14px_rgba(255,232,175,0.35)]"
                          : "border-[#f2d492]/85",
                        bowlWobble && "fg-bowl-wobble",
                      )}
                    >
                      {/* Inner decorative bronze/gold bowl ring */}
                      <span className="pointer-events-none absolute inset-3.5 rounded-full border border-[#f5d58e]/35" />
                      <span
                        className={cn(
                          "pointer-events-none absolute inset-6 rounded-full border border-dashed",
                          phase === "revealing" ? "animate-pulse border-amber-300/60" : "border-[#f5d58e]/20",
                        )}
                      />

                      {/* Top-down central bowl foot-ring / cap knob */}
                      <div className="relative flex size-14 flex-col items-center justify-center rounded-full border-2 border-[#f2d492]/70 bg-gradient-to-br from-[#5d4022] via-[#342010] to-[#170c06] shadow-[0_4px_12px_rgba(0,0,0,0.7),inset_0_2px_4px_rgba(255,230,170,0.35)] sm:size-20">
                        {phase === "revealing" ? (
                          <>
                            <Move className="size-4 text-amber-300 sm:size-5" aria-hidden />
                            <span className="mt-0.5 text-[11px] font-extrabold tracking-wider text-amber-200 uppercase">
                              {isVi ? "KÉO MỞ" : "DRAG"}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="inline-flex items-center justify-center font-mono text-[16px] font-black text-amber-300 tabular-nums sm:text-[22px]">
                              {phase === "suspense" ? (
                                `${countdown}s`
                              ) : phase === "betting" ? (
                                "CƯỢC"
                              ) : (
                                <Dices className="size-4 sm:size-5" aria-hidden="true" />
                              )}
                            </span>
                            <span className="text-[11px] font-bold tracking-widest text-[#f5d58e]/85 uppercase">
                              {phase === "suspense"
                                ? isVi
                                  ? "CHỜ"
                                  : "WAIT"
                                : phase === "betting"
                                  ? isVi
                                    ? "MỞ CỬA"
                                    : "OPEN"
                                  : "FOCUS"}
                            </span>
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              {/* Crimson-Gold Center Plaque overlapping bottom edge (like +3,960,000) */}
              <div
                className={cn(
                  "-mt-1.5 rounded-xl border border-[#f2c879]/85 bg-gradient-to-b from-[#7f1d1d] via-[#500d0d] to-[#2d0505] px-3 py-1 text-center shadow-[0_6px_16px_rgba(0,0,0,0.8)] sm:px-4",
                  phase === "revealing" ? "z-20" : "z-50",
                )}
              >
                <span
                  className={cn(
                    "block font-mono text-[11px] font-extrabold tracking-wide tabular-nums sm:text-[13px]",
                    phase === "result" && result?.won
                      ? "text-[#fef08a]"
                      : phase === "result" && result && !result.won
                        ? "text-rose-200"
                        : "text-[#fde68a]",
                  )}
                >
                  {centerPlaqueText}
                </span>
              </div>
            </div>

            {/* RIGHT WING: XỈU */}
            <div
              className={cn(
                "group relative flex flex-col items-center rounded-2xl border px-1.5 py-2.5 text-center transition-all sm:rounded-3xl sm:px-3 sm:py-3.5",
                selectedSide === "xiu" || (phase === "result" && result?.result === "xiu")
                  ? "border-sky-300 bg-gradient-to-b from-[#334155]/90 via-[#1e293b]/95 to-[#0f172a] shadow-[0_0_26px_rgba(125,211,252,0.4)]"
                  : "border-[#966a33]/55 bg-gradient-to-b from-[#3d2815]/80 via-[#22150c]/90 to-[#140b06] hover:border-sky-300/70",
              )}
            >
              {phase === "result" && result?.won && result.side === "xiu" ? (
                <WinCoinBurstOverlay key={`win-xiu-${roundKey}`} payout={result.payout} net={result.net} isVi={isVi} />
              ) : null}

              <button
                type="button"
                disabled={phase !== "suspense" && phase !== "betting"}
                onClick={() => handleSelectSide("xiu")}
                className="flex w-full flex-col items-center text-center focus:outline-none disabled:cursor-default"
              >
                <span
                  className={cn(
                    "font-display pt-1 text-[28px] font-black tracking-wide leading-[1.14] sm:text-[44px]",
                    selectedSide === "xiu" || (phase === "result" && result?.result === "xiu")
                      ? "bg-gradient-to-b from-[#ffffff] via-[#e0f2fe] to-[#7dd3fc] bg-clip-text text-transparent drop-shadow-[0_0_16px_rgba(125,211,252,0.7)]"
                      : "bg-gradient-to-b from-[#f8fafc] via-[#cbd5e1] to-[#64748b] bg-clip-text text-transparent",
                  )}
                >
                  XỈU
                </span>
                <span className="mt-1 rounded-full border border-sky-300/35 bg-[#09121e] px-2 py-0.5 text-[11px] font-bold tracking-wider text-sky-200 sm:px-3 sm:text-[11px]">
                  3 – 10
                </span>

                <div className="mt-2 w-full space-y-1.5">
                  <div className="rounded-full border border-[#a1783c]/45 bg-[#120906] px-2 py-0.5 font-mono text-[11px] font-semibold text-[#cbd5e1] tabular-nums sm:text-[11.5px]">
                    ×2 {isVi ? "XU" : "PAYOUT"}
                  </div>
                  <div
                    className={cn(
                      "rounded-full border px-2 py-1 font-mono text-[11px] font-bold tabular-nums sm:text-[12px]",
                      phase === "result" && result?.side === "xiu"
                        ? result.won
                          ? "border-emerald-300/80 bg-emerald-950/75 text-emerald-300 shadow-[0_0_12px_rgba(16,185,129,0.45)]"
                          : "border-rose-400/60 bg-rose-950/60 text-rose-300"
                        : selectedSide === "xiu"
                          ? "border-sky-300/70 bg-sky-950/70 text-sky-100"
                          : "border-[#5d3d22]/70 bg-[#1a0d08] text-[#cbb089]",
                    )}
                  >
                    {phase === "result" && result?.side === "xiu"
                      ? result.won
                        ? `+${result.payout}`
                        : `-${result.stake}`
                      : selectedSide === "xiu" && Number.isFinite(parsedBet)
                        ? `${parsedBet}`
                        : "0"}
                  </div>
                </div>
              </button>

              <button
                type="button"
                disabled={phase !== "suspense" && phase !== "betting"}
                onClick={() => {
                  if (phase === "betting" && selectedSide === "xiu" && canBet) {
                    handleGuess("xiu");
                  } else {
                    handleSelectSide("xiu");
                  }
                }}
                className={cn(
                  "mt-2 inline-flex w-full items-center justify-center rounded-full border px-2 py-1 text-[11px] font-extrabold tracking-wider uppercase transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 sm:text-[11px]",
                  selectedSide === "xiu"
                    ? "border-sky-200 bg-gradient-to-b from-sky-200 to-sky-500 text-slate-950 shadow-sm"
                    : "border-[#a1783c]/55 bg-[#2a190d] text-[#e2e8f0] hover:border-sky-300/70",
                )}
              >
                {phase === "betting" && selectedSide === "xiu"
                  ? isVi
                    ? "ĐẶT CƯỢC"
                    : "BET XỈU"
                  : selectedSide === "xiu"
                    ? isVi
                      ? "ĐÃ CHỌN"
                      : "PICKED"
                    : isVi
                      ? "CHỌN XỈU"
                      : "PICK XỈU"}
              </button>
            </div>
          </div>

          {/* Suspense countdown bar when waiting 15s */}
          {phase === "suspense" ? (
            <div className="mx-auto mt-2.5 h-1.5 w-full max-w-[340px] overflow-hidden rounded-full bg-[#0e0704] p-[1px]">
              <div
                className="h-full rounded-full bg-gradient-to-r from-amber-500 via-yellow-300 to-amber-400 transition-[width] duration-1000 ease-linear"
                style={{ width: `${(Math.max(0, countdown) / SUSPENSE_SECONDS) * 100}%` }}
              />
            </div>
          ) : null}

          {/* BOTTOM BEAD ROAD TRACK (Cầu Tài/Xỉu) inside bottom frame rim */}
          <div className="mt-3 flex items-center justify-between gap-2 rounded-full border border-[#8d632d]/65 bg-[#0e0704]/95 px-3 py-1.5 shadow-inner">
            <span className="hidden shrink-0 text-[11px] font-bold tracking-wider text-[#d4af6a] uppercase sm:inline">
              {isVi ? "Cầu phiên" : "Bead Road"}
            </span>
            <div className="flex flex-1 items-center justify-center gap-1.5 overflow-x-auto py-0.5">
              {roadBeads.length === 0 ? (
                <span className="text-[11px] text-[#a68c65]">
                  {isVi ? "Chưa có ván nào — hãy lắc xúc xắc để bắt đầu cầu!" : "Roll dice to start the bead road!"}
                </span>
              ) : (
                roadBeads.map((entry, idx) => {
                  const isTai = entry.result === "tai";
                  const isLatest = idx === roadBeads.length - 1;
                  return (
                    <span
                      key={entry.id}
                      title={`${isTai ? "TÀI" : "XỈU"} · ${entry.sum}`}
                      className={cn(
                        "inline-flex size-4 shrink-0 items-center justify-center rounded-full border text-[11px] font-bold tabular-nums transition-transform sm:size-5",
                        isTai
                          ? "border-amber-500/60 bg-gradient-to-b from-[#2b2016] to-[#080503] text-amber-300 shadow-[inset_0_1px_2px_rgba(255,215,120,0.25)]"
                          : "border-white/80 bg-gradient-to-b from-[#ffffff] to-[#cbd5e1] text-slate-900 shadow-[0_0_6px_rgba(255,255,255,0.4)]",
                        isLatest && "ring-2 ring-amber-400/80 ring-offset-1 ring-offset-[#0e0704]",
                      )}
                    >
                      {entry.sum}
                    </span>
                  );
                })
              )}
            </div>
            <button
              type="button"
              disabled={phase !== "idle" && phase !== "result"}
              onClick={() => setSession({ rounds: 0, wins: 0, net: 0 })}
              title={isVi ? "Đặt lại thống kê phiên" : "Reset session"}
              className="hidden size-6 shrink-0 items-center justify-center rounded-full border border-[#d8b068]/60 bg-[#1c1008] text-[#f5d58e] hover:border-amber-300 disabled:opacity-40 sm:inline-flex"
            >
              <RotateCcw className="size-3" />
            </button>
          </div>
        </div>
      </div>

      {/* CHIP BAR (8 metallic stake chips + custom input) */}
      <div className="relative z-10 mt-3 flex flex-wrap items-center justify-center gap-1.5 sm:gap-2">
        {CHIP_VALUES.map((amount) => {
          const disabled = !canAdjustStake || amount > coins;
          const active = parsedBet === amount;
          return (
            <button
              key={amount}
              type="button"
              disabled={disabled}
              onClick={() => setBetText(String(amount))}
              className={cn(
                "min-w-[42px] rounded-xl border px-2 py-1.5 font-mono text-[11px] font-bold tabular-nums shadow-md transition-all active:scale-95 disabled:cursor-not-allowed sm:min-w-[54px] sm:px-3 sm:text-[12px]",
                active
                  ? "border-amber-300 bg-gradient-to-b from-amber-300 to-amber-600 text-amber-950 shadow-[0_0_12px_rgba(251,191,36,0.5)]"
                  : "border-[#9f763d]/70 bg-gradient-to-b from-[#332215] to-[#170e08] text-[#f3e1bd] hover:border-amber-400/75",
                disabled && "opacity-40",
              )}
            >
              {amount}
            </button>
          );
        })}

        <div className="flex items-center gap-1 rounded-xl border border-[#9f763d]/70 bg-[#150c07] px-2 py-1">
          <label
            htmlFor="tai-xiu-bet"
            className="inline-flex items-center text-[11px] font-semibold text-[#c9ae82]"
          >
            <Coins className="size-3.5" aria-hidden="true" />
          </label>
          <input
            id="tai-xiu-bet"
            type="number"
            min={TAI_XIU_MIN_BET}
            max={Math.max(TAI_XIU_MIN_BET, coins)}
            step={1}
            inputMode="numeric"
            disabled={!canAdjustStake}
            value={betText}
            onChange={(event) => setBetText(event.target.value)}
            aria-label={isVi ? "Số xu cược tùy chỉnh" : "Custom coin stake"}
            className="w-14 bg-transparent text-right font-mono text-[11.5px] font-bold text-[#fde68a] tabular-nums outline-none disabled:opacity-45"
          />
        </div>
      </div>

      {/* Validation message */}
      {(phase === "betting" || phase === "suspense") && betTooHigh ? (
        <p className="relative z-10 mt-2 text-center text-[11px] font-semibold text-rose-400">
          {isVi
            ? `Bạn chỉ có ${coins} — hãy chọn mức cược thấp hơn.`
            : `You only have ${coins} — choose a lower stake.`}
        </p>
      ) : null}
      {(phase === "betting" || phase === "suspense") && !betTooHigh && betTooLow ? (
        <p className="relative z-10 mt-2 text-center text-[11px] font-semibold text-rose-400">
          {isVi
            ? "Tiền cược phải là số nguyên từ 1 trở lên."
            : "Stake must be a whole number of at least 1."}
        </p>
      ) : null}

      {/* BOTTOM 3 GLOSSY PILL BUTTONS: [ALL-IN] [ĐẶT CƯỢC / LẮC XÚC XẮC] [HỦY] */}
      <div className="relative z-10 mt-3 grid grid-cols-3 gap-2 sm:mx-auto sm:max-w-[520px] sm:gap-3">
        <button
          type="button"
          disabled={!canAdjustStake || coins < TAI_XIU_MIN_BET}
          onClick={() => setBetText(String(coins))}
          className="rounded-full border border-fuchsia-300/60 bg-gradient-to-b from-[#9333ea] via-[#6b21a8] to-[#3b0764] px-3 py-2 text-[11.5px] font-extrabold tracking-wider text-white uppercase shadow-[0_6px_16px_rgba(147,51,234,0.4),inset_0_2px_3px_rgba(255,255,255,0.4)] transition-all hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:py-2.5 sm:text-[13px]"
        >
          ALL-IN
        </button>

        <button
          type="button"
          disabled={
            phase === "idle" || phase === "result"
              ? !canStart
              : phase === "betting"
                ? !canBet || !selectedSide
                : phase === "revealing"
                  ? isFlingingBowl
                  : true
          }
          onClick={handleConfirmOrPrimary}
          className={cn(
            "rounded-full border px-3 py-2 text-[11.5px] font-black tracking-wider uppercase shadow-[0_6px_18px_rgba(245,158,11,0.45),inset_0_2px_3px_rgba(255,255,255,0.55)] transition-all active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 sm:py-2.5 sm:text-[13px]",
            "border-amber-200 bg-gradient-to-b from-[#fde68a] via-[#d97706] to-[#78350f] text-amber-950 hover:brightness-110",
          )}
        >
          {phase === "idle"
            ? isVi
              ? "LẮC XÚC XẮC"
              : "ROLL DICE"
            : phase === "result"
              ? autoAdvanceSec > 0
                ? `${autoAdvanceSec}s`
                : isVi
                  ? "VÁN MỚI"
                  : "NEW ROUND"
              : phase === "dropping" || phase === "covering"
                ? isVi
                  ? "ĐANG LẮC..."
                  : "ROLLING..."
                : phase === "suspense"
                  ? isVi
                    ? `CHỜ ${countdown}s`
                    : `WAIT ${countdown}s`
                  : phase === "revealing"
                    ? isVi
                      ? "MỞ HẾT BÁT"
                      : "OPEN BOWL"
                    : isVi
                      ? "ĐẶT CƯỢC"
                      : "PLACE BET"}
        </button>

        <button
          type="button"
          disabled={
            phase === "dropping" ||
            phase === "covering" ||
            phase === "revealing" ||
            ((phase === "idle" || phase === "result") && session.rounds === 0)
          }
          onClick={handleCancelSelection}
          className="rounded-full border border-rose-300/50 bg-gradient-to-b from-[#be123c] via-[#881337] to-[#4c0519] px-3 py-2 text-[11.5px] font-extrabold tracking-wider text-rose-50 uppercase shadow-[0_6px_16px_rgba(190,18,60,0.4),inset_0_2px_3px_rgba(255,255,255,0.35)] transition-all hover:brightness-110 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:py-2.5 sm:text-[13px]"
        >
          {phase === "idle" || phase === "result"
            ? isVi
              ? "ĐẶT LẠI"
              : "RESET"
            : isVi
              ? "HỦY"
              : "CANCEL"}
        </button>
      </div>

      {coins < TAI_XIU_MIN_BET && (phase === "idle" || phase === "result") ? (
        <p className="relative z-10 mt-2 text-center text-[11px] font-medium text-amber-300">
          {isVi
            ? "Bạn chưa đủ xu. Hoàn thành công việc hoặc mở rương để nhận thêm."
            : "Not enough coins. Finish tasks or open crates to earn more."}
        </p>
      ) : null}

      {/* Inline contextual drawers opened by the perimeter medallion buttons */}
      {activeDrawer !== "none" ? (
        <div className="relative z-10 mt-3 rounded-2xl border border-[#b68947]/50 bg-[#140b07]/95 p-3 text-[11.5px] text-[#f3e1bd]">
          <div className="flex items-center justify-between gap-2 border-b border-[#b68947]/25 pb-1.5">
            <span className="inline-flex items-center gap-1.5 font-bold text-amber-300">
              {activeDrawer === "rules" ? (
                <HelpCircle className="size-3.5" aria-hidden="true" />
              ) : activeDrawer === "roadmap" ? (
                <Activity className="size-3.5" aria-hidden="true" />
              ) : activeDrawer === "stats" ? (
                <Trophy className="size-3.5" aria-hidden="true" />
              ) : (
                <ScrollText className="size-3.5" aria-hidden="true" />
              )}
              <span>
                {activeDrawer === "rules"
                  ? isVi
                    ? "Luật chơi Xúc Xắc May Rủi"
                    : "Lucky Dice Rules"
                  : activeDrawer === "roadmap"
                    ? isVi
                      ? "Bảng Soi Cầu Tài / Xỉu"
                      : "Tài / Xỉu Roadmap"
                    : activeDrawer === "stats"
                      ? isVi
                        ? "Thống Kê Phiên Chơi"
                        : "Session Statistics"
                      : isVi
                        ? "Lịch Sử Kết Quả Chi Tiết"
                        : "Detailed Result History"}
              </span>
            </span>
            <button
              type="button"
              onClick={() => setActiveDrawer("none")}
              className="rounded-full border border-[#b68947]/40 px-2 py-0.5 text-[11px] text-[#e7cf9e] hover:bg-white/10"
            >
              {isVi ? "Đóng" : "Close"}
            </button>
          </div>

          {activeDrawer === "rules" ? (
            <p className="mt-2 leading-relaxed text-[#dfd0b4]">
              {isVi
                ? "Bấm “LẮC XÚC XẮC” (hoặc chạm vào đĩa tròn ở giữa): 3 viên xúc xắc đỏ sẽ đổ thẳng từ trên xuống đĩa, bát úp từ trên xuống đậy kín trong 15 giây. Sau khi mở cửa cược, chọn TÀI (11–18) hoặc XỈU (3–10), chọn chip xu và bấm ĐẶT CƯỢC để mở bát. Vừa đặt cược là số xu cược bị trừ ngay khỏi ví; đoán đúng được cộng lại ×2 số cược (vốn + lãi), đoán sai mất số xu đã đặt. Đã đăng nhập: xu đồng bộ theo tài khoản trên mọi thiết bị. Chưa đăng nhập: xu lưu trong trình duyệt này; trên Android, web trong WebView đồng bộ với app trên cùng điện thoại."
                : "Click Roll (or tap the dish): 3 red dice pour straight down from above, the top-down bowl covers them for 15s. Once betting opens, pick TÀI (11–18) or XỈU (3–10), choose your chips, and press Place Bet to lift the bowl. Your stake leaves the wallet the moment you bet, and a right guess credits ×2 the stake back (stake + winnings). Signed in: coins sync with your account on every device. Signed out: coins stay in this browser; on Android, the web page in the WebView syncs with the app on the same phone."}
            </p>
          ) : null}

          {activeDrawer === "stats" ? (
            <div className="mt-2 grid grid-cols-3 gap-2 text-center font-mono tabular-nums">
              <div className="rounded-xl border border-[#b68947]/30 bg-[#1d110b] p-2">
                <span className="block text-[11px] text-[#bfa780]">{isVi ? "Số ván" : "Rounds"}</span>
                <span className="text-[14px] font-bold text-white">{session.rounds}</span>
              </div>
              <div className="rounded-xl border border-[#b68947]/30 bg-[#1d110b] p-2">
                <span className="block text-[11px] text-[#bfa780]">{isVi ? "Thắng" : "Wins"}</span>
                <span className="text-[14px] font-bold text-emerald-400">{session.wins}</span>
              </div>
              <div className="rounded-xl border border-[#b68947]/30 bg-[#1d110b] p-2">
                <span className="block text-[11px] text-[#bfa780]">{isVi ? "Lãi ròng" : "Net"}</span>
                <span
                  className={cn(
                    "inline-flex items-center gap-1 text-[14px] font-bold",
                    session.net >= 0 ? "text-amber-300" : "text-rose-400",
                  )}
                >
                  {session.net > 0 ? `+${session.net}` : session.net}
                  <Coins className="size-3" aria-hidden="true" />
                </span>
              </div>
            </div>
          ) : null}

          {activeDrawer === "roadmap" ? (
            <div className="mt-2 flex items-center justify-between gap-3">
              <span>
                {isVi
                  ? `Tài: ${taiCount} ván (${history.length ? Math.round((taiCount / history.length) * 100) : 0}%)`
                  : `Tài: ${taiCount}`}
              </span>
              <span>
                {isVi
                  ? `Xỉu: ${xiuCount} ván (${history.length ? Math.round((xiuCount / history.length) * 100) : 0}%)`
                  : `Xỉu: ${xiuCount}`}
              </span>
              <span className="text-[#bfa780]">{isVi ? `${history.length} ván lưu` : `${history.length} saved`}</span>
            </div>
          ) : null}

          {activeDrawer === "history" ? (
            history.length === 0 ? (
              <p className="mt-2 text-[#bfa780]">
                {isVi ? "Chưa có ván nào được ghi lại." : "No finished rounds yet."}
              </p>
            ) : (
              <div className="mt-2 flex flex-wrap gap-1.5">
                {history.map((entry) => (
                  <span
                    key={entry.id}
                    className={cn(
                      "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums",
                      entry.result === "tai"
                        ? "border-amber-400/45 bg-amber-950/60 text-amber-300"
                        : "border-sky-300/45 bg-slate-900/80 text-sky-200",
                    )}
                  >
                    {entry.result === "tai" ? "TÀI" : "XỈU"} · {entry.sum}
                  </span>
                ))}
              </div>
            )
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
