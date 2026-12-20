/**
 * When names appear on a map that shows them: the map lab, and the game's
 * exploration mode. The play screen never uses these (it names no place).
 *
 * Zoom 1 shows the whole country. Collision detection thins the names further,
 * so each value is the earliest a tier can appear, not a promise that it fits.
 */
export type LabelTier = 1 | 2 | 3 | 4;

/** Cities: the zoom factor at which each tier starts to appear. */
export const TIER_MIN_ZOOM: Record<LabelTier, number> = { 1: 1, 2: 1.8, 3: 3.5, 4: 6 };

/** Mountain peaks. Peaks cluster tightly, so they start later than cities. */
export const MOUNTAIN_TIER_MIN_ZOOM: Record<LabelTier, number> = { 1: 1, 2: 2.5, 3: 5, 4: 8 };

/** Mountain ranges. */
export const RANGE_TIER_MIN_ZOOM: Record<LabelTier, number> = { 1: 1, 2: 2, 3: 4, 4: 6 };

/** Range names are hidden past this zoom: close up, an area name no longer points at anything. */
export const RANGE_MAX_ZOOM = 12;

/** Districts. They are the lowest priority names. */
export const DISTRICT_TIER_MIN_ZOOM: Record<LabelTier, number> = { 1: 2, 2: 3, 3: 4, 4: 5 };
export const DISTRICT_LABEL = { color: '#7a6f5a', fontSize: 12 };

/** Other places: forts, mosques, lakes, parks and so on. */
export const PLACE_TIER_MIN_ZOOM: Record<LabelTier, number> = { 1: 2, 2: 3.5, 3: 6, 4: 9 };
export const PLACE_LABEL = { color: '#6b4a7a', fontSize: 12 };

/** A tap or click opens the nearest name within this many pixels. */
export const TAP_TOLERANCE_PX = 34;

/** Something a tap can open: a named point, and the zoom at which its name can first appear. */
export interface TapTarget<T> {
  item: T;
  lon: number;
  lat: number;
  minZoom: number;
  /** Lower wins where several targets are in reach: the tier of a place. */
  rank: number;
}

/**
 * The target a tap at `point` means, or null. A name is drawn beside its point,
 * so the reach is generous; a name that cannot be on the map yet at this zoom
 * cannot be tapped; and where several are in reach the better-known one wins.
 */
export function tapTargetAt<T>(
  point: { lon: number; lat: number },
  targets: ReadonlyArray<TapTarget<T>>,
  view: { zoom: number; visibleSpanKm: number },
  /** The shorter side of the map on screen, in CSS pixels. */
  viewportMinPx: number,
  tolerancePx = TAP_TOLERANCE_PX,
): T | null {
  if (!(viewportMinPx > 0)) return null;
  const reachKm = (tolerancePx * view.visibleSpanKm) / viewportMinPx;
  const cos = Math.cos((point.lat * Math.PI) / 180);
  let best: T | null = null;
  let bestScore = Infinity;
  for (const target of targets) {
    if (target.minZoom > view.zoom) continue;
    const km = Math.hypot((target.lon - point.lon) * 111.2 * cos, (target.lat - point.lat) * 111.2);
    if (km > reachKm) continue;
    const score = target.rank + km / reachKm;
    if (score < bestScore) {
      best = target.item;
      bestScore = score;
    }
  }
  return best;
}
