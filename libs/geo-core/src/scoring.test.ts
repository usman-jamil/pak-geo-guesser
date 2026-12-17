import { describe, expect, it } from 'vitest';
import { gameScore, pointsFor } from './scoring';

describe('pointsFor', () => {
  it('gives full points inside the target', () => expect(pointsFor(0)).toBe(100));
  it('halves every 75 km', () => {
    expect(pointsFor(75)).toBe(50);
    expect(pointsFor(150)).toBe(25);
    expect(pointsFor(225)).toBe(13);
  });
  it('still scores at exactly 500 km and nothing beyond', () => {
    expect(pointsFor(500)).toBe(1);
    expect(pointsFor(500.1)).toBe(0);
    expect(pointsFor(2000)).toBe(0);
  });
  it('treats a negative distance as inside', () => expect(pointsFor(-3)).toBe(100));
  it('caps a hinted question at 70', () => {
    expect(pointsFor(0, true)).toBe(70);
    expect(pointsFor(10, true)).toBe(70);
    expect(pointsFor(75, true)).toBe(50);
  });
});

describe('gameScore', () => {
  it('is the rounded mean of the points', () => {
    expect(gameScore([100, 50, 25])).toBe(58);
    expect(gameScore([100, 100])).toBe(100);
    expect(gameScore([0, 0, 1])).toBe(0);
  });
  it('is 0 for an empty game', () => expect(gameScore([])).toBe(0));
});
