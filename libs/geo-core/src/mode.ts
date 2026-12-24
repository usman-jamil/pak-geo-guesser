// What kind of game is being played, and the links that open one. A game is
// described once, here, so the screens read a mode instead of scattered conditions.
import { DAILY, PHOTO_COUNTS, QUESTION_COUNTS, REGIONS, type Prompt, type QuestionCount, type Region } from './config';
import { dailyGameType, dailySeed } from './daily';
import { DATA_VERSION_PATTERN, parseSeed, seedToText } from './seed';

export interface GameMode {
  /** A standard game, or the daily challenge. */
  kind: 'standard' | 'daily';
  prompt: Prompt;
  /** Every game is drawn from a seed. */
  seed: number;
  count: QuestionCount;
  region: Region | null;
  /** Daily only: the Pakistan date the challenge belongs to. */
  date?: string;
  /** Set when the game was opened from a shared link: the sender's score. */
  challenge?: { score: number };
  /** The name its score is counted under by the API. */
  gameType: string;
}

/** `all-10`, `punjab-5`, `photo-10`. */
export const standardGameType = (prompt: Prompt, region: Region | null, count: QuestionCount): string =>
  prompt === 'photo' ? `photo-${count}` : `${region ?? 'all'}-${count}`;

export function standardMode(spec: { prompt: Prompt; count: QuestionCount; region: Region | null; seed: number; challenge?: { score: number } }): GameMode {
  // Photo-only games cover all of Pakistan.
  const region = spec.prompt === 'photo' ? null : spec.region;
  return { kind: 'standard', prompt: spec.prompt, seed: spec.seed >>> 0, count: spec.count, region, gameType: standardGameType(spec.prompt, region, spec.count), ...(spec.challenge ? { challenge: spec.challenge } : {}) };
}

/** The daily challenge of one Pakistan date: named questions, all of Pakistan, never opened from a shared score. */
export function dailyMode(date: string): GameMode {
  return { kind: 'daily', prompt: 'name', seed: dailySeed(date), count: DAILY.count, region: null, date, gameType: dailyGameType(date) };
}

// ---- Challenge codes --------------------------------------------------------------

/** What a shared result carries: the game to rebuild and the sender's score. Nothing about the sender. */
export interface Challenge {
  /** The data version the game was played on. */
  version: string;
  prompt: Prompt;
  region: Region | null;
  count: QuestionCount;
  seed: number;
  score: number;
}

const SCORE_PATTERN = /^(?:0|[1-9][0-9]?|100)$/;
const PROMPT_CODES = { n: 'name', p: 'photo' } as const satisfies Record<string, Prompt>;

/** `c/{version}/{n|p}/{region}/{count}/{seed}/{score}`: the same text in a game link and in a preview path. */
export function challengeCode(c: Challenge): string {
  return ['c', c.version, c.prompt === 'photo' ? 'p' : 'n', c.region ?? 'all', c.count, seedToText(c.seed), c.score].join('/');
}

/** Reads a challenge code strictly; anything that is not exactly one gives null. */
export function parseChallengeCode(text: string): Challenge | null {
  const parts = text.split('/');
  if (parts.length !== 7 || parts[0] !== 'c') return null;
  const [, version = '', promptCode = '', regionText = '', countText = '', seedText = '', scoreText = ''] = parts;
  if (!DATA_VERSION_PATTERN.test(version)) return null;
  const prompt = (PROMPT_CODES as Record<string, Prompt | undefined>)[promptCode];
  if (!prompt) return null;
  if (regionText !== 'all' && !(REGIONS as readonly string[]).includes(regionText)) return null;
  const region = regionText === 'all' ? null : (regionText as Region);
  const count = QUESTION_COUNTS.find((n) => String(n) === countText);
  if (count === undefined) return null;
  // Photo-only games have no regions and only their own lengths.
  if (prompt === 'photo' && (region !== null || !(PHOTO_COUNTS as readonly number[]).includes(count))) return null;
  const seed = parseSeed(seedText);
  if (seed === null || !SCORE_PATTERN.test(scoreText)) return null;
  return { version, prompt, region, count, seed, score: Number(scoreText) };
}

// ---- Fragment routes --------------------------------------------------------------

/** The fragment that opens today's daily challenge: https://geo.logfn.io/#d */
export const DAILY_FRAGMENT = 'd';

export type Route = { name: 'daily' } | { name: 'challenge'; challenge: Challenge };

/**
 * Reads the part of the address after "#". Deep links live in the fragment
 * because it is never sent to a server and every game URL must be a real file.
 * Unknown or malformed fragments give null, and the game opens its home screen.
 */
export function parseFragment(hash: string): Route | null {
  const text = hash.startsWith('#') ? hash.slice(1) : hash;
  if (text === DAILY_FRAGMENT) return { name: 'daily' };
  const challenge = parseChallengeCode(text);
  return challenge ? { name: 'challenge', challenge } : null;
}

/** How a finished challenge compares with the sender's score. */
export const challengeOutcome = (mine: number, theirs: number): 'won' | 'lost' | 'draw' => (mine > theirs ? 'won' : mine < theirs ? 'lost' : 'draw');
