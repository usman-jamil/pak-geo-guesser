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

/** Exploration mode: name colours, and the space its search bar takes at the top of the map. */
export const EXPLORE_LINE_PRIORITY = { river: 1.9e9, motorway: 2.95e9 } as const;
export const EXPLORE_PADDING = { top: 96 };
/** A tap this close to the centre of a river or motorway name opens the line, whatever else is near. */
export const LINE_TAP_TOLERANCE_PX = 18;
/** Below this width the exploration card is a panel at the bottom of the map, not a dialog. */
export const PHONE_QUERY = '(max-width: 640px)';
/** Screen height the collapsed panel covers, margin included: the map keeps a pinned place above it. */
export const PEEK_HEIGHT_PX = 270;
/** How many facts the collapsed panel shows. */
export const PEEK_FACTS = 2;
/** A drag on the panel's header this long expands, collapses or closes it. */
export const SHEET_SWIPE_PX = 40;
/** After a map tap opens a card, the click a touch screen sends next is ignored for this long. */
export const GHOST_CLICK_MS = 500;
/** A card lists places within this distance as "nearby". */
export const NEARBY_KM = 40;
export const NEARBY_MAX = 8;
/** A district's card lists at most this many of the places inside it. */
export const DISTRICT_PLACES_MAX = 12;

/**
 * The game's own API (score percentiles). The game plays without it: every call
 * has a short timeout, is tried once and fails quietly.
 */
export const API_URL: string = import.meta.env.VITE_API_URL ?? (import.meta.env.DEV ? 'http://localhost:8787' : 'https://geo-api.logfn.io');
export const API_TIMEOUT_MS = 4000;

/** Screen space taken by the question card and the action bar, so the map can avoid it. */
export const MAP_PADDING = { top: 150, bottom: 96 };
/** A named question with a photo: the photo sits above the name, so the card is taller. */
export const NAMED_PHOTO_MAP_PADDING = { top: 215, bottom: 96 };
/** A photo-only question's card is taller: the photo is the question. */
export const PHOTO_MAP_PADDING = { top: 250, bottom: 96 };
