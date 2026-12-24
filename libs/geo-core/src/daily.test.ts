import { afterEach, describe, expect, it } from 'vitest';
import { DAILY, DAILY_BANDS, type Category, type Tier } from './config';
import { NO_STREAK, addDays, bandOf, completeDay, dailySquares, dayNumber, isOpenDailyType, isPlayedDate, msUntilNextPakistanDay, pakistanDate, parseDate, selectDaily, streakOn } from './daily';
import type { Selectable } from './selection';

const PROVINCES = ['punjab', 'sindh', 'khyber-pakhtunkhwa', 'balochistan', 'gilgit-baltistan', 'azad-kashmir'];

/** A pool with the real list's size in each category and tier (2026-12-24), skewed towards Punjab. */
function makePool(): Selectable[] {
  const sizes: Record<Category, number[]> = { city: [14, 34, 131, 97], place: [15, 19, 51, 142], district: [11, 27, 67, 51] };
  const pool: Selectable[] = [];
  for (const category of ['city', 'place', 'district'] as Category[]) {
    sizes[category].forEach((size, t) => {
      for (let i = 0; i < size; i++) {
        const province = i % 3 === 0 ? 'punjab' : PROVINCES[i % PROVINCES.length]!;
        pool.push({ id: `${category}-${t + 1}-${i}`, category, tier: (t + 1) as Tier, province, ...(category !== 'place' && i < 8 ? { pairKey: `k${t}-${i}` } : {}) });
      }
    });
  }
  return pool;
}

/** The test runner's environment; the library itself never reads it. */
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;

describe('pakistanDate', () => {
  const originalZone = env.TZ;
  afterEach(() => {
    if (originalZone === undefined) delete env.TZ;
    else env.TZ = originalZone;
  });

  it('turns over at 19:00 UTC, which is midnight in Pakistan', () => {
    expect(pakistanDate(Date.UTC(2026, 11, 24, 18, 59, 59, 999))).toBe('2026-12-24');
    expect(pakistanDate(Date.UTC(2026, 11, 24, 19, 0, 0, 0))).toBe('2026-12-25');
    expect(pakistanDate(new Date(Date.UTC(2026, 11, 31, 19, 0)))).toBe('2027-01-01');
    expect(pakistanDate(Date.UTC(2028, 1, 28, 19, 0))).toBe('2028-02-29');
  });

  it('is the same on a device in any time zone', () => {
    const moments = [Date.UTC(2026, 11, 24, 18, 59), Date.UTC(2026, 11, 24, 19, 0), Date.UTC(2027, 2, 28, 1, 30), Date.UTC(2027, 5, 30, 23, 59)];
    const expected = ['2026-12-24', '2026-12-25', '2027-03-28', '2027-07-01'];
    for (const zone of ['UTC', 'Asia/Karachi', 'America/Los_Angeles', 'Pacific/Kiritimati', 'Pacific/Niue', 'Europe/London', 'Australia/Lord_Howe']) {
      env.TZ = zone;
      expect(moments.map((m) => pakistanDate(new Date(m))), zone).toEqual(expected);
    }
  });

  it('counts down to the next Pakistan midnight', () => {
    expect(msUntilNextPakistanDay(Date.UTC(2026, 11, 24, 18, 0))).toBe(3_600_000);
    expect(msUntilNextPakistanDay(Date.UTC(2026, 11, 24, 19, 0))).toBe(86_400_000);
    expect(msUntilNextPakistanDay(Date.UTC(2026, 11, 24, 18, 59, 59))).toBe(1000);
  });
});

describe('dates', () => {
  it('accepts only real calendar dates', () => {
    expect(parseDate('2026-12-24')).toEqual({ year: 2026, month: 12, day: 24 });
    expect(parseDate('2028-02-29')).not.toBeNull();
    for (const text of ['2026-02-30', '2027-02-29', '2026-13-01', '2026-00-10', '2026-1-1', '26-12-24', '2026-12-24T00:00', '2026/12/24', '', 'today']) expect(parseDate(text), text).toBeNull();
  });

  it('counts days from the epoch and across month and year ends', () => {
    expect(dayNumber(DAILY.epoch)).toBe(0);
    expect(dayNumber(addDays(DAILY.epoch, 400))).toBe(400);
    expect(dayNumber(addDays(DAILY.epoch, -1))).toBe(-1);
    expect(dayNumber('nonsense')).toBeNull();
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-03-01', -1)).toBe('2027-02-28');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });

  it('knows which dates have had a challenge', () => {
    const now = Date.UTC(2026, 11, 24, 12, 0);
    expect(isPlayedDate('2026-12-24', now)).toBe(true);
    expect(isPlayedDate(DAILY.epoch, now)).toBe(true);
    expect(isPlayedDate('2026-12-25', now)).toBe(false);
    expect(isPlayedDate(addDays(DAILY.epoch, -1), now)).toBe(false);
    expect(isPlayedDate('2026-02-30', now)).toBe(false);
  });
});

describe('selectDaily', () => {
  const pool = makePool();

  it('gives the same five to everyone on the same date', () => {
    const date = addDays(DAILY.epoch, 40);
    const a = selectDaily(pool, date).map((e) => e.id);
    // Another device: its own copy of the list, asked for nothing before.
    const b = selectDaily(pool.map((e) => ({ ...e })), date).map((e) => e.id);
    expect(a).toHaveLength(5);
    expect(b).toEqual(a);
    expect(selectDaily(pool, addDays(date, 1)).map((e) => e.id)).not.toEqual(a);
  });

  it('has nothing before the epoch or for a date that is not one', () => {
    expect(selectDaily(pool, addDays(DAILY.epoch, -1))).toEqual([]);
    expect(selectDaily(pool, '2027-02-30')).toEqual([]);
  });

  it('obeys the quotas and the no-repeat rule for 365 days', () => {
    const lastAsked = new Map<string, number>();
    const tierTotals: Record<number, number> = { 1: 0, 2: 0, 3: 0, 4: 0 };
    for (let day = 0; day < 365; day++) {
      const game = selectDaily(pool, addDays(DAILY.epoch, day));
      expect(game, `day ${day}`).toHaveLength(DAILY.count);
      expect(new Set(game.map((e) => e.id)).size).toBe(DAILY.count);
      for (const category of ['city', 'place', 'district'] as Category[]) expect(game.filter((e) => e.category === category), `day ${day} ${category}`).toHaveLength(DAILY.quota.category[category]);
      for (const province of PROVINCES) expect(game.filter((e) => e.province === province).length).toBeLessThanOrEqual(DAILY.quota.maxPerProvince);
      const pairs = game.map((e) => e.pairKey).filter(Boolean);
      expect(new Set(pairs).size).toBe(pairs.length);
      // The tier row is a target: never more easy questions than it names, and never an expert one.
      const tiers = (t: Tier) => game.filter((e) => e.tier === t).length;
      expect(tiers(4)).toBe(0);
      expect(tiers(1)).toBeLessThanOrEqual(DAILY.quota.tier[1]);
      expect(game.map((e) => e.tier)).toEqual(game.map((e) => e.tier).sort((a, b) => a - b));
      for (const entry of game) {
        tierTotals[entry.tier]!++;
        const last = lastAsked.get(entry.id);
        if (last !== undefined) expect(day - last, `${entry.id} on day ${day}`).toBeGreaterThan(DAILY.noRepeatDays);
        lastAsked.set(entry.id, day);
      }
    }
    // 40 easy entries cannot give 2 a day without repeating inside 31 days; over a
    // year the easy and medium tiers are still used nearly as much as they can be.
    expect(tierTotals[1]! / 365).toBeGreaterThan(1);
    expect((tierTotals[1]! + tierTotals[2]!) / 365).toBeGreaterThan(3.4);
  });
});

describe('streak', () => {
  const play = (dates: string[]) => dates.reduce(completeDay, NO_STREAK);

  it('grows by one for each consecutive day', () => {
    expect(play(['2026-12-24'])).toEqual({ lastDate: '2026-12-24', current: 1, best: 1 });
    expect(play(['2026-12-24', '2026-12-25', '2026-12-26'])).toEqual({ lastDate: '2026-12-26', current: 3, best: 3 });
  });

  it('restarts at 1 after a missed day and remembers the best', () => {
    expect(play(['2026-12-24', '2026-12-25', '2026-12-27'])).toEqual({ lastDate: '2026-12-27', current: 1, best: 2 });
  });

  it('carries over a month end, a year end and a leap day', () => {
    expect(play(['2027-01-30', '2027-01-31', '2027-02-01']).current).toBe(3);
    expect(play(['2026-12-30', '2026-12-31', '2027-01-01']).current).toBe(3);
    expect(play(['2028-02-28', '2028-02-29', '2028-03-01']).current).toBe(3);
    expect(play(['2027-02-28', '2027-03-01']).current).toBe(2);
  });

  it('does not count the same day twice', () => {
    expect(play(['2026-12-24', '2026-12-24'])).toEqual({ lastDate: '2026-12-24', current: 1, best: 1 });
  });

  it('is alive today and tomorrow, and ended after a missed day', () => {
    const streak = play(['2026-12-23', '2026-12-24']);
    expect(streakOn(streak, '2026-12-24')).toEqual({ days: 2, ended: false });
    expect(streakOn(streak, '2026-12-25')).toEqual({ days: 2, ended: false });
    expect(streakOn(streak, '2026-12-26')).toEqual({ days: 0, ended: true });
    expect(streakOn(NO_STREAK, '2026-12-26')).toEqual({ days: 0, ended: false });
  });
});

describe('squares', () => {
  it('band a question by its points', () => {
    expect([100, 90, 89, 60, 59, 30, 29, 0].map(bandOf)).toEqual([0, 0, 1, 1, 2, 2, 3, 3]);
    expect(dailySquares([100, 95, 70, 45, 10])).toBe('🟩🟩🟨🟧🟥');
    expect(DAILY_BANDS.map((b) => b.min)).toEqual([90, 60, 30, 0]);
  });
});

describe('daily game types', () => {
  const now = Date.UTC(2026, 11, 24, 12, 0);

  it('are open for today and yesterday in Pakistan only', () => {
    expect(isOpenDailyType('daily-2026-12-24', now)).toBe(true);
    expect(isOpenDailyType('daily-2026-12-23', now)).toBe(true);
    expect(isOpenDailyType('daily-2026-12-22', now)).toBe(false);
    expect(isOpenDailyType('daily-2026-12-25', now)).toBe(false);
    // 19:30 UTC is already the next day in Pakistan.
    expect(isOpenDailyType('daily-2026-12-25', Date.UTC(2026, 11, 24, 19, 30))).toBe(true);
    expect(isOpenDailyType('daily-2026-12-23', Date.UTC(2026, 11, 24, 19, 30))).toBe(false);
  });

  it('refuse anything that is not a daily type', () => {
    for (const type of ['daily-', 'daily-2026-02-30', 'daily-2026-12-24x', 'Daily-2026-12-24', 'all-10', 'daily-2026-12-24\n', '']) expect(isOpenDailyType(type, now), type).toBe(false);
  });
});
