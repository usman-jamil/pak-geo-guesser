// Collects one photo per city and place from Wikimedia Commons.
//
//   node tools/pipeline/build-photos.mjs            download what is missing, then convert
//   node tools/pipeline/build-photos.mjs --offline  convert from the cache only
//
// Input   libs/data/candidates/cities.csv, places.csv   (image_file, image_license, image_author)
// Cache   libs/data/raw/commons/                        (git-ignored; a second run downloads nothing)
// Output  libs/data/assets/img/{id}.webp                longest side 960 px, no metadata
//         libs/data/candidates/photos-report.csv        every entry: collected or why not
//         libs/data/sources/photo-review.csv            a row is added for each new photo;
//                                                       the `use` and `photo_mode` columns are a person's
//
// Run `npm run data:photos`, which also rebuilds the location list and the credits.
// File names, authors and licences come from Commons and are untrusted text: they
// are only ever written as CSV cells and never used as a path.

import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const CACHE = join(ROOT, 'libs/data/raw/commons');
const OUT = join(ROOT, 'libs/data/assets/img');
const REPORT = join(ROOT, 'libs/data/candidates/photos-report.csv');
const REVIEW = join(ROOT, 'libs/data/sources/photo-review.csv');

/** Longest side of a stored photo. */
const MAX_SIDE_PX = 960;
const WEBP_QUALITY = 68;
/** The size asked of Commons: one of its standard thumbnail widths, above MAX_SIDE_PX so a tall photo still fills it. */
const FETCH_WIDTH_PX = 1280;
/** Photos are committed only while the whole set stays under this. */
const MAX_TOTAL_BYTES = 40 * 1024 * 1024;
/** A download larger than this is not a thumbnail. */
const MAX_DOWNLOAD_BYTES = 12 * 1024 * 1024;
// Commons asks clients to say who they are; this is the project's public repository.
const USER_AGENT = 'pak-geo-guesser-data-pipeline/0.1 (https://github.com/usman-jamil/pak-geo-guesser)';
/** One request at a time, with this pause between them. */
const REQUEST_GAP_MS = 1200;
const RETRIES = 3;
/** Only photographs: maps, logos and diagrams are almost always in other formats. */
const PHOTO_EXTENSION = /\.jpe?g$/i;
const ID_PATTERN = /^(city|place)-[a-z0-9-]+$/;

const offline = process.argv.includes('--offline');
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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
const csvCell = (value) => (/[",\n\r]/.test(String(value)) ? `"${String(value).replace(/"/g, '""')}"` : String(value));
const toCsv = (columns, rows) => [columns.join(','), ...rows.map((r) => columns.map((c) => csvCell(r[c] ?? '')).join(','))].join('\n') + '\n';
/** One line of plain text, however the source wrote it. */
const clean = (text, max) => String(text ?? '').replace(/<[^>]*>/g, ' ').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);

const candidates = ['cities.csv', 'places.csv'].flatMap((name) => parseCsv(readFileSync(join(ROOT, 'libs/data/candidates', name), 'utf8')));

mkdirSync(CACHE, { recursive: true });
mkdirSync(OUT, { recursive: true });

/** Downloads one file from Commons into the cache. Returns null on success, or the reason it failed. */
async function download(file, target) {
  const url = `https://commons.wikimedia.org/wiki/Special:FilePath/${encodeURIComponent(file.replace(/ /g, '_'))}?width=${FETCH_WIDTH_PX}`;
  let reason = 'download-failed';
  for (let attempt = 1; attempt <= RETRIES; attempt++) {
    try {
      const response = await fetch(url, { headers: { 'User-Agent': USER_AGENT }, signal: AbortSignal.timeout(60_000) });
      if (response.status === 404) return 'not-on-commons';
      if (response.status === 429 || response.status >= 500) {
        const wait = Math.min(Number(response.headers.get('Retry-After')) || 20 * attempt, 120);
        reason = `http-${response.status}`;
        await sleep(wait * 1000);
        continue;
      }
      if (!response.ok) return `http-${response.status}`;
      if (!(response.headers.get('Content-Type') ?? '').startsWith('image/jpeg')) return 'not-a-jpeg';
      const bytes = Buffer.from(await response.arrayBuffer());
      if (bytes.length > MAX_DOWNLOAD_BYTES) return 'too-large';
      if (bytes.length < 1000) return 'empty-file';
      // Written under another name first, so an interrupted run leaves no half file.
      writeFileSync(`${target}.part`, bytes);
      renameSync(`${target}.part`, target);
      return null;
    } catch {
      reason = 'download-failed';
      await sleep(5000 * attempt);
    }
  }
  return reason;
}

const report = [];
let downloaded = 0;
let converted = 0;
let lastRequest = 0;

for (const row of candidates) {
  const id = row.id;
  const file = (row.image_file ?? '').trim();
  const entry = { id, name_en: row.name_en ?? '', status: 'none', reason: '', file: '', license: '', author: '', source: '', width: '', height: '', bytes: '' };
  report.push(entry);
  if (!ID_PATTERN.test(id)) { entry.reason = 'bad-id'; continue; }
  if (!file) { entry.reason = /photo-licence-gfdl/.test(row.issues ?? '') ? 'licence-gfdl-only' : /photo-not-a-photograph-format/.test(row.issues ?? '') ? 'not-a-photograph-format' : 'no-photo-on-wikidata'; continue; }
  entry.file = clean(file, 240);
  entry.license = clean(row.image_license, 60);
  entry.author = clean(row.image_author, 120);
  entry.source = `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(file.replace(/ /g, '_'))}`;
  if (!PHOTO_EXTENSION.test(file)) { entry.reason = 'not-a-photograph-format'; continue; }
  if (!entry.license) { entry.reason = 'no-licence'; continue; }
  if (/^GFDL/i.test(entry.license)) { entry.reason = 'licence-gfdl-only'; continue; }

  // The cache remembers which Commons file it holds, so a changed choice is fetched again.
  const cached = join(CACHE, `${id}.jpg`);
  const note = join(CACHE, `${id}.txt`);
  const fresh = existsSync(cached) && existsSync(note) && readFileSync(note, 'utf8') === file;
  if (!fresh) {
    if (offline) { entry.reason = 'not-downloaded'; continue; }
    await sleep(Math.max(0, lastRequest + REQUEST_GAP_MS - Date.now()));
    const failure = await download(file, cached);
    lastRequest = Date.now();
    if (failure) { entry.reason = failure; console.log(`  ${id}: ${failure}`); continue; }
    writeFileSync(note, file);
    downloaded++;
    if (downloaded % 25 === 0) console.log(`  downloaded ${downloaded}`);
  }

  const target = join(OUT, `${id}.webp`);
  try {
    if (!existsSync(target) || statSync(target).mtimeMs < statSync(cached).mtimeMs) {
      // sharp drops EXIF and every other metadata block unless told to keep it.
      await sharp(cached).rotate().resize({ width: MAX_SIDE_PX, height: MAX_SIDE_PX, fit: 'inside', withoutEnlargement: true }).webp({ quality: WEBP_QUALITY, effort: 6 }).toFile(target);
      converted++;
    }
    const meta = await sharp(target).metadata();
    entry.status = 'collected';
    entry.width = meta.width ?? '';
    entry.height = meta.height ?? '';
    entry.bytes = statSync(target).size;
  } catch {
    entry.reason = 'not-a-readable-image';
    if (existsSync(target)) unlinkSync(target);
  }
}

// A photo whose entry is gone, or whose photo was not collected this time, is removed.
const collected = new Set(report.filter((r) => r.status === 'collected').map((r) => `${r.id}.webp`));
const partial = offline ? false : report.some((r) => /^http-|download-failed/.test(r.reason));
if (!partial) for (const name of readdirSync(OUT)) if (name.endsWith('.webp') && !collected.has(name)) unlinkSync(join(OUT, name));

writeFileSync(REPORT, toCsv(['id', 'name_en', 'status', 'reason', 'file', 'license', 'author', 'source', 'width', 'height', 'bytes'], report));

// The review file: a row for every collected photo. Existing rows are kept as they
// are, unless the photo behind them changed, which needs a fresh look.
const REVIEW_COLUMNS = ['id', 'file', 'use', 'photo_mode', 'note'];
const previous = new Map((existsSync(REVIEW) ? parseCsv(readFileSync(REVIEW, 'utf8')) : []).map((r) => [r.id, r]));
const review = report.filter((r) => r.status === 'collected').map((r) => {
  const old = previous.get(r.id);
  return old && old.file === r.file ? { id: r.id, file: r.file, use: old.use, photo_mode: old.photo_mode, note: old.note } : { id: r.id, file: r.file, use: '', photo_mode: '', note: '' };
});
writeFileSync(REVIEW, toCsv(REVIEW_COLUMNS, review));

const total = report.reduce((sum, r) => sum + (Number(r.bytes) || 0), 0);
const reasons = new Map();
for (const r of report) if (r.status !== 'collected') reasons.set(r.reason, (reasons.get(r.reason) ?? 0) + 1);
console.log(`photos: ${collected.size} collected of ${report.length} entries; ${downloaded} downloaded and ${converted} converted in this run`);
console.log(`total size ${(total / 1024 / 1024).toFixed(1)} MB (limit ${MAX_TOTAL_BYTES / 1024 / 1024} MB)`);
console.log(`not collected: ${[...reasons].map(([reason, n]) => `${reason} ${n}`).join(', ') || 'none'}`);
if (total > MAX_TOTAL_BYTES) {
  console.error('The photos exceed the size limit. Do not commit them; ask the owner first.');
  process.exitCode = 2;
}
