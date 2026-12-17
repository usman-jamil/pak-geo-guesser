// Lists every runtime library with its licence, for the game's credits screen.
//
//   node tools/pipeline/build-credits.mjs
//
// Input   package.json "dependencies" and each package's own package.json
// Output  apps/game/src/generated/licenses.json

import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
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
