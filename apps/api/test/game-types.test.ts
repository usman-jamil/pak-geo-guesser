import { describe, expect, it } from 'vitest';
import { QUESTION_COUNTS, REGIONS, availableCounts, type Selectable } from '@pkgeo/geo-core';
import { gameType } from '@pkgeo/share';
import locations from '../../../libs/data/assets/locations/locations.json';
import gameTypes from '../src/generated/game-types.json';

describe('generated game types', () => {
  const pool = locations as unknown as Selectable[];

  it('are exactly the games the home screen can start', () => {
    const offered = [null, ...REGIONS].flatMap((region) => availableCounts(pool, region).map((count) => gameType(region, count)));
    expect([...gameTypes].sort()).toEqual(offered.sort());
  });

  it('include every length for all of Pakistan', () => {
    for (const count of QUESTION_COUNTS) expect(gameTypes).toContain(`all-${count}`);
  });
});
