/**
 * Adaptive Focus Radio — pure domain definitions and deterministic helpers.
 *
 * This module is intentionally free of React / DOM dependencies so it can run
 * in the browser, on the server, and under `node --experimental-strip-types`.
 */

export const RADIO_LAYER_THRESHOLDS_SECONDS = [0, 300, 600, 1200] as const;

export type RadioLayerIndex = 0 | 1 | 2 | 3;
export type RadioLayerKey = "bed" | "melody" | "rhythm" | "aurora";
export type RadioStationId = "rainy_hearth" | "forest_dawn" | "midnight_tide";
export type RadioStationIcon = "hearth" | "forest" | "tide";

export interface RadioLayerStage {
  key: RadioLayerKey;
  index: RadioLayerIndex;
  thresholdSeconds: number;
  /** Generic stage label in English. */
  label: string;
  /** Generic stage label in Vietnamese. */
  labelVi: string;
  /** Minute marker used in compact UI copy, e.g. "5′". */
  minuteLabel: string;
}

export const RADIO_LAYER_STAGES: readonly RadioLayerStage[] = [
  {
    key: "bed",
    index: 0,
    thresholdSeconds: RADIO_LAYER_THRESHOLDS_SECONDS[0],
    label: "Bed",
    labelVi: "Nền",
    minuteLabel: "0′",
  },
  {
    key: "melody",
    index: 1,
    thresholdSeconds: RADIO_LAYER_THRESHOLDS_SECONDS[1],
    label: "Melody",
    labelVi: "Giai điệu",
    minuteLabel: "5′",
  },
  {
    key: "rhythm",
    index: 2,
    thresholdSeconds: RADIO_LAYER_THRESHOLDS_SECONDS[2],
    label: "Rhythm",
    labelVi: "Nhịp",
    minuteLabel: "10′",
  },
  {
    key: "aurora",
    index: 3,
    thresholdSeconds: RADIO_LAYER_THRESHOLDS_SECONDS[3],
    label: "Aurora",
    labelVi: "Cực quang",
    minuteLabel: "20′",
  },
] as const;

export interface RadioLayerDefinition {
  key: RadioLayerKey;
  index: RadioLayerIndex;
  thresholdSeconds: number;
  name: string;
  nameVi: string;
  description: string;
  descriptionVi: string;
}

export interface RadioStationDefinition {
  id: RadioStationId;
  name: string;
  nameVi: string;
  description: string;
  descriptionVi: string;
  /** Lifetime valid focus minutes required to unlock this station. */
  unlockMinutes: number;
  icon: RadioStationIcon;
  layers: readonly RadioLayerDefinition[];
}

function makeLayers(
  names: ReadonlyArray<{ name: string; nameVi: string; description: string; descriptionVi: string }>,
): readonly RadioLayerDefinition[] {
  return RADIO_LAYER_STAGES.map((stage, layerIdx) => {
    const copy = names[layerIdx];
    return {
      key: stage.key,
      index: stage.index,
      thresholdSeconds: RADIO_LAYER_THRESHOLDS_SECONDS[layerIdx] ?? stage.thresholdSeconds,
      name: copy?.name ?? stage.label,
      nameVi: copy?.nameVi ?? stage.labelVi,
      description: copy?.description ?? "",
      descriptionVi: copy?.descriptionVi ?? "",
    };
  });
}

export const RADIO_STATIONS: readonly RadioStationDefinition[] = [
  {
    id: "rainy_hearth",
    name: "Rainy Hearth",
    nameVi: "Lửa Trại Mưa",
    description:
      "Rain over a warm hearth that grows into a warm melody, low pulse and crystal shimmer.",
    descriptionVi:
      "Mưa bên lửa trại ấm, lớn dần thành giai điệu ấm áp, nhịp trầm và ánh pha lê lung linh.",
    unlockMinutes: 0,
    icon: "hearth",
    layers: makeLayers([
      {
        name: "Rain & Hearth",
        nameVi: "Mưa & Lửa trại",
        description: "Steady rain over a warm hearth with soft wood crackles.",
        descriptionVi: "Mưa đều bên lò sưởi ấm cùng tiếng củi cháy lách tách nhẹ.",
      },
      {
        name: "Warm Melody",
        nameVi: "Giai điệu ấm",
        description: "Warm pad and gentle melody notes drawn from today's lucky motif.",
        descriptionVi: "Hòa âm ấm cùng những nốt giai điệu nhẹ lấy từ bản nhạc may mắn hôm nay.",
      },
      {
        name: "Low Pulse",
        nameVi: "Nhịp trầm",
        description: "Slow low pulse like a calm heartbeat.",
        descriptionVi: "Nhịp trầm chậm rãi như nhịp tim thư thái.",
      },
      {
        name: "Crystal Shimmer",
        nameVi: "Cực quang pha lê",
        description: "Crystal bell shimmer drifting above the mix.",
        descriptionVi: "Tiếng chuông pha lê lung linh phía trên nền nhạc.",
      },
    ]),
  },
  {
    id: "forest_dawn",
    name: "Forest Dawn",
    nameVi: "Rừng Sớm",
    description:
      "Forest breeze and stream unfolding into kalimba melody, soft bass and dawn sparkles.",
    descriptionVi:
      "Gió rừng và suối mở ra giai điệu kalimba, bass êm và đốm sáng bình minh.",
    unlockMinutes: 60,
    icon: "forest",
    layers: makeLayers([
      {
        name: "Breeze & Stream",
        nameVi: "Gió rừng & Suối",
        description: "Forest breeze and a rippling stream.",
        descriptionVi: "Gió rừng nhẹ và tiếng suối róc rách.",
      },
      {
        name: "Kalimba Melody",
        nameVi: "Giai điệu Kalimba",
        description: "Plucked kalimba-like tones from today's lucky motif.",
        descriptionVi: "Giai điệu gảy như đàn kalimba từ bản nhạc may mắn hôm nay.",
      },
      {
        name: "Soft Bass Pulse",
        nameVi: "Nhịp bass êm",
        description: "Soft bass pulse rooting the groove.",
        descriptionVi: "Nhịp bass êm làm nền cho giai điệu.",
      },
      {
        name: "Dawn Sparkles",
        nameVi: "Đốm sáng bình minh",
        description: "High sparkles like morning light through leaves.",
        descriptionVi: "Đốm sáng cao như nắng sớm xuyên qua tán lá.",
      },
    ]),
  },
  {
    id: "midnight_tide",
    name: "Midnight Tide",
    nameVi: "Biển Đêm",
    description:
      "Ocean waves under moonlight, layered with a drone, slow arpeggio and choir shimmer.",
    descriptionVi:
      "Sóng biển đêm dưới trăng, hòa cùng tiếng ngân, arpeggio chậm và hợp xướng lung linh.",
    unlockMinutes: 300,
    icon: "tide",
    layers: makeLayers([
      {
        name: "Ocean Waves",
        nameVi: "Sóng biển đêm",
        description: "Slow ocean waves washing in and out.",
        descriptionVi: "Sóng biển đêm vỗ bờ chậm rãi.",
      },
      {
        name: "Moon Drone",
        nameVi: "Tiếng trăng ngân",
        description: "Deep moonlit drone with a slow filter swell.",
        descriptionVi: "Tiếng ngân trầm dưới ánh trăng với bộ lọc lay động chậm.",
      },
      {
        name: "Slow Arpeggio",
        nameVi: "Arpeggio chậm",
        description: "Slow arpeggio rippling across the stereo field.",
        descriptionVi: "Arpeggio chậm lan tỏa khắp trường âm.",
      },
      {
        name: "Choir Shimmer",
        nameVi: "Cực quang hợp xướng",
        description: "High choir shimmer like starlight.",
        descriptionVi: "Tiếng hợp xướng cao lung linh như ánh sao.",
      },
    ]),
  },
] as const;

export const DEFAULT_RADIO_STATION_ID: RadioStationId = "rainy_hearth";

export function getRadioStation(stationId: string | null | undefined): RadioStationDefinition | undefined {
  if (!stationId) return undefined;
  return RADIO_STATIONS.find((station) => station.id === stationId);
}

function toFiniteNumber(value: number, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clampNonNegativeMinutes(totalFocusMinutes: number): number {
  const minutes = toFiniteNumber(totalFocusMinutes, 0);
  return minutes > 0 ? minutes : 0;
}

/** Returns the highest unlocked layer index (0–3) for the given elapsed focus seconds. */
export function getActiveLayerIndex(elapsedSeconds: number): RadioLayerIndex {
  const elapsed = Number.isNaN(elapsedSeconds) ? 0 : elapsedSeconds;
  if (elapsed >= RADIO_LAYER_THRESHOLDS_SECONDS[3]) return 3;
  if (elapsed >= RADIO_LAYER_THRESHOLDS_SECONDS[2]) return 2;
  if (elapsed >= RADIO_LAYER_THRESHOLDS_SECONDS[1]) return 1;
  return 0;
}

/** Returns the next layer index that has not unlocked yet, or null when all four are active. */
export function getNextLayerIndex(elapsedSeconds: number): RadioLayerIndex | null {
  const active = getActiveLayerIndex(elapsedSeconds);
  if (active >= 3) return null;
  return (active + 1) as RadioLayerIndex;
}

/** Returns the next layer definition for a station (defaults to the always-unlocked station). */
export function getNextLayer(
  elapsedSeconds: number,
  stationId: RadioStationId = DEFAULT_RADIO_STATION_ID,
): RadioLayerDefinition | null {
  const nextIndex = getNextLayerIndex(elapsedSeconds);
  if (nextIndex === null) return null;
  const station = getRadioStation(stationId);
  return station?.layers[nextIndex] ?? null;
}

/** Seconds remaining until the next layer unlocks; 0 once all four layers are active. */
export function getSecondsToNextLayer(elapsedSeconds: number): number {
  const nextIndex = getNextLayerIndex(elapsedSeconds);
  if (nextIndex === null) return 0;
  const threshold = RADIO_LAYER_THRESHOLDS_SECONDS[nextIndex];
  const elapsed = Number.isNaN(elapsedSeconds) ? 0 : Math.max(0, elapsedSeconds);
  return Math.max(0, threshold - elapsed);
}

/** Formats a countdown as M:SS (rounding partial seconds up). */
export function formatRadioCountdown(totalSeconds: number): string {
  const safe = Number.isFinite(totalSeconds) ? Math.max(0, totalSeconds) : 0;
  const whole = Math.ceil(safe);
  const minutes = Math.floor(whole / 60);
  const seconds = whole % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

/** Stations unlocked by lifetime valid focus minutes, preserving display order. */
export function getUnlockedStations(totalFocusMinutes: number): readonly RadioStationDefinition[] {
  const minutes = clampNonNegativeMinutes(totalFocusMinutes);
  return RADIO_STATIONS.filter((station) => minutes >= station.unlockMinutes);
}

export function isStationUnlocked(stationId: RadioStationId, totalFocusMinutes: number): boolean {
  const station = getRadioStation(stationId);
  if (!station) return false;
  return clampNonNegativeMinutes(totalFocusMinutes) >= station.unlockMinutes;
}

/** Whole minutes left before a station unlocks; 0 when already unlocked. */
export function getStationUnlockMinutesRemaining(
  stationId: RadioStationId,
  totalFocusMinutes: number,
): number {
  const station = getRadioStation(stationId);
  if (!station) return 0;
  const minutes = clampNonNegativeMinutes(totalFocusMinutes);
  if (minutes >= station.unlockMinutes) return 0;
  return Math.max(1, Math.ceil(station.unlockMinutes - minutes));
}

/**
 * Clamps a persisted station selection to an unlocked, valid station.
 * Falls back to the always-unlocked default station otherwise.
 */
export function clampStationSelection(
  stationId: string | null | undefined,
  totalFocusMinutes: number,
): RadioStationId {
  const station = getRadioStation(stationId);
  if (!station) return DEFAULT_RADIO_STATION_ID;
  if (!isStationUnlocked(station.id, totalFocusMinutes)) return DEFAULT_RADIO_STATION_ID;
  return station.id;
}

/** FNV-1a 32-bit hash for deterministic string seeds. */
export function hashString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i += 1) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Mulberry32 deterministic PRNG returning floats in [0, 1). */
export function createSeededRandom(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Local calendar date key (YYYY-MM-DD) used for the daily lucky melody. */
export function formatLocalDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export interface DailyRadioMotif {
  dateKey: string;
  stationId: RadioStationId;
  seed: number;
  /** Short human-readable seed badge, e.g. "#A3F1". */
  seedLabel: string;
  scaleId: string;
  scaleName: string;
  scaleNameVi: string;
  rootMidi: number;
  rootHz: number;
  tempoBpm: number;
  /** One loop of the lucky melody as note frequencies (Hz). */
  motif: readonly number[];
  /** MIDI numbers for the same motif notes. */
  motifMidi: readonly number[];
}

interface RadioScaleDefinition {
  id: string;
  name: string;
  nameVi: string;
  intervals: readonly number[];
}

const RAINY_HEARTH_SCALES: readonly RadioScaleDefinition[] = [
  {
    id: "warm_pentatonic",
    name: "Warm Pentatonic",
    nameVi: "Ngũ cung ấm",
    intervals: [0, 2, 4, 7, 9],
  },
  {
    id: "gentle_major",
    name: "Gentle Major",
    nameVi: "Trưởng dịu êm",
    intervals: [0, 2, 4, 5, 7, 9, 11],
  },
  {
    id: "warm_mixolydian",
    name: "Warm Mixolydian",
    nameVi: "Mixolydian ấm",
    intervals: [0, 2, 4, 5, 7, 9, 10],
  },
];

const FOREST_DAWN_SCALES: readonly RadioScaleDefinition[] = [
  {
    id: "dawn_major",
    name: "Dawn Major",
    nameVi: "Trưởng bình minh",
    intervals: [0, 2, 4, 5, 7, 9, 11],
  },
  {
    id: "forest_dorian",
    name: "Forest Dorian",
    nameVi: "Dorian rừng xanh",
    intervals: [0, 2, 3, 5, 7, 9, 10],
  },
  {
    id: "sunlit_lydian",
    name: "Sunlit Lydian",
    nameVi: "Lydian nắng sớm",
    intervals: [0, 2, 4, 6, 7, 9, 11],
  },
];

const MIDNIGHT_TIDE_SCALES: readonly RadioScaleDefinition[] = [
  {
    id: "moonlit_minor",
    name: "Moonlit Minor",
    nameVi: "Thứ dưới trăng",
    intervals: [0, 2, 3, 5, 7, 8, 10],
  },
  {
    id: "tide_dorian",
    name: "Tide Dorian",
    nameVi: "Dorian thủy triều",
    intervals: [0, 2, 3, 5, 7, 9, 10],
  },
  {
    id: "midnight_pentatonic",
    name: "Midnight Pentatonic",
    nameVi: "Ngũ cung đêm",
    intervals: [0, 3, 5, 7, 10],
  },
];

interface RadioMotifPalette {
  scales: readonly RadioScaleDefinition[];
  /** Candidate MIDI root notes (C4 = 60). */
  roots: readonly number[];
  minTempoBpm: number;
  maxTempoBpm: number;
}

const STATION_MOTIF_PALETTES: Record<RadioStationId, RadioMotifPalette> = {
  rainy_hearth: {
    scales: RAINY_HEARTH_SCALES,
    roots: [55, 57, 60, 62],
    minTempoBpm: 66,
    maxTempoBpm: 82,
  },
  forest_dawn: {
    scales: FOREST_DAWN_SCALES,
    roots: [60, 62, 64, 67],
    minTempoBpm: 76,
    maxTempoBpm: 92,
  },
  midnight_tide: {
    scales: MIDNIGHT_TIDE_SCALES,
    roots: [45, 47, 48, 50],
    minTempoBpm: 52,
    maxTempoBpm: 66,
  },
};

const MOTIF_LENGTH = 8;
const MOTIF_WALK_STEPS = [-2, -1, -1, 1, 1, 2] as const;

export function midiToFrequency(midi: number): number {
  return 440 * 2 ** ((midi - 69) / 12);
}

/**
 * Builds the deterministic "lucky melody" for a local date key + station.
 * The same inputs always produce the exact same motif, scale, root and tempo.
 */
export function buildDailyMotif(dateKey: string, stationId: RadioStationId): DailyRadioMotif {
  const palette = STATION_MOTIF_PALETTES[stationId] ?? STATION_MOTIF_PALETTES.rainy_hearth;
  const seed = hashString(`focusgate:focus-radio:v1:${dateKey}:${stationId}`);
  const random = createSeededRandom(seed);

  const scale = palette.scales[Math.floor(random() * palette.scales.length)] ?? palette.scales[0]!;
  const rootMidi = palette.roots[Math.floor(random() * palette.roots.length)] ?? palette.roots[0]!;
  const tempoSpan = palette.maxTempoBpm - palette.minTempoBpm + 1;
  const tempoBpm = palette.minTempoBpm + Math.floor(random() * tempoSpan);

  const intervalCount = scale.intervals.length;
  const maxDegree = Math.min(intervalCount * 2 - 1, intervalCount + 2);
  const midiAtDegree = (degree: number): number => {
    const safeDegree = Math.max(0, Math.min(maxDegree, degree));
    const octave = Math.floor(safeDegree / intervalCount);
    const interval = scale.intervals[safeDegree % intervalCount] ?? 0;
    return rootMidi + interval + octave * 12;
  };

  const motifMidi: number[] = [];
  let degree = 0;
  motifMidi.push(midiAtDegree(degree));
  for (let step = 1; step < MOTIF_LENGTH - 1; step += 1) {
    if (step > 1 && random() < 0.18) {
      // Occasional repeated note makes the phrase feel singable.
      motifMidi.push(midiAtDegree(degree));
      continue;
    }
    const move = MOTIF_WALK_STEPS[Math.floor(random() * MOTIF_WALK_STEPS.length)] ?? 1;
    degree = Math.max(0, Math.min(maxDegree, degree + move));
    motifMidi.push(midiAtDegree(degree));
  }
  // Resolve on the root or the fifth for a calm, repeatable loop ending.
  const resolutionDegree = random() < 0.55 ? 0 : Math.min(intervalCount - 1, 4);
  motifMidi.push(midiAtDegree(resolutionDegree));

  const motif = motifMidi.map((midi) => {
    const hz = midiToFrequency(midi);
    return Math.round(hz * 100) / 100;
  });

  const seedLabel = `#${(seed & 0xffff).toString(16).toUpperCase().padStart(4, "0")}`;

  return {
    dateKey,
    stationId,
    seed,
    seedLabel,
    scaleId: scale.id,
    scaleName: scale.name,
    scaleNameVi: scale.nameVi,
    rootMidi,
    rootHz: Math.round(midiToFrequency(rootMidi) * 100) / 100,
    tempoBpm,
    motif,
    motifMidi,
  };
}
