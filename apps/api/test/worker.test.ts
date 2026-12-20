// Runs the real Worker bundle inside Miniflare (the local Workers runtime) with a
// real D1 database and the real rate-limit binding.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { build } from 'esbuild';
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

const root = join(import.meta.dirname, '..');
const DEV_ORIGIN = 'http://localhost:4201';
let mf: Miniflare;
let address = 0;
/** A new client address per test, so one test's requests do not use up another's rate limit. */
const client = () => `203.0.113.${++address}`;

const call = (path: string, init: { method?: string; headers?: Record<string, string>; body?: string } = {}, ip = client()) =>
  mf.dispatchFetch(`https://geo-api.logfn.io${path}`, { ...init, headers: { 'CF-Connecting-IP': ip, ...init.headers } });
const report = (gameType: unknown, score: unknown, ip = client()) =>
  call('/api/scores', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://geo.logfn.io' }, body: JSON.stringify({ gameType, score }) }, ip);

beforeAll(async () => {
  const bundle = await build({ entryPoints: [join(root, 'src/index.ts')], bundle: true, format: 'esm', target: 'es2022', write: false, logLevel: 'silent' });
  mf = new Miniflare(convertV4MiniflareOptions({
    modules: true,
    script: bundle.outputFiles[0]!.text,
    compatibilityDate: '2026-11-01',
    d1Databases: { DB: 'test' },
    ratelimits: { RATE_LIMITER: { namespace_id: '1001', simple: { limit: 10, period: 10 } } },
    bindings: { DEV_ORIGIN },
  }));
  const db = await mf.getD1Database('DB');
  for (const file of readdirSync(join(root, 'migrations')).sort()) {
    const sql = readFileSync(join(root, 'migrations', file), 'utf8').replace(/--.*$/gm, '');
    for (const statement of sql.split(';').map((s) => s.trim()).filter(Boolean)) await db.prepare(statement).run();
  }
});
afterAll(() => mf?.dispose());

describe('scores', () => {
  it('counts games per type and reports how many scored lower', async () => {
    const answers = [];
    for (const score of [40, 60, 60, 80, 70]) answers.push(await (await report('all-10', score)).json());
    expect(answers).toEqual([
      { games: 1, lower: 0 },
      { games: 2, lower: 1 },
      { games: 3, lower: 1 },
      { games: 4, lower: 3 },
      { games: 5, lower: 3 },
    ]);
    // Another game type has its own counts.
    expect(await (await report('punjab-5', 10)).json()).toEqual({ games: 1, lower: 0 });
  });

  it('stores only a count per score', async () => {
    await report('sindh-5', 33);
    await report('sindh-5', 33);
    const db = await mf.getD1Database('DB');
    const { results } = await db.prepare("SELECT * FROM score_counts WHERE game_type = 'sindh-5'").all();
    expect(results).toEqual([{ game_type: 'sindh-5', score: 33, count: 2 }]);
  });

  it.each([
    ['an unknown game type', 'all-7', 50],
    ['a game type no region offers', 'azad-kashmir-20', 50],
    ['an injection attempt', "all-10'; DROP TABLE score_counts;--", 50],
    ['a score above 100', 'all-10', 101],
    ['a negative score', 'all-10', -1],
    ['a fractional score', 'all-10', 50.5],
    ['a score as text', 'all-10', '50'],
    ['a missing score', 'all-10', undefined],
  ])('refuses %s', async (_, gameType, score) => {
    const response = await report(gameType, score);
    expect(response.status).toBe(400);
    expect(await response.json()).toEqual({ error: 'invalid' });
  });

  it('refuses a body that is not a small JSON object', async () => {
    const post = (body: string) => call('/api/scores', { method: 'POST', body });
    for (const body of ['', 'not json', '[]', 'null', '"all-10"', JSON.stringify({ gameType: 'all-10', score: 5, pad: 'x'.repeat(300) })]) {
      const response = await post(body);
      expect(response.status, body.slice(0, 20)).toBe(400);
      expect(await response.json()).toEqual({ error: 'invalid' });
    }
  });

  it('answers other methods and paths with a code', async () => {
    const get = await call('/api/scores');
    expect([get.status, await get.json()]).toEqual([405, { error: 'invalid' }]);
    const missing = await call('/api/nothing');
    expect([missing.status, await missing.json()]).toEqual([404, { error: 'not-found' }]);
    const health = await call('/api/health');
    expect([health.status, await health.json()]).toEqual([200, { ok: true }]);
  });
});

describe('protection', () => {
  it('allows 10 requests in 10 seconds from one address, then answers busy', async () => {
    const ip = client();
    const statuses = [];
    for (let i = 0; i < 12; i++) {
      const response = await call('/api/health', {}, ip);
      statuses.push(response.status);
      if (response.status === 429) expect(await response.json()).toEqual({ error: 'busy' });
      else await response.arrayBuffer();
    }
    expect(statuses.slice(0, 10)).toEqual(Array(10).fill(200));
    expect(statuses.slice(10)).toEqual([429, 429]);
    // Another address is not affected.
    expect((await call('/api/health')).status).toBe(200);
  });

  it('lets only the game and the local dev origin read an answer', async () => {
    const allowed = (origin: string) => call('/api/health', { headers: { Origin: origin } }).then((r) => r.headers.get('Access-Control-Allow-Origin'));
    expect(await allowed('https://geo.logfn.io')).toBe('https://geo.logfn.io');
    expect(await allowed(DEV_ORIGIN)).toBe(DEV_ORIGIN);
    expect(await allowed('https://example.com')).toBeNull();
    expect(await allowed('https://geo.logfn.io.example.com')).toBeNull();
  });

  it('answers a preflight', async () => {
    const response = await call('/api/scores', { method: 'OPTIONS', headers: { Origin: 'https://geo.logfn.io', 'Access-Control-Request-Method': 'POST' } });
    expect(response.status).toBe(204);
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://geo.logfn.io');
    expect(response.headers.get('Access-Control-Allow-Methods')).toContain('POST');
  });
});

describe('share previews', () => {
  it('writes the preview page for a result', async () => {
    const response = await call('/s/punjab/10/82/');
    expect(response.status).toBe(200);
    expect(response.headers.get('Content-Type')).toBe('text/html; charset=utf-8');
    expect(response.headers.get('Cache-Control')).toBe('public, max-age=86400');
    const html = await response.text();
    expect(html).toContain('<meta property="og:url" content="https://geo.logfn.io/s/punjab/10/82/">');
    expect(html).toContain('<meta property="og:image" content="https://geo.logfn.io/share/82.png">');
    expect(html).toContain('پنجاب کے 10 سوالات میں 100 میں سے 82');
    expect(html).toContain('<a href="https://geo.logfn.io/">');
  });

  it('accepts the path without its last slash, and HEAD', async () => {
    expect((await call('/s/all/5/0')).status).toBe(200);
    const head = await call('/s/all/20/100/', { method: 'HEAD' });
    expect([head.status, await head.text()]).toEqual([200, '']);
  });

  it.each(['/s/all/10/101/', '/s/all/10/-1/', '/s/all/10/082/', '/s/all/7/50/', '/s/lahore/10/50/', '/s/all/10/50/extra/', '/s/all/10/', '/s/all/10/5e1/', '/s/all/10/<script>/', '/', '/anything'])(
    'answers %s with a short-lived 404 page',
    async (path) => {
      const response = await call(path);
      expect(response.status).toBe(404);
      expect(response.headers.get('Cache-Control')).toBe('public, max-age=60');
      const html = await response.text();
      expect(html).toContain('<a href="https://geo.logfn.io/">');
      expect(html).not.toContain('<script');
    },
  );

  it('is not rate limited', async () => {
    const ip = client();
    for (let i = 0; i < 15; i++) expect((await call('/s/all/10/50/', {}, ip)).status).toBe(200);
  });
});
