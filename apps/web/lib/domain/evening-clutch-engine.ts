export const EVENING_CLUTCH_STORAGE_KEY = "focusgate:evening-clutch:v1";
export const EVENING_CLUTCH_UPDATED_EVENT = "focusgate:evening-clutch-updated";
export const ROOM_WEATHER_EVENT = "focusgate:room-weather";

export type EveningVibeId = "rain_lofi" | "cyber_synth" | "galaxy_jazz";
export type RouletteBuffId = "guaranteed_rare_crate" | "double_boss_dmg" | "bonus_coins_40";

export interface EveningVibePreset {
  id: EveningVibeId;
  emoji: string;
  nameVi: string;
  nameEn: string;
  weather: "rain" | "galaxy" | "sunset" | "snow";
  youtubeVideoId: string;
  youtubeTitle: string;
  youtubeAuthor: string;
}

export const EVENING_VIBE_PRESETS: readonly EveningVibePreset[] = [
  {
    id: "rain_lofi",
    emoji: "🌧️",
    nameVi: "Mưa Đêm + Lofi Girl",
    nameEn: "Night Rain + Lofi Girl",
    weather: "rain",
    youtubeVideoId: "jfKfPfyJRdk",
    youtubeTitle: "lofi hip hop radio 📚 beats to relax/study to",
    youtubeAuthor: "Lofi Girl",
  },
  {
    id: "cyber_synth",
    emoji: "🌆",
    nameVi: "Cyberpunk + Synthwave",
    nameEn: "Cyberpunk + Synthwave",
    weather: "galaxy",
    youtubeVideoId: "4xDzrJKXOOY",
    youtubeTitle: "synthwave radio 🌌 beats to chill/game to",
    youtubeAuthor: "Lofi Girl",
  },
  {
    id: "galaxy_jazz",
    emoji: "🌌",
    nameVi: "Ngân Hà + Chillhop Jazz",
    nameEn: "Galaxy + Chillhop Jazz",
    weather: "galaxy",
    youtubeVideoId: "5yx6BWlEVcY",
    youtubeTitle: "Chillhop Radio - jazzy & lofi hip hop beats",
    youtubeAuthor: "Chillhop Music",
  },
];

export interface RouletteBuffSpec {
  id: RouletteBuffId;
  emoji: string;
  labelVi: string;
  labelEn: string;
}

export const ROULETTE_BUFFS: readonly RouletteBuffSpec[] = [
  {
    id: "guaranteed_rare_crate",
    emoji: "💎",
    labelVi: "Xong việc này → Rơi chắc chắn 1 Hòm Hiếm!",
    labelEn: "Finish this → Guaranteed Rare Loot Crate!",
  },
  {
    id: "double_boss_dmg",
    emoji: "⚔️",
    labelVi: "Xong việc này → Sát thương ×2 lên Boss Ngày!",
    labelEn: "Finish this → ×2 Damage to Daily Boss!",
  },
  {
    id: "bonus_coins_40",
    emoji: "🪙",
    labelVi: "Xong việc này → Thưởng nóng +40 Xu Kỷ Luật!",
    labelEn: "Finish this → Instant +40 Bonus Coins!",
  },
];

export interface NightRewardPreset {
  id: string;
  emoji: string;
  labelVi: string;
  labelEn: string;
}

export const NIGHT_REWARD_PRESETS: readonly NightRewardPreset[] = [
  { id: "game_30m", emoji: "🎮", labelVi: "Chơi game thả ga 30p", labelEn: "30m guilt-free gaming" },
  { id: "movie_ep", emoji: "🍿", labelVi: "Xem 1 tập phim / Anime", labelEn: "Watch 1 episode / Anime" },
  { id: "phone_free", emoji: "📱", labelVi: "Lướt điện thoại thoải mái", labelEn: "Unblocked phone chill time" },
  { id: "snack_tea", emoji: "🍨", labelVi: "Tự thưởng trà sữa / ăn vặt", labelEn: "Treat yourself to a snack" },
];

export interface MicroStepItem {
  id: string;
  text: string;
  done: boolean;
}

export interface EveningClutchState {
  dateIso: string;
  clutchBuffActive: boolean;
  selectedRewardLabel: string | null;
  rouletteTaskId: string | null;
  rouletteTaskTitle: string | null;
  rouletteBuff: RouletteBuffId | null;
  microStepsByTaskId: Record<string, MicroStepItem[]>;
}

export function createDefaultEveningClutchState(todayIso: string): EveningClutchState {
  return {
    dateIso: todayIso,
    clutchBuffActive: false,
    selectedRewardLabel: null,
    rouletteTaskId: null,
    rouletteTaskTitle: null,
    rouletteBuff: null,
    microStepsByTaskId: {},
  };
}

export function spinTaskRoulette(
  tasks: Array<{ id: string; title: string }>,
  taskRoll = Math.random(),
  buffRoll = Math.random(),
): { taskId: string; taskTitle: string; buff: RouletteBuffSpec } | null {
  if (tasks.length === 0) return null;
  const pickedTask = tasks[Math.floor(taskRoll * tasks.length) % tasks.length]!;
  const pickedBuff = ROULETTE_BUFFS[Math.floor(buffRoll * ROULETTE_BUFFS.length) % ROULETTE_BUFFS.length]!;
  return {
    taskId: pickedTask.id,
    taskTitle: pickedTask.title,
    buff: pickedBuff,
  };
}

export function buildSuggestedMicroSteps(taskTitle: string, isVi: boolean): MicroStepItem[] {
  const clean = taskTitle.trim();
  const base = clean.length > 32 ? `${clean.slice(0, 32)}…` : clean;
  if (isVi) {
    return [
      { id: "step-1", text: `Mở tài liệu / chuẩn bị chỗ cho "${base}" (2p)`, done: false },
      { id: "step-2", text: "Làm gọn phần dễ nhất trước trong 5 phút", done: false },
      { id: "step-3", text: "Hoàn thiện chốt bản đủ tốt (Mini-Win)", done: false },
    ];
  }
  return [
    { id: "step-1", text: `Open workspace & set up "${base}" (2m)`, done: false },
    { id: "step-2", text: "Finish the easiest chunk in 5 minutes", done: false },
    { id: "step-3", text: "Wrap up a clean Mini-Win version", done: false },
  ];
}

export function toggleMicroStep(
  state: EveningClutchState,
  taskId: string,
  stepId: string,
): { state: EveningClutchState; newlyCompleted: boolean } {
  const list = state.microStepsByTaskId[taskId] ?? [];
  let newlyCompleted = false;
  const nextList = list.map((s) => {
    if (s.id !== stepId) return s;
    const nextDone = !s.done;
    if (nextDone) newlyCompleted = true;
    return { ...s, done: nextDone };
  });
  return {
    state: {
      ...state,
      microStepsByTaskId: {
        ...state.microStepsByTaskId,
        [taskId]: nextList,
      },
    },
    newlyCompleted,
  };
}

export function loadEveningClutchState(todayIso: string): EveningClutchState {
  if (typeof window === "undefined") return createDefaultEveningClutchState(todayIso);
  try {
    const raw = window.localStorage.getItem(EVENING_CLUTCH_STORAGE_KEY);
    if (!raw) return createDefaultEveningClutchState(todayIso);
    const parsed = JSON.parse(raw) as Partial<EveningClutchState>;
    if (parsed.dateIso !== todayIso) {
      const fresh = createDefaultEveningClutchState(todayIso);
      window.localStorage.setItem(EVENING_CLUTCH_STORAGE_KEY, JSON.stringify(fresh));
      return fresh;
    }
    return {
      ...createDefaultEveningClutchState(todayIso),
      ...parsed,
      microStepsByTaskId: parsed.microStepsByTaskId ?? {},
    };
  } catch {
    return createDefaultEveningClutchState(todayIso);
  }
}

export function saveEveningClutchState(next: EveningClutchState): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(EVENING_CLUTCH_STORAGE_KEY, JSON.stringify(next));
    window.dispatchEvent(new CustomEvent(EVENING_CLUTCH_UPDATED_EVENT, { detail: next }));
  } catch {
    // ignore
  }
}

export interface RoomWeatherEventDetail {
  weather: "sunset" | "rain" | "snow" | "galaxy";
}

export function emitRoomWeatherChange(weather: RoomWeatherEventDetail["weather"]): void {
  if (typeof window === "undefined") return;
  try {
    window.dispatchEvent(new CustomEvent<RoomWeatherEventDetail>(ROOM_WEATHER_EVENT, { detail: { weather } }));
  } catch {
    // ignore
  }
}
