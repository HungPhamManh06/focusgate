import type { RankDomain } from "@focusgate/shared-contracts";

import type { TaskCategory } from "../data/types";

/**
 * Quick-add routing for LIFE RANK.
 *
 * The quick-add box used to hardcode `category: "work"` and `rankDomain: null`,
 * so every captured task — including "học từ vựng tiếng Anh" — landed in
 * **Career**. A `#english` / `#tienganh` tag (or `#study` / `#hoc`) now routes
 * the task before it is saved; with no tag the previous default is unchanged.
 *
 * Pure and database-free: the task still gets its XP from the same trigger.
 */
export interface QuickAddRankTarget {
  category: TaskCategory;
  rankDomain: RankDomain | null;
  title: string;
}

const DOMAIN_TAGS: Record<string, RankDomain> = {
  english: "english",
  tienganh: "english",
  "tiếnganh": "english",
  knowledge: "knowledge",
  kienthuc: "knowledge",
  career: "career",
  sựnghiệp: "career",
  sunghiep: "career",
  health: "health",
  sứckhỏe: "health",
  suckhoe: "health",
  personal: "personal",
  canhan: "personal",
};

const CATEGORY_TAGS: Record<string, TaskCategory> = {
  study: "study",
  hoc: "study",
  "học": "study",
  hoctap: "study",
  "họctập": "study",
  work: "work",
  health: "health",
  personal: "personal",
  finance: "finance",
  other: "other",
};

/** Defaults that keep pre-existing quick-add behaviour when no tag is present. */
export const QUICK_ADD_DEFAULT_CATEGORY: TaskCategory = "work";

/**
 * Reads the first recognised `#tag` out of the title and removes it, so the
 * saved title is the task, not the routing hint. An explicit domain tag wins
 * over a category tag; a category tag alone still lets the automatic mapping
 * pick the domain.
 */
export function parseQuickAddRank(title: string): QuickAddRankTarget {
  const words = title.trim().split(/\s+/).filter(Boolean);
  let rankDomain: RankDomain | null = null;
  let category: TaskCategory | null = null;
  const kept: string[] = [];

  for (const word of words) {
    const tag = word.startsWith("#") ? word.slice(1).toLowerCase() : null;
    if (tag) {
      const domain = DOMAIN_TAGS[tag];
      const taggedCategory = CATEGORY_TAGS[tag];
      if (domain || taggedCategory) {
        if (domain && rankDomain === null) rankDomain = domain;
        if (taggedCategory && category === null) category = taggedCategory;
        continue;
      }
    }
    kept.push(word);
  }

  return {
    category: category ?? QUICK_ADD_DEFAULT_CATEGORY,
    rankDomain,
    // Never hand back an empty title because the input was only a tag.
    title: kept.length > 0 ? kept.join(" ").slice(0, 140) : title.trim().slice(0, 140),
  };
}
