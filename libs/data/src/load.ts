import type { City, District, GameLocation, MapTopology, Mountain, MountainRange } from './types';

/** Paths of the generated assets, relative to the site root they are served from. */
export const ASSET_PATHS = {
  map: 'map/pakistan.topo.json',
  cities: 'locations/cities.json',
  mountains: 'locations/mountains.json',
  ranges: 'locations/ranges.json',
  districts: 'locations/districts.json',
  locations: 'locations/locations.json',
} as const;

export type ProgressListener = (loadedBytes: number, totalBytes: number | null) => void;

const joinUrl = (base: string, path: string) => `${base.replace(/\/+$/, '')}/${path}`;

/**
 * Fetches a JSON file and reports download progress. The total is null when the
 * server does not send a usable Content-Length (for example with compression).
 */
async function fetchJson<T>(url: string, onProgress?: ProgressListener): Promise<T> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Failed to load ${url}: ${response.status}`);
  if (!onProgress || !response.body) return (await response.json()) as T;

  const header = response.headers.get('Content-Length');
  const encoded = response.headers.get('Content-Encoding');
  const total = header && !encoded ? Number(header) : null;
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.byteLength;
    onProgress(loaded, total);
  }
  const bytes = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return JSON.parse(new TextDecoder().decode(bytes)) as T;
}

/** Loads every vector layer of the map in one request. */
export function loadMapTopology(baseUrl: string, onProgress?: ProgressListener): Promise<MapTopology> {
  return fetchJson<MapTopology>(joinUrl(baseUrl, ASSET_PATHS.map), onProgress);
}

function isPlace(value: unknown): value is City | District | Mountain | MountainRange {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  return (
    typeof c.id === 'string' &&
    typeof c.nameUr === 'string' &&
    typeof c.lat === 'number' &&
    typeof c.lon === 'number' &&
    Math.abs(c.lat) <= 90 &&
    Math.abs(c.lon) <= 180 &&
    typeof c.tier === 'number' &&
    c.tier >= 1 &&
    c.tier <= 4
  );
}

/** Loads the city list used for labels in the map lab. Malformed rows are dropped. */
export async function loadCities(baseUrl: string): Promise<City[]> {
  const rows = await fetchJson<unknown>(joinUrl(baseUrl, ASSET_PATHS.cities));
  return Array.isArray(rows) ? (rows.filter(isPlace) as City[]) : [];
}

/** Loads the mountain list used for labels in the map lab. Malformed rows are dropped. */
export async function loadMountains(baseUrl: string): Promise<Mountain[]> {
  const rows = await fetchJson<unknown>(joinUrl(baseUrl, ASSET_PATHS.mountains));
  return Array.isArray(rows) ? (rows.filter(isPlace) as Mountain[]) : [];
}

/** Loads the mountain range names used in the map lab. Malformed rows are dropped. */
export async function loadMountainRanges(baseUrl: string): Promise<MountainRange[]> {
  const rows = await fetchJson<unknown>(joinUrl(baseUrl, ASSET_PATHS.ranges));
  return Array.isArray(rows) ? (rows.filter(isPlace) as MountainRange[]) : [];
}

/** Loads the district names used in the map lab. Malformed rows are dropped. */
export async function loadDistricts(baseUrl: string): Promise<District[]> {
  const rows = await fetchJson<unknown>(joinUrl(baseUrl, ASSET_PATHS.districts));
  return Array.isArray(rows) ? (rows.filter(isPlace) as District[]) : [];
}

function isGameLocation(value: unknown): value is GameLocation {
  if (typeof value !== 'object' || value === null) return false;
  const v = value as Record<string, unknown>;
  const number = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
  return (
    typeof v.id === 'string' && typeof v.nameUr === 'string' && v.nameUr !== '' && typeof v.province === 'string' &&
    (v.category === 'city' || v.category === 'place' || v.category === 'district') &&
    number(v.lat) && number(v.lon) && (v.tier === 1 || v.tier === 2 || v.tier === 3 || v.tier === 4) &&
    (v.category === 'district' ? typeof v.pcode === 'string' : number(v.radiusKm))
  );
}

/** Loads the game's location list. Malformed rows are dropped. */
export async function loadGameLocations(baseUrl: string, onProgress?: ProgressListener): Promise<GameLocation[]> {
  const rows = await fetchJson<unknown>(joinUrl(baseUrl, ASSET_PATHS.locations), onProgress);
  return Array.isArray(rows) ? rows.filter(isGameLocation) : [];
}
