// Every tunable rule of the game lives here: scoring, question counts and quotas.

export type Category = 'city' | 'place' | 'district';
export type Tier = 1 | 2 | 3 | 4;

export const SCORING = {
  /** Points for a tap inside the target. */
  fullPoints: 100,
  /** Points halve every this many kilometres outside the target. */
  halfLifeKm: 75,
  /** Beyond this distance a question scores nothing. */
  zeroBeyondKm: 500,
  /** The most a question can score once the hint has been used. */
  hintCap: 70,
} as const;

/** A percentile is shown only once this many games of a type are recorded, the player's own included. */
export const PERCENTILE_MIN_GAMES = 5;

export const QUESTION_COUNTS = [5, 10, 20] as const;
export type QuestionCount = (typeof QUESTION_COUNTS)[number];
export const DEFAULT_QUESTION_COUNT: QuestionCount = 10;

export interface Quota {
  category: Record<Category, number>;
  tier: Record<Tier, number>;
  /** Ignored in a single-region game. */
  maxPerProvince: number;
}

/** One row per game length, so each length can be tuned on its own. */
export const QUOTAS: Record<QuestionCount, Quota> = {
  5: { category: { city: 3, place: 1, district: 1 }, tier: { 1: 2, 2: 2, 3: 1, 4: 0 }, maxPerProvince: 2 },
  10: { category: { city: 5, place: 3, district: 2 }, tier: { 1: 4, 2: 3, 3: 2, 4: 1 }, maxPerProvince: 4 },
  20: { category: { city: 10, place: 6, district: 4 }, tier: { 1: 8, 2: 6, 3: 4, 4: 2 }, maxPerProvince: 8 },
};

/** The regions a game can be restricted to. */
export const REGIONS = ['punjab', 'sindh', 'khyber-pakhtunkhwa', 'balochistan', 'gilgit-baltistan', 'azad-kashmir'] as const;
export type Region = (typeof REGIONS)[number];

/** A question count is offered for a region only if it has this many times as many entries. */
export const REGION_POOL_FACTOR = 2;

/** Islamabad Capital Territory is not offered on its own; its entries count as Punjab. */
export function regionOf(province: string): Region | null {
  if (province === 'islamabad') return 'punjab';
  return (REGIONS as readonly string[]).includes(province) ? (province as Region) : null;
}
