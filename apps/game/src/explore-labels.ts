// Exploration mode: which names the map shows, and what a tap can open.
// These names never reach the play screen (hard rule 3).
import type { GameLocation, LineName, MountainRange } from '@pkgeo/data';
import {
  DISTRICT_LABEL,
  DISTRICT_TIER_MIN_ZOOM,
  MOUNTAIN_TIER_MIN_ZOOM,
  PLACE_LABEL,
  PLACE_TIER_MIN_ZOOM,
  RANGE_MAX_ZOOM,
  RANGE_TIER_MIN_ZOOM,
  TIER_MIN_ZOOM,
  type MapLabel,
  type TapTarget,
} from '@pkgeo/map';
import { EXPLORE_LINE_PRIORITY, LINE_NAME_MIN_ZOOM, LINE_NAME_STYLE } from './config';

/** A river or motorway, as the card shows it. Its id is the card's file name. */
export interface Line {
  id: string;
  kind: LineName['kind'];
  nameUr: string;
}
/** What a card can be about. */
export type Subject = { type: 'place'; place: GameLocation } | { type: 'line'; line: Line };

const lineOf = (name: LineName): Line => ({ id: name.id.replace(/-\d+$/, ''), kind: name.kind, nameUr: name.nameUr });
const isPeak = (place: GameLocation) => place.kind === 'mountain';

/** The zoom at which a place's name can first appear. */
export function placeMinZoom(place: GameLocation): number {
  if (place.category === 'city') return TIER_MIN_ZOOM[place.tier];
  if (place.category === 'district') return DISTRICT_TIER_MIN_ZOOM[place.tier];
  return (isPeak(place) ? MOUNTAIN_TIER_MIN_ZOOM : PLACE_TIER_MIN_ZOOM)[place.tier];
}
const lineMinZoom = (name: LineName) => (name.order === 0 ? LINE_NAME_MIN_ZOOM[name.kind].main : LINE_NAME_MIN_ZOOM[name.kind].more);

interface Options {
  showDistricts: boolean;
}

/** Every name on the exploration map. Lower priority numbers win a collision. */
export function exploreLabels(locations: readonly GameLocation[], ranges: readonly MountainRange[], lineNames: readonly LineName[], { showDistricts }: Options): MapLabel[] {
  const labels: MapLabel[] = [];
  locations.forEach((place, order) => {
    if (place.category === 'district' && !showDistricts) return;
    const base = { id: place.id, lon: place.lon, lat: place.lat, text: place.nameUr, minZoom: placeMinZoom(place) };
    // Within a tier: cities, then peaks, then other places, then districts. The list's own order breaks ties.
    if (place.category === 'city') labels.push({ ...base, priority: place.tier * 1e9 + order });
    else if (place.category === 'district') labels.push({ ...base, priority: place.tier * 1e9 + 8e8 + order, marker: 'none', ...DISTRICT_LABEL });
    else if (isPeak(place)) labels.push({ ...base, priority: place.tier * 1e9 + 5e8 + order, marker: 'triangle' });
    else labels.push({ ...base, priority: place.tier * 1e9 + 6e8 + order, ...PLACE_LABEL });
  });
  for (const range of ranges) {
    // A range name yields to a city of its tier but comes before a single peak.
    labels.push({ id: range.id, lon: range.lon, lat: range.lat, text: range.nameUr, priority: range.tier * 1e9 + 2e8, minZoom: RANGE_TIER_MIN_ZOOM[range.tier], maxZoom: RANGE_MAX_ZOOM, marker: 'none' });
  }
  for (const name of lineNames) {
    labels.push({ id: name.id, lon: name.lon, lat: name.lat, text: name.nameUr, priority: EXPLORE_LINE_PRIORITY[name.kind] + name.order * 1e9, minZoom: lineMinZoom(name), marker: 'none', ...LINE_NAME_STYLE[name.kind] });
  }
  return labels;
}

/** Everything a tap can open. Mountain ranges have no card. */
export function exploreTargets(locations: readonly GameLocation[], lineNames: readonly LineName[], { showDistricts }: Options): Array<TapTarget<Subject>> {
  const targets: Array<TapTarget<Subject>> = [];
  for (const place of locations) {
    if (place.category === 'district' && !showDistricts) continue;
    targets.push({ item: { type: 'place', place }, lon: place.lon, lat: place.lat, minZoom: placeMinZoom(place), rank: place.tier });
  }
  for (const name of lineNames) {
    // A line's name ranks below any place in reach: a tap on a town beside a road means the town.
    // River labels are kept clear of places by the build script, so they stay easy to tap.
    targets.push({ item: { type: 'line', line: lineOf(name) }, lon: name.lon, lat: name.lat, minZoom: lineMinZoom(name), rank: 5 });
  }
  return targets;
}
