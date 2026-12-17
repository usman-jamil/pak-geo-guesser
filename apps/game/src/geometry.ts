import { feature, merge } from 'topojson-client';
import type { MapTopology } from '@pkgeo/data';
import type { MultiPolygon } from '@pkgeo/geo-core';

type Geometry = { type: string; coordinates: unknown };

/** District polygons keyed by their id in the map data, for scoring district questions. */
export function districtPolygons(topology: MapTopology): Map<string, MultiPolygon> {
  const polygons = new Map<string, MultiPolygon>();
  const collection = feature(topology as never, topology.objects.districts as never) as unknown as {
    features: Array<{ properties: { id?: string } | null; geometry: Geometry | null }>;
  };
  for (const f of collection.features) {
    const id = f.properties?.id;
    if (!id || !f.geometry) continue;
    if (f.geometry.type === 'Polygon') polygons.set(id, [f.geometry.coordinates as MultiPolygon[number]]);
    else if (f.geometry.type === 'MultiPolygon') polygons.set(id, f.geometry.coordinates as MultiPolygon);
  }
  return polygons;
}

/** The whole outline of the country as one GeoJSON geometry, for the score card. */
export function countryOutline(topology: MapTopology): Geometry {
  return merge(topology as never, topology.objects.units.geometries as never) as unknown as Geometry;
}
