// Builds the reviewable candidate lists for version 1 from the raw Wikidata pull.
//
//   node tools/pipeline/build-candidates.mjs
//
// Inputs
//   pkgeo-wikidata.json                         raw Wikidata pull (untrusted input)
//   libs/data/sources/census-2023-cities.csv    2023 census cities above 50,000
//   libs/data/sources/extra-cities.csv          well-known cities the census list lacks
//   libs/data/sources/district-wikidata.csv     which Wikidata item each boundary district is
//   libs/data/raw/ocha/pak_admin3.geojson       UN OCHA district boundaries (not committed)
//   libs/data/sources/name-qualifiers-kept.csv  names that keep a district or province on purpose
//   libs/data/sources/dropped.csv               items a reviewer removed, with the reason
//   libs/data/sources/coordinate-fixes.csv      corrections for missing or wrong coordinates
//   libs/data/sources/urdu-names.csv            Urdu names written by a model for rows that
//                                               lacked one; `verified` is set by a person
//   libs/data/raw/ocha/pak_admin1.geojson       UN OCHA province boundaries (not committed;
//                                               see CLAUDE.md for the download). Without it
//                                               the script falls back to a bounding box and
//                                               leaves the province of places blank.
// Outputs
//   libs/data/candidates/cities.csv
//   libs/data/candidates/places.csv
//   libs/data/candidates/districts.csv
//   libs/data/candidates/urdu-names-todo.yaml   names that still need an Urdu form
//
// The outputs are for human review. Rows carry an `issues` column; nothing here
// is final until the issues are cleared and the rows move into the curated YAML.
// No dependencies: plain Node.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');

// ---- Tunable constants -------------------------------------------------------

const MIN_RADIUS_KM = 10; // places
// Revision 1: a city is at least 25 km, so it is no harder to hit than a district.
const CITY_MIN_RADIUS_KM = 25;
const CITY_MAX_RADIUS_KM = 40;
const CITY_DENSITY_PER_KM2 = 10000; // assumed urban density used to size city circles
const PLACE_MIN_SITELINKS = 10;
const V1_MAX_CITY_TIER = 4; // version 1 uses every tier; lower this to hold tiers back
const EXTRA_CITY_MAX_TIER = 3; // hand-picked extras are well known by definition
const DISTRICT_FALLBACK_TIER_SITELINKS = 21; // a district with no same-named city is tier 3 at or above this, else tier 4
const CITY_DISTRICT_DIVISIONS = new Set(['Karachi']); // districts that are parts of one city are not asked
const CLUSTER_KM = 10; // places closer than this to a better-known place are flagged (kept, not merged)

const BORDER_TOLERANCE_KM = 5; // peaks and passes on the border may sit just outside a polygon

// UN OCHA first-level units that Pakistan administers, mapped to our slugs. The file
// also holds "Jammu and Kashmir" (Indian-administered) and "Siachen Glacier"; points
// inside those are rejected (hard rule 6).
const ADMINISTERED = {
  'Balochistan': 'balochistan',
  'Islamabad': 'islamabad',
  'Khyber Pakhtunkhwa': 'khyber-pakhtunkhwa',
  'Punjab': 'punjab',
  'Sindh': 'sindh',
  'Azad Kashmir': 'azad-kashmir',
  'Gilgit Baltistan': 'gilgit-baltistan',
};

// Rough bounding box of territory Pakistan administers; a cheap first filter and
// the fallback when the boundary file is absent.
const BBOX = { minLon: 60.8, maxLon: 77.9, minLat: 23.6, maxLat: 37.1 };

const cityTierByPopulation = (p) => (p >= 1e6 ? 1 : p >= 3e5 ? 2 : p >= 1e5 ? 3 : 4);
const cityTierBySitelinks = (s) => (s >= 60 ? 1 : s >= 35 ? 2 : s >= 20 ? 3 : 4);
const placeTierBySitelinks = (s) => (s >= 50 ? 1 : s >= 30 ? 2 : s >= 18 ? 3 : 4);

// Place kinds, matched against the English labels of an item's Wikidata types.
// Order matters: the first match wins.
const PLACE_KINDS = [
  ['pass', /\bmountain pass\b/],
  ['glacier', /\bglacier\b/],
  ['mountain', /\b(mountain|peak|summit|eight-thousander|seven-thousander|hill station)\b/],
  ['valley', /\bvalley\b/],
  ['park', /\b(national park|protected area|wildlife sanctuary|nature reserve)\b/],
  ['lake', /\blake\b/],
  ['dam', /\b(dam|barrage|reservoir)\b/],
  ['desert', /\bdesert\b/],
  ['island', /\bisland\b/],
  ['fort', /\b(fort|fortification|fortress|castle|citadel)\b/],
  ['mosque', /\bmosque\b/],
  ['shrine', /\b(shrine|mausoleum|tomb|dargah|gurdwara|temple|stupa|monastery)\b/],
  ['archaeological', /\b(archaeological site|ancient city|bronze age settlement|ruins)\b/],
  ['monument', /\b(monument|memorial|tower|minaret|garden|museum|palace|landmark|tourist attraction)\b/],
];

// Types that mean "this is not a v1 place" unless the item has a heritage flag.
const NOT_A_PLACE =
  /\b(city|town|village|human settlement|tehsil|district|union council|neighborhood|division|province|river|canal|road|highway|motorway|railway|station|airport|university|school|college|hospital|company|organization|constituency|region|mountain range|attack|bombing|massacre|battle|earthquake|event)\b/;

// ---- Small helpers -----------------------------------------------------------

function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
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

function toCsv(columns, rows) {
  const esc = (v) => {
    const s = v === null || v === undefined ? '' : String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.join(','), ...rows.map((r) => columns.map((c) => esc(r[c])).join(','))].join('\n') + '\n';
}

const qid = (uri) => uri.slice(uri.lastIndexOf('/') + 1);

function parsePoint(c) {
  const m = /^Point\((-?\d+(?:\.\d+)?(?:[eE]-?\d+)?) (-?\d+(?:\.\d+)?(?:[eE]-?\d+)?)\)$/.exec(c ?? '');
  if (!m) return null;
  const lon = Number(m[1]);
  const lat = Number(m[2]);
  return Number.isFinite(lon) && Number.isFinite(lat) ? { lon, lat } : null;
}

const inBbox = (p) =>
  p.lon >= BBOX.minLon && p.lon <= BBOX.maxLon && p.lat >= BBOX.minLat && p.lat <= BBOX.maxLat;

function haversineKm(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.sqrt(h));
}

// ---- Province lookup ---------------------------------------------------------

function loadProvinces() {
  const file = join(ROOT, 'libs/data/raw/ocha/pak_admin1.geojson');
  if (!existsSync(file)) return null;
  const gj = JSON.parse(readFileSync(file, 'utf8'));
  return gj.features.map((f) => {
    const polygons = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
    let minLon = Infinity, maxLon = -Infinity, minLat = Infinity, maxLat = -Infinity;
    for (const poly of polygons) for (const [lon, lat] of poly[0]) {
      if (lon < minLon) minLon = lon; if (lon > maxLon) maxLon = lon;
      if (lat < minLat) minLat = lat; if (lat > maxLat) maxLat = lat;
    }
    const name = f.properties.adm1_name;
    return { name, slug: ADMINISTERED[name] ?? null, polygons, bbox: { minLon, maxLon, minLat, maxLat } };
  });
}

function inRing(p, ring) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i];
    const [xj, yj] = ring[j];
    if (yi > p.lat !== yj > p.lat && p.lon < ((xj - xi) * (p.lat - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

const inPolygon = (p, poly) => inRing(p, poly[0]) && !poly.slice(1).some((hole) => inRing(p, hole));

// Approximate distance in km from a point to a ring, on a local flat projection.
function distanceToRingKm(p, ring) {
  const kx = 111.32 * Math.cos((p.lat * Math.PI) / 180);
  const ky = 110.57;
  let best = Infinity;
  for (let i = 1; i < ring.length; i++) {
    const ax = (ring[i - 1][0] - p.lon) * kx, ay = (ring[i - 1][1] - p.lat) * ky;
    const bx = (ring[i][0] - p.lon) * kx, by = (ring[i][1] - p.lat) * ky;
    const dx = bx - ax, dy = by - ay;
    const len2 = dx * dx + dy * dy;
    const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len2));
    const d = Math.hypot(ax + t * dx, ay + t * dy);
    if (d < best) best = d;
  }
  return best;
}

// Returns { slug, note } for administered territory, { slug: null, note } otherwise.
function provinceOf(p, provinces) {
  for (const prov of provinces) {
    const b = prov.bbox;
    if (p.lon < b.minLon || p.lon > b.maxLon || p.lat < b.minLat || p.lat > b.maxLat) continue;
    if (prov.polygons.some((poly) => inPolygon(p, poly))) {
      return prov.slug ? { slug: prov.slug, note: '' } : { slug: null, note: `inside ${prov.name}` };
    }
  }
  let best = null;
  for (const prov of provinces) {
    if (!prov.slug) continue;
    const b = prov.bbox;
    if (p.lon < b.minLon - 0.1 || p.lon > b.maxLon + 0.1 || p.lat < b.minLat - 0.1 || p.lat > b.maxLat + 0.1) continue;
    for (const poly of prov.polygons) {
      const d = distanceToRingKm(p, poly[0]);
      if (d <= BORDER_TOLERANCE_KM && (!best || d < best.d)) best = { d, slug: prov.slug };
    }
  }
  return best ? { slug: best.slug, note: 'on-border' } : { slug: null, note: 'outside every province' };
}

const slugify = (s) =>
  s.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const sitelinks = (r) => (/^\d+$/.test(r.sl ?? '') ? Number(r.sl) : 0);

const cityRadiusKm = (population) =>
  Math.round(Math.min(CITY_MAX_RADIUS_KM, Math.max(CITY_MIN_RADIUS_KM, Math.sqrt(population / (CITY_DENSITY_PER_KM2 * Math.PI)))) * 10) / 10;

// ---- Load --------------------------------------------------------------------

const raw = JSON.parse(readFileSync(join(ROOT, 'pkgeo-wikidata.json'), 'utf8'));
const byQid = new Map(raw.det.map((r) => [qid(r.item), r]));
const typeLabel = new Map(raw.types.map((t) => [qid(t.t), t.l ?? '']));
const census = parseCsv(readFileSync(join(ROOT, 'libs/data/sources/census-2023-cities.csv'), 'utf8'));
const extras = parseCsv(readFileSync(join(ROOT, 'libs/data/sources/extra-cities.csv'), 'utf8'));

// Items a reviewer has removed. They never reach the candidate lists.
const dropped = new Set(parseCsv(readFileSync(join(ROOT, 'libs/data/sources/dropped.csv'), 'utf8')).map((d) => d.wikidata));

// Hand corrections for items whose Wikidata coordinates are missing or wrong.
const coordinateFixes = new Map(
  parseCsv(readFileSync(join(ROOT, 'libs/data/sources/coordinate-fixes.csv'), 'utf8')).map((f) => [f.wikidata, { lat: Number(f.lat), lon: Number(f.lon) }]),
);
/** The corrected point for an item when one exists, otherwise its Wikidata point. */
function pointOf(r) {
  const fix = coordinateFixes.get(qid(r.item));
  return fix && Number.isFinite(fix.lat) && Number.isFinite(fix.lon) ? fix : parsePoint(r.c);
}

const provinces = loadProvinces();
if (!provinces) console.warn('WARNING: province boundaries not found; provinces of places are left blank.');
const rejected = [];

const labelsOf = (r) =>
  (r.types ?? '').split(',').map((t) => (typeLabel.get(t.trim()) ?? '').toLowerCase()).filter(Boolean);

const urduOverridesFile = join(ROOT, 'libs/data/sources/urdu-names.csv');
const urduOverrides = new Map(
  (existsSync(urduOverridesFile) ? parseCsv(readFileSync(urduOverridesFile, 'utf8')) : []).map((o) => [o.wikidata, o]),
);

// Names whose qualifier (a district or province after a comma) is deliberate.
const qualifierKept = new Set(
  parseCsv(readFileSync(join(ROOT, 'libs/data/sources/name-qualifiers-kept.csv'), 'utf8')).map((k) => k.wikidata),
);

function urduName(r, issues) {
  const override = urduOverrides.get(qid(r.item));
  if (override && /^[\u0600-\u06FF\u200c 0-9-]+$/.test(override.name_ur)) {
    // Model output is never treated as verified unless a person set the flag.
    if (override.verified !== 'yes') issues.push(`urdu-name-ai-unverified (${override.confidence || 'unknown'} confidence)`);
    return { name_ur: override.name_ur, name_ur_source: 'ai' };
  }
  const ur = (r.ur ?? '').trim();
  if (!ur) { issues.push('urdu-name-missing'); return { name_ur: '', name_ur_source: 'missing' }; }
  if (!/[؀-ۿ]/.test(ur)) { issues.push('urdu-name-not-urdu'); return { name_ur: '', name_ur_source: 'missing' }; }
  if (/[،,(]/.test(ur) && !qualifierKept.has(qid(r.item))) issues.push('urdu-name-has-qualifier');
  return { name_ur: ur, name_ur_source: 'wikidata' };
}

function image(r, issues) {
  if (!r.img) { issues.push('no-photo'); return {}; }
  let file;
  try { file = decodeURIComponent(r.img.slice(r.img.lastIndexOf('/') + 1)); } catch { file = ''; }
  const info = raw.cinfo[file] ?? raw.cinfo[file.replace(/_/g, ' ')];
  if (!info) { issues.push('photo-without-licence-info'); return {}; }
  if (!/^image\/(jpeg|webp)$/.test(info.mime ?? '')) { issues.push('photo-not-a-photograph-format'); return {}; }
  if (/^GFDL/.test(info.lic ?? '')) { issues.push('photo-licence-gfdl'); return {}; }
  return { image_file: file, image_license: info.lic ?? '', image_author: info.artist ?? '' };
}

const usedIds = new Set();
function uniqueId(prefix, name, q) {
  let id = `${prefix}-${slugify(name) || q.toLowerCase()}`;
  if (usedIds.has(id)) id = `${id}-${q.toLowerCase()}`;
  usedIds.add(id);
  return id;
}

// ---- Cities ------------------------------------------------------------------

const cities = [];
const cityQids = new Set();

function addCity(q, name, province, population, sourceNote, origin) {
  if (dropped.has(q)) return;
  const issues = [];
  if (sourceNote) issues.push(`source: ${sourceNote.replaceAll(';', ',')}`);
  const r = q ? byQid.get(q) : undefined;
  if (!r) {
    cities.push({ id: uniqueId('city', name, q || 'x'), wikidata: q, name_en: name, province, population_2023: population ?? '', origin, issues: ['no-wikidata-item', ...issues].join('; ') });
    return;
  }
  if (cityQids.has(q)) return;
  cityQids.add(q);
  const point = pointOf(r);
  if (!point) issues.push('no-coordinates');
  else if (!inBbox(point)) issues.push('coordinates-outside-pakistan');
  else if (provinces) {
    const found = provinceOf(point, provinces);
    if (!found.slug) issues.push(`coordinates-outside-administered-territory (${found.note})`);
    else if (found.slug !== province) issues.push(`province-mismatch (boundaries say ${found.slug})`);
  }
  const sl = sitelinks(r);
  const popTier = population ? cityTierByPopulation(population) : 4;
  if (!population) issues.push('no-census-population');
  let tier = Math.min(popTier, cityTierBySitelinks(sl));
  if (origin === 'extra') tier = Math.min(tier, EXTRA_CITY_MAX_TIER);
  cities.push({
    id: uniqueId('city', name, q),
    wikidata: q,
    name_en: name,
    ...urduName(r, issues),
    province,
    lat: point?.lat ?? '',
    lon: point?.lon ?? '',
    population_2023: population ?? '',
    radius_km: population ? cityRadiusKm(population) : CITY_MIN_RADIUS_KM,
    tier,
    release: tier <= V1_MAX_CITY_TIER ? 'v1' : 'v2',
    sitelinks: sl,
    origin,
    ...image(r, issues),
    issues: issues.join('; '),
  });
}

for (const c of census) {
  const population = /^\d+$/.test(c.population_2023) ? Number(c.population_2023) : null;
  addCity(c.wikidata, c.name_en, c.province, population, c.note, 'census-2023');
}
for (const c of extras) addCity(c.wikidata, c.name_en, c.province, null, '', 'extra');

// Two cities with the same Urdu name need the province shown in the game.
const urCount = new Map();
for (const c of cities) if (c.name_ur) urCount.set(c.name_ur, (urCount.get(c.name_ur) ?? 0) + 1);
for (const c of cities) {
  if (c.name_ur && urCount.get(c.name_ur) > 1) c.issues = [c.issues, 'duplicate-urdu-name'].filter(Boolean).join('; ');
}

// ---- Places ------------------------------------------------------------------

const places = [];
for (const r of raw.det) {
  const q = qid(r.item);
  if (cityQids.has(q) || dropped.has(q)) continue;
  const labels = labelsOf(r);
  const joined = labels.join(' | ');
  const heritage = Boolean(r.her);
  const sl = sitelinks(r);
  const kind = PLACE_KINDS.find(([, re]) => re.test(joined))?.[0] ?? (heritage ? 'heritage' : null);
  if (!kind) continue;
  if (!heritage && (sl < PLACE_MIN_SITELINKS || NOT_A_PLACE.test(joined))) continue;
  const point = pointOf(r);
  if (!point || !inBbox(point)) continue;
  const issues = [];
  let province = '';
  if (provinces) {
    const found = provinceOf(point, provinces);
    if (!found.slug) { rejected.push(`${r.en || q} (${found.note})`); continue; }
    province = found.slug;
    if (found.note) issues.push(found.note);
  } else issues.push('province-not-assigned');
  if (heritage && NOT_A_PLACE.test(joined)) issues.push('heritage-item-typed-as-non-place');
  const name = r.en || q;
  places.push({
    wikidata: q,
    name_en: name,
    ...urduName(r, issues),
    kind,
    heritage: heritage ? 'yes' : '',
    province,
    lat: point.lat,
    lon: point.lon,
    radius_km: MIN_RADIUS_KM,
    tier: placeTierBySitelinks(sl),
    sitelinks: sl,
    types: joined,
    ...image(r, issues),
    _issues: issues,
    _point: point,
  });
}

// Flag clusters: each place within CLUSTER_KM of a better-known place points at it.
places.sort((a, b) => b.sitelinks - a.sitelinks || a.name_en.localeCompare(b.name_en));
for (let i = 0; i < places.length; i++) {
  for (let j = 0; j < i; j++) {
    if (places[j].near_better_known) continue;
    if (haversineKm(places[i]._point, places[j]._point) < CLUSTER_KM) {
      places[i].near_better_known = places[j].name_en;
      places[i]._issues.push('within-10km-of-better-known-place');
      break;
    }
  }
}
// Flag places that sit inside a city circle: the city may give them away, or vice versa.
for (const p of places) {
  const host = cities.find((c) => c.lat !== '' && c.lat !== undefined && haversineKm(p._point, { lat: c.lat, lon: c.lon }) < c.radius_km);
  if (host) p.inside_city = host.name_en;
}
for (const p of places) {
  p.id = uniqueId('place', p.name_en, p.wikidata);
  p.issues = p._issues.join('; ');
}

// ---- Districts ---------------------------------------------------------------

// A district is an area: it is scored against its real boundary (0 km inside,
// otherwise distance to the edge). The point kept here is only where its name is
// written on the map.
const districts = [];
const districtsSkipped = [];
const districtFile = join(ROOT, 'libs/data/raw/ocha/pak_admin3.geojson');
if (existsSync(districtFile)) {
  const features = new Map(JSON.parse(readFileSync(districtFile, 'utf8')).features.map((f) => [f.properties.adm3_pcode, f]));
  const cityTierByName = new Map(cities.filter((c) => c.tier).map((c) => [c.name_en.toLowerCase(), c.tier]));

  // Area-weighted centroid of the largest outer ring; good enough to place a name.
  const labelPoint = (geometry) => {
    const polygons = geometry.type === 'MultiPolygon' ? geometry.coordinates : [geometry.coordinates];
    let best = null;
    for (const [ring] of polygons) {
      let area = 0, cx = 0, cy = 0;
      for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
        const cross = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
        area += cross; cx += (ring[j][0] + ring[i][0]) * cross; cy += (ring[j][1] + ring[i][1]) * cross;
      }
      if (area !== 0 && (!best || Math.abs(area) > Math.abs(best.area))) best = { area, lon: cx / (3 * area), lat: cy / (3 * area) };
    }
    return best;
  };

  for (const row of parseCsv(readFileSync(join(ROOT, 'libs/data/sources/district-wikidata.csv'), 'utf8'))) {
    const feature = features.get(row.pcode);
    const province = ADMINISTERED[row.unit];
    if (!feature || !province) continue;
    if (CITY_DISTRICT_DIVISIONS.has(row.division)) { districtsSkipped.push(`${row.name_en} (part of ${row.division} city)`); continue; }
    const r = row.wikidata ? byQid.get(row.wikidata) : undefined;
    if (!r) { districtsSkipped.push(`${row.name_en} (${row.note || 'no Wikidata item'})`); continue; }
    if (dropped.has(row.wikidata)) continue;
    const issues = [];
    if (row.note) issues.push(`source: ${row.note.replaceAll(';', ',')}`);
    const named = urduName(r, issues);
    // Wikidata writes "ضلع X", "X ضلع" or just "X". The game always shows "ضلع X",
    // so a district can never be mistaken for the city it is named after.
    const bare = named.name_ur.replace(/^ضلع\s+/, '').replace(/\s+ضلع$/, '').trim();
    const english = (r.en || row.name_en).replace(/\s+District$/i, '');
    const sl = sitelinks(r);
    const point = labelPoint(feature.geometry);
    districts.push({
      id: uniqueId('district', english, row.wikidata),
      wikidata: row.wikidata,
      pcode: row.pcode,
      name_en: english,
      name_ur: bare ? `ضلع ${bare}` : '',
      name_ur_source: named.name_ur_source,
      province,
      division: row.division,
      area_km2: Math.round(feature.properties.area_sqkm),
      label_lat: point ? Math.round(point.lat * 1e4) / 1e4 : '',
      label_lon: point ? Math.round(point.lon * 1e4) / 1e4 : '',
      // As well known as the city it is named after; otherwise by Wikipedia editions.
      tier: cityTierByName.get(english.toLowerCase()) ?? cityTierByName.get(row.name_en.toLowerCase()) ?? (sl >= DISTRICT_FALLBACK_TIER_SITELINKS ? 3 : 4),
      sitelinks: sl,
      issues: issues.join('; '),
    });
  }
} else console.warn('WARNING: district boundaries not found; no district candidates written.');

// ---- Write -------------------------------------------------------------------

const cityColumns = ['id', 'wikidata', 'name_en', 'name_ur', 'name_ur_source', 'province', 'lat', 'lon', 'population_2023', 'radius_km', 'tier', 'release', 'sitelinks', 'origin', 'image_file', 'image_license', 'image_author', 'issues'];
const placeColumns = ['id', 'wikidata', 'name_en', 'name_ur', 'name_ur_source', 'kind', 'heritage', 'province', 'lat', 'lon', 'radius_km', 'tier', 'sitelinks', 'near_better_known', 'inside_city', 'types', 'image_file', 'image_license', 'image_author', 'issues'];
writeFileSync(join(ROOT, 'libs/data/candidates/cities.csv'), toCsv(cityColumns, cities));
writeFileSync(join(ROOT, 'libs/data/candidates/places.csv'), toCsv(placeColumns, places));
const districtColumns = ['id', 'wikidata', 'pcode', 'name_en', 'name_ur', 'name_ur_source', 'province', 'division', 'area_km2', 'label_lat', 'label_lon', 'tier', 'sitelinks', 'issues'];
writeFileSync(join(ROOT, 'libs/data/candidates/districts.csv'), toCsv(districtColumns, districts));

// ---- Urdu names still to do ---------------------------------------------------

// One entry per row whose Urdu name is missing, not in Urdu script, or carries a
// qualifier to trim. The translator fills in `name_ur`; everything else is context.
const todo = [];
for (const row of [...cities.filter((c) => c.wikidata && byQid.has(c.wikidata)), ...places, ...districts]) {
  const issues = row.issues ?? '';
  const missing = /urdu-name-(missing|not-urdu)/.test(issues);
  const trim = /urdu-name-has-qualifier/.test(issues);
  if (!missing && !trim) continue;
  const r = byQid.get(row.wikidata);
  todo.push({
    id: row.id,
    wikidata: row.wikidata,
    name_en: row.name_en,
    kind: row.kind ?? (row.pcode ? 'district' : 'city'),
    province: row.province,
    description: r.desc ?? '',
    task: missing ? 'transliterate' : 'trim',
    current_ur: trim ? row.name_ur : '',
    urdu_wikipedia_title: raw.urwiki[row.wikidata] ?? '',
    release: row.release ?? 'v1',
    name_ur: '',
  });
}
const order = { v1: 0, v2: 1 };
todo.sort((a, b) => order[a.release] - order[b.release] || a.id.localeCompare(b.id));
const yamlHeader = [
  '# Names that still need an Urdu form. Generated by tools/pipeline/build-candidates.mjs.',
  '# Fill in name_ur for every entry; leave every other field unchanged.',
  '#   task: transliterate  -> no Urdu name exists; write one.',
  '#   task: trim           -> current_ur has a qualifier (province, brackets); give the bare name.',
  '# Names written by a model must stay marked as unverified until a person has checked them.',
  '',
].join('\n');
const yamlBody = todo
  .map((e) => Object.entries(e).map(([k, v], i) => `${i === 0 ? '- ' : '  '}${k}: ${JSON.stringify(v)}`).join('\n'))
  .join('\n\n');
writeFileSync(join(ROOT, 'libs/data/candidates/urdu-names-todo.yaml'), `${yamlHeader}\n${yamlBody}\n`);

// ---- Report ------------------------------------------------------------------

const tally = (rows, key) => {
  const m = {};
  for (const r of rows) { const k = typeof key === 'function' ? key(r) : r[key]; m[k] = (m[k] ?? 0) + 1; }
  return Object.fromEntries(Object.entries(m).sort(([a], [b]) => String(a).localeCompare(String(b))));
};
const issueTally = (rows) => {
  const m = {};
  for (const r of rows) for (const i of (r.issues || '').split('; ').filter(Boolean)) { const k = i.startsWith('source:') ? 'source-note' : i.replace(/ \(.*\)$/, ''); m[k] = (m[k] ?? 0) + 1; }
  return m;
};
console.log(`dropped by review: ${dropped.size}`);
console.log(`cities: ${cities.length}`);
console.log('  by tier', tally(cities, 'tier'));
console.log('  by release', tally(cities, 'release'));
const v1Cities = cities.filter((c) => c.release === 'v1');
console.log('  v1 by province', tally(v1Cities, 'province'));
console.log('  v1 issues', issueTally(v1Cities));
console.log('  by origin', tally(cities, 'origin'));
console.log('  radius above minimum', cities.filter((c) => c.radius_km > CITY_MIN_RADIUS_KM).map((c) => `${c.name_en} ${c.radius_km}`).join(', '));
console.log('  issues', issueTally(cities));
console.log(`urdu names to do: ${todo.length}`, tally(todo, (e) => `${e.release} ${e.task}`));
console.log(`places: ${places.length} (not near a better-known place: ${places.filter((p) => !p.near_better_known).length})`);
console.log('  by kind', tally(places, 'kind'));
console.log('  by tier', tally(places, 'tier'));
console.log('  by province', tally(places, 'province'));
console.log('  standalone by province', tally(places.filter((p) => !p.near_better_known), 'province'));
console.log(`  rejected, not in administered territory (${rejected.length}):`, rejected.join(', '));
console.log('  issues', issueTally(places));
console.log(`districts: ${districts.length}`);
console.log('  by tier', tally(districts, 'tier'));
console.log('  by province', tally(districts, 'province'));
console.log('  issues', issueTally(districts));
console.log(`  not asked (${districtsSkipped.length}):`, districtsSkipped.join(', '));
const total = (slug) => [cities, places, districts].map((list) => list.filter((e) => e.province === slug).length);
console.log('entries per province [cities, places, districts]:');
for (const slug of Object.values(ADMINISTERED)) console.log(`  ${slug}: ${total(slug).join(', ')}`);
