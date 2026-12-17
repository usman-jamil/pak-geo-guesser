export interface LonLat {
  lon: number;
  lat: number;
}

/** A ring is a closed list of [lon, lat] positions, as in GeoJSON. */
export type Ring = ReadonlyArray<readonly number[]>;
/** Coordinates of a GeoJSON MultiPolygon: polygons, each an outer ring followed by holes. */
export type MultiPolygon = ReadonlyArray<ReadonlyArray<Ring>>;

const EARTH_RADIUS_KM = 6371.0088;
const KM_PER_DEGREE = (Math.PI / 180) * EARTH_RADIUS_KM;
const rad = (deg: number) => (deg * Math.PI) / 180;

/** Great-circle distance in kilometres. */
export function haversineKm(a: LonLat, b: LonLat): number {
  const dLat = rad(b.lat - a.lat);
  const dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Distance from a tap to a circular target: 0 inside, otherwise to the edge. */
export function distanceToCircleKm(tap: LonLat, centre: LonLat, radiusKm: number): number {
  return Math.max(0, haversineKm(tap, centre) - radiusKm);
}

function inRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i]![0]!, yi = ring[i]![1]!, xj = ring[j]![0]!, yj = ring[j]![1]!;
    if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pointInMultiPolygon(point: LonLat, polygons: MultiPolygon): boolean {
  for (const polygon of polygons) {
    const outer = polygon[0];
    if (!outer || !inRing(point.lon, point.lat, outer)) continue;
    if (!polygon.slice(1).some((hole) => inRing(point.lon, point.lat, hole))) return true;
  }
  return false;
}

/**
 * Distance from a tap to an area: 0 inside, otherwise to the nearest edge.
 * Edges are measured on a flat plane centred on the tap, which is accurate to
 * well under one percent at the distances the game scores (up to 500 km).
 */
export function distanceToMultiPolygonKm(tap: LonLat, polygons: MultiPolygon): number {
  if (pointInMultiPolygon(tap, polygons)) return 0;
  const kx = Math.cos(rad(tap.lat)) * KM_PER_DEGREE;
  let best = Infinity;
  for (const polygon of polygons) {
    for (const ring of polygon) {
      for (let i = 1; i < ring.length; i++) {
        const ax = (ring[i - 1]![0]! - tap.lon) * kx, ay = (ring[i - 1]![1]! - tap.lat) * KM_PER_DEGREE;
        const bx = (ring[i]![0]! - tap.lon) * kx, by = (ring[i]![1]! - tap.lat) * KM_PER_DEGREE;
        const dx = bx - ax, dy = by - ay;
        const lengthSq = dx * dx + dy * dy;
        // Closest point on the segment to the origin (the tap).
        const t = lengthSq === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / lengthSq));
        const d = Math.hypot(ax + t * dx, ay + t * dy);
        if (d < best) best = d;
      }
    }
  }
  return best;
}
