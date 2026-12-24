import { describe, expect, it } from 'vitest';
import { DATA_VERSION_PATTERN, QUESTION_COUNTS, REGIONS, addDays, availableCounts, dataVersionOf, DAILY, photoCounts, selectDaily, standardGameType, type Selectable } from '@pkgeo/geo-core';
import { gameType } from '@pkgeo/share';
import locations from '../../../libs/data/assets/locations/locations.json';
import builtFor from '../../../libs/data/src/generated/data-version.json';
import version from '../src/generated/data-version.json';
import gameTypes from '../src/generated/game-types.json';

describe('generated game types', () => {
  const pool = locations as unknown as Selectable[];

  it('are exactly the games the home screen can start', () => {
    const named = [null, ...REGIONS].flatMap((region) => availableCounts(pool, region).map((count) => gameType(region, count)));
    // Photo-only games appear once enough photos are approved; the daily challenge is checked by rule, not listed.
    const photo = photoCounts(pool).map((count) => standardGameType('photo', null, count));
    expect([...gameTypes].sort()).toEqual([...named, ...photo].sort());
    expect(gameTypes.some((type) => type.startsWith('daily'))).toBe(false);
  });

  it('include every length for all of Pakistan', () => {
    for (const count of QUESTION_COUNTS) expect(gameTypes).toContain(`all-${count}`);
  });
});

describe('generated data version', () => {
  it('is the version of the location list as it is now', () => {
    const current = dataVersionOf(locations as unknown as Selectable[]);
    expect(current).toMatch(DATA_VERSION_PATTERN);
    expect(version.dataVersion).toBe(current);
    expect(builtFor.dataVersion).toBe(current);
  });
});

describe('the daily challenge on the real list', () => {
  const pool = locations as unknown as Selectable[];

  it('asks 2 cities, 2 places and 1 district a day, no expert question, and repeats nothing within 30 days', () => {
    const lastAsked = new Map<string, number>();
    for (let day = 0; day < 365; day++) {
      const game = selectDaily(pool, addDays(DAILY.epoch, day));
      expect(game.map((e) => e.category).sort(), `day ${day}`).toEqual(['city', 'city', 'district', 'place', 'place']);
      expect(game.every((e) => e.tier <= 3)).toBe(true);
      for (const entry of game) {
        const last = lastAsked.get(entry.id);
        if (last !== undefined) expect(day - last, `${entry.id} on day ${day}`).toBeGreaterThan(DAILY.noRepeatDays);
        lastAsked.set(entry.id, day);
      }
    }
  });
});
