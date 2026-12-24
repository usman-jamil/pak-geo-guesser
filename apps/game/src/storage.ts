// Everything the game keeps in the browser goes through this module. It is kept
// on this device and never sent anywhere. Keys start with "pkgeo:", every value
// carries a version number, every read is validated, and every read and write is
// wrapped: when storage is unavailable (private mode, a full disk, a blocked
// site) the value lives in memory for the session and nothing is said.
import { DAILY, NO_STREAK, PHOTO_COUNTS, QUESTION_COUNTS, REGIONS, parseDate, type Prompt, type QuestionCount, type Region, type Streak } from '@pkgeo/geo-core';

const PREFIX = 'pkgeo:';
const memory = new Map<string, string>();

function readRaw(key: string): string | null {
  try {
    const stored = window.localStorage.getItem(PREFIX + key);
    if (stored !== null) return stored;
  } catch {
    /* fall through to this session's copy */
  }
  return memory.get(key) ?? null;
}

function read<T>(key: string, version: number, validate: (value: unknown) => T | null): T | null {
  try {
    const text = readRaw(key);
    if (text === null) return null;
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null || (parsed as { v?: unknown }).v !== version) return null;
    return validate((parsed as { value?: unknown }).value);
  } catch {
    return null;
  }
}

function write(key: string, version: number, value: unknown): void {
  const text = JSON.stringify({ v: version, value });
  memory.set(key, text);
  try {
    window.localStorage.setItem(PREFIX + key, text);
  } catch {
    /* kept for this session only */
  }
}

const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);
const isInt = (value: unknown, min: number, max: number): value is number => typeof value === 'number' && Number.isInteger(value) && value >= min && value <= max;
const isDate = (value: unknown): value is string => typeof value === 'string' && parseDate(value) !== null;
const isPoints = (value: unknown): value is number[] => Array.isArray(value) && value.length <= DAILY.count && value.every((p) => isInt(p, 0, 100));

// ---- The daily challenge ----------------------------------------------------------

/** One confirmed answer, as kept between visits. */
export interface StoredAnswer {
  id: string;
  lon: number;
  lat: number;
  distanceKm: number;
  points: number;
  hintUsed: boolean;
}

/** The daily challenge being played, or the one finished today. */
export interface DailyRun {
  date: string;
  /** The places it was played with, so a data release in the middle of a day changes nothing. */
  ids: string[];
  /** Saved as each answer is confirmed: a reload resumes at the next question. */
  answers: StoredAnswer[];
  /** True once the result has been counted (streak, history, the one report to the API). */
  done: boolean;
  /** How the result stood among the day's players, when the API said. */
  percentile: number | null;
}

export interface DailyHistoryEntry {
  date: string;
  score: number;
  points: number[];
}

export interface DailyState {
  streak: Streak;
  /** The most recent results, oldest first. */
  history: DailyHistoryEntry[];
  run: DailyRun | null;
}

const DAILY_KEY = 'daily';
const DAILY_VERSION = 1;
export const NO_DAILY: DailyState = { streak: NO_STREAK, history: [], run: null };

function validAnswer(value: unknown): StoredAnswer | null {
  if (!isObject(value)) return null;
  const { id, lon, lat, distanceKm, points, hintUsed } = value;
  if (typeof id !== 'string' || id.length > 80) return null;
  if (typeof lon !== 'number' || typeof lat !== 'number' || !Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) return null;
  if (!isInt(distanceKm, 0, 30_000) || !isInt(points, 0, 100) || typeof hintUsed !== 'boolean') return null;
  return { id, lon, lat, distanceKm, points, hintUsed };
}

function validRun(value: unknown): DailyRun | null {
  if (!isObject(value) || !isDate(value.date)) return null;
  const { ids, answers } = value;
  if (!Array.isArray(ids) || ids.length === 0 || ids.length > DAILY.count || !ids.every((id) => typeof id === 'string' && id.length <= 80)) return null;
  if (!Array.isArray(answers) || answers.length > ids.length) return null;
  const kept = answers.map(validAnswer);
  // An answer belongs to the question in its position.
  if (kept.some((answer, i) => answer === null || answer.id !== ids[i])) return null;
  return { date: value.date, ids: ids as string[], answers: kept as StoredAnswer[], done: value.done === true, percentile: isInt(value.percentile, 0, 100) ? value.percentile : null };
}

function validDaily(value: unknown): DailyState | null {
  if (!isObject(value) || !isObject(value.streak)) return null;
  const { lastDate, current, best } = value.streak;
  if (!(lastDate === null || isDate(lastDate)) || !isInt(current, 0, 100_000) || !isInt(best, 0, 100_000)) return null;
  const history = (Array.isArray(value.history) ? value.history : [])
    .filter((entry): entry is DailyHistoryEntry => isObject(entry) && isDate(entry.date) && isInt(entry.score, 0, 100) && isPoints(entry.points))
    .map(({ date, score, points }) => ({ date, score, points }))
    .slice(-DAILY.historyDays);
  return { streak: { lastDate, current, best: Math.max(best, current) }, history, run: value.run === null ? null : validRun(value.run) };
}

export const loadDaily = (): DailyState => read(DAILY_KEY, DAILY_VERSION, validDaily) ?? NO_DAILY;
export const saveDaily = (state: DailyState): void => write(DAILY_KEY, DAILY_VERSION, { ...state, history: state.history.slice(-DAILY.historyDays) });

// ---- The last settings ------------------------------------------------------------

export interface StoredSettings {
  count: QuestionCount;
  region: Region | null;
  prompt: Prompt;
}

const SETTINGS_KEY = 'settings';
const SETTINGS_VERSION = 1;

function validSettings(value: unknown): StoredSettings | null {
  if (!isObject(value)) return null;
  const count = QUESTION_COUNTS.find((n) => n === value.count);
  const region = value.region === null ? null : REGIONS.find((r) => r === value.region);
  const prompt = value.prompt === 'photo' ? 'photo' : value.prompt === 'name' ? 'name' : null;
  if (count === undefined || region === undefined || prompt === null) return null;
  if (prompt === 'photo' && !(PHOTO_COUNTS as readonly number[]).includes(count)) return null;
  return { count, region, prompt };
}

export const loadSettings = (): StoredSettings | null => read(SETTINGS_KEY, SETTINGS_VERSION, validSettings);
export const saveSettings = (settings: StoredSettings): void => write(SETTINGS_KEY, SETTINGS_VERSION, settings);
