import type { MapLayer } from '@pkgeo/map';

export const FONT_FAMILY = "'Noto Nastaliq Urdu', serif";

/** The layers the player can switch on and off, in the order they are listed. */
export const PLAYER_LAYERS = ['provinceLines', 'districtLines', 'elevation', 'rivers', 'lakes', 'roads'] as const satisfies readonly MapLayer[];
export type PlayerLayer = (typeof PLAYER_LAYERS)[number];

/** District lines start off: they crowd the map and make a district question easier. */
export const DEFAULT_LAYERS: Record<PlayerLayer, boolean> = {
  provinceLines: true,
  districtLines: false,
  elevation: true,
  rivers: true,
  lakes: true,
  roads: true,
};

/** Layers the game never shows: place names are the answers. */
export const ALWAYS_HIDDEN: MapLayer[] = ['labels'];

/** Screen space taken by the question card and the action bar, so the map can avoid it. */
export const MAP_PADDING = { top: 150, bottom: 96 };
