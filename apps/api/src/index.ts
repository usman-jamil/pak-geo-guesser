// The API of سفرِ پاکستان. One Worker, two jobs:
//
//   POST /api/scores            counts a finished game and answers with the numbers
//                               the game needs for a percentile
//   GET  /api/health            for manual checks
//   GET  /s/c/{version}/{n|p}/{region}/{count}/{seed}/{score}/
//                               the preview of a shared game; its button opens the same game
//   GET  /s/d/{date}/{score}/   the preview of a shared daily challenge result
//   GET  /s/{region}/{count}/{score}/   the Revision 1 preview, kept for links already shared
//
// Nothing about a player is stored or logged. Refusals are codes ("invalid",
// "busy", "not-found"); the game words them in Urdu.
import { QUESTION_COUNTS, REGIONS, challengeCode, isOpenDailyType, isPlayedDate, parseChallengeCode, type Challenge, type QuestionCount, type Region } from '@pkgeo/geo-core';
import { SHARE, challengePage, dailyPage, shareNotFoundPage, sharePage } from '@pkgeo/share';
import gameTypes from './generated/game-types.json';

export interface Env {
  DB: D1Database;
  RATE_LIMITER: RateLimit;
  /** One extra origin allowed to call the API; set only for local development. */
  DEV_ORIGIN?: string;
}

/** The game's own origin is always allowed to call the API. */
const SITE_ORIGIN = SHARE.siteUrl;
/** A score report is about 40 bytes; anything much larger is not one. */
const MAX_BODY_BYTES = 200;
const GAME_TYPES: ReadonlySet<string> = new Set(gameTypes);

const PREVIEW_CACHE = 'public, max-age=86400';
const NOT_FOUND_CACHE = 'public, max-age=60';
/** A preview page loads its image and font from the game's site and nothing else. */
const PAGE_POLICY = `default-src 'none'; img-src ${SITE_ORIGIN}; font-src ${SITE_ORIGIN}; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'`;

type ErrorCode = 'invalid' | 'busy' | 'not-found';

function corsHeaders(request: Request, env: Env): Record<string, string> {
  const origin = request.headers.get('Origin');
  const allowed = origin !== null && (origin === SITE_ORIGIN || (!!env.DEV_ORIGIN && origin === env.DEV_ORIGIN));
  return allowed ? { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' } : { Vary: 'Origin' };
}

function json(body: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...cors },
  });
}
const refuse = (code: ErrorCode, status: number, cors: Record<string, string>) => json({ error: code }, status, cors);

function page(html: string, status: number, cache: string, method: string): Response {
  return new Response(method === 'HEAD' ? null : html, {
    status,
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': cache, 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': PAGE_POLICY },
  });
}

// ---- Share previews -------------------------------------------------------------

const SCORE_PATTERN = /^(?:0|[1-9][0-9]?|100)$/;

/** `/s/{region}/{count}/{score}/`, with or without the last slash. Anything else is null. */
export function parseSharePath(pathname: string): { region: Region | null; count: QuestionCount; score: number } | null {
  const parts = pathname.split('/');
  // '', 's', region, count, score, and '' again when the path ends with a slash.
  if (parts.length === 6 && parts[5] === '') parts.pop();
  if (parts.length !== 5) return null;
  const [, , region = '', count = '', score = ''] = parts;
  if (region !== 'all' && !(REGIONS as readonly string[]).includes(region)) return null;
  const questionCount = QUESTION_COUNTS.find((n) => String(n) === count);
  if (questionCount === undefined || !SCORE_PATTERN.test(score)) return null;
  return { region: region === 'all' ? null : (region as Region), count: questionCount, score: Number(score) };
}

/** The path with one trailing slash removed, so both spellings of a link work. */
const withoutLastSlash = (pathname: string) => (pathname.endsWith('/') ? pathname.slice(0, -1) : pathname);

/** `/s/c/{version}/{n|p}/{region}/{count}/{seed}/{score}/`: a shared game. The version and seed are checked by pattern only. */
export function parseChallengePath(pathname: string): Challenge | null {
  return pathname.startsWith('/s/c/') ? parseChallengeCode(withoutLastSlash(pathname).slice(3)) : null;
}

/** `/s/d/{YYYY-MM-DD}/{score}/`: a shared daily result. The date must be a real one that has had a challenge. */
export function parseDailyPath(pathname: string, now: number): { date: string; score: number } | null {
  const parts = withoutLastSlash(pathname).split('/');
  if (parts.length !== 5 || parts[1] !== 's' || parts[2] !== 'd') return null;
  const [, , , date = '', score = ''] = parts;
  if (!isPlayedDate(date, now) || !SCORE_PATTERN.test(score)) return null;
  return { date, score: Number(score) };
}

function previewHtml(pathname: string, now: number): string | null {
  const challenge = parseChallengePath(pathname);
  if (challenge) return challengePage({ score: challenge.score, count: challenge.count, region: challenge.region, prompt: challenge.prompt, code: challengeCode(challenge) });
  const daily = parseDailyPath(pathname, now);
  if (daily) return dailyPage(daily);
  const result = parseSharePath(pathname);
  return result ? sharePage(result) : null;
}

function preview(request: Request, pathname: string): Response {
  if (request.method !== 'GET' && request.method !== 'HEAD') return page(shareNotFoundPage(), 405, NOT_FOUND_CACHE, request.method);
  const html = previewHtml(pathname, Date.now());
  return html ? page(html, 200, PREVIEW_CACHE, request.method) : page(shareNotFoundPage(), 404, NOT_FOUND_CACHE, request.method);
}

// ---- Scores ---------------------------------------------------------------------

/**
 * A game type the API counts: one of the generated list (`all-10`, `punjab-5`,
 * and `photo-5` once photo games exist), or the daily challenge of today or
 * yesterday in Pakistan, which is checked by rule and not listed.
 */
export const isGameType = (gameType: string, now: number): boolean => GAME_TYPES.has(gameType) || isOpenDailyType(gameType, now);

/** The body of a score report, or null when it is anything else. */
export function parseScoreReport(text: string, now: number = Date.now()): { gameType: string; score: number } | null {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) return null;
  const { gameType, score } = body as Record<string, unknown>;
  if (typeof gameType !== 'string' || !isGameType(gameType, now)) return null;
  if (typeof score !== 'number' || !Number.isInteger(score) || score < 0 || score > 100) return null;
  return { gameType, score };
}

async function recordScore(request: Request, env: Env, cors: Record<string, string>): Promise<Response> {
  if (Number(request.headers.get('Content-Length') ?? 0) > MAX_BODY_BYTES) return refuse('invalid', 400, cors);
  const text = await request.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return refuse('invalid', 400, cors);
  const report = parseScoreReport(text);
  if (!report) return refuse('invalid', 400, cors);

  try {
    // Both statements run in one transaction, so the answer includes this game.
    const [, totals] = await env.DB.batch<{ games: number; lower: number }>([
      env.DB.prepare('INSERT INTO score_counts (game_type, score, count) VALUES (?1, ?2, 1) ON CONFLICT (game_type, score) DO UPDATE SET count = count + 1').bind(report.gameType, report.score),
      env.DB.prepare('SELECT COALESCE(SUM(count), 0) AS games, COALESCE(SUM(CASE WHEN score < ?2 THEN count ELSE 0 END), 0) AS lower FROM score_counts WHERE game_type = ?1').bind(report.gameType, report.score),
    ]);
    const row = totals?.results[0];
    if (!row) return refuse('busy', 503, cors);
    // `games` counts every recorded game of this type, this one included; `lower`
    // is how many of them scored less. The game decides when to show a percentile.
    return json({ games: row.games, lower: row.lower }, 200, cors);
  } catch {
    return refuse('busy', 503, cors);
  }
}

async function api(request: Request, env: Env, pathname: string): Promise<Response> {
  const cors = corsHeaders(request, env);

  // Every API request counts against the caller's limit, preflights included.
  try {
    const { success } = await env.RATE_LIMITER.limit({ key: request.headers.get('CF-Connecting-IP') ?? 'unknown' });
    if (!success) return refuse('busy', 429, cors);
  } catch {
    // If the limiter itself fails, serve the request: the checks below still hold.
  }

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET, POST, OPTIONS', 'Access-Control-Allow-Headers': 'Content-Type', 'Access-Control-Max-Age': '86400' } });
  }
  if (pathname === '/api/health') return request.method === 'GET' ? json({ ok: true }, 200, cors) : refuse('invalid', 405, cors);
  if (pathname === '/api/scores') return request.method === 'POST' ? recordScore(request, env, cors) : refuse('invalid', 405, cors);
  return refuse('not-found', 404, cors);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(request.url);
    if (pathname === '/api' || pathname.startsWith('/api/')) return api(request, env, pathname);
    // Everything else is a share link or a stray visit: a page with a play link.
    return preview(request, pathname);
  },
} satisfies ExportedHandler<Env>;
