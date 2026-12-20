import type { MapLayer } from '@pkgeo/map';

export const FONT_FAMILY = "'Noto Nastaliq Urdu', serif";

/** The layers the player can switch on and off, in the order they are listed. */
export const PLAYER_LAYERS = ['provinceLines', 'districtLines', 'elevation', 'rivers', 'lakes', 'roads', 'labels'] as const satisfies readonly MapLayer[];
export type PlayerLayer = (typeof PLAYER_LAYERS)[number];

/** District lines start off: they crowd the map and make a district question easier. */
export const DEFAULT_LAYERS: Record<PlayerLayer, boolean> = {
  provinceLines: true,
  districtLines: false,
  elevation: true,
  rivers: true,
  lakes: true,
  roads: true,
  labels: true,
};

/**
 * The "labels" layer is the names switch. In the game it only ever holds river
 * and motorway names: reference lines, never answers. Never pass it the name of
 * a city, district, peak or range (hard rule 3).
 */
export const LINE_NAME_STYLE = {
  river: { color: '#3f6f8f', fontSize: 12 },
  motorway: { color: '#7d5f33', fontSize: 11 },
} as const;
/** Zoom at which a line's main label appears, and its further labels. */
export const LINE_NAME_MIN_ZOOM = {
  river: { main: 1, more: 2.5 },
  motorway: { main: 1.6, more: 3 },
} as const;

/** Screen space taken by the question card and the action bar, so the map can avoid it. */
export const MAP_PADDING = { top: 150, bottom: 96 };
