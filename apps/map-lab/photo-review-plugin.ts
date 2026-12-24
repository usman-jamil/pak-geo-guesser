// A development-only endpoint for the photo review page: it reads and writes
// libs/data/sources/photo-review.csv, and nothing else. The map lab is never
// deployed, so this exists only on the owner's machine.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Plugin } from 'vite';

const FILE = join(import.meta.dirname, '../../libs/data/sources/photo-review.csv');
const COLUMNS = ['id', 'file', 'use', 'photo_mode', 'note'] as const;
type Row = Record<(typeof COLUMNS)[number], string>;
const ANSWERS = new Set(['', 'yes', 'no']);
const MAX_BODY_BYTES = 1_000_000;

function parseCsv(text: string): Row[] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]!;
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
  return body.map((r) => Object.fromEntries(COLUMNS.map((c) => [c, r[header.indexOf(c)] ?? ''])) as Row);
}
const cell = (value: string) => (/[",\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value);
const toCsv = (rows: Row[]) => [COLUMNS.join(','), ...rows.map((r) => COLUMNS.map((c) => cell(r[c])).join(','))].join('\n') + '\n';
const read = (): Row[] => (existsSync(FILE) ? parseCsv(readFileSync(FILE, 'utf8')) : []);

export function photoReview(): Plugin {
  return {
    name: 'pkgeo-photo-review',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__photo-review', (request, response) => {
        const send = (status: number, body: unknown) => {
          response.statusCode = status;
          response.setHeader('Content-Type', 'application/json; charset=utf-8');
          response.setHeader('Cache-Control', 'no-store');
          response.end(JSON.stringify(body));
        };
        if (request.method === 'GET') return send(200, read());
        // The custom header keeps another web page from posting here: a browser would
        // have to ask first, and this endpoint never answers that question.
        if (request.method !== 'POST' || request.headers['x-photo-review'] !== '1') return send(405, { error: 'not allowed' });
        let text = '';
        let size = 0;
        request.on('data', (chunk: Buffer) => {
          size += chunk.length;
          if (size <= MAX_BODY_BYTES) text += chunk.toString('utf8');
        });
        request.on('end', () => {
          try {
            if (size > MAX_BODY_BYTES) return send(413, { error: 'too large' });
            const sent: unknown = JSON.parse(text);
            if (!Array.isArray(sent)) return send(400, { error: 'expected a list' });
            const answers = new Map<string, { use: string; photo_mode: string; note: string }>();
            for (const item of sent as Array<Record<string, unknown>>) {
              const { id, use, photo_mode: photoMode, note } = item ?? {};
              if (typeof id !== 'string' || typeof use !== 'string' || typeof photoMode !== 'string' || typeof note !== 'string') return send(400, { error: 'bad row' });
              if (!ANSWERS.has(use) || !ANSWERS.has(photoMode)) return send(400, { error: 'use and photo_mode are yes, no or empty' });
              answers.set(id, { use, photo_mode: photoMode, note: note.replace(/\s+/g, ' ').trim().slice(0, 300) });
            }
            // Only the three review columns change, and only for photos already in the file.
            const rows = read().map((row) => ({ ...row, ...(answers.get(row.id) ?? {}) }));
            writeFileSync(FILE, toCsv(rows));
            send(200, { saved: rows.length });
          } catch {
            send(400, { error: 'not JSON' });
          }
        });
      });
    },
  };
}
