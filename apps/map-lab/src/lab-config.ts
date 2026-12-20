import type { City } from '@pkgeo/data';

/**
 * The zoom factor at which cities of each tier start to appear. Zoom 1 shows the
 * whole country. Collision detection thins the names further, so these are the
 * earliest a tier can appear, not a guarantee that every name fits.
 */
export const TIER_MIN_ZOOM: Record<City['tier'], number> = {
  1: 1,
  2: 1.8,
  3: 3.5,
  4: 6,
};

/** The same for mountain peaks. Peaks cluster tightly, so they start later than cities. */
export const MOUNTAIN_TIER_MIN_ZOOM: Record<City['tier'], number> = {
  1: 1,
  2: 2.5,
  3: 5,
  4: 8,
};

/** Mountain ranges: the zoom at which each tier's name appears. */
export const RANGE_TIER_MIN_ZOOM: Record<City['tier'], number> = {
  1: 1,
  2: 2,
  3: 4,
  4: 6,
};

/** Range names are hidden past this zoom: close up, an area name no longer points at anything. */
export const RANGE_MAX_ZOOM = 12;

/** Districts: the zoom at which each tier's name appears. They are the lowest priority names. */
export const DISTRICT_TIER_MIN_ZOOM: Record<City['tier'], number> = {
  1: 2,
  2: 3,
  3: 4,
  4: 5,
};

export const DISTRICT_LABEL = { color: '#7a6f5a', fontSize: 12 };

export const LABEL_FONT_FAMILY = "'Noto Nastaliq Urdu', serif";

/** Other places (forts, mosques, lakes, parks): the zoom at which each tier's name appears. */
export const PLACE_TIER_MIN_ZOOM: Record<City['tier'], number> = {
  1: 2,
  2: 3.5,
  3: 6,
  4: 9,
};

export const PLACE_LABEL = { color: '#6b4a7a', fontSize: 12 };

/** A click opens the nearest place within this many pixels. */
export const TAP_TOLERANCE_PX = 34;
