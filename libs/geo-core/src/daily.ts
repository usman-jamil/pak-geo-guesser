// The daily challenge: the Pakistan date, the day's questions, the streak and the
// squares. Everything here is a pure function of a date and the location list.
import { DAILY, DAILY_BANDS, type Category, type Tier } from './config';
import { fnv1a, seededRandom } from './seed';
import { selectQuestions, shuffle, type Selectable } from './selection';

const DAY_MS = 86_400_000;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const pad = (n: number) => String(n).padStart(2, '0');

/**
 * The calendar date in Pakistan at this moment, as YYYY-MM-DD, on any device.
 * It is computed from UTC with a fixed offset and never reads the device's own
 * time zone. Everything that needs "today" calls this.
 */
export function pakistanDate(now: number | Date): string {
  const shifted = new Date(Number(now) + DAILY.utcOffsetHours * 3_600_000);
  return `${shifted.getUTCFullYear()}-${pad(shifted.getUTCMonth() + 1)}-${pad(shifted.getUTCDate())}`;
}

/** Milliseconds until the next day starts in Pakistan. */
export function msUntilNextPakistanDay(now: number | Date): number {
  const shifted = Number(now) + DAILY.utcOffsetHours * 3_600_000;
  return DAY_MS - (((shifted % DAY_MS) + DAY_MS) % DAY_MS);
}

/** The parts of a real calendar date written YYYY-MM-DD, or null (2026-02-30 is not a date). */
export function parseDate(text: string): { year: number; month: number; day: number } | null {
  const match = DATE_PATTERN.exec(text);
  if (!match) return null;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const utc = new Date(Date.UTC(year, month - 1, day));
  return utc.getUTCFullYear() === year && utc.getUTCMonth() === month - 1 && utc.getUTCDate() === day ? { year, month, day } : null;
}

const utcDay = (date: string): number | null => {
  const parts = parseDate(date);
  return parts ? Math.round(Date.UTC(parts.year, parts.month - 1, parts.day) / DAY_MS) : null;
};

/** Whole days from the epoch in config to this date; negative before it, null when the text is not a date. */
export function dayNumber(date: string): number | null {
  const day = utcDay(date);
  return day === null ? null : day - utcDay(DAILY.epoch)!;
}

/** The date this many days after (or before) another. */
export function addDays(date: string, days: number): string {
  const day = utcDay(date);
  if (day === null) return date;
  const moved = new Date((day + days) * DAY_MS);
  return `${moved.getUTCFullYear()}-${pad(moved.getUTCMonth() + 1)}-${pad(moved.getUTCDate())}`;
}

/** A date that has had a daily challenge by now: real, not before the epoch, not after today in Pakistan. */
export function isPlayedDate(date: string, now: number | Date): boolean {
  const day = dayNumber(date);
  return day !== null && day >= 0 && date <= pakistanDate(now);
}

// ---- The day's questions ----------------------------------------------------------

/** The seed of a day's game. It comes from the date alone. */
export const dailySeed = (date: string): number => fnv1a(`daily:${date}`);

const DAILY_TIERS: readonly Tier[] = [1, 2, 3];

/**
 * How many questions of each tier a day asks. The targets in config are met
 * only as far as a tier can supply them without repeating a place inside the
 * no-repeat window; what it cannot supply passes to the next tier, spread
 * evenly over the days instead of arriving in runs.
 */
function tierSlots(sizes: Record<Tier, number>, day: number): Record<Tier, number> {
  const window = DAILY.noRepeatDays + 1;
  const slots: Record<Tier, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
  let carried = 0;
  let before = 0;
  const upTo = (rate: number) => Math.floor((day + 1) * rate) - Math.floor(day * rate);
  DAILY_TIERS.forEach((tier, i) => {
    const wanted = DAILY.quota.tier[tier] + carried;
    const last = i === DAILY_TIERS.length - 1;
    const rate = last ? wanted : Math.min(wanted, sizes[tier] / window);
    carried = wanted - rate;
    const after = last ? DAILY.count : before + rate;
    slots[tier] = upTo(after) - upTo(before);
    before = after;
  });
  return slots;
}

/**
 * Gives each of the day's tier slots a category. An easier slot goes to the
 * category that has the most rested entries of that tier left, so the small
 * easy groups (11 districts, 14 cities, 15 places today) empty at the same pace.
 */
function pairSlots(free: readonly Selectable[], tiers: Record<Tier, number>, random: () => number): Array<{ category: Category; tier: Tier }> {
  const left = new Map<string, number>();
  for (const entry of free) left.set(`${entry.category}:${entry.tier}`, (left.get(`${entry.category}:${entry.tier}`) ?? 0) + 1);
  const open: Record<Category, number> = { ...DAILY.quota.category };
  const slots: Array<{ category: Category; tier: Tier }> = [];
  for (const tier of DAILY_TIERS) {
    for (let n = 0; n < tiers[tier]; n++) {
      // Shuffled first, so equal groups take turns.
      const categories = shuffle((Object.keys(open) as Category[]).filter((c) => open[c] > 0), random);
      const category = categories.sort((a, b) => (left.get(`${b}:${tier}`) ?? 0) - (left.get(`${a}:${tier}`) ?? 0))[0];
      if (!category) return slots;
      slots.push({ category, tier });
      open[category]--;
      left.set(`${category}:${tier}`, (left.get(`${category}:${tier}`) ?? 0) - 1);
    }
  }
  return slots;
}

/** Per location list: the questions of every day drawn so far, from the epoch on. */
const drawn = new WeakMap<object, string[][]>();

/**
 * The five questions of a day: the same for everyone, from the date and the
 * location list alone. To keep a place from returning within the no-repeat
 * window, the days are drawn in order from the epoch, each one leaving out what
 * the days before it asked.
 */
export function selectDaily<T extends Selectable>(all: readonly T[], date: string): T[] {
  const target = dayNumber(date);
  if (target === null || target < 0) return [];
  let days = drawn.get(all);
  if (!days) drawn.set(all, (days = []));

  if (days.length <= target) {
    const pool = all.filter((entry) => entry.tier <= 3);
    const sizes: Record<Tier, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (const entry of pool) sizes[entry.tier]++;
    // Only the days inside the window matter for what is still resting.
    const lastAsked = new Map<string, number>();
    for (let day = Math.max(0, days.length - DAILY.noRepeatDays); day < days.length; day++) for (const id of days[day]!) lastAsked.set(id, day);
    for (let day = days.length; day <= target; day++) {
      const free = pool.filter((entry) => {
        const last = lastAsked.get(entry.id);
        return last === undefined || day - last > DAILY.noRepeatDays;
      });
      const random = seededRandom(dailySeed(addDays(DAILY.epoch, day)));
      const questions = selectQuestions(free, { count: DAILY.count, quota: DAILY.quota, slots: pairSlots(free, tierSlots(sizes, day), random), preferHarder: true, random });
      for (const question of questions) lastAsked.set(question.id, day);
      days.push(questions.map((q) => q.id));
    }
  }
  const byId = new Map(all.map((entry) => [entry.id, entry]));
  return days[target]!.map((id) => byId.get(id)!);
}

// ---- Streak ---------------------------------------------------------------------

export interface Streak {
  /** The last Pakistan date a daily challenge was completed, or null. */
  lastDate: string | null;
  current: number;
  best: number;
}

export const NO_STREAK: Streak = { lastDate: null, current: 0, best: 0 };

/** The streak after completing the challenge of `date`: one longer when the day before was completed too, otherwise 1. */
export function completeDay(streak: Streak, date: string): Streak {
  if (streak.lastDate === date) return streak;
  const current = streak.lastDate === addDays(date, -1) ? streak.current + 1 : 1;
  return { lastDate: date, current, best: Math.max(streak.best, current) };
}

/** The streak as it stands today: it is alive while today or yesterday was completed. */
export function streakOn(streak: Streak, today: string): { days: number; ended: boolean } {
  if (streak.lastDate === today || streak.lastDate === addDays(today, -1)) return { days: streak.current, ended: false };
  return { days: 0, ended: streak.current > 0 };
}

// ---- Squares --------------------------------------------------------------------

/** The band a question's points fall in: 0 is the best. */
export function bandOf(points: number): number {
  const index = DAILY_BANDS.findIndex((band) => points >= band.min);
  return index === -1 ? DAILY_BANDS.length - 1 : index;
}

/** One square per question, in question order. The squares never name a place. */
export const dailySquares = (points: readonly number[]): string => points.map((p) => DAILY_BANDS[bandOf(p)]!.square).join('');

// ---- Game type ------------------------------------------------------------------

const DAILY_TYPE = /^daily-(\d{4}-\d{2}-\d{2})$/;

export const dailyGameType = (date: string): string => `daily-${date}`;

/** A daily game type is counted only for today or yesterday in Pakistan. */
export function isOpenDailyType(gameType: string, now: number | Date): boolean {
  const date = DAILY_TYPE.exec(gameType)?.[1];
  if (!date || parseDate(date) === null) return false;
  const today = pakistanDate(now);
  return date === today || date === addDays(today, -1);
}
