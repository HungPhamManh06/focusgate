declare global {
  interface Window {
    FocusGateNative?: {
      onCoinsChanged?: (coins: number, updatedAtMs: number) => void;
    };
  }
}

export const GAME_LOOP_STORAGE_KEY = "focusgate:game-loop:v1";
export const GAME_LOOP_COINS_SYNC_KEY = "focusgate:game-loop:coins-sync:v1";
export const GAME_LOOP_UPDATED_EVENT = "focusgate:game-loop-updated";
export const GAME_ACTION_EVENT = "focusgate:game-action-event";

export type RpgStatKey = "int" | "str" | "wis" | "cre";
export type LootRarity = "common" | "rare" | "epic" | "legendary";
export type RoomTheme3DId = "classic" | "cyberpunk" | "kyoto";
export type SkillBranchId = "discipline" | "scholar" | "architect";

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

export interface LootRelicItem {
  id: "holo_globe" | "katana_stand" | "floating_crystal" | "gold_dumbbell";
  emoji: string;
  nameVi: string;
  nameEn: string;
  rarity: LootRarity;
  slotVi: string;
  slotEn: string;
}

export const LOOT_EXCLUSIVE_RELICS: readonly LootRelicItem[] = [
  {
    id: "holo_globe",
    emoji: "🌐",
    nameVi: "Quả Cầu Hologram 3D",
    nameEn: "3D Hologram Globe",
    rarity: "rare",
    slotVi: "Bàn học 3D",
    slotEn: "3D Study Desk",
  },
  {
    id: "katana_stand",
    emoji: "⚔️",
    nameVi: "Giá Kiếm Katana Mini",
    nameEn: "Mini Katana Rack",
    rarity: "epic",
    slotVi: "Tường xanh 3D",
    slotEn: "3D Blue Wall",
  },
  {
    id: "floating_crystal",
    emoji: "🔮",
    nameVi: "Tinh Thể Pha Lê Bay",
    nameEn: "Levitating Arcane Crystal",
    rarity: "epic",
    slotVi: "Lơ lửng trên kệ",
    slotEn: "Floating above shelf",
  },
  {
    id: "gold_dumbbell",
    emoji: "🏋️",
    nameVi: "Tạ Đơn Vàng 24K",
    nameEn: "24K Gold Dumbbells",
    rarity: "legendary",
    slotVi: "Góc tập Gym 3D",
    slotEn: "3D Home Gym",
  },
];

export interface SkillNodeSpec {
  id:
    | "crit_mastery"
    | "lucky_hands"
    | "boss_slayer"
    | "morning_rush"
    | "deep_mind"
    | "bounty_hunter"
    | "theme_cyberpunk"
    | "theme_kyoto"
    | "drone_ally";
  branch: SkillBranchId;
  emoji: string;
  nameVi: string;
  nameEn: string;
  descVi: string;
  descEn: string;
  costSp: number;
  requires?: SkillNodeSpec["id"];
}

export const SKILL_TREE_NODES: readonly SkillNodeSpec[] = [
  // Discipline branch
  {
    id: "crit_mastery",
    branch: "discipline",
    emoji: "⚡",
    nameVi: "Chí Mạng Sắc Bén",
    nameEn: "Sharp Criticals",
    descVi: "Tăng tỷ lệ nổ CRIT ×2 từ 25% lên 38%.",
    descEn: "Boosts CRIT ×2 chance from 25% to 38%.",
    costSp: 1,
  },
  {
    id: "lucky_hands",
    branch: "discipline",
    emoji: "🎲",
    nameVi: "Bàn Tay Vàng",
    nameEn: "Golden Hands",
    descVi: "Tăng +15% tỷ lệ rơi Hòm Chiến Lợi Phẩm sau mỗi task.",
    descEn: "+15% Loot Crate drop rate after completing tasks.",
    costSp: 1,
    requires: "crit_mastery",
  },
  {
    id: "boss_slayer",
    branch: "discipline",
    emoji: "🗡️",
    nameVi: "Sát Thủ Boss",
    nameEn: "Boss Slayer",
    descVi: "Tăng +30% sát thương lên Boss Ngày mỗi lần hoàn thành việc.",
    descEn: "+30% damage dealt to Daily Boss on every action.",
    costSp: 2,
    requires: "lucky_hands",
  },
  // Scholar branch
  {
    id: "morning_rush",
    branch: "scholar",
    emoji: "🌅",
    nameVi: "Khởi Đầu Sáng",
    nameEn: "Morning Rush",
    descVi: "+25% Xu Kỷ Luật cho các việc hoàn thành trước 12:00 trưa.",
    descEn: "+25% Discipline Coins for tasks done before noon.",
    costSp: 1,
  },
  {
    id: "deep_mind",
    branch: "scholar",
    emoji: "🧠",
    nameVi: "Tư Duy Sâu",
    nameEn: "Deep Mind",
    descVi: "+30% điểm chỉ số INT & WIS mỗi khi học tập hoặc focus.",
    descEn: "+30% INT & WIS stat gain on study and focus.",
    costSp: 1,
    requires: "morning_rush",
  },
  {
    id: "bounty_hunter",
    branch: "scholar",
    emoji: "📜",
    nameVi: "Thợ Săn Hợp Đồng",
    nameEn: "Bounty Hunter",
    descVi: "+40% Xu thưởng khi hoàn thành Nhiệm Vụ Chớp Nhoáng.",
    descEn: "+40% bonus coins from Flash Bounties.",
    costSp: 2,
    requires: "deep_mind",
  },
  // 3D Sanctuary Architect branch
  {
    id: "theme_cyberpunk",
    branch: "architect",
    emoji: "🌆",
    nameVi: "Ánh Sáng Cyberpunk",
    nameEn: "Cyberpunk Neon Room",
    descVi: "Mở khoá bộ ánh sáng phòng 3D Cyberpunk Neon Tím-Cyan.",
    descEn: "Unlocks the Cyberpunk Neon 3D room lighting preset.",
    costSp: 1,
  },
  {
    id: "theme_kyoto",
    branch: "architect",
    emoji: "🏮",
    nameVi: "Thiền Viện Kyoto",
    nameEn: "Zen Kyoto Gold Room",
    descVi: "Mở khoá bộ ánh sáng phòng 3D gỗ ấm & đèn lồng hổ phách.",
    descEn: "Unlocks the warm Zen Kyoto Gold 3D lighting preset.",
    costSp: 1,
    requires: "theme_cyberpunk",
  },
  {
    id: "drone_ally",
    branch: "architect",
    emoji: "🛸",
    nameVi: "Drone Đồng Hành 3D",
    nameEn: "3D Companion Drone",
    descVi: "Triệu hồi 1 mini-drone phát sáng bay xoay quanh GateBuddy!",
    descEn: "Summons a glowing 3D mini-drone orbiting GateBuddy!",
    costSp: 2,
    requires: "theme_kyoto",
  },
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

export interface DailyBossSpec {
  id: string;
  emoji: string;
  nameVi: string;
  nameEn: string;
  titleVi: string;
  titleEn: string;
  baseHp: number;
}

export const DAILY_BOSS_ROSTER: readonly DailyBossSpec[] = [
  { id: "procrastinator", emoji: "🦥", nameVi: "Quái Vật Trì Hoãn", nameEn: "Procrastination Beast", titleVi: "Kẻ Cắp 5 Phút Nữa", titleEn: "Thief of 'Five More Minutes'", baseHp: 520 },
  { id: "doomscroller", emoji: "📱", nameVi: "Bóng Ma Lướt Mạng", nameEn: "Doomscroll Phantom", titleVi: "Chúa Tể Feed Vô Tận", titleEn: "Lord of Endless Feeds", baseHp: 600 },
  { id: "distraction_lord", emoji: "👾", nameVi: "Tướng Quân Xao Nhãng", nameEn: "General Distraction", titleVi: "Kẻ Phá Vỡ Dòng Chảy", titleEn: "Breaker of Flow State", baseHp: 680 },
  { id: "deadline_dragon", emoji: "🐉", nameVi: "Rồng Deadline", nameEn: "Deadline Dragon", titleVi: "Hơi Thở Cuối Ngày", titleEn: "Breath of Midnight", baseHp: 760 },
  { id: "multitask_hydra", emoji: "🐙", nameVi: "Ác Mộng Đa Nhiệm", nameEn: "Multitask Hydra", titleVi: "100 Tab Đang Mở", titleEn: "100 Open Browser Tabs", baseHp: 640 },
  { id: "snooze_tyrant", emoji: "⏰", nameVi: "Bạo Chúa Ngủ Nướng", nameEn: "Snooze Tyrant", titleVi: "Kẻ Nuốt Chửng Buổi Sáng", titleEn: "Devourer of Mornings", baseHp: 560 },
];

export interface DailyBossState {
  dateIso: string;
  bossId: string;
  hp: number;
  maxHp: number;
  defeated: boolean;
}

export interface UnopenedLootCrate {
  id: string;
  rarity: LootRarity;
  sourceVi: string;
  sourceEn: string;
  createdAtMs: number;
}

export interface OpenedLootReward {
  rarity: LootRarity;
  coins: number;
  grantsShield?: boolean;
  grantsXpBuff?: boolean;
  relic?: LootRelicItem;
}

export interface FlashBountyState {
  dateIso: string;
  titleVi: string;
  titleEn: string;
  targetActions: number;
  progress: number;
  rewardCoins: number;
  rewardRarity: LootRarity;
  durationMinutes: number;
  startedAtMs: number | null;
  expiresAtMs: number | null;
  completed: boolean;
}

export interface RpgStatsState {
  int: number;
  str: number;
  wis: number;
  cre: number;
}

export interface StatLogEntry {
  stat: RpgStatKey;
  delta: number;
  title: string;
  atMs: number;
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
  // v91.0 Full RPG Systems
  stats: RpgStatsState;
  recentStatLogs: StatLogEntry[];
  dailyBoss: DailyBossState | null;
  bossesDefeated: number;
  unopenedCrates: UnopenedLootCrate[];
  ownedRelicIds: string[];
  activeRelicIds: string[];
  skillPoints: number;
  unlockedSkills: string[];
  activeRoomTheme: RoomTheme3DId;
  flashBounty: FlashBountyState | null;
}

export interface GameActionEventDetail {
  stat: RpgStatKey;
  statDelta: number;
  taskTitle: string;
  coinsEarned: number;
  bossDamage: number;
  isCrit: boolean;
  isUltimate: boolean;
  bossDefeated: boolean;
  droppedCrate: UnopenedLootCrate | null;
  flashBountyCompleted: boolean;
  atMs: number;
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
    stats: { int: 0, str: 0, wis: 0, cre: 0 },
    recentStatLogs: [],
    dailyBoss: null,
    bossesDefeated: 0,
    unopenedCrates: [],
    ownedRelicIds: [],
    activeRelicIds: [],
    skillPoints: 1, // Start with 1 welcome SP so the user can experience Skill Tree right away!
    unlockedSkills: [],
    activeRoomTheme: "classic",
    flashBounty: null,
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

export function classifyTaskStat(title: string, isFocusSession = false): RpgStatKey {
  const s = title.toLowerCase();
  if (
    /(gym|tạ|tập|chạy|run|workout|pushup|cardio|thể dục|thể thao|bơi|swim|yoga|ngủ|sleep|uống nước|walk|bước|squat|plank|hít đất)/i.test(
      s,
    )
  ) {
    return "str";
  }
  if (
    /(thiết kế|design|viết|write|blog|video|edit|vẽ|draw|nhạc|music|dự án|project|content|slide|pitch|build|\bui\b|\bux\b|idea|sáng tạo|\bart\b)/i.test(
      s,
    )
  ) {
    return "cre";
  }
  if (
    /(học|code|lập trình|đọc|sách|study|read|math|toán|tiếng anh|english|ielts|toeic|bài tập|ôn tập|ôn thi|exam|course|lab|debug|algorithm|\bdev\b|research)/i.test(
      s,
    )
  ) {
    return "int";
  }
  return isFocusSession ? "wis" : "wis";
}

export function getStatLevel(xp: number): { level: number; currentXp: number; nextLevelXp: number; pct: number } {
  const safe = Math.max(0, Math.floor(xp));
  const perLevel = 20;
  const level = Math.floor(safe / perLevel) + 1;
  const currentXp = safe % perLevel;
  return {
    level,
    currentXp,
    nextLevelXp: perLevel,
    pct: Math.round((currentXp / perLevel) * 100),
  };
}

export function getHunterTitle(
  stats: RpgStatsState,
  totalActions: number,
): { titleVi: string; titleEn: string; badge: string } {
  const totalStat = stats.int + stats.str + stats.wis + stats.cre;
  if (totalActions < 3 && totalStat < 10) {
    return { titleVi: "Tân Binh Thức Tỉnh", titleEn: "Awakened Rookie", badge: "🌱" };
  }
  const entries: Array<[RpgStatKey, number]> = [
    ["int", stats.int],
    ["str", stats.str],
    ["wis", stats.wis],
    ["cre", stats.cre],
  ];
  entries.sort((a, b) => b[1] - a[1]);
  const top = entries[0]!;
  const second = entries[1]!;
  if (top[1] > 0 && second[1] >= top[1] * 0.8 && totalActions >= 12) {
    return { titleVi: "Kiến Trúc Sư Toàn Năng", titleEn: "Omni-Architect", badge: "👑" };
  }
  if (top[0] === "int") {
    return { titleVi: "Học Giả Bóng Đêm", titleEn: "Shadow Scholar", badge: "🧠" };
  }
  if (top[0] === "str") {
    return { titleVi: "Chiến Binh Sắt", titleEn: "Iron Vanguard", badge: "💪" };
  }
  if (top[0] === "cre") {
    return { titleVi: "Nghệ Nhân Kiến Tạo", titleEn: "Master Creator", badge: "🎨" };
  }
  return { titleVi: "Hộ Vệ Kỷ Luật", titleEn: "Discipline Guardian", badge: "🛡️" };
}

export function getDailyBossSpecForDate(todayIso: string): DailyBossSpec {
  let hash = 0;
  for (let i = 0; i < todayIso.length; i++) {
    hash = (hash * 31 + todayIso.charCodeAt(i)) >>> 0;
  }
  return DAILY_BOSS_ROSTER[hash % DAILY_BOSS_ROSTER.length]!;
}

export function createDailyBossForDate(todayIso: string, totalActions: number): DailyBossState {
  const spec = getDailyBossSpecForDate(todayIso);
  const stage = getGateBuddyStage(totalActions);
  const maxHp = Math.round(spec.baseHp * (1 + (stage.level - 1) * 0.22));
  return {
    dateIso: todayIso,
    bossId: spec.id,
    hp: maxHp,
    maxHp,
    defeated: false,
  };
}

export function createFlashBountyForDate(todayIso: string): FlashBountyState {
  let hash = 0;
  for (let i = 0; i < todayIso.length; i++) {
    hash = (hash * 17 + todayIso.charCodeAt(i)) >>> 0;
  }
  const templates = [
    {
      titleVi: "Xong 1 việc bất kỳ trong 45 phút tới",
      titleEn: "Finish 1 task within the next 45 minutes",
      targetActions: 1,
      rewardCoins: 45,
      rewardRarity: "rare" as LootRarity,
      durationMinutes: 45,
    },
    {
      titleVi: "Hoàn thành chuỗi 2 việc trong 60 phút tới",
      titleEn: "Complete a 2-task streak within 60 minutes",
      targetActions: 2,
      rewardCoins: 75,
      rewardRarity: "epic" as LootRarity,
      durationMinutes: 60,
    },
  ];
  const picked = templates[hash % templates.length]!;
  return {
    dateIso: todayIso,
    ...picked,
    progress: 0,
    startedAtMs: null,
    expiresAtMs: null,
    completed: false,
  };
}

export function startFlashBounty(state: GameLoopState, todayIso: string, nowMs = Date.now()): GameLoopState {
  const base =
    state.flashBounty && state.flashBounty.dateIso === todayIso
      ? state.flashBounty
      : createFlashBountyForDate(todayIso);
  if (base.completed) return state;
  return {
    ...state,
    flashBounty: {
      ...base,
      progress: 0,
      startedAtMs: nowMs,
      expiresAtMs: nowMs + base.durationMinutes * 60_000,
    },
  };
}

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const a = Date.parse(`${fromIso}T12:00:00Z`);
  const b = Date.parse(`${toIso}T12:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.max(0, Math.round((b - a) / 86_400_000));
}

export function syncDailyVisit(state: GameLoopState, todayIso: string): GameLoopState {
  const next: GameLoopState = {
    ...createDefaultGameLoopState(),
    ...state,
    stats: { ...createDefaultGameLoopState().stats, ...(state.stats ?? {}) },
    recentStatLogs: Array.isArray(state.recentStatLogs) ? state.recentStatLogs : [],
    unopenedCrates: Array.isArray(state.unopenedCrates) ? state.unopenedCrates : [],
    ownedRelicIds: Array.isArray(state.ownedRelicIds) ? state.ownedRelicIds : [],
    activeRelicIds: Array.isArray(state.activeRelicIds) ? state.activeRelicIds : [],
    unlockedSkills: Array.isArray(state.unlockedSkills) ? state.unlockedSkills : [],
  };
  if (next.comboDateIso !== todayIso) {
    next.comboDateIso = todayIso;
    next.comboCount = 0;
  }
  if (!next.dailyBoss || next.dailyBoss.dateIso !== todayIso) {
    next.dailyBoss = createDailyBossForDate(todayIso, next.totalActions);
  }
  if (!next.flashBounty || next.flashBounty.dateIso !== todayIso) {
    next.flashBounty = createFlashBountyForDate(todayIso);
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
  const dayIndex = (Math.max(1, state.chestDay) - 1) % DAILY_CHEST_SCHEDULE.length;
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

export function rollLootCrate(
  state: GameLoopState,
  randomRoll = Math.random(),
  nowMs = Date.now(),
): UnopenedLootCrate | null {
  const dropChance = state.unlockedSkills.includes("lucky_hands") ? 0.55 : 0.4;
  if (randomRoll >= dropChance) return null;
  const norm = randomRoll / dropChance; // 0..1
  let rarity: LootRarity = "common";
  if (norm < 0.08) rarity = "legendary";
  else if (norm < 0.28) rarity = "epic";
  else if (norm < 0.62) rarity = "rare";
  return {
    id: `crate-${nowMs}-${Math.floor(norm * 10000)}`,
    rarity,
    sourceVi: "Rơi sau khi hoàn thành nhiệm vụ",
    sourceEn: "Dropped from task completion",
    createdAtMs: nowMs,
  };
}

export function openLootCrate(
  state: GameLoopState,
  crateId: string,
  roll = Math.random(),
): { state: GameLoopState; reward: OpenedLootReward | null } {
  const crate = state.unopenedCrates.find((c) => c.id === crateId);
  if (!crate) return { state, reward: null };
  const remaining = state.unopenedCrates.filter((c) => c.id !== crateId);

  const coinRanges: Record<LootRarity, number> = {
    common: 22,
    rare: 45,
    epic: 85,
    legendary: 150,
  };
  const coins = coinRanges[crate.rarity] + Math.floor(roll * 15);
  let grantsShield = false;
  let grantsXpBuff = false;
  let relic: LootRelicItem | undefined;

  // Higher rarities have strong odds of dropping an unowned 3D-exclusive Relic!
  const unownedRelics = LOOT_EXCLUSIVE_RELICS.filter((r) => !state.ownedRelicIds.includes(r.id));
  const relicChance =
    crate.rarity === "legendary" ? 0.95 : crate.rarity === "epic" ? 0.65 : crate.rarity === "rare" ? 0.35 : 0.12;

  if (unownedRelics.length > 0 && roll < relicChance) {
    const preferred = unownedRelics.filter((r) => r.rarity === crate.rarity);
    const pool = preferred.length > 0 ? preferred : unownedRelics;
    relic = pool[Math.floor(roll * 100) % pool.length];
  } else if (crate.rarity === "epic" || crate.rarity === "legendary") {
    grantsShield = roll > 0.5;
    grantsXpBuff = true;
  } else if (crate.rarity === "rare" && roll > 0.65) {
    grantsXpBuff = true;
  }

  const nextOwnedRelics = relic ? [...state.ownedRelicIds, relic.id] : state.ownedRelicIds;
  const nextActiveRelics = relic ? [...state.activeRelicIds, relic.id] : state.activeRelicIds;

  return {
    state: {
      ...state,
      coins: state.coins + coins,
      streakShields: state.streakShields + (grantsShield ? 1 : 0),
      xpBuffActive: state.xpBuffActive || grantsXpBuff,
      unopenedCrates: remaining,
      ownedRelicIds: nextOwnedRelics,
      activeRelicIds: nextActiveRelics,
    },
    reward: {
      rarity: crate.rarity,
      coins,
      grantsShield,
      grantsXpBuff,
      relic,
    },
  };
}

export function toggleRelicEquipped(state: GameLoopState, relicId: string): GameLoopState {
  if (!state.ownedRelicIds.includes(relicId)) return state;
  const active = state.activeRelicIds.includes(relicId);
  return {
    ...state,
    activeRelicIds: active
      ? state.activeRelicIds.filter((id) => id !== relicId)
      : [...state.activeRelicIds, relicId],
  };
}

export function unlockSkillNode(
  state: GameLoopState,
  skillId: SkillNodeSpec["id"],
): { state: GameLoopState; status: "unlocked" | "already" | "locked" | "insufficient" | "invalid" } {
  const node = SKILL_TREE_NODES.find((n) => n.id === skillId);
  if (!node) return { state, status: "invalid" };
  if (state.unlockedSkills.includes(skillId)) return { state, status: "already" };
  if (node.requires && !state.unlockedSkills.includes(node.requires)) {
    return { state, status: "locked" };
  }
  if (state.skillPoints < node.costSp) return { state, status: "insufficient" };

  let nextTheme = state.activeRoomTheme;
  if (skillId === "theme_cyberpunk") nextTheme = "cyberpunk";
  if (skillId === "theme_kyoto") nextTheme = "kyoto";

  return {
    state: {
      ...state,
      skillPoints: state.skillPoints - node.costSp,
      unlockedSkills: [...state.unlockedSkills, skillId],
      activeRoomTheme: nextTheme,
    },
    status: "unlocked",
  };
}

export function setActiveRoomTheme(state: GameLoopState, theme: RoomTheme3DId): GameLoopState {
  if (theme === "cyberpunk" && !state.unlockedSkills.includes("theme_cyberpunk")) return state;
  if (theme === "kyoto" && !state.unlockedSkills.includes("theme_kyoto")) return state;
  return { ...state, activeRoomTheme: theme };
}

export interface ActionRewardOptions {
  taskTitle?: string;
  isMustDo?: boolean;
  isFocusSession?: boolean;
  clutchBuff?: boolean;
  rouletteBonus?: "guaranteed_rare_crate" | "double_boss_dmg" | "bonus_coins_40" | null;
  nowMs?: number;
  lootRoll?: number;
  hourOfDay?: number;
}

export interface ActionRewardResult {
  state: GameLoopState;
  coinsEarned: number;
  bossDamage: number;
  isCrit: boolean;
  isUltimate: boolean;
  combo: ComboTier;
  usedRestedBuff: boolean;
  statKey: RpgStatKey;
  statDelta: number;
  bossDefeatedNow: boolean;
  droppedCrate: UnopenedLootCrate | null;
  flashBountyCompleted: boolean;
  earnedSp: number;
}

export function recordGameAction(
  state: GameLoopState,
  todayIso: string,
  baseCoins: number,
  randomRoll = Math.random(),
  options: ActionRewardOptions = {},
): ActionRewardResult {
  const nowMs = options.nowMs ?? Date.now();
  const hourOfDay = options.hourOfDay ?? new Date(nowMs).getHours();
  const synced = syncDailyVisit(state, todayIso);
  const sameDay = synced.comboDateIso === todayIso;
  const nextComboCount = sameDay ? synced.comboCount + 1 : 1;
  const combo = getComboTier(nextComboCount);

  const baseCritThreshold = synced.unlockedSkills.includes("crit_mastery") ? 0.38 : 0.25;
  const critThreshold = Math.min(0.65, baseCritThreshold + (options.clutchBuff ? 0.15 : 0));
  const isCrit = randomRoll < critThreshold;
  const isUltimate = Boolean(options.isMustDo);
  const usedRestedBuff = synced.restedBuffActive;
  const morningBonus = synced.unlockedSkills.includes("morning_rush") && hourOfDay < 12 ? 1.25 : 1.0;
  const clutchCoinMult = options.clutchBuff ? 1.5 : 1.0;
  const buffMult = (usedRestedBuff ? 1.5 : 1.0) * (isCrit ? 2.0 : 1.0) * morningBonus * clutchCoinMult;
  let coinsEarned =
    Math.max(5, Math.round(baseCoins * combo.multiplier * buffMult)) +
    (options.rouletteBonus === "bonus_coins_40" ? 40 : 0);

  const bossSlayerMult = synced.unlockedSkills.includes("boss_slayer") ? 1.3 : 1.0;
  const ultimateMult = isUltimate ? 1.65 : 1.0;
  const rouletteBossMult = options.rouletteBonus === "double_boss_dmg" ? 2.0 : 1.0;
  const bossDamage = Math.max(
    25,
    Math.round(baseCoins * 10 * combo.multiplier * (isCrit ? 1.8 : 1.0) * ultimateMult * bossSlayerMult * rouletteBossMult),
  );

  // Solo Leveling Stat Gain
  const taskTitle = options.taskTitle ?? (options.isFocusSession ? "Focus Session" : "Task");
  const statKey = classifyTaskStat(taskTitle, Boolean(options.isFocusSession));
  const deepMindBonus =
    synced.unlockedSkills.includes("deep_mind") && (statKey === "int" || statKey === "wis") ? 1.3 : 1.0;
  const statDelta = Math.max(2, Math.round((isUltimate ? 5 : 3) * deepMindBonus * (isCrit ? 1.5 : 1.0)));
  const nextStats: RpgStatsState = {
    ...synced.stats,
    [statKey]: synced.stats[statKey] + statDelta,
  };
  const nextLogs: StatLogEntry[] = [
    { stat: statKey, delta: statDelta, title: taskTitle, atMs: nowMs },
    ...synced.recentStatLogs,
  ].slice(0, 12);

  // Live Daily Boss HP Update
  const curBoss = synced.dailyBoss ?? createDailyBossForDate(todayIso, synced.totalActions);
  const nextBossHp = Math.max(0, curBoss.hp - bossDamage);
  const bossDefeatedNow = !curBoss.defeated && nextBossHp === 0;
  const nextBoss: DailyBossState = {
    ...curBoss,
    hp: nextBossHp,
    defeated: curBoss.defeated || nextBossHp === 0,
  };

  // Variable-Ratio Loot Crate Roll + Guaranteed Roulette Rare Crate + Guaranteed Boss Crate on Defeat
  const nextCrates = [...synced.unopenedCrates];
  let droppedCrate = rollLootCrate(synced, options.lootRoll ?? Math.random(), nowMs);
  if (droppedCrate) nextCrates.push(droppedCrate);

  if (options.rouletteBonus === "guaranteed_rare_crate") {
    const rouletteCrate: UnopenedLootCrate = {
      id: `roulette-crate-${nowMs}`,
      rarity: "rare",
      sourceVi: "Thưởng Vòng Quay Nước Rút Buổi Tối!",
      sourceEn: "Evening Roulette Challenge Reward!",
      createdAtMs: nowMs,
    };
    nextCrates.push(rouletteCrate);
    if (!droppedCrate) droppedCrate = rouletteCrate;
  }

  if (bossDefeatedNow) {
    const bossCrate: UnopenedLootCrate = {
      id: `boss-crate-${nowMs}`,
      rarity: isCrit ? "legendary" : "epic",
      sourceVi: "Chiến lợi phẩm hạ gục Boss Ngày!",
      sourceEn: "Daily Boss Defeat Spoils!",
      createdAtMs: nowMs,
    };
    nextCrates.push(bossCrate);
    droppedCrate = bossCrate;
  }

  // Flash Bounty Progress Check
  let flashBountyCompleted = false;
  let nextBounty = synced.flashBounty;
  if (
    nextBounty &&
    !nextBounty.completed &&
    nextBounty.startedAtMs !== null &&
    nextBounty.expiresAtMs !== null &&
    nowMs <= nextBounty.expiresAtMs
  ) {
    const nextProg = nextBounty.progress + 1;
    if (nextProg >= nextBounty.targetActions) {
      flashBountyCompleted = true;
      const bountyMult = synced.unlockedSkills.includes("bounty_hunter") ? 1.4 : 1.0;
      coinsEarned += Math.round(nextBounty.rewardCoins * bountyMult);
      const bountyCrate: UnopenedLootCrate = {
        id: `bounty-crate-${nowMs}`,
        rarity: nextBounty.rewardRarity,
        sourceVi: "Thưởng Nhiệm Vụ Chớp Nhoáng!",
        sourceEn: "Flash Bounty Reward!",
        createdAtMs: nowMs,
      };
      nextCrates.push(bountyCrate);
      if (!droppedCrate) droppedCrate = bountyCrate;
      nextBounty = { ...nextBounty, progress: nextProg, completed: true };
    } else {
      nextBounty = { ...nextBounty, progress: nextProg };
    }
  }

  // Skill Point (SP) earned every 4 total actions + 1 SP on Boss Defeat!
  const nextTotalActions = synced.totalActions + 1;
  const earnedSp = (nextTotalActions % 4 === 0 ? 1 : 0) + (bossDefeatedNow ? 1 : 0);

  const nextState: GameLoopState = {
    ...synced,
    coins: synced.coins + coinsEarned,
    totalActions: nextTotalActions,
    comboDateIso: todayIso,
    comboCount: nextComboCount,
    restedBuffActive: false,
    lastVisitIso: todayIso,
    stats: nextStats,
    recentStatLogs: nextLogs,
    dailyBoss: nextBoss,
    bossesDefeated: synced.bossesDefeated + (bossDefeatedNow ? 1 : 0),
    unopenedCrates: nextCrates,
    skillPoints: synced.skillPoints + earnedSp,
    flashBounty: nextBounty,
  };

  return {
    state: nextState,
    coinsEarned,
    bossDamage,
    isCrit,
    isUltimate,
    combo,
    usedRestedBuff,
    statKey,
    statDelta,
    bossDefeatedNow,
    droppedCrate,
    flashBountyCompleted,
    earnedSp,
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
    let previousCoins: number | null = null;
    try {
      const previousRaw = window.localStorage.getItem(GAME_LOOP_STORAGE_KEY);
      if (previousRaw) {
        const parsed = JSON.parse(previousRaw) as Partial<GameLoopState>;
        if (typeof parsed.coins === "number") previousCoins = parsed.coins;
      }
    } catch {
      previousCoins = null;
    }
    window.localStorage.setItem(GAME_LOOP_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(GAME_LOOP_UPDATED_EVENT, { detail: next }));
    // Android WebView bridge: mirror the room wallet to native coins when it changes.
    if (previousCoins !== next.coins) {
      const updatedAtMs = Date.now();
      try {
        window.localStorage.setItem(
          GAME_LOOP_COINS_SYNC_KEY,
          JSON.stringify({ coins: next.coins, updatedAtMs }),
        );
      } catch {
        // ignore storage errors
      }
      window.FocusGateNative?.onCoinsChanged?.(next.coins, updatedAtMs);
    }
  } catch {
    // ignore storage errors
  }
}

export function emitGameActionEvent(detail: GameActionEventDetail): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent(GAME_ACTION_EVENT, { detail }));
  } catch {
    // ignore
  }
}
