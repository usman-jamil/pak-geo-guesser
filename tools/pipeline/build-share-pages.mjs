// Generates the static share pages and their preview images into the built game.
//
//   node tools/pipeline/build-share-pages.mjs      (run after the game is built)
//
// Input   apps/game/src/share-strings.json, the map file, the Urdu font
// Output  dist/apps/game/s/{region}/{count}/{score}/index.html   (2,121 pages)
//         dist/apps/game/share/{score}.png, home.png             (102 images)
//         dist/apps/game/share/*.woff2                           (font for the pages)
//         dist/apps/game/share/icon.svg, favicon.ico, apple-touch-icon.png
//
// Facebook and LinkedIn only accept a URL and build the post from that page's
// preview, so every possible result needs a real page.

import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { geoConicConformal, geoPath } from 'd3-geo';
import { merge } from 'topojson-client';
import { Resvg } from '@resvg/resvg-js';
import wawoff2 from 'wawoff2';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = join(ROOT, 'dist/apps/game');
const FONT_DIR = join(ROOT, 'node_modules/@fontsource/noto-nastaliq-urdu/files');
const COUNTS = [5, 10, 20];
const WIDTH = 1200, HEIGHT = 630;

if (!existsSync(join(OUT, 'index.html'))) throw new Error('Build the game first: dist/apps/game/index.html is missing.');
const strings = JSON.parse(readFileSync(join(ROOT, 'apps/game/src/share-strings.json'), 'utf8'));
const regions = ['all', ...Object.keys(strings.regions)];

const fill = (template, values) => template.replace(/\{(\w+)\}/g, (_, key) => String(values[key] ?? ''));
const escapeHtml = (text) => String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const message = (region, count, score) =>
  fill(strings.message, { name: strings.name, scope: region === 'all' ? '' : fill(strings.regionScope, { region: strings.regions[region] }), count, score });

// ---- Icons: fixed names that browsers and the share pages ask for ---------------

const ICON_DIR = join(ROOT, 'apps/game/src/assets');
const iconPng = (file, size) => new Resvg(readFileSync(join(ICON_DIR, file), 'utf8'), { fitTo: { mode: 'width', value: size } }).render().asPng();
mkdirSync(join(OUT, 'share'), { recursive: true });
copyFileSync(join(ICON_DIR, 'icon.svg'), join(OUT, 'share/icon.svg'));
writeFileSync(join(OUT, 'apple-touch-icon.png'), iconPng('icon-maskable.svg', 180));
{
  // An .ico file may simply wrap one PNG: a 6-byte header, one 16-byte entry, the image.
  const png = iconPng('icon.svg', 32);
  const header = Buffer.alloc(22);
  header.writeUInt16LE(1, 2); // type: icon
  header.writeUInt16LE(1, 4); // one image
  header.writeUInt8(32, 6); // width
  header.writeUInt8(32, 7); // height
  header.writeUInt16LE(1, 10); // colour planes
  header.writeUInt16LE(32, 12); // bits per pixel
  header.writeUInt32LE(png.length, 14);
  header.writeUInt32LE(22, 18); // offset of the image
  writeFileSync(join(OUT, 'favicon.ico'), Buffer.concat([header, png]));
}

// ---- Preview images: one per score, shared by every region and count ----------

// The renderer needs TrueType fonts; the package ships WOFF2.
const fontCache = join(ROOT, 'node_modules/.cache/pkgeo-fonts');
mkdirSync(fontCache, { recursive: true });
const fontFiles = [];
for (const name of ['noto-nastaliq-urdu-arabic-700-normal', 'noto-nastaliq-urdu-latin-700-normal', 'noto-nastaliq-urdu-arabic-400-normal', 'noto-nastaliq-urdu-latin-400-normal']) {
  const ttf = join(fontCache, `${name}.ttf`);
  if (!existsSync(ttf)) writeFileSync(ttf, await wawoff2.decompress(readFileSync(join(FONT_DIR, `${name}.woff2`))));
  fontFiles.push(ttf);
}

const topology = JSON.parse(readFileSync(join(ROOT, 'libs/data/assets/map/pakistan.topo.json'), 'utf8'));
const outline = merge(topology, topology.objects.units.geometries);
const projection = geoConicConformal().parallels([26, 35]).rotate([-70, 0]).center([0, 30]).fitExtent([[60, 60], [520, HEIGHT - 60]], outline);
const outlinePath = geoPath(projection)(outline);

const FONT = "font-family='Noto Nastaliq Urdu'";
function image(body) {
  const svg =
    `<svg xmlns='http://www.w3.org/2000/svg' width='${WIDTH}' height='${HEIGHT}' viewBox='0 0 ${WIDTH} ${HEIGHT}'>` +
    `<defs><linearGradient id='g' x1='0' y1='0' x2='0' y2='1'><stop offset='0' stop-color='#17703f'/><stop offset='1' stop-color='#0d4a2a'/></linearGradient></defs>` +
    `<rect width='${WIDTH}' height='${HEIGHT}' fill='url(#g)'/>` +
    `<path d='${outlinePath}' fill='#ffffff' fill-opacity='0.14' stroke='#ffffff' stroke-opacity='0.5' stroke-width='2' fill-rule='evenodd'/>` +
    body +
    `</svg>`;
  return new Resvg(svg, { font: { fontFiles, loadSystemFonts: false, defaultFontFamily: 'Noto Nastaliq Urdu' } }).render().asPng();
}
const text = (x, y, size, weight, content, opacity = 1) =>
  `<text x='${x}' y='${y}' ${FONT} font-size='${size}' font-weight='${weight}' fill='#ffffff' fill-opacity='${opacity}' text-anchor='middle' direction='rtl'>${escapeHtml(content)}</text>`;

// The renderer has no font fallback inside one run of text, and digits live in a
// different font file from Urdu letters. So "100" and the Urdu words that follow
// it are drawn as two pieces, the number on the right as it is read first.
const outOfWords = strings.outOf.replace(/^\d+\s*/, '');
const outOfLine = text(965, 500, 44, 400, '100', 0.92) + text(820, 500, 44, 400, `${outOfWords} ${strings.scoreWord}`, 0.92);

mkdirSync(join(OUT, 'share'), { recursive: true });
for (let score = 0; score <= 100; score++) {
  writeFileSync(
    join(OUT, 'share', `${score}.png`),
    image(text(850, 150, 64, 700, strings.name) + text(850, 400, 220, 700, String(score)) + outOfLine),
  );
}
writeFileSync(join(OUT, 'share', 'home.png'), image(text(850, 290, 96, 700, strings.name) + text(850, 430, 40, 400, strings.tagline, 0.92)));

// ---- Pages ---------------------------------------------------------------------

for (const file of ['noto-nastaliq-urdu-arabic-400-normal.woff2', 'noto-nastaliq-urdu-latin-400-normal.woff2']) copyFileSync(join(FONT_DIR, file), join(OUT, 'share', file));

const CSS =
  `@font-face{font-family:'Noto Nastaliq Urdu';src:url(/share/noto-nastaliq-urdu-arabic-400-normal.woff2) format('woff2');font-display:swap;unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0898-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC}` +
  `@font-face{font-family:'Noto Nastaliq Urdu';src:url(/share/noto-nastaliq-urdu-latin-400-normal.woff2) format('woff2');font-display:swap;unicode-range:U+0000-00FF}` +
  `body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f1e4;color:#26221c;font-family:'Noto Nastaliq Urdu',serif;line-height:2.2;text-align:center}` +
  `main{max-width:30rem;padding:1.5rem 1rem}h1{color:#17703f;font-size:2.2rem;margin:0}` +
  `img{width:100%;height:auto;border-radius:16px;margin:1rem 0}p{margin:.5rem 0}` +
  `a{display:inline-block;background:#17703f;color:#fff;text-decoration:none;font-weight:700;font-size:1.2rem;border-radius:12px;padding:.2rem 2rem;margin-top:1rem}`;

function page(region, count, score) {
  const url = `${strings.siteUrl}/s/${region}/${count}/${score}/`;
  const imageUrl = `${strings.siteUrl}/share/${score}.png`;
  const title = `${strings.name}: ${strings.outOf} ${score}`;
  const description = `${message(region, count, score)} ${strings.challenge}`;
  const e = escapeHtml;
  return (
    `<!doctype html><html lang="ur" dir="rtl"><head><meta charset="utf-8">` +
    `<meta name="viewport" content="width=device-width, initial-scale=1">` +
    `<title>${e(title)}</title><meta name="description" content="${e(description)}">` +
    `<link rel="icon" type="image/svg+xml" href="/share/icon.svg"><link rel="canonical" href="${e(url)}"><meta name="robots" content="noindex">` +
    `<meta property="og:type" content="website"><meta property="og:site_name" content="${e(strings.name)}"><meta property="og:locale" content="ur_PK">` +
    `<meta property="og:url" content="${e(url)}"><meta property="og:title" content="${e(title)}"><meta property="og:description" content="${e(description)}">` +
    `<meta property="og:image" content="${e(imageUrl)}"><meta property="og:image:width" content="${WIDTH}"><meta property="og:image:height" content="${HEIGHT}"><meta property="og:image:alt" content="${e(title)}">` +
    `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${e(title)}"><meta name="twitter:description" content="${e(description)}"><meta name="twitter:image" content="${e(imageUrl)}">` +
    `<style>${CSS}</style></head><body><main>` +
    `<h1>${e(strings.name)}</h1><img src="/share/${score}.png" width="${WIDTH}" height="${HEIGHT}" alt="${e(title)}">` +
    `<p>${e(message(region, count, score))}</p><p>${e(strings.challenge)}</p>` +
    `<a href="/">${e(strings.play)}</a></main></body></html>\n`
  );
}

let pages = 0;
for (const region of regions) {
  for (const count of COUNTS) {
    for (let score = 0; score <= 100; score++) {
      const dir = join(OUT, 's', region, String(count), String(score));
      mkdirSync(dir, { recursive: true });
      writeFileSync(join(dir, 'index.html'), page(region, count, score));
      pages++;
    }
  }
}
console.log(`wrote ${pages} share pages and 102 preview images to ${OUT}`);
