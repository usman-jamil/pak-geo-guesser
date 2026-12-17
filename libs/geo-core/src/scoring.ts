import { SCORING } from './config';

/** Points for one question, from the distance between the tap and the target. */
export function pointsFor(distanceKm: number, hintUsed = false): number {
  const d = Math.max(0, distanceKm);
  const raw = d === 0 ? SCORING.fullPoints : d > SCORING.zeroBeyondKm ? 0 : Math.round(SCORING.fullPoints * 0.5 ** (d / SCORING.halfLifeKm));
  return hintUsed ? Math.min(raw, SCORING.hintCap) : raw;
}

/** The score of a game: the mean of its questions' points, a whole number from 0 to 100. */
export function gameScore(points: readonly number[]): number {
  if (points.length === 0) return 0;
  return Math.round(points.reduce((sum, p) => sum + p, 0) / points.length);
}
