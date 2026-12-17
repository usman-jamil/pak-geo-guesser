// Builds elevation band polygons from open elevation tiles, without GDAL.
//
//   node tools/pipeline/build-elevation.mjs
//
// Input   Terrarium-encoded elevation tiles (Mapzen / AWS Open Data "Terrain Tiles"),
//         downloaded once into libs/data/raw/terrain/ and reused after that.
// Output  libs/data/raw/build/elevation-raw.geojson
//         One MultiPolygon per threshold: the area at or above that elevation.
//         build-map-data.mjs clips, simplifies and packs it into the map file.
//
// Tile data is untrusted input: every tile is size-checked and decoded as pixels only.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { PNG } from 'pngjs';
import { contours } from 'd3-contour';
import { blur2 } from 'd3-array';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const TILE_DIR = join(ROOT, 'libs/data/raw/terrain');
const OUT = join(ROOT, 'libs/data/raw/build/elevation-raw.geojson');

// ---- Tunable -----------------------------------------------------------------

/** Metres. Each band is "at or above" its threshold, so bands nest inside each other. */
export const ELEVATION_THRESHOLDS_M = [500, 1000, 2000, 3000, 4500];
const ZOOM = 7; // about 1.1 km per pixel at Pakistan's latitude; plenty for country-scale bands
const BBOX = { west: 60, east: 81, south: 23, north: 38 };
const BLUR_RADIUS_PX = 2; // smooths the terrain so bands are shapes, not noise
const TILE_URL = (z, x, y) => `https://s3.amazonaws.com/elevation-tiles-prod/terrarium/${z}/${x}/${y}.png`;
const TILE_SIZE = 256;

// ---- Web Mercator tile maths ---------------------------------------------------

const n = 2 ** ZOOM;
const lonToX = (lon) => ((lon + 180) / 360) * n;
const latToY = (lat) => ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
const pixelToLon = (px) => (px / (TILE_SIZE * n)) * 360 - 180;
const pixelToLat = (py) => (Math.atan(Math.sinh(Math.PI * (1 - (2 * py) / (TILE_SIZE * n)))) * 180) / Math.PI;

const x0 = Math.floor(lonToX(BBOX.west));
const x1 = Math.floor(lonToX(BBOX.east));
const y0 = Math.floor(latToY(BBOX.north));
const y1 = Math.floor(latToY(BBOX.south));
const cols = x1 - x0 + 1;
const rows = y1 - y0 + 1;
const width = cols * TILE_SIZE;
const height = rows * TILE_SIZE;

// ---- Download and decode -------------------------------------------------------

async function tile(x, y) {
  const file = join(TILE_DIR, String(ZOOM), String(x), `${y}.png`);
  if (!existsSync(file)) {
    const response = await fetch(TILE_URL(ZOOM, x, y), { headers: { 'User-Agent': 'data-pipeline/0.1' } });
    if (!response.ok) throw new Error(`tile ${ZOOM}/${x}/${y}: HTTP ${response.status}`);
    const bytes = Buffer.from(await response.arrayBuffer());
    if (bytes.length > 2_000_000) throw new Error(`tile ${ZOOM}/${x}/${y} is unexpectedly large`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, bytes);
  }
  const png = PNG.sync.read(readFileSync(file));
  if (png.width !== TILE_SIZE || png.height !== TILE_SIZE) throw new Error(`tile ${ZOOM}/${x}/${y} has the wrong size`);
  return png.data; // RGBA
}

const grid = new Float32Array(width * height);
let downloaded = 0;
for (let ty = y0; ty <= y1; ty++) {
  for (let tx = x0; tx <= x1; tx++) {
    const rgba = await tile(tx, ty);
    downloaded++;
    const ox = (tx - x0) * TILE_SIZE;
    const oy = (ty - y0) * TILE_SIZE;
    for (let py = 0; py < TILE_SIZE; py++) {
      for (let px = 0; px < TILE_SIZE; px++) {
        const i = (py * TILE_SIZE + px) * 4;
        // Terrarium encoding: metres = R * 256 + G + B / 256 - 32768.
        const metres = rgba[i] * 256 + rgba[i + 1] + rgba[i + 2] / 256 - 32768;
        grid[(oy + py) * width + ox + px] = Number.isFinite(metres) ? Math.max(metres, 0) : 0;
      }
    }
  }
}
console.log(`tiles: ${downloaded} (${cols} x ${rows}), grid ${width} x ${height}`);

// ---- Contour -------------------------------------------------------------------

blur2({ data: grid, width, height }, BLUR_RADIUS_PX);
const bands = contours().size([width, height]).thresholds(ELEVATION_THRESHOLDS_M)(grid);

const round = (v) => Math.round(v * 1e4) / 1e4;
const features = bands.map((band) => ({
  type: 'Feature',
  properties: { elevation: band.value },
  geometry: {
    type: 'MultiPolygon',
    coordinates: band.coordinates.map((polygon) =>
      polygon.map((ring) => ring.map(([gx, gy]) => [round(pixelToLon(x0 * TILE_SIZE + gx)), round(pixelToLat(y0 * TILE_SIZE + gy))])),
    ),
  },
}));

mkdirSync(dirname(OUT), { recursive: true });
writeFileSync(OUT, JSON.stringify({ type: 'FeatureCollection', features }));
for (const f of features) console.log(`  >= ${f.properties.elevation} m: ${f.geometry.coordinates.length} polygons`);
console.log(`wrote ${OUT}`);
