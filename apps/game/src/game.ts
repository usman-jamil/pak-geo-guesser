import type { GameLocation } from '@pkgeo/data';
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
