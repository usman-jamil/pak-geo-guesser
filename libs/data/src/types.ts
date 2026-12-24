import type { GeometryCollection, Topology } from 'topojson-specification';

/** A first-level unit from the boundary data: a province or territory. */
export interface UnitProperties {
  name: string;
  /** False for the parts of the official outline that Pakistan does not administer. */
  administered: boolean;
}

/** A district. Its polygon is what a district question is scored against. */
export interface DistrictProperties {
  /** Boundary-data code, for example PAK.001.001.001. Matches `pcode` in the location list. */
  id: string;
  name: string;
  /** Name of the province or territory the district belongs to. */
  unit: string;
  administered: boolean;
}

export interface ElevationProperties {
  /** Metres. The polygon covers all land at or above this elevation, so bands nest. */
  elevation: number;
}

export interface RiverProperties {
  name: string | null;
  /** Lower is more important. */
  rank: number;
}

export interface LakeProperties {
  name: string | null;
  rank: number;
}

export interface RoadProperties {
  kind: string;
  rank: number;
}

/** The single TopoJSON file that holds every vector layer of the map. */
export type MapTopology = Topology<{
  units: GeometryCollection<UnitProperties>;
  districts: GeometryCollection<DistrictProperties>;
  elevation: GeometryCollection<ElevationProperties>;
  rivers: GeometryCollection<RiverProperties>;
  lakes: GeometryCollection<LakeProperties>;
  roads: GeometryCollection<RoadProperties>;
}>;

export type ProvinceSlug =
  | 'punjab'
  | 'sindh'
  | 'khyber-pakhtunkhwa'
  | 'balochistan'
  | 'gilgit-baltistan'
  | 'azad-kashmir'
  | 'islamabad';

/** A mountain peak as compiled for the map lab from the candidate list. */
export interface Mountain {
  id: string;
  nameUr: string;
  /** Development reference only; never shown to players. */
  nameEn: string;
  lat: number;
  lon: number;
  tier: 1 | 2 | 3 | 4;
  /** Number of Wikipedia editions; a rough measure of how well known the peak is. */
  sitelinks: number;
  province: ProvinceSlug;
}

/** A district as compiled for the map lab. The point is only where its name is written. */
export interface District {
  id: string;
  /** Matches `id` on the district polygon in the map data. */
  pcode: string;
  nameUr: string;
  /** Development reference only; never shown to players. */
  nameEn: string;
  lat: number;
  lon: number;
  tier: 1 | 2 | 3 | 4;
  province: ProvinceSlug;
  areaKm2: number;
}

/** A mountain range. It is an area; the point is only where its name is written. */
export interface MountainRange {
  id: string;
  nameUr: string;
  /** Development reference only; never shown to players. */
  nameEn: string;
  lat: number;
  lon: number;
  tier: 1 | 2 | 3 | 4;
}

/** A city as compiled for the map lab from the candidate list. */
export interface City {
  id: string;
  nameUr: string;
  /** Development reference only; never shown to players. */
  nameEn: string;
  lat: number;
  lon: number;
  /** 1 (best known) to 4. */
  tier: 1 | 2 | 3 | 4;
  population: number | null;
  radiusKm: number;
  province: ProvinceSlug;
  release: 'v1' | 'v2';
}

export type LocationCategory = 'city' | 'place' | 'district';

/** One question of the game, as compiled into `locations/locations.json`. */
export interface GameLocation {
  id: string;
  category: LocationCategory;
  /** What the thing is: city, district, mountain, lake, fort and so on. */
  kind: string;
  nameUr: string;
  /** For search only: a player may type the name in English. Never render this. */
  nameEn?: string;
  province: ProvinceSlug;
  /** Centre of the target. For a district this is only its middle; scoring uses the polygon. */
  lat: number;
  lon: number;
  tier: 1 | 2 | 3 | 4;
  /** Cities and places: the radius of the target circle. */
  radiusKm?: number;
  /** Districts: matches `id` on the district polygon in the map data. */
  pcode?: string;
  /** Entries with the same key are never asked in one game. */
  pairKey?: string;
  /** True when another entry has the same name; the province is then shown with it. */
  showProvince?: boolean;
  /** File name under `img/`, when a photo exists. */
  image?: string;
  /** True when a person approved the photo for photo-only games, where no name is shown. */
  photoMode?: boolean;
}

/** The units in the map data that make up each region a game can be restricted to. */
export const REGION_UNITS: Record<Exclude<ProvinceSlug, 'islamabad'>, readonly string[]> = {
  punjab: ['Punjab', 'Islamabad'],
  sindh: ['Sindh'],
  'khyber-pakhtunkhwa': ['Khyber Pakhtunkhwa'],
  balochistan: ['Balochistan'],
  'gilgit-baltistan': ['Gilgit Baltistan'],
  'azad-kashmir': ['Azad Kashmir'],
};

/** One block of an exploration card's description: an optional heading and its paragraphs. */
export interface ExploreSection {
  heading: string | null;
  paragraphs: string[];
}

/**
 * The exploration card of one location (`explore/{id}.json`). The text comes from
 * Wikipedia and is untrusted: render it as plain text only.
 */
export interface ExploreCard {
  id: string;
  /** From the census and Wikidata, never from the prose. */
  facts: {
    population2023?: number;
    areaKm2?: number;
    elevationM?: number;
    lengthKm?: number;
    foundedYear?: number;
    heritage?: boolean;
    /** Rivers: where the river rises and where it ends, in Urdu. */
    rises?: string;
    ends?: string;
    /** Motorways: the two ends, in Urdu. */
    from?: string;
    to?: string;
  };
  sections: ExploreSection[];
  /** Absent when the entry has no text. */
  source?: {
    kind: 'urwiki' | 'enwiki-translated';
    url: string;
    revision: number | null;
    licence: string;
    /** False until a person has read the text. */
    verified: boolean;
  };
}

/** A point where the name of a river or motorway is written. These are reference lines, never answers. */
export interface LineName {
  id: string;
  kind: 'river' | 'motorway';
  nameUr: string;
  lon: number;
  lat: number;
  /** 0 for the line's main label; later points only appear when zoomed in. */
  order: number;
}
