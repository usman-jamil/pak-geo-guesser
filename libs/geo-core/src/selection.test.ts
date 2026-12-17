import { describe, expect, it } from 'vitest';
import { QUOTAS, regionOf, type Category, type Tier } from './config';
import { availableCounts, selectQuestions, type Selectable } from './selection';

/** A small seeded generator, so every run of a test sees the same game. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const PROVINCES = ['punjab', 'sindh', 'khyber-pakhtunkhwa', 'balochistan', 'gilgit-baltistan', 'azad-kashmir'];

/** A pool skewed towards Punjab, like the real data. */
function makePool(): Selectable[] {
  const pool: Selectable[] = [];
  let n = 0;
  for (const category of ['city', 'place', 'district'] as Category[]) {
    for (const tier of [1, 2, 3, 4] as Tier[]) {
      PROVINCES.forEach((province, p) => {
        const copies = province === 'punjab' ? 12 : 3 - (p % 2);
        for (let i = 0; i < copies; i++) pool.push({ id: `e${n++}`, category, tier, province });
      });
    }
  }
  return pool;
}

const tally = <K extends string | number>(items: Selectable[], key: (e: Selectable) => K) =>
  items.reduce((acc, e) => acc.set(key(e), (acc.get(key(e)) ?? 0) + 1), new Map<K, number>());

describe('selectQuestions', () => {
  const pool = makePool();

  for (const count of [5, 10, 20] as const) {
    it(`fills the category and tier quotas for ${count} questions`, () => {
      for (let seed = 1; seed <= 25; seed++) {
        const game = selectQuestions(pool, { count, random: seeded(seed) });
        expect(game).toHaveLength(count);
        expect(new Set(game.map((e) => e.id)).size).toBe(count);
        const byCategory = tally(game, (e) => e.category);
        for (const c of ['city', 'place', 'district'] as Category[]) expect(byCategory.get(c) ?? 0).toBe(QUOTAS[count].category[c]);
        const byTier = tally(game, (e) => e.tier);
        for (const t of [1, 2, 3, 4] as Tier[]) expect(byTier.get(t) ?? 0).toBe(QUOTAS[count].tier[t]);
        for (const n of tally(game, (e) => e.province).values()) expect(n).toBeLessThanOrEqual(QUOTAS[count].maxPerProvince);
      }
    });
  }

  it('returns the easiest questions first', () => {
    const tiers = selectQuestions(pool, { count: 10, random: seeded(3) }).map((e) => e.tier);
    expect(tiers).toEqual([...tiers].sort((a, b) => a - b));
  });

  it('is repeatable with the same random source', () => {
    const a = selectQuestions(pool, { count: 10, random: seeded(9) }).map((e) => e.id);
    const b = selectQuestions(pool, { count: 10, random: seeded(9) }).map((e) => e.id);
    expect(a).toEqual(b);
  });

  it('does not let the largest province dominate', () => {
    let punjab = 0, total = 0;
    for (let seed = 1; seed <= 200; seed++) {
      const game = selectQuestions(pool, { count: 10, random: seeded(seed) });
      punjab += game.filter((e) => e.province === 'punjab').length;
      total += game.length;
    }
    // Punjab is over half of the pool; the weighting brings it well below that.
    expect(punjab / total).toBeLessThan(0.4);
  });

  it('never asks a district and the city it is named after in one game', () => {
    const paired: Selectable[] = [];
    for (let i = 0; i < 12; i++) {
      paired.push({ id: `c${i}`, category: 'city', tier: 1, province: PROVINCES[i % 6]!, pairKey: `k${i}` });
      paired.push({ id: `d${i}`, category: 'district', tier: 1, province: PROVINCES[i % 6]!, pairKey: `k${i}` });
      paired.push({ id: `p${i}`, category: 'place', tier: 1, province: PROVINCES[i % 6]! });
    }
    for (let seed = 1; seed <= 50; seed++) {
      const keys = selectQuestions(paired, { count: 10, random: seeded(seed) }).map((e) => e.pairKey).filter(Boolean);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it('restricts a regional game to that region and drops the province cap', () => {
    const game = selectQuestions(pool, { count: 10, region: 'sindh', random: seeded(4) });
    expect(game).toHaveLength(10);
    expect(game.every((e) => e.province === 'sindh')).toBe(true);
  });

  it('counts Islamabad as Punjab', () => {
    expect(regionOf('islamabad')).toBe('punjab');
    const withCapital = [...pool, { id: 'isb', category: 'city' as Category, tier: 1 as Tier, province: 'islamabad' }];
    const seen = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) for (const e of selectQuestions(withCapital, { count: 20, region: 'punjab', random: seeded(seed) })) seen.add(e.id);
    expect(seen.has('isb')).toBe(true);
  });

  it('gives a missing category\'s slots to the others', () => {
    const noPlaces = pool.filter((e) => e.category !== 'place');
    const game = selectQuestions(noPlaces, { count: 10, random: seeded(5) });
    expect(game).toHaveLength(10);
    expect(game.some((e) => e.category === 'place')).toBe(false);
  });

  it('moves a missing tier\'s slots to the nearest tier', () => {
    const noExpert = pool.filter((e) => e.tier !== 4);
    const game = selectQuestions(noExpert, { count: 10, random: seeded(6) });
    expect(game).toHaveLength(10);
    expect(tally(game, (e) => e.tier).get(3)).toBe(3);
  });

  it('returns what it can when the pool is smaller than the game', () => {
    expect(selectQuestions(pool.slice(0, 3), { count: 10, random: seeded(7) })).toHaveLength(3);
  });
});

describe('availableCounts', () => {
  it('offers a count only when the pool has twice as many entries', () => {
    const pool = makePool();
    expect(availableCounts(pool)).toEqual([5, 10, 20]);
    const eighteen = pool.filter((e) => e.province === 'sindh').slice(0, 18);
    expect(availableCounts(eighteen, 'sindh')).toEqual([5]);
    expect(availableCounts(eighteen.slice(0, 9), 'sindh')).toEqual([]);
  });
});
