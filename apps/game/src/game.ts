import type { GameLocation } from '@pkgeo/data';
import type { StoredAnswer } from './storage';
import { distanceToCircleKm, distanceToMultiPolygonKm, pointsFor, type LonLat, type MultiPolygon } from '@pkgeo/geo-core';

export interface Answer {
  location: GameLocation;
  guess: LonLat;
  /** Kilometres from the tap to the target; 0 when the tap is inside it. */
  distanceKm: number;
  points: number;
  hintUsed: boolean;
}

/** Scores one tap. A district is measured against its boundary, everything else against its circle. */
export function scoreAnswer(location: GameLocation, guess: LonLat, hintUsed: boolean, districts: Map<string, MultiPolygon>): Answer {
  const polygon = location.pcode ? districts.get(location.pcode) : undefined;
  const distance = polygon
    ? distanceToMultiPolygonKm(guess, polygon)
    : distanceToCircleKm(guess, location, location.radiusKm ?? 10);
  const distanceKm = Math.round(distance);
  return { location, guess, distanceKm, points: pointsFor(distanceKm, hintUsed), hintUsed };
}

/** An answer as the browser keeps it between visits: the place by id, not the whole entry. */
export const storeAnswer = (answer: Answer): StoredAnswer => ({
  id: answer.location.id,
  lon: answer.guess.lon,
  lat: answer.guess.lat,
  distanceKm: answer.distanceKm,
  points: answer.points,
  hintUsed: answer.hintUsed,
});

/** Stored answers back as answers. Null when a place is no longer in the list. */
export function restoreAnswers(stored: readonly StoredAnswer[], byId: ReadonlyMap<string, GameLocation>): Answer[] | null {
  const answers: Answer[] = [];
  for (const item of stored) {
    const location = byId.get(item.id);
    if (!location) return null;
    answers.push({ location, guess: { lon: item.lon, lat: item.lat }, distanceKm: item.distanceKm, points: item.points, hintUsed: item.hintUsed });
  }
  return answers;
}
