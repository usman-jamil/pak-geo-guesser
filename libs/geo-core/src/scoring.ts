import { PERCENTILE_MIN_GAMES, SCORING } from './config';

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

/**
 * The whole percent of recorded games that scored lower than this one, or null
 * while too few games are recorded for the number to mean anything. `games`
 * counts every recorded game of the type, this one included.
 */
export function percentileOf(games: number, lower: number): number | null {
  if (!Number.isInteger(games) || !Number.isInteger(lower) || lower < 0 || lower >= games) return null;
  if (games < PERCENTILE_MIN_GAMES) return null;
  return Math.round((100 * lower) / games);
}
