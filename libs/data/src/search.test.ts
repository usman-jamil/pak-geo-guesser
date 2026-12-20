import { describe, expect, it } from 'vitest';
import file from '../assets/locations/locations.json';
import { buildSearchIndex, latinSkeleton, latinWords, MatchRank, searchLocations, SEARCH_MAX_RESULTS, urduWords } from './search';
import type { GameLocation } from './types';

// The real list the game loads, so the tests cover every name in it.
const locations = (Array.isArray(file) ? file : (file as { locations: unknown }).locations) as GameLocation[];
const index = buildSearchIndex(locations);

const ids = (query: string) => searchLocations(index, query).map((m) => m.location.id);
const first = (query: string) => searchLocations(index, query)[0]?.location.id;

describe('normalising', () => {
  it('lower-cases Latin text, drops accents and apostrophes, and makes doubled letters single', () => {
    expect(latinWords("Gujranwalla  D.G. Khān's")).toEqual(['gujranwala', 'd', 'g', 'khans']);
  });

  it('levels spelling swaps and drops vowels after the first letter', () => {
    expect(latinSkeleton('faisalabad')).toBe(latinSkeleton('faislabad'));
    expect(latinSkeleton('qila')).toBe(latinSkeleton('killa'));
    expect(latinSkeleton('attock')).toBe('atck');
    expect(latinSkeleton('moenjodaro')).toBe(latinSkeleton('mohenjodaro'));
  });

  it('levels Urdu letter forms, strips diacritics and drops the word for district', () => {
    expect(urduWords('ضلع كراچي')).toEqual(urduWords('کراچی'));
    expect(urduWords('سفرِ')).toEqual(['سفر']);
    expect(urduWords('لاهور')).toEqual(urduWords('لاہور'));
  });
});

describe('searching in English', () => {
  it('finds a city from the start of its name', () => {
    expect(first('Laho')).toBe('city-lahore');
  });

  it('ignores doubled letters and case', () => {
    expect(first('GUJRANWALLA')).toBe('city-gujranwala');
  });

  it('offers both the city and the district of the same name, the city first', () => {
    const found = ids('Gujranwala');
    expect(found.slice(0, 2)).toEqual(['city-gujranwala', 'district-gujranwala']);
  });

  it('finds a name from the starts of its words', () => {
    expect(first('D G Khan')).toBe('city-dera-ghazi-khan');
    expect(first('dg khan')).toBe('city-dera-ghazi-khan');
    expect(searchLocations(index, 'dg khan')[0]?.rank).toBe(MatchRank.Initials);
  });

  it('finds a later word of a name', () => {
    expect(ids('ghazi kh')).toContain('city-dera-ghazi-khan');
  });

  it('falls back to ignoring vowels', () => {
    expect(ids('faislabad')).toContain('city-faisalabad');
    expect(ids('peshawer')).toContain('city-peshawar');
    expect(first('moenjodaro')).toBe('place-mohenjo-daro');
  });

  it('lists a name that starts with the query before one that only contains it', () => {
    const found = searchLocations(index, 'kot');
    const ranks = found.map((m) => m.rank);
    expect([...ranks].sort((a, b) => a - b)).toEqual(ranks);
    expect(found[0]?.rank).toBeLessThanOrEqual(MatchRank.NameStart);
  });

  it('lists better-known places first among equal matches', () => {
    const found = searchLocations(index, 'mu').filter((m) => m.rank === MatchRank.NameStart);
    const tiers = found.map((m) => m.location.tier);
    expect([...tiers].sort((a, b) => a - b)).toEqual(tiers);
  });
});

describe('searching in Urdu', () => {
  it('finds a city from the start of its name', () => {
    expect(first('لاہو')).toBe('city-lahore');
  });

  it('accepts Arabic letter forms', () => {
    expect(first('كراچي')).toBe('city-karachi');
  });

  it('offers the city and the district, and only districts once ضلع is typed', () => {
    expect(ids('کوئٹہ').slice(0, 2)).toEqual(['city-quetta', 'district-quetta']);
    const districts = searchLocations(index, 'ضلع کوئٹہ');
    expect(districts[0]?.location.id).toBe('district-quetta');
    expect(districts.every((m) => m.location.category === 'district')).toBe(true);
  });
});

describe('limits', () => {
  it('finds nothing for one character or for nonsense', () => {
    expect(ids('l')).toEqual([]);
    expect(ids('ل')).toEqual([]);
    expect(ids('zzqxj')).toEqual([]);
  });

  it('returns at most the configured number of results', () => {
    expect(ids('ka').length).toBeLessThanOrEqual(SEARCH_MAX_RESULTS);
  });
});

describe('the whole dataset', () => {
  it('finds every entry by its own English name', () => {
    const missed = locations.filter((l) => !ids(l.nameEn ?? '').includes(l.id)).map((l) => l.id);
    expect(missed).toEqual([]);
  });

  it('finds every entry by its own Urdu name', () => {
    const missed = locations.filter((l) => !ids(l.nameUr).includes(l.id)).map((l) => l.id);
    expect(missed).toEqual([]);
  });
});
