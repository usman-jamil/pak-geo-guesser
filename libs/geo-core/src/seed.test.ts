import { describe, expect, it } from 'vitest';
import { PHOTO_QUOTAS, QUOTAS, type Category, type Tier } from './config';
import { DATA_VERSION_PATTERN, dataVersionOf, fnv1a, parseSeed, randomSeed, seededRandom, seedToText, type Versioned } from './seed';
import { photoCounts, photoPool, selectGame, type Selectable } from './selection';

const PROVINCES = ['punjab', 'sindh', 'khyber-pakhtunkhwa', 'balochistan', 'gilgit-baltistan', 'azad-kashmir'];

function makePool(): Selectable[] {
  const pool: Selectable[] = [];
  let n = 0;
  for (const category of ['city', 'place', 'district'] as Category[]) {
    for (const tier of [1, 2, 3, 4] as Tier[]) {
      PROVINCES.forEach((province) => {
        for (let i = 0; i < 6; i++) pool.push({ id: `e${n++}`, category, tier, province, photoMode: category !== 'district' && i < 4 });
      });
    }
  }
  return pool;
}

const tally = <K extends string | number>(items: Selectable[], key: (e: Selectable) => K) =>
  items.reduce((acc, e) => acc.set(key(e), (acc.get(key(e)) ?? 0) + 1), new Map<K, number>());

describe('fnv1a', () => {
  it('matches the published test vectors', () => {
    expect(fnv1a('')).toBe(0x811c9dc5);
    expect(fnv1a('a')).toBe(0xe40c292c);
    expect(fnv1a('foobar')).toBe(0xbf9cf968);
  });
});

describe('seededRandom', () => {
  it('gives the same numbers for the same seed, all in [0, 1)', () => {
    const a = seededRandom(42), b = seededRandom(42);
    for (let i = 0; i < 1000; i++) {
      const value = a();
      expect(value).toBe(b());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });

  it('gives different numbers for different seeds', () => {
    expect(seededRandom(1)()).not.toBe(seededRandom(2)());
  });
});

describe('seeds in links', () => {
  it('round-trips through base 36', () => {
    for (const seed of [0, 1, 35, 36, 123456789, 0xffffffff]) expect(parseSeed(seedToText(seed))).toBe(seed);
    for (let i = 0; i < 200; i++) {
      const seed = randomSeed();
      expect(Number.isInteger(seed) && seed >= 0 && seed <= 0xffffffff).toBe(true);
      expect(parseSeed(seedToText(seed))).toBe(seed);
    }
  });

  it('rejects anything that is not a 32-bit seed', () => {
    for (const text of ['', '-1', '1.5', 'ABC', '01', ' 1', '1z141z4', 'zzzzzzz', '12345678', '1/2', 'é']) expect(parseSeed(text)).toBeNull();
    expect(parseSeed('1z141z3')).toBe(0xffffffff);
  });
});

describe('selectGame', () => {
  const pool = makePool();

  it('gives the same questions in the same order for the same seed', () => {
    for (const count of [5, 10, 20] as const) {
      const a = selectGame(pool, { prompt: 'name', count, region: null, seed: 777 }).questions.map((e) => e.id);
      const b = selectGame([...pool], { prompt: 'name', count, region: null, seed: 777 }).questions.map((e) => e.id);
      expect(a).toEqual(b);
      expect(a).toHaveLength(count);
    }
  });

  it('gives a different game for a different seed', () => {
    const a = selectGame(pool, { prompt: 'name', count: 10, region: null, seed: 1 }).questions.map((e) => e.id);
    const b = selectGame(pool, { prompt: 'name', count: 10, region: null, seed: 2 }).questions.map((e) => e.id);
    expect(a).not.toEqual(b);
  });

  it('still fills the quotas for seeded games', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const { questions } = selectGame(pool, { prompt: 'name', count: 10, region: null, seed });
      const byCategory = tally(questions, (e) => e.category);
      for (const c of ['city', 'place', 'district'] as Category[]) expect(byCategory.get(c) ?? 0).toBe(QUOTAS[10].category[c]);
      const byTier = tally(questions, (e) => e.tier);
      for (const t of [1, 2, 3, 4] as Tier[]) expect(byTier.get(t) ?? 0).toBe(QUOTAS[10].tier[t]);
      for (const n of tally(questions, (e) => e.province).values()) expect(n).toBeLessThanOrEqual(QUOTAS[10].maxPerProvince);
    }
  });

  it('keeps a regional game inside its region', () => {
    const { questions } = selectGame(pool, { prompt: 'name', count: 10, region: 'sindh', seed: 5 });
    expect(questions).toHaveLength(10);
    expect(questions.every((e) => e.province === 'sindh')).toBe(true);
  });

  it('draws photo games only from approved photos: places, and cities of tiers 1 and 2', () => {
    expect(photoPool(pool).every((e) => e.photoMode && (e.category === 'place' || (e.category === 'city' && e.tier <= 2)))).toBe(true);
    expect(photoCounts(pool)).toEqual([5, 10]);
    for (const count of [5, 10] as const) {
      for (let seed = 1; seed <= 30; seed++) {
        const { questions, reserves } = selectGame(pool, { prompt: 'photo', count, region: null, seed });
        expect(questions).toHaveLength(count);
        const byCategory = tally(questions, (e) => e.category);
        expect(byCategory.get('place') ?? 0).toBe(PHOTO_QUOTAS[count].category.place);
        expect(byCategory.get('city') ?? 0).toBe(PHOTO_QUOTAS[count].category.city);
        expect(byCategory.get('district') ?? 0).toBe(0);
        expect([...questions, ...reserves].every((e) => e.photoMode)).toBe(true);
        // The stand-ins are other questions, and the same ones every time.
        const asked = new Set(questions.map((e) => e.id));
        expect(reserves.some((e) => asked.has(e.id))).toBe(false);
        expect(reserves.length).toBeGreaterThan(0);
        expect(selectGame(pool, { prompt: 'photo', count, region: null, seed }).reserves.map((e) => e.id)).toEqual(reserves.map((e) => e.id));
      }
    }
  });

  it('offers no photo game until enough photos are approved', () => {
    const few = pool.map((e, i) => ({ ...e, photoMode: e.photoMode && i % 9 === 0 }));
    expect(photoPool(few).length).toBeLessThan(60);
    expect(photoCounts(few)).toEqual([]);
    expect(photoCounts(pool.map((e) => ({ ...e, photoMode: false })))).toEqual([]);
  });
});

describe('dataVersionOf', () => {
  const entries: Array<Versioned & { nameUr: string }> = [
    { id: 'city-a', category: 'city', tier: 1, province: 'punjab', pairKey: 'a', nameUr: 'الف' },
    { id: 'place-b', category: 'place', tier: 2, province: 'sindh', nameUr: 'ب' },
    { id: 'district-a', category: 'district', tier: 3, province: 'punjab', pairKey: 'a', nameUr: 'ضلع الف' },
  ];
  const version = dataVersionOf(entries);
  const changed = (index: number, patch: Partial<Versioned & { nameUr: string }>) => dataVersionOf(entries.map((e, i) => (i === index ? { ...e, ...patch } : e)));

  it('is six base-36 characters', () => {
    expect(version).toMatch(DATA_VERSION_PATTERN);
    expect(dataVersionOf([])).toMatch(DATA_VERSION_PATTERN);
  });

  it('changes when anything that decides selection changes', () => {
    expect(dataVersionOf([entries[1]!, entries[0]!, entries[2]!])).not.toBe(version);
    expect(changed(0, { tier: 2 })).not.toBe(version);
    expect(changed(1, { province: 'punjab' })).not.toBe(version);
    expect(changed(1, { category: 'city' })).not.toBe(version);
    expect(changed(2, { pairKey: 'c' })).not.toBe(version);
    expect(changed(1, { photoMode: true })).not.toBe(version);
    expect(dataVersionOf(entries.slice(0, 2))).not.toBe(version);
  });

  it('does not change when a name is corrected', () => {
    expect(changed(0, { nameUr: 'الف مصحح' })).toBe(version);
  });
});
