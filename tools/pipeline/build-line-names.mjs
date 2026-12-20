// Builds the names written along rivers and motorways.
//
//   node tools/pipeline/build-line-names.mjs
//
// Input   libs/data/sources/river-names.csv, motorways.csv
//         libs/data/assets/map/pakistan.topo.json (to check the points)
//         libs/data/assets/locations/locations.json (rivers keep clear of named places)
// Output  libs/data/assets/map/line-names.json
//
// The label points are placed by hand. The road data has no names, so this
// script cannot find a motorway itself; it only checks that every point lies
// on a drawn line of the right kind (a river of that name, or a major highway)
// and stops if one does not. A row without points is a line that is not drawn.

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { feature } from 'topojson-client';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const SOURCES = join(ROOT, 'libs/data/sources');
const MAP_FILE = join(ROOT, 'libs/data/assets/map/pakistan.topo.json');
const OUT_FILE = join(ROOT, 'libs/data/assets/map/line-names.json');

/** A label point may be this far from its line; the lines are simplified. */
const MAX_OFF_LINE_KM = 3;
/** A river's label must be this far from any city or place, or the two names collide and a tap means the place. */
const RIVER_CLEAR_OF_PLACES_KM = 15;
const MOTORWAY_ROAD_KIND = 'Major Highway';

function parseCsv(text) {
  const rows = [];
  let row = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); cell = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  const [header, ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, (r[i] ?? '').trim()])));
}

const topology = JSON.parse(readFileSync(MAP_FILE, 'utf8'));
const linesOf = (object, keep) =>
  feature(topology, topology.objects[object]).features
    .filter((f) => keep(f.properties ?? {}))
    .flatMap((f) => (f.geometry.type === 'LineString' ? [f.geometry.coordinates] : f.geometry.coordinates));

/** Distance in km from a point to the nearest segment of a set of lines, and that nearest point. */
function nearest([lon, lat], lines) {
  const cos = Math.cos((lat * Math.PI) / 180);
  let best = { km: Infinity, at: null };
  for (const line of lines) {
    for (let i = 0; i < line.length - 1; i++) {
      const [x1, y1] = line[i], [x2, y2] = line[i + 1];
      const ax = (x1 - lon) * cos, ay = y1 - lat, dx = (x2 - x1) * cos, dy = y2 - y1;
      const len = dx * dx + dy * dy;
      const u = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
      const km = Math.hypot(ax + dx * u, ay + dy * u) * 111.2;
      if (km < best.km) best = { km, at: [x1 + (x2 - x1) * u, y1 + (y2 - y1) * u] };
    }
  }
  return best;
}

function parsePoints(text, label) {
  if (!text) return [];
  return text.split(';').map((pair) => {
    const [lon, lat] = pair.trim().split(/\s+/).map(Number);
    if (!(lon > 58 && lon < 82 && lat > 20 && lat < 40)) throw new Error(`${label}: bad point "${pair.trim()}"`);
    return [lon, lat];
  });
}

const isUrdu = (text) => /^[\u0600-\u06ff0-9 ]+$/.test(text) && /[\u0600-\u06ff]/.test(text);
const places = JSON.parse(readFileSync(join(ROOT, 'libs/data/assets/locations/locations.json'), 'utf8')).filter((l) => l.category !== 'district');
const nearestPlace = ([lon, lat]) => {
  const cos = Math.cos((lat * Math.PI) / 180);
  let best = { km: Infinity, name: '' };
  for (const p of places) {
    const km = Math.hypot((p.lon - lon) * 111.2 * cos, (p.lat - lat) * 111.2);
    if (km < best.km) best = { km, name: p.nameEn };
  }
  return best;
};
const out = [];
const problems = [];
const notDrawn = [];

function addLine(kind, id, nameUr, points, lines, what) {
  if (!isUrdu(nameUr)) problems.push(`${id}: name "${nameUr}" is not Urdu text with Western digits`);
  if (!lines.length) problems.push(`${id}: no ${what} is drawn on the map`);
  points.forEach(([lon, lat], i) => {
    const { km, at } = nearest([lon, lat], lines);
    if (km > MAX_OFF_LINE_KM) {
      problems.push(`${id}: point ${lon} ${lat} is ${km.toFixed(1)} km from the nearest ${what}${at ? ` (nearest point on it: ${at[0].toFixed(3)} ${at[1].toFixed(3)})` : ''}`);
    }
    if (kind === 'river') {
      const place = nearestPlace([lon, lat]);
      if (place.km < RIVER_CLEAR_OF_PLACES_KM) problems.push(`${id}: point ${lon} ${lat} is only ${place.km.toFixed(0)} km from ${place.name}; move it along the river`);
    }
    // `order` 0 is the line's main label; later points appear only when zoomed in.
    out.push({ id: `${id}-${i + 1}`, kind, nameUr, lon, lat, order: i });
  });
}

for (const row of parseCsv(readFileSync(join(SOURCES, 'river-names.csv'), 'utf8'))) {
  const points = parsePoints(row.points, row.id);
  if (!points.length) { notDrawn.push(row.name_en); continue; }
  addLine('river', row.id, row.name_ur, points, linesOf('rivers', (p) => p.name === row.name_en), `river named ${row.name_en}`);
}
const highways = linesOf('roads', (p) => p.kind === MOTORWAY_ROAD_KIND);
for (const row of parseCsv(readFileSync(join(SOURCES, 'motorways.csv'), 'utf8'))) {
  const id = `motorway-${row.code.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
  const points = parsePoints(row.points, id);
  if (!points.length) { notDrawn.push(row.code); continue; }
  addLine('motorway', id, row.name_ur, points, highways, 'major highway');
}

if (problems.length) {
  console.error('Line names not written:\n  ' + problems.join('\n  '));
  process.exit(1);
}
writeFileSync(OUT_FILE, JSON.stringify(out) + '\n');
console.log(`wrote ${out.length} label points: ${out.filter((l) => l.kind === 'river').length} on rivers, ${out.filter((l) => l.kind === 'motorway').length} on motorways`);
console.log(`not drawn, so not named: ${notDrawn.join(', ') || 'none'}`);
