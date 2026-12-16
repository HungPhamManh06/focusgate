export const GAME_LOOP_STORAGE_KEY = "focusgate:game-loop:v1";
export const GAME_LOOP_UPDATED_EVENT = "focusgate:game-loop-updated";

export interface DailyChestReward {
  day: number; // 1..7
  coins: number;
  bonusTagVi: string;
  bonusTagEn: string;
  emoji: string;
  grantsShield?: boolean;
  grantsXpBuff?: boolean;
}

export const DAILY_CHEST_SCHEDULE: readonly DailyChestReward[] = [
  { day: 1, coins: 20, bonusTagVi: "+20 Xu Kỷ Luật", bonusTagEn: "+20 Discipline Coins", emoji: "🎁" },
  { day: 2, coins: 30, bonusTagVi: "+30 Xu Kỷ Luật", bonusTagEn: "+30 Discipline Coins", emoji: "🪙" },
  { day: 3, coins: 25, bonusTagVi: "🛡️ Khiên Giữ Chuỗi + 25 Xu", bonusTagEn: "🛡️ Streak Shield + 25 Coins", emoji: "🛡️", grantsShield: true },
  { day: 4, coins: 35, bonusTagVi: "⚡ Buff x1.5 XP + 35 Xu", bonusTagEn: "⚡ x1.5 XP Buff + 35 Coins", emoji: "⚡", grantsXpBuff: true },
  { day: 5, coins: 45, bonusTagVi: "+45 Xu Kỷ Luật", bonusTagEn: "+45 Discipline Coins", emoji: "💎" },
  { day: 6, coins: 60, bonusTagVi: "🎁 Hộp Bí Ẩn + 60 Xu", bonusTagEn: "🎁 Mystery Crate + 60 Coins", emoji: "✨" },
  { day: 7, coins: 120, bonusTagVi: "👑 Rương Huyền Thoại + 120 Xu", bonusTagEn: "👑 Legendary Crate + 120 Coins", emoji: "👑", grantsShield: true, grantsXpBuff: true },
];

export interface RoomDecorItem {
  id: string;
  emoji: string;
  nameVi: string;
  nameEn: string;
  cost: number;
  slot: "sky" | "wall" | "desk" | "floor";
}

export const SANCTUARY_DECOR_CATALOG: readonly RoomDecorItem[] = [
  { id: "bonsai", emoji: "🪴", nameVi: "Cây Bonsai Thiền", nameEn: "Zen Bonsai", cost: 30, slot: "desk" },
  { id: "matcha", emoji: "🍵", nameVi: "Ấm Trà Matcha", nameEn: "Matcha Tea Set", cost: 35, slot: "desk" },
  { id: "neon", emoji: "💡", nameVi: "Đèn Neon Tím", nameEn: "Violet Neon Lamp", cost: 50, slot: "wall" },
  { id: "rain", emoji: "🌧️", nameVi: "Cửa Sổ Mưa Rơi", nameEn: "Rainy Window", cost: 60, slot: "sky" },
  { id: "cat", emoji: "🐱", nameVi: "Mèo Ngủ Gật", nameEn: "Sleepy Desk Cat", cost: 75, slot: "floor" },
  { id: "dualscreen", emoji: "💻", nameVi: "Góc Code Dual-Screen", nameEn: "Dual-Screen Rig", cost: 90, slot: "desk" },
  { id: "trophy", emoji: "🏆", nameVi: "Cúp Pha Lê", nameEn: "Crystal Trophy", cost: 110, slot: "wall" },
  { id: "galaxy", emoji: "🌌", nameVi: "Trời Dải Ngân Hà", nameEn: "Galaxy Ceiling", cost: 140, slot: "sky" },
];

export interface GateBuddyStage {
  level: 1 | 2 | 3 | 4;
  nameVi: string;
  nameEn: string;
  badgeEmoji: string;
  minActions: number;
  nextActions: number | null;
}

export const GATEBUDDY_STAGES: readonly GateBuddyStage[] = [
  { level: 1, nameVi: "Hạt Mầm Kỷ Luật", nameEn: "Focus Sprout", badgeEmoji: "🌱", minActions: 0, nextActions: 5 },
  { level: 2, nameVi: "Tập Sự Tập Trung", nameEn: "Deep Apprentice", badgeEmoji: "⚡", minActions: 5, nextActions: 15 },
  { level: 3, nameVi: "Hiệp Sĩ Tập Trung", nameEn: "Focus Knight", badgeEmoji: "🛡️", minActions: 15, nextActions: 35 },
  { level: 4, nameVi: "Huyền Thoại Kỷ Luật", nameEn: "Discipline Legend", badgeEmoji: "👑", minActions: 35, nextActions: null },
];

export interface ComboTier {
  count: number;
  multiplier: number;
  labelVi: string;
  labelEn: string;
}

export interface GameLoopState {
  coins: number;
  totalActions: number;
  chestDay: number; // 1..7 next claimable day
  lastChestClaimIso: string | null;
  lastVisitIso: string | null;
  streakShields: number;
  xpBuffActive: boolean;
  restedBuffActive: boolean;
  restedDismissedIso: string | null;
  comboDateIso: string | null;
  comboCount: number;
  ownedDecorIds: string[];
  activeDecorIds: string[];
}

export function createDefaultGameLoopState(): GameLoopState {
  return {
    coins: 25,
    totalActions: 0,
    chestDay: 1,
    lastChestClaimIso: null,
    lastVisitIso: null,
    streakShields: 0,
    xpBuffActive: false,
    restedBuffActive: false,
    restedDismissedIso: null,
    comboDateIso: null,
    comboCount: 0,
    ownedDecorIds: [],
    activeDecorIds: [],
  };
}

export function getComboTier(comboCount: number): ComboTier {
  if (comboCount >= 5) return { count: comboCount, multiplier: 2.0, labelVi: "Bất Bại", labelEn: "Unstoppable" };
  if (comboCount === 4) return { count: comboCount, multiplier: 1.5, labelVi: "Bùng Nổ", labelEn: "Rampage" };
  if (comboCount === 3) return { count: comboCount, multiplier: 1.3, labelVi: "Triple", labelEn: "Triple" };
  if (comboCount === 2) return { count: comboCount, multiplier: 1.15, labelVi: "Double", labelEn: "Double" };
  return { count: Math.max(0, comboCount), multiplier: 1.0, labelVi: "Khởi Động", labelEn: "First Blood" };
}

export function getGateBuddyStage(totalActions: number): GateBuddyStage {
  const safe = Math.max(0, totalActions);
  let current = GATEBUDDY_STAGES[0]!;
  for (const stage of GATEBUDDY_STAGES) {
    if (safe >= stage.minActions) current = stage;
  }
  return current;
}

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T12:00:00Z`);
  const b = Date.parse(`${toIso}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export function syncDailyVisit(state: GameLoopState, todayIso: string): GameLoopState {
  const next: GameLoopState = { ...state };
  if (next.comboDateIso !== todayIso) {
    next.comboDateIso = todayIso;
    next.comboCount = 0;
  }
  if (next.lastVisitIso && next.lastVisitIso !== todayIso) {
    const gap = daysBetweenIso(next.lastVisitIso, todayIso);
    if (gap >= 2 && next.restedDismissedIso !== todayIso) {
      next.restedBuffActive = true;
    }
  }
  next.lastVisitIso = todayIso;
  return next;
}

export function canClaimDailyChest(state: GameLoopState, todayIso: string): boolean {
  return state.lastChestClaimIso !== todayIso;
}

export function claimDailyChest(
  state: GameLoopState,
  todayIso: string,
): { state: GameLoopState; reward: DailyChestReward | null } {
  if (!canClaimDailyChest(state, todayIso)) {
    return { state, reward: null };
  }
  const dayIndex = ((Math.max(1, state.chestDay) - 1) % DAILY_CHEST_SCHEDULE.length);
  const reward = DAILY_CHEST_SCHEDULE[dayIndex]!;
  const nextDay = dayIndex + 2 > DAILY_CHEST_SCHEDULE.length ? 1 : dayIndex + 2;
  const nextState: GameLoopState = {
    ...state,
    coins: state.coins + reward.coins,
    chestDay: nextDay,
    lastChestClaimIso: todayIso,
    streakShields: state.streakShields + (reward.grantsShield ? 1 : 0),
    xpBuffActive: state.xpBuffActive || Boolean(reward.grantsXpBuff),
  };
  return { state: nextState, reward };
}

export interface ActionRewardResult {
  state: GameLoopState;
  coinsEarned: number;
  bossDamage: number;
  isCrit: boolean;
  combo: ComboTier;
  usedRestedBuff: boolean;
}

export function recordGameAction(
  state: GameLoopState,
  todayIso: string,
  baseCoins: number,
  randomRoll = Math.random(),
): ActionRewardResult {
  const sameDay = state.comboDateIso === todayIso;
  const nextComboCount = sameDay ? state.comboCount + 1 : 1;
  const combo = getComboTier(nextComboCount);
  const isCrit = randomRoll < 0.25;
  const usedRestedBuff = state.restedBuffActive;
  const buffMult = (usedRestedBuff ? 1.5 : 1.0) * (isCrit ? 2.0 : 1.0);
  const coinsEarned = Math.max(5, Math.round(baseCoins * combo.multiplier * buffMult));
  const bossDamage = Math.max(25, Math.round(baseCoins * 10 * combo.multiplier * (isCrit ? 1.8 : 1.0)));

  const nextState: GameLoopState = {
    ...state,
    coins: state.coins + coinsEarned,
    totalActions: state.totalActions + 1,
    comboDateIso: todayIso,
    comboCount: nextComboCount,
    restedBuffActive: false,
    lastVisitIso: todayIso,
  };

  return {
    state: nextState,
    coinsEarned,
    bossDamage,
    isCrit,
    combo,
    usedRestedBuff,
  };
}

export function buyOrToggleDecor(
  state: GameLoopState,
  decorId: string,
): { state: GameLoopState; status: "bought" | "equipped" | "unequipped" | "insufficient" | "invalid" } {
  const item = SANCTUARY_DECOR_CATALOG.find((d) => d.id === decorId);
  if (!item) return { state, status: "invalid" };

  if (state.ownedDecorIds.includes(decorId)) {
    const isActive = state.activeDecorIds.includes(decorId);
    const nextActive = isActive
      ? state.activeDecorIds.filter((id) => id !== decorId)
      : [...state.activeDecorIds, decorId];
    return {
      state: { ...state, activeDecorIds: nextActive },
      status: isActive ? "unequipped" : "equipped",
    };
  }

  if (state.coins < item.cost) {
    return { state, status: "insufficient" };
  }

  return {
    state: {
      ...state,
      coins: state.coins - item.cost,
      ownedDecorIds: [...state.ownedDecorIds, decorId],
      activeDecorIds: [...state.activeDecorIds, decorId],
    },
    status: "bought",
  };
}

export function loadGameLoopState(todayIso: string): GameLoopState {
  if (typeof window === "undefined") return createDefaultGameLoopState();
  try {
    const raw = window.localStorage.getItem(GAME_LOOP_STORAGE_KEY);
    const base = raw
      ? { ...createDefaultGameLoopState(), ...(JSON.parse(raw) as Partial<GameLoopState>) }
      : createDefaultGameLoopState();
    const synced = syncDailyVisit(base, todayIso);
    window.localStorage.setItem(GAME_LOOP_STORAGE_KEY, JSON.stringify(synced));
    return synced;
  } catch {
    return createDefaultGameLoopState();
  }
}

export function saveGameLoopState(next: GameLoopState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(GAME_LOOP_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(GAME_LOOP_UPDATED_EVENT, { detail: next }));
  } catch {
    // ignore storage errors
  }
}
