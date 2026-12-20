// Collects the text that exploration mode shows for each place (Revision 1, B3).
//
//   node tools/pipeline/build-explore.mjs fetch     download the Wikipedia articles (cached)
//   node tools/pipeline/build-explore.mjs plan      choose a source per entry, write the translation queue
//   node tools/pipeline/build-explore.mjs verify batch-NNN   check one translated batch's shape and script
//   node tools/pipeline/build-explore.mjs compile   check translations, write the cards and the report
//
// Input   libs/data/candidates/*.csv, pkgeo-wikidata.json (article titles, facts)
//         libs/data/sources/explore-translations/*.json   (Urdu translations, unverified)
//         libs/data/sources/explore-rejected.csv          (entries whose article is about something else)
// Cache   libs/data/raw/wikipedia/{ur,en}/{wikidata id}.json   (not committed)
// Output  libs/data/candidates/explore-translate-todo/*.json  (English text waiting for translation)
//         libs/data/candidates/explore-report.csv
//         libs/data/assets/explore/{id}.json                    (one card per entry)
//
// Wikipedia text is untrusted input: it is only ever stored and shown as plain text.
// Facts (population, elevation and so on) come from Wikidata and the census, never
// from the prose, so a translation error cannot change a number in the facts table.

import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const RAW = join(ROOT, 'libs/data/raw/wikipedia');
const TODO_DIR = join(ROOT, 'libs/data/candidates/explore-translate-todo');
const TRANSLATIONS_DIR = join(ROOT, 'libs/data/sources/explore-translations');
const OUT_DIR = join(ROOT, 'libs/data/assets/explore');
const REPORT = join(ROOT, 'libs/data/candidates/explore-report.csv');

/** An Urdu article is used when its usable text is at least this long. */
const MIN_CHARS = 600;
/** A card's description is trimmed to about this length, at a paragraph boundary. */
const MAX_CHARS = 2500;
/** Entries per translation batch file. */
const BATCH_SIZE = 20;
// Wikipedia asks clients to say who they are; this is the project's public repository.
const USER_AGENT = 'pak-geo-guesser-data-pipeline/0.1 (https://github.com/usman-jamil/pak-geo-guesser)';
const REQUEST_GAP_MS = 300;

// Sections worth showing, besides the lead. Everything else (references, lists,
// galleries, demographics tables) is left out.
const WANTED = {
  en: /^(etymology|name|toponymy|history|geography|location|topography|climate|economy|tourism|architecture|description|overview|significance|hydrology|course|geology|flora and fauna|wildlife|culture|education|transport(ation)?|administration)$/i,
  ur: /^(وجہ تسمیہ|نام|تاریخ|جغرافیہ|محل وقوع|آب و ہوا|موسم|معیشت|سیاحت|فن تعمیر|طرز تعمیر|تعارف|اہمیت|ثقافت|تعلیم|ذرائع آمد و رفت|نقل و حمل|انتظامیہ|جنگلی حیات)$/,
};

// ---- Shared helpers ------------------------------------------------------------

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
const csvCell = (v) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v));
const readJson = (path) => JSON.parse(readFileSync(path, 'utf8'));
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

/** Every entry of the game, with its Wikidata id and the facts the candidates hold. */
function loadEntries() {
  const built = new Set(readJson(join(ROOT, 'libs/data/assets/locations/locations.json')).map((l) => l.id));
  const entries = [];
  for (const [file, category] of [['cities.csv', 'city'], ['places.csv', 'place'], ['districts.csv', 'district']]) {
    for (const r of parseCsv(readFileSync(join(ROOT, 'libs/data/candidates', file), 'utf8'))) {
      if (!built.has(r.id) || !/^Q\d+$/.test(r.wikidata)) continue;
      entries.push({ id: r.id, category, wikidata: r.wikidata, nameEn: r.name_en, nameUr: r.name_ur, row: r });
    }
  }
  // Rivers are not questions, but exploration mode has a card for each named river.
  for (const r of parseCsv(readFileSync(join(ROOT, 'libs/data/sources/river-names.csv'), 'utf8'))) {
    if (!/^river-[a-z0-9-]+$/.test(r.id) || !/^Q\d+$/.test(r.wikidata) || !r.points) continue;
    entries.push({ id: r.id, category: 'river', wikidata: r.wikidata, nameEn: r.name_en, nameUr: r.name_ur, row: r });
  }
  return entries;
}

// ---- fetch ---------------------------------------------------------------------

async function fetchArticle(lang, title) {
  const params = new URLSearchParams({
    action: 'query', format: 'json', formatversion: '2', redirects: '1',
    prop: 'extracts|revisions|pageprops', explaintext: '1', exsectionformat: 'wiki',
    rvprop: 'ids|timestamp', ppprop: 'disambiguation', titles: title,
  });
  for (let attempt = 1; ; attempt++) {
    const response = await fetch(`https://${lang}.wikipedia.org/w/api.php?${params}`, { headers: { 'User-Agent': USER_AGENT } });
    if (response.ok) {
      const page = (await response.json())?.query?.pages?.[0];
      if (!page || page.missing) return { missing: true, title };
      return {
        title: String(page.title ?? title),
        revision: Number(page.revisions?.[0]?.revid) || null,
        timestamp: String(page.revisions?.[0]?.timestamp ?? ''),
        disambiguation: page.pageprops?.disambiguation !== undefined,
        extract: String(page.extract ?? ''),
      };
    }
    if (attempt >= 12) throw new Error(`${lang}:${title} HTTP ${response.status}`);
    // Wikipedia throttles unidentified clients hard and says how long to wait.
    const wait = Number(response.headers.get('retry-after'));
    await sleep((Number.isFinite(wait) && wait > 0 ? wait + 1 : 5 * attempt) * 1000);
  }
}

async function fetchAll() {
  const pull = readJson(join(ROOT, 'pkgeo-wikidata.json'));
  const entries = loadEntries();
  let fetched = 0, cached = 0, none = 0;
  for (const lang of ['ur', 'en']) {
    mkdirSync(join(RAW, lang), { recursive: true });
    const titles = lang === 'ur' ? pull.urwiki : pull.enwiki;
    for (const entry of entries) {
      const title = titles[entry.wikidata];
      if (!title) { none++; continue; }
      const path = join(RAW, lang, `${entry.wikidata}.json`);
      if (existsSync(path)) { cached++; continue; }
      writeFileSync(path, JSON.stringify(await fetchArticle(lang, title)));
      fetched++;
      if (fetched % 100 === 0) console.log(`  ${fetched} fetched`);
      await sleep(REQUEST_GAP_MS);
    }
  }
  console.log(`fetched ${fetched}, already cached ${cached}, no article title ${none}`);
}

// ---- Text selection ------------------------------------------------------------

/** Splits a plain-text extract into the lead and its top-level sections. */
function sections(extract) {
  const out = [{ heading: null, text: '' }];
  for (const line of extract.split('\n')) {
    const top = line.match(/^==\s*([^=].*?)\s*==\s*$/);
    const sub = line.match(/^===+\s*(.*?)\s*===+\s*$/);
    if (top) out.push({ heading: top[1].trim(), text: '' });
    else if (!sub) out[out.length - 1].text += line + '\n';
  }
  return out;
}

const cleanParagraph = (p) => p.replace(/\s+/g, ' ').replace(/\s+([،۔,.;:])/g, '$1').trim();

/** The lead plus the wanted sections, as paragraphs, trimmed to MAX_CHARS. */
function usableText(extract, lang) {
  const picked = [];
  let total = 0;
  for (const section of sections(extract)) {
    if (section.heading !== null && !WANTED[lang].test(section.heading)) continue;
    const paragraphs = section.text.split(/\n+/).map(cleanParagraph)
      // Drop list items, bare names and archive footers: keep only real sentences.
      .filter((p) => p.length >= 60 && !/Wayback Machine|^Archived /.test(p) && (lang !== 'en' || /[.!?]["')\]]*$/.test(p)));
    const kept = [];
    for (const p of paragraphs) {
      if (total + p.length > MAX_CHARS && total >= MIN_CHARS) break;
      kept.push(p);
      total += p.length;
    }
    if (kept.length) picked.push({ heading: section.heading, paragraphs: kept });
    if (total >= MAX_CHARS) break;
  }
  return { sections: picked, chars: total };
}

function article(lang, wikidata) {
  const path = join(RAW, lang, `${wikidata}.json`);
  if (!existsSync(path)) return null;
  const a = readJson(path);
  if (a.missing || a.disambiguation || !a.extract) return a.disambiguation ? { ...a, unusable: 'disambiguation' } : null;
  return { ...a, ...usableText(a.extract, lang) };
}

const articleUrl = (lang, title) => `https://${lang}.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, '_'))}`;

/** Which article each entry uses: Urdu when it is long enough, otherwise English for translation. */
function choose(entries) {
  // Entries whose Wikipedia article turned out to be about something else.
  const rejectedPath = join(ROOT, 'libs/data/sources/explore-rejected.csv');
  const rejected = new Set(existsSync(rejectedPath) ? parseCsv(readFileSync(rejectedPath, 'utf8')).map((r) => r.id) : []);
  return entries.map((entry) => {
    if (rejected.has(entry.id)) return { entry, source: 'none', article: null, flags: ['wrong-article'] };
    const ur = article('ur', entry.wikidata), en = article('en', entry.wikidata);
    const flags = [];
    if (ur?.unusable || en?.unusable) flags.push('disambiguation');
    if (ur && !ur.unusable && ur.chars >= MIN_CHARS) return { entry, source: 'urwiki', article: ur, flags };
    if (en && !en.unusable && en.chars > 0) {
      if (en.chars < MIN_CHARS) flags.push('thin');
      return { entry, source: 'enwiki-translated', article: en, urChars: ur?.chars ?? 0, flags };
    }
    if (ur && !ur.unusable && ur.chars > 0) return { entry, source: 'urwiki', article: ur, flags: [...flags, 'thin'] };
    return { entry, source: 'none', article: null, flags: [...flags, 'no-text'] };
  });
}

// ---- plan ----------------------------------------------------------------------

function plan() {
  const chosen = choose(loadEntries());
  const queue = chosen.filter((c) => c.source === 'enwiki-translated');
  rmSync(TODO_DIR, { recursive: true, force: true });
  mkdirSync(TODO_DIR, { recursive: true });
  mkdirSync(TRANSLATIONS_DIR, { recursive: true });
  const done = new Set(readTranslations().keys());
  const waiting = queue.filter((c) => !done.has(`${c.entry.id}@${c.article.revision}`));
  // Batch numbers continue after the translation files that already exist, so a new
  // batch never reuses the name of a finished one.
  const first = readdirSync(TRANSLATIONS_DIR).filter((f) => f.endsWith('.json')).length + 1;
  for (let i = 0; i < waiting.length; i += BATCH_SIZE) {
    const batch = waiting.slice(i, i + BATCH_SIZE).map((c) => ({
      id: c.entry.id, name_en: c.entry.nameEn, name_ur: c.entry.nameUr, revision: c.article.revision,
      sections: c.article.sections,
    }));
    writeFileSync(join(TODO_DIR, `batch-${String(i / BATCH_SIZE + first).padStart(3, '0')}.json`), JSON.stringify(batch, null, 1) + '\n');
  }
  const count = (s) => chosen.filter((c) => c.source === s).length;
  const chars = waiting.reduce((n, c) => n + c.article.chars, 0);
  console.log(`${chosen.length} entries: ${count('urwiki')} from Urdu Wikipedia, ${count('enwiki-translated')} need translation, ${count('none')} have no text`);
  console.log(`translation queue: ${waiting.length} entries, ${chars} characters, ${Math.ceil(waiting.length / BATCH_SIZE)} batch files in ${TODO_DIR}`);
}

/** Translations keyed by `id@revision`, so a changed English source is queued again. */
function readTranslations() {
  const map = new Map();
  if (!existsSync(TRANSLATIONS_DIR)) return map;
  for (const file of readdirSync(TRANSLATIONS_DIR).filter((f) => f.endsWith('.json')).sort()) {
    for (const t of readJson(join(TRANSLATIONS_DIR, file))) {
      if (t && typeof t.id === 'string' && Array.isArray(t.sections)) map.set(`${t.id}@${t.revision}`, t);
    }
  }
  return map;
}

// ---- compile -------------------------------------------------------------------

const URDU_DIGITS = '۰۱۲۳۴۵۶۷۸۹', ARABIC_DIGITS = '٠١٢٣٤٥٦٧٨٩';
const westernDigits = (text) => text.replace(/[۰-۹]/g, (d) => String(URDU_DIGITS.indexOf(d))).replace(/[٠-٩]/g, (d) => String(ARABIC_DIGITS.indexOf(d)));
/** Numbers of two or more digits, with separators removed: 1,234.5 becomes 1234.5. */
const numbersIn = (text) => new Set((westernDigits(text).replace(/(\d)[,٬](?=\d{3})/g, '$1').match(/\d+(?:\.\d+)?/g) ?? []).filter((n) => n.replace('.', '').length >= 2));
const textOf = (secs) => secs.flatMap((s) => [s.heading ?? '', ...s.paragraphs]).join('\n');

function facts(entry, detail) {
  const r = entry.row, out = {};
  const num = (v) => (v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : undefined);
  if (entry.category === 'river') {
    // A river's facts are the hand-checked columns of river-names.csv, not the raw pull.
    if (num(r.length_km)) out.lengthKm = Math.round(num(r.length_km));
    if (r.rises_ur) out.rises = r.rises_ur;
    if (r.ends_ur) out.ends = r.ends_ur;
    return out;
  }
  if (entry.category === 'city' && num(r.population_2023)) out.population2023 = num(r.population_2023);
  if (entry.category === 'district' && num(r.area_km2)) out.areaKm2 = Math.round(num(r.area_km2));
  if (num(detail?.elev) !== undefined) out.elevationM = Math.round(num(detail.elev));
  if (num(detail?.len) !== undefined) out.lengthKm = Math.round(num(detail.len));
  const year = /^(-?\d{1,4})-/.exec(detail?.inc ?? '')?.[1];
  if (year && Number(year) > 0) out.foundedYear = Number(year);
  if (r.heritage) out.heritage = true;
  return out;
}

function compile() {
  const pull = readJson(join(ROOT, 'pkgeo-wikidata.json'));
  const details = new Map(pull.det.map((d) => [d.item.slice(d.item.lastIndexOf('/') + 1), d]));
  const translations = readTranslations();
  const chosen = choose(loadEntries());
  rmSync(OUT_DIR, { recursive: true, force: true });
  mkdirSync(OUT_DIR, { recursive: true });
  const report = [['id', 'name_en', 'source', 'chars', 'flags', 'url']];
  const tally = {};
  for (const c of chosen) {
    const { entry } = c;
    const flags = [...c.flags];
    let secs = c.article?.sections ?? [], source = c.source;
    if (source === 'enwiki-translated') {
      const t = translations.get(`${entry.id}@${c.article.revision}`);
      if (!t) { flags.push('awaiting-translation'); secs = []; }
      else {
        secs = t.sections
          .map((s) => ({ heading: typeof s.heading === 'string' && s.heading.trim() ? s.heading.trim() : null, paragraphs: (Array.isArray(s.paragraphs) ? s.paragraphs : []).map((p) => cleanParagraph(String(p))).filter(Boolean) }))
          .filter((s) => s.paragraphs.length);
        const urdu = textOf(secs), english = numbersIn(c.article.extract); // the whole article, so a paragraph filtered out later cannot raise a false alarm
        const added = [...numbersIn(urdu)].filter((n) => !english.has(n));
        if (added.length) flags.push(`numbers-not-in-source:${added.slice(0, 6).join(' ')}`);
        if (/[A-Za-z]{4,}/.test(urdu)) flags.push('latin-text');
        if (urdu.length < 0.45 * c.article.chars) flags.push('much-shorter-than-source');
        if (!urdu.includes(entry.nameUr.replace(/^ضلع\s+/, '').split('،')[0].trim())) flags.push('name-not-mentioned');
      }
    } else if (source === 'urwiki') {
      const first = secs[0]?.paragraphs[0] ?? '';
      if (!first.includes(entry.nameUr.replace(/^ضلع\s+/, '').split('،')[0].trim().split(' ')[0])) flags.push('first-sentence-names-something-else');
    }
    const chars = secs.reduce((n, s) => n + s.paragraphs.reduce((m, p) => m + p.length, 0), 0);
    if (secs.length && chars < MIN_CHARS && !flags.includes('thin')) flags.push('thin');
    const card = { id: entry.id, facts: facts(entry, details.get(entry.wikidata)), sections: secs };
    if (secs.length) {
      const lang = source === 'urwiki' ? 'ur' : 'en';
      card.source = { kind: source, url: articleUrl(lang, c.article.title), revision: c.article.revision, licence: 'CC BY-SA 4.0', verified: false };
    }
    writeFileSync(join(OUT_DIR, `${entry.id}.json`), JSON.stringify(card));
    report.push([entry.id, entry.nameEn, source, chars, flags.join('; '), c.article ? articleUrl(source === 'urwiki' ? 'ur' : 'en', c.article.title) : '']);
    const key = !secs.length ? (source === 'none' ? 'no text' : 'awaiting translation') : source;
    tally[key] = (tally[key] ?? 0) + 1;
  }
  // Motorways have a card of facts and no prose. Only the ones that are drawn get one.
  let motorways = 0;
  for (const r of parseCsv(readFileSync(join(ROOT, 'libs/data/sources/motorways.csv'), 'utf8'))) {
    if (!r.points || !/^M-\d+$/.test(r.code)) continue;
    const id = `motorway-${r.code.toLowerCase().replace(/[^a-z0-9]/g, '')}`;
    const f = {};
    if (Number(r.length_km) > 0) f.lengthKm = Math.round(Number(r.length_km));
    if (r.from_ur) f.from = r.from_ur;
    if (r.to_ur) f.to = r.to_ur;
    writeFileSync(join(OUT_DIR, `${id}.json`), JSON.stringify({ id, facts: f, sections: [] }));
    motorways++;
  }
  console.log(`wrote ${motorways} motorway cards`);
  writeFileSync(REPORT, report.map((r) => r.map(csvCell).join(',')).join('\n') + '\n');
  console.log(`wrote ${chosen.length} cards to ${OUT_DIR}`);
  console.log(Object.entries(tally).map(([k, v]) => `${k}: ${v}`).join(', '));
  const flagged = report.slice(1).filter((r) => r[4]);
  console.log(`${flagged.length} entries carry a flag; see ${REPORT}`);
}

// ---- verify --------------------------------------------------------------------

/** Checks one translated batch against its queue file: same shape, Urdu script, Western digits. */
function verify(name) {
  const todo = readJson(join(TODO_DIR, `${name}.json`));
  const path = join(TRANSLATIONS_DIR, `${name}.json`);
  if (!existsSync(path)) { console.log(`missing ${path}`); process.exit(1); }
  const done = readJson(path);
  const bad = [];
  todo.forEach((x, i) => {
    const y = done[i];
    if (!y || y.id !== x.id || y.revision !== x.revision || !Array.isArray(y.sections) || y.sections.length !== x.sections.length) { bad.push(`${x.id}: shape`); return; }
    x.sections.forEach((s, j) => {
      const t = y.sections[j];
      if (!Array.isArray(t.paragraphs) || t.paragraphs.length !== s.paragraphs.length) bad.push(`${x.id}: section ${j + 1} paragraph count`);
      if ((s.heading === null) !== (t.heading === null)) bad.push(`${x.id}: section ${j + 1} heading`);
    });
    const text = textOf(y.sections.map((t) => ({ heading: t.heading, paragraphs: t.paragraphs ?? [] })));
    const latin = text.match(/[A-Za-z]+/g);
    if (latin) bad.push(`${x.id}: Latin letters (${latin.slice(0, 4).join(' ')})`);
    if (/[۰-۹٠-٩]/.test(text)) bad.push(`${x.id}: non-Western digits`);
    if (/[\u3000-\u30ff\u4e00-\u9fff]/.test(text)) bad.push(`${x.id}: stray CJK character`);
  });
  console.log(`${name}: ${todo.length} queued, ${done.length} translated, ${bad.length} problems`);
  for (const b of bad) console.log(`  ${b}`);
  if (bad.length || todo.length !== done.length) process.exit(1);
}

// ---- main ----------------------------------------------------------------------

const command = process.argv[2];
if (command === 'fetch') await fetchAll();
else if (command === 'plan') plan();
else if (command === 'compile') compile();
else if (command === 'verify' && /^batch-\d+$/.test(process.argv[3] ?? '')) verify(process.argv[3]);
else { console.error('usage: build-explore.mjs fetch | plan | compile | verify batch-NNN'); process.exit(1); }
