// Lists every runtime library with its licence, for the game's credits screen.
//
//   node tools/pipeline/build-credits.mjs
//
// Input   package.json "dependencies" and each package's own package.json
//         libs/data/candidates/photos-report.csv, libs/data/assets/locations/locations.json
// Output  apps/game/src/generated/licenses.json
//         apps/game/src/generated/photo-credits.json   author, licence and source of every photo shown

import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const text = (value) => (typeof value === 'string' ? value : '');

const libraries = Object.keys(readJson(join(ROOT, 'package.json')).dependencies ?? {})
  .sort()
  .map((name) => {
    const pkg = readJson(join(ROOT, 'node_modules', name, 'package.json'));
    const author = typeof pkg.author === 'object' && pkg.author ? text(pkg.author.name) : text(pkg.author).replace(/\s*[<(].*$/, '');
    return { name, version: text(pkg.version), license: text(pkg.license) || 'unknown', author };
  });

mkdirSync(join(ROOT, 'apps/game/src/generated'), { recursive: true });
writeFileSync(join(ROOT, 'apps/game/src/generated/licenses.json'), JSON.stringify(libraries, null, 2) + '\n');
console.log(`wrote ${libraries.length} libraries: ${libraries.map((l) => `${l.name} (${l.license})`).join(', ')}`);

// ---- Photos -----------------------------------------------------------------------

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
  const [header = [], ...body] = rows;
  return body.map((r) => Object.fromEntries(header.map((h, i) => [h, r[i] ?? ''])));
}

// One line per photo the game shows, in the order of the location list. The text
// comes from Wikimedia Commons: it is kept as text and the link must be a Commons page.
const reportPath = join(ROOT, 'libs/data/candidates/photos-report.csv');
const report = new Map((existsSync(reportPath) ? parseCsv(readFileSync(reportPath, 'utf8')) : []).map((r) => [r.id, r]));
const COMMONS = 'https://commons.wikimedia.org/wiki/File:';
const photos = readJson(join(ROOT, 'libs/data/assets/locations/locations.json'))
  .filter((l) => l.image)
  .map((l) => {
    const row = report.get(l.id);
    if (!row || !row.source.startsWith(COMMONS) || !row.license) throw new Error(`photo of ${l.id} has no licence or source in photos-report.csv`);
    return { id: l.id, author: row.author || 'Unknown', license: row.license, source: row.source };
  });
writeFileSync(join(ROOT, 'apps/game/src/generated/photo-credits.json'), JSON.stringify(photos, null, 2) + '\n');
console.log(`wrote ${photos.length} photo credits`);
