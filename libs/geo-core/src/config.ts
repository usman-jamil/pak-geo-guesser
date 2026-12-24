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

/** What a question shows: the place's name (and its photo when there is one), or only its photo. */
export type Prompt = 'name' | 'photo';

/** Photo-only games come in these lengths. */
export const PHOTO_COUNTS = [5, 10] as const satisfies readonly QuestionCount[];
export type PhotoCount = (typeof PHOTO_COUNTS)[number];
/** Photo-only games are offered once this many photos are approved for them. */
export const PHOTO_MODE_MIN_POOL = 60;
/** A city is asked by photo alone only up to this tier; a district never is. */
export const PHOTO_MAX_CITY_TIER: Tier = 2;
/** Photo-only games: places first, because a place is what a photo shows. */
export const PHOTO_QUOTAS: Record<PhotoCount, Quota> = {
  5: { category: { city: 1, place: 4, district: 0 }, tier: { 1: 2, 2: 2, 3: 1, 4: 0 }, maxPerProvince: 3 },
  10: { category: { city: 3, place: 7, district: 0 }, tier: { 1: 4, 2: 3, 3: 2, 4: 1 }, maxPerProvince: 5 },
};

/** The daily challenge: the same questions for everyone on one Pakistan calendar day. */
export const DAILY = {
  count: 5,
  /** Day 0. No daily challenge exists before it. */
  epoch: '2026-12-01',
  /** Pakistan has no daylight saving, so its date is always UTC plus this. */
  utcOffsetHours: 5,
  /** A place asked today is not asked again for this many days. */
  noRepeatDays: 30,
  /**
   * What a day aims for. The tier row is a target: a tier with too few entries
   * to give that many a day without repeating passes the rest to the next one.
   * No expert question is ever asked.
   */
  quota: { category: { city: 2, place: 2, district: 1 }, tier: { 1: 2, 2: 2, 3: 1, 4: 0 }, maxPerProvince: 2 } satisfies Quota,
  /** How many past results the device keeps. */
  historyDays: 30,
} as const;

/** The square a daily question earns, best first: at least `min` points. */
export const DAILY_BANDS = [
  { min: 90, square: '🟩', color: '#3aa655' },
  { min: 60, square: '🟨', color: '#e6c229' },
  { min: 30, square: '🟧', color: '#e8892b' },
  { min: 0, square: '🟥', color: '#d6453d' },
] as const;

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
