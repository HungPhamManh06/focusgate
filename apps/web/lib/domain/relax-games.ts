/**
 * Pure, deterministic game logic for Chill Lounge mini-games (2048 Zen & Memory Flip).
 * No React or DOM dependencies so unit tests can exercise every transition directly.
 */

export type Board2048 = number[][];
export type Direction2048 = "left" | "right" | "up" | "down";

export function createEmpty2048Board(): Board2048 {
  return [
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ];
}

export function spawn2048Tile(board: Board2048, rng: () => number = Math.random): Board2048 {
  const next = board.map((row) => [...row]);
  const empty: Array<[number, number]> = [];
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      if (next[r]![c] === 0) empty.push([r, c]);
    }
  }
  if (empty.length === 0) return next;
  const pick = empty[Math.floor(rng() * empty.length)]!;
  next[pick[0]]![pick[1]] = rng() < 0.9 ? 2 : 4;
  return next;
}

export function createInitial2048Board(rng: () => number = Math.random): Board2048 {
  return spawn2048Tile(spawn2048Tile(createEmpty2048Board(), rng), rng);
}

function slideRowLeft(row: number[]): { row: number[]; gained: number; moved: boolean } {
  const nonZero = row.filter((v) => v !== 0);
  const merged: number[] = [];
  let gained = 0;
  for (let i = 0; i < nonZero.length; i += 1) {
    if (i + 1 < nonZero.length && nonZero[i] === nonZero[i + 1]) {
      const value = nonZero[i]! * 2;
      merged.push(value);
      gained += value;
      i += 1; // Each tile merges at most once per turn
    } else {
      merged.push(nonZero[i]!);
    }
  }
  while (merged.length < 4) merged.push(0);
  const moved = merged.some((v, idx) => v !== row[idx]);
  return { row: merged, gained, moved };
}

function transpose(board: Board2048): Board2048 {
  const out = createEmpty2048Board();
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      out[c]![r] = board[r]![c]!;
    }
  }
  return out;
}

function reverseRows(board: Board2048): Board2048 {
  return board.map((row) => [...row].reverse());
}

export function slide2048Board(
  board: Board2048,
  direction: Direction2048,
): { board: Board2048; gained: number; moved: boolean } {
  let working = board.map((r) => [...r]);
  if (direction === "right") working = reverseRows(working);
  else if (direction === "up") working = transpose(working);
  else if (direction === "down") working = reverseRows(transpose(working));

  let gained = 0;
  let moved = false;
  const slid = working.map((row) => {
    const res = slideRowLeft(row);
    gained += res.gained;
    if (res.moved) moved = true;
    return res.row;
  });

  let result = slid;
  if (direction === "right") result = reverseRows(slid);
  else if (direction === "up") result = transpose(slid);
  else if (direction === "down") result = transpose(reverseRows(slid));

  return { board: result, gained, moved };
}

export function is2048GameOver(board: Board2048): boolean {
  for (let r = 0; r < 4; r += 1) {
    for (let c = 0; c < 4; c += 1) {
      const val = board[r]![c]!;
      if (val === 0) return false;
      if (c < 3 && val === board[r]![c + 1]) return false;
      if (r < 3 && val === board[r + 1]![c]) return false;
    }
  }
  return true;
}

// ---------------------------------------------------------------------------
// Memory Flip (8 calm nature/focus pairs = 16 cards)
// ---------------------------------------------------------------------------

export interface MemoryCard {
  id: string;
  symbol: string;
  labelVi: string;
  labelEn: string;
  matched: boolean;
}

const MEMORY_SYMBOLS = [
  { key: "tea", symbol: "🍵", labelVi: "Trà xanh", labelEn: "Matcha" },
  { key: "leaf", symbol: "🌿", labelVi: "Lá rêu", labelEn: "Moss" },
  { key: "moon", symbol: "🌙", labelVi: "Trăng đêm", labelEn: "Moon" },
  { key: "lotus", symbol: "🪷", labelVi: "Hoa sen", labelEn: "Lotus" },
  { key: "wave", symbol: "🌊", labelVi: "Sóng êm", labelEn: "Wave" },
  { key: "star", symbol: "✨", labelVi: "Ánh sao", labelEn: "Spark" },
  { key: "cloud", symbol: "☁️", labelVi: "Mây trôi", labelEn: "Cloud" },
  { key: "bell", symbol: "🎐", labelVi: "Chuông gió", labelEn: "Chime" },
] as const;

export function createMemoryDeck(rng: () => number = Math.random): MemoryCard[] {
  const deck: MemoryCard[] = [];
  for (const item of MEMORY_SYMBOLS) {
    deck.push(
      { id: `${item.key}-a`, symbol: item.symbol, labelVi: item.labelVi, labelEn: item.labelEn, matched: false },
      { id: `${item.key}-b`, symbol: item.symbol, labelVi: item.labelVi, labelEn: item.labelEn, matched: false },
    );
  }
  // Fisher-Yates shuffle
  for (let i = deck.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = deck[i]!;
    deck[i] = deck[j]!;
    deck[j] = tmp;
  }
  return deck;
}
