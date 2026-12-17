// Compiles the city and mountain candidates into the JSON the map lab shows as labels.
//
//   node tools/pipeline/build-city-labels.mjs
//
// Input   libs/data/candidates/cities.csv, places.csv; libs/data/sources/mountain-ranges.csv
// Output  libs/data/assets/locations/cities.json, mountains.json, ranges.json, districts.json
//
// This is a development aid for the map lab. The game is built from the curated
// YAML, not from this file.

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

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

const rows = parseCsv(readFileSync(join(ROOT, 'libs/data/candidates/cities.csv'), 'utf8'));
const cities = [];
const skipped = [];
for (const r of rows) {
  const lat = Number(r.lat), lon = Number(r.lon), tier = Number(r.tier);
  const ok = r.lat !== '' && r.lon !== '' && Number.isFinite(lat) && Number.isFinite(lon) && tier >= 1 && tier <= 4 && r.name_ur;
  if (!ok || /province-mismatch|outside/.test(r.issues)) { skipped.push(r.name_en); continue; }
  cities.push({
    id: r.id,
    nameUr: r.name_ur,
    nameEn: r.name_en,
    lat: Math.round(lat * 1e5) / 1e5,
    lon: Math.round(lon * 1e5) / 1e5,
    tier,
    population: r.population_2023 === '' ? null : Number(r.population_2023),
    radiusKm: Number(r.radius_km),
    province: r.province,
    release: r.release,
  });
}
cities.sort((a, b) => a.tier - b.tier || (b.population ?? 0) - (a.population ?? 0));
const out = join(ROOT, 'libs/data/assets/locations/cities.json');
mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, JSON.stringify(cities));
console.log(`wrote ${cities.length} cities; skipped ${skipped.length}: ${skipped.join(', ')}`);

// Mountains: every peak in the place candidates that has an Urdu name.
const placeRows = parseCsv(readFileSync(join(ROOT, 'libs/data/candidates/places.csv'), 'utf8'));
const mountains = [];
for (const r of placeRows) {
  if (r.kind !== 'mountain' || !r.name_ur) continue;
  const lat = Number(r.lat), lon = Number(r.lon), tier = Number(r.tier);
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || !(tier >= 1 && tier <= 4)) continue;
  mountains.push({
    id: r.id,
    nameUr: r.name_ur,
    nameEn: r.name_en,
    lat: Math.round(lat * 1e5) / 1e5,
    lon: Math.round(lon * 1e5) / 1e5,
    tier,
    sitelinks: Number(r.sitelinks) || 0,
    province: r.province,
  });
}
mountains.sort((a, b) => a.tier - b.tier || b.sitelinks - a.sitelinks);
writeFileSync(join(ROOT, 'libs/data/assets/locations/mountains.json'), JSON.stringify(mountains));
console.log(`wrote ${mountains.length} mountains`);

// Mountain ranges: a hand-placed list. A range is an area, so the point is only
// where its name is written, not a location to score against.
const rangeRows = parseCsv(readFileSync(join(ROOT, 'libs/data/sources/mountain-ranges.csv'), 'utf8'));
const ranges = [];
for (const r of rangeRows) {
  const lat = Number(r.lat), lon = Number(r.lon), tier = Number(r.tier);
  if (!r.name_ur || !Number.isFinite(lat) || !Number.isFinite(lon) || !(tier >= 1 && tier <= 4)) continue;
  ranges.push({ id: r.id, nameUr: r.name_ur, nameEn: r.name_en, lat, lon, tier });
}
writeFileSync(join(ROOT, 'libs/data/assets/locations/ranges.json'), JSON.stringify(ranges));
console.log(`wrote ${ranges.length} mountain ranges`);

// Districts: the label point is the centre of the district, computed with the candidates.
const districtRows = parseCsv(readFileSync(join(ROOT, 'libs/data/candidates/districts.csv'), 'utf8'));
const districts = [];
for (const r of districtRows) {
  const lat = Number(r.label_lat), lon = Number(r.label_lon), tier = Number(r.tier);
  if (!r.name_ur || r.label_lat === '' || !Number.isFinite(lat) || !Number.isFinite(lon) || !(tier >= 1 && tier <= 4)) continue;
  districts.push({ id: r.id, pcode: r.pcode, nameUr: r.name_ur, nameEn: r.name_en, lat, lon, tier, province: r.province, areaKm2: Number(r.area_km2) });
}
writeFileSync(join(ROOT, 'libs/data/assets/locations/districts.json'), JSON.stringify(districts));
console.log(`wrote ${districts.length} districts`);
