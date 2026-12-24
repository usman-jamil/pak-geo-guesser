// Compiles the candidate lists into the one location list the game loads.
//
//   node tools/pipeline/build-locations.mjs
//
// Input   libs/data/candidates/cities.csv, places.csv, districts.csv
//         libs/data/sources/photo-review.csv, libs/data/assets/img/*.webp
// Output  libs/data/assets/locations/locations.json
//         libs/data/src/generated/data-version.json, apps/api/src/generated/*.json
//
// Until the curated YAML exists, the candidates are the source. English names are
// included as `nameEn` so a player can search in English; the game never shows them.

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
// Plain TypeScript with no imports of its own, so Node loads it directly.
import { dataVersionOf } from '../../libs/geo-core/src/seed.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PROVINCES = new Set(['punjab', 'sindh', 'khyber-pakhtunkhwa', 'balochistan', 'gilgit-baltistan', 'azad-kashmir', 'islamabad']);
const KINDS = new Set(['mountain', 'pass', 'glacier', 'valley', 'lake', 'dam', 'park', 'desert', 'island', 'fort', 'mosque', 'shrine', 'archaeological', 'monument', 'heritage']);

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
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}
const read = (name) => parseCsv(readFileSync(join(ROOT, 'libs/data/candidates', name), 'utf8'));
const round = (n, places) => Math.round(n * 10 ** places) / 10 ** places;

const locations = [];
const skipped = [];
function add(row, category, extra) {
  const lat = Number(extra.lat), lon = Number(extra.lon), tier = Number(row.tier);
  const ok =
    row.name_ur && PROVINCES.has(row.province) && tier >= 1 && tier <= 4 &&
    extra.lat !== '' && Number.isFinite(lat) && Number.isFinite(lon) && lat > 20 && lat < 40 && lon > 58 && lon < 82 &&
    !/province-mismatch|outside-administered/.test(row.issues ?? '');
  if (!ok) { skipped.push(row.id); return; }
  locations.push({ id: row.id, category, kind: extra.kind, nameUr: row.name_ur, nameEn: (row.name_en ?? '').trim(), province: row.province, lat: round(lat, 4), lon: round(lon, 4), tier, ...extra.fields });
}

for (const r of read('cities.csv')) {
  if (r.release && r.release !== 'v1') continue;
  add(r, 'city', { lat: r.lat, lon: r.lon, kind: 'city', fields: { radiusKm: Number(r.radius_km) || 25, pairKey: r.name_ur } });
}
for (const r of read('places.csv')) {
  add(r, 'place', { lat: r.lat, lon: r.lon, kind: KINDS.has(r.kind) ? r.kind : 'heritage', fields: { radiusKm: Number(r.radius_km) || 10 } });
}
for (const r of read('districts.csv')) {
  // A district is scored against its polygon (matched by pcode); lat/lon is its centre.
  add(r, 'district', { lat: r.label_lat, lon: r.label_lon, kind: 'district', fields: { pcode: r.pcode, pairKey: r.name_ur.replace(/^ضلع\s+/, '') } });
}

// Photos (see build-photos.mjs). A photo is shown unless a person marked it `use: no`;
// it is asked by itself, with no name, only when a person marked it `photo_mode: yes`.
const reviewPath = join(ROOT, 'libs/data/sources/photo-review.csv');
const review = new Map((existsSync(reviewPath) ? parseCsv(readFileSync(reviewPath, 'utf8')) : []).map((r) => [r.id, r]));
for (const l of locations) {
  if (l.category === 'district' || !existsSync(join(ROOT, 'libs/data/assets/img', `${l.id}.webp`))) continue;
  const row = review.get(l.id);
  if (row?.use.trim().toLowerCase() === 'no') continue;
  l.image = `${l.id}.webp`;
  if (row?.photo_mode.trim().toLowerCase() === 'yes') l.photoMode = true;
}

// Two entries with the same name: the game shows the province under both.
const byName = new Map();
for (const l of locations) byName.set(l.nameUr, (byName.get(l.nameUr) ?? 0) + 1);
for (const l of locations) if (byName.get(l.nameUr) > 1) l.showProvince = true;

mkdirSync(join(ROOT, 'libs/data/assets/locations'), { recursive: true });
writeFileSync(join(ROOT, 'libs/data/assets/locations/locations.json'), JSON.stringify(locations));

// The game types the API counts scores for: `all-10`, `punjab-5`. This repeats the
// rule the home screen uses to offer a question count (availableCounts in
// libs/geo-core); a test in apps/api holds the two together.
const QUESTION_COUNTS = [5, 10, 20];
const REGIONS = ['punjab', 'sindh', 'khyber-pakhtunkhwa', 'balochistan', 'gilgit-baltistan', 'azad-kashmir'];
const REGION_POOL_FACTOR = 2;
const regionOf = (province) => (province === 'islamabad' ? 'punjab' : province);
const gameTypes = [null, ...REGIONS].flatMap((region) => {
  const size = region ? locations.filter((l) => regionOf(l.province) === region).length : locations.length;
  return QUESTION_COUNTS.filter((n) => size >= n * REGION_POOL_FACTOR).map((n) => `${region ?? 'all'}-${n}`);
});
// Photo-only games, by the rule in libs/geo-core (photoPool, photoCounts).
const PHOTO_COUNTS = [5, 10];
const PHOTO_MODE_MIN_POOL = 60;
const PHOTO_MAX_CITY_TIER = 2;
const photoPool = locations.filter((l) => l.photoMode && (l.category === 'place' || (l.category === 'city' && l.tier <= PHOTO_MAX_CITY_TIER)));
if (photoPool.length >= PHOTO_MODE_MIN_POOL) gameTypes.push(...PHOTO_COUNTS.map((n) => `photo-${n}`));
mkdirSync(join(ROOT, 'apps/api/src/generated'), { recursive: true });
writeFileSync(join(ROOT, 'apps/api/src/generated/game-types.json'), `${JSON.stringify(gameTypes, null, 2)}\n`);
console.log(`wrote ${gameTypes.length} game types for the API`);

// The data version every challenge link carries: it changes with anything that can
// change which questions a seed gives, and not with a spelling fix.
const dataVersion = dataVersionOf(locations);
mkdirSync(join(ROOT, 'libs/data/src/generated'), { recursive: true });
for (const dir of ['libs/data/src/generated', 'apps/api/src/generated']) writeFileSync(join(ROOT, dir, 'data-version.json'), `${JSON.stringify({ dataVersion }, null, 2)}\n`);
console.log(`data version ${dataVersion}`);

const count = (c) => locations.filter((l) => l.category === c).length;
console.log(`wrote ${locations.length} locations: ${count('city')} cities, ${count('place')} places, ${count('district')} districts`);
console.log(`same-name entries shown with their province: ${locations.filter((l) => l.showProvince).map((l) => l.nameUr).join('، ') || 'none'}`);
console.log(`photos: ${locations.filter((l) => l.image).length} shown, ${photoPool.length} approved for photo-only games (needs ${PHOTO_MODE_MIN_POOL})`);
const noEnglish = locations.filter((l) => !l.nameEn).map((l) => l.id);
console.log(`entries without an English name: ${noEnglish.length ? noEnglish.join(', ') : 'none'}`);
if (skipped.length) console.log(`skipped ${skipped.length}: ${skipped.join(', ')}`);
