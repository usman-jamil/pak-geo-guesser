// Builds the vector map layers into one TopoJSON file.
//
//   node tools/pipeline/build-map-data.mjs
//
// Inputs (all under libs/data/raw, not committed; see CLAUDE.md for downloads)
//   ocha/pak_admin3.geojson                          UN OCHA districts; provinces are built from them
//   naturalearth/ne_10m_rivers_lake_centerlines/     PROVISIONAL rivers
//   naturalearth/ne_10m_lakes/                       PROVISIONAL lakes
//   naturalearth/ne_10m_roads/                       PROVISIONAL roads
//   build/elevation-raw.geojson                      from build-elevation.mjs (run that first)
// Output
//   libs/data/assets/map/pakistan.topo.json          objects: units, districts, elevation, rivers, lakes, roads
//
// PROVISIONAL: the outline is the union of the OCHA units (Pakistan plus all of Jammu
// and Kashmir). It has not been corrected against the Survey of Pakistan map and lacks
// Junagadh and the Sir Creek line. Rivers, lakes and roads come from Natural Earth
// until the OpenStreetMap extraction exists.

import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import mapshaper from 'mapshaper';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = join(ROOT, 'libs/data/raw');
const TMP = join(RAW, 'build');
const OUT = join(ROOT, 'libs/data/assets/map/pakistan.topo.json');
mkdirSync(TMP, { recursive: true });

// Tunable.
const UNIT_SIMPLIFY = '12%'; // share of vertices kept on district, province and outline borders
const MIN_ISLAND_AREA = '60km2'; // drops the many tiny delta islands that render as a dark blot
const ELEVATION_SIMPLIFY = '18%'; // elevation bands are soft shapes; they tolerate heavy simplification
const ELEVATION_MIN_AREA = '150km2'; // drops specks and pinholes from the bands
const BBOX = '60,23,81,38'; // cheap pre-clip before the exact clip to the outline
const QUANTIZATION = 100000;

const run = (cmd) => mapshaper.runCommands(cmd);
const q = (p) => `"${p}"`;

// 1. Districts: the finest boundaries. Simplify once, with shared borders intact.
await run(
  `-i ${q(join(RAW, 'ocha/pak_admin3.geojson'))} ` +
    `-each "id = adm3_pcode, name = adm3_name, unit = adm1_name, administered = adm1_name != 'Jammu and Kashmir' && adm1_name != 'Siachen Glacier'" ` +
    `-filter-fields id,name,unit,administered ` +
    `-simplify weighted ${UNIT_SIMPLIFY} keep-shapes -filter-islands min-area=${MIN_ISLAND_AREA} -clean ` +
    `-o ${q(join(TMP, 'districts.geojson'))} force`,
);

// 1b. Units (provinces and territories) are the districts dissolved, so province
// lines and district lines are the very same arcs and can never drift apart.
await run(
  `-i ${q(join(TMP, 'districts.geojson'))} -dissolve unit copy-fields=administered ` +
    `-each "name = unit" -filter-fields name,administered -o ${q(join(TMP, 'units.geojson'))} force`,
);

// 2. Outline: every unit dissolved into one shape. Everything else is clipped to it.
await run(`-i ${q(join(TMP, 'units.geojson'))} -dissolve -o ${q(join(TMP, 'outline.geojson'))} force`);

// 3. Physical layers, clipped to the outline.
const clipped = async (name, shp, extra) =>
  run(
    `-i ${q(join(RAW, 'naturalearth', shp, `${shp}.shp`))} -clip bbox=${BBOX} ` +
      `-clip ${q(join(TMP, 'outline.geojson'))} ${extra} -o ${q(join(TMP, `${name}.geojson`))} force`,
  );
await clipped('rivers', 'ne_10m_rivers_lake_centerlines', `-each "rank = scalerank" -filter-fields name,rank`);
await clipped('lakes', 'ne_10m_lakes', `-each "rank = scalerank" -filter-fields name,rank`);
await clipped('roads', 'ne_10m_roads', `-each "rank = scalerank, kind = type" -filter-fields kind,rank`);

// 4. Elevation bands: clip to the outline, simplify, drop specks. Bands nest (each
// covers everything at or above its threshold), and mapshaper's clean step removes
// overlaps within a layer, so every band is processed as its own layer and the
// results are merged at the end.
const rawBands = JSON.parse(readFileSync(join(TMP, 'elevation-raw.geojson'), 'utf8')).features.map((f) => Number(f.properties.elevation));
for (const metres of rawBands) {
  await run(
    `-i ${q(join(TMP, 'elevation-raw.geojson'))} -filter "elevation == ${metres}" -clip ${q(join(TMP, 'outline.geojson'))} ` +
      `-simplify weighted ${ELEVATION_SIMPLIFY} keep-shapes -filter-islands min-area=${ELEVATION_MIN_AREA} remove-empty ` +
      `-filter-slivers min-area=${ELEVATION_MIN_AREA} -clean -dissolve elevation ` +
      `-o ${q(join(TMP, `elevation-${metres}.geojson`))} force`,
  );
}
await run(
  `-i ${rawBands.map((m) => q(join(TMP, `elevation-${m}.geojson`))).join(' ')} combine-files ` +
    `-merge-layers force name=elevation -o ${q(join(TMP, 'elevation.geojson'))} force`,
);

// 5. One topology, so shared borders are stored once.
await run(
  `-i ${['units', 'districts', 'elevation', 'rivers', 'lakes', 'roads'].map((n) => q(join(TMP, `${n}.geojson`))).join(' ')} combine-files ` +
    `-o ${q(OUT)} format=topojson quantization=${QUANTIZATION} force`,
);
console.log(`wrote ${OUT} (${Math.round(statSync(OUT).size / 1024)} KB)`);
