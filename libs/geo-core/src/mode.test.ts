import { describe, expect, it } from 'vitest';
import { challengeCode, challengeOutcome, dailyMode, parseChallengeCode, parseFragment, standardMode, type Challenge } from './mode';
import { selectGame, type Selectable } from './selection';

const sample: Challenge = { version: 'a1b2c3', prompt: 'name', region: null, count: 10, seed: 123456789, score: 82 };

describe('challenge codes', () => {
  it('round-trip through build and parse', () => {
    const cases: Challenge[] = [
      sample,
      { ...sample, region: 'khyber-pakhtunkhwa', count: 5, score: 0 },
      { ...sample, region: 'azad-kashmir', count: 20, score: 100, seed: 0 },
      { ...sample, prompt: 'photo', count: 5, seed: 0xffffffff },
      { ...sample, prompt: 'photo', count: 10 },
    ];
    for (const c of cases) expect(parseChallengeCode(challengeCode(c))).toEqual(c);
    expect(challengeCode(sample)).toBe('c/a1b2c3/n/all/10/21i3v9/82');
  });

  it('rejects malformed codes', () => {
    const bad = [
      '', 'c', 'd', 'c/a1b2c3/n/all/10/21i3v9', 'c/a1b2c3/n/all/10/21i3v9/82/', 'c/a1b2c3/n/all/10/21i3v9/82/x',
      'x/a1b2c3/n/all/10/21i3v9/82', 'c/A1B2C3/n/all/10/21i3v9/82', 'c/a1b2c/n/all/10/21i3v9/82', 'c/a1b2c3d/n/all/10/21i3v9/82',
      'c/a1b2c3/x/all/10/21i3v9/82', 'c/a1b2c3/n/mars/10/21i3v9/82', 'c/a1b2c3/n/all/7/21i3v9/82', 'c/a1b2c3/n/all/010/21i3v9/82',
      'c/a1b2c3/n/all/10/zzzzzzz/82', 'c/a1b2c3/n/all/10/-1/82', 'c/a1b2c3/n/all/10/21i3v9/101', 'c/a1b2c3/n/all/10/21i3v9/082',
      'c/a1b2c3/n/all/10/21i3v9/-5', 'c/a1b2c3/n/all/10/21i3v9/8.2', 'c/a1b2c3/n/all/10/<b>/82',
      // Photo-only games have no regions and no 20-question game.
      'c/a1b2c3/p/punjab/10/21i3v9/82', 'c/a1b2c3/p/all/20/21i3v9/82',
    ];
    for (const text of bad) expect(parseChallengeCode(text), text).toBeNull();
  });

  it('give the same questions to whoever opens them', () => {
    const pool: Selectable[] = [];
    for (let i = 0; i < 300; i++) pool.push({ id: `e${i}`, category: (['city', 'place', 'district'] as const)[i % 3]!, tier: ((i % 4) + 1) as 1 | 2 | 3 | 4, province: ['punjab', 'sindh', 'balochistan'][i % 3]! });
    const sent = parseChallengeCode(challengeCode(sample))!;
    const mine = selectGame(pool, { prompt: sample.prompt, count: sample.count, region: sample.region, seed: sample.seed });
    const theirs = selectGame(pool, { prompt: sent.prompt, count: sent.count, region: sent.region, seed: sent.seed });
    expect(theirs.questions.map((q) => q.id)).toEqual(mine.questions.map((q) => q.id));
  });

  it('carry the data version, so a different list is detected', () => {
    const opened = parseChallengeCode(challengeCode(sample))!;
    expect(opened.version === 'a1b2c3').toBe(true);
    expect(opened.version === 'zzzzzz').toBe(false);
  });

  it('compare two scores', () => {
    expect(challengeOutcome(83, 82)).toBe('won');
    expect(challengeOutcome(81, 82)).toBe('lost');
    expect(challengeOutcome(82, 82)).toBe('draw');
  });
});

describe('fragment routes', () => {
  it('open the daily challenge and shared games', () => {
    expect(parseFragment('#d')).toEqual({ name: 'daily' });
    expect(parseFragment('d')).toEqual({ name: 'daily' });
    expect(parseFragment(`#${challengeCode(sample)}`)).toEqual({ name: 'challenge', challenge: sample });
  });

  it('fall back to nothing for anything else', () => {
    for (const hash of ['', '#', '#x', '#d/', '#D', '#daily', '#c/', '#c/a1b2c3/n/all/10/21i3v9/820', '#/d', '#%64', 'javascript:alert(1)']) expect(parseFragment(hash), hash).toBeNull();
  });
});

describe('game modes', () => {
  it('name the game type the API counts', () => {
    expect(standardMode({ prompt: 'name', count: 10, region: null, seed: 1 }).gameType).toBe('all-10');
    expect(standardMode({ prompt: 'name', count: 5, region: 'punjab', seed: 1 }).gameType).toBe('punjab-5');
    expect(standardMode({ prompt: 'photo', count: 10, region: null, seed: 1 }).gameType).toBe('photo-10');
    expect(dailyMode('2026-12-24').gameType).toBe('daily-2026-12-24');
  });

  it('keep photo games to all of Pakistan and the daily to five named questions', () => {
    expect(standardMode({ prompt: 'photo', count: 5, region: 'sindh', seed: 1 }).region).toBeNull();
    const daily = dailyMode('2026-12-24');
    expect(daily).toMatchObject({ kind: 'daily', prompt: 'name', count: 5, region: null, date: '2026-12-24' });
    expect(daily.challenge).toBeUndefined();
    expect(dailyMode('2026-12-24').seed).toBe(daily.seed);
    expect(dailyMode('2026-12-25').seed).not.toBe(daily.seed);
  });

  it('carry the sender\'s score when opened from a link', () => {
    expect(standardMode({ prompt: 'name', count: 10, region: null, seed: 9, challenge: { score: 82 } }).challenge).toEqual({ score: 82 });
  });
});
