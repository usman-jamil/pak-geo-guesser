// The wording of everything that is shared: the result message, the invitation
// and the preview page a share link opens. The game and the API Worker both use
// this module, so the two cannot drift apart. It is one self-contained file with
// no imports that survive type-stripping, so Node build scripts can load it too.
import type { QuestionCount, Region } from '@pkgeo/geo-core';

/** All text here is Urdu, written by a model and not yet read by a native reader. */
export const SHARE = {
  name: 'سفرِ پاکستان',
  tagline: 'پاکستان کا جغرافیہ سیکھنے کا کھیل',
  siteUrl: 'https://geo.logfn.io',
  regions: {
    punjab: 'پنجاب',
    sindh: 'سندھ',
    'khyber-pakhtunkhwa': 'خیبر پختونخوا',
    balochistan: 'بلوچستان',
    'gilgit-baltistan': 'گلگت بلتستان',
    'azad-kashmir': 'آزاد جموں و کشمیر',
  } satisfies Record<Region, string>,
  message: 'میں نے {name} میں {scope}{count} سوالات میں 100 میں سے {score} اسکور حاصل کیا۔',
  regionScope: '{region} کے ',
  /** Added to the message once enough games are recorded for a percentile. */
  percentile: 'میرا اسکور {percent}% کھلاڑیوں سے بہتر ہے۔',
  /** The same fact on the score-card image, above the score. */
  cardPercentile: '{percent}% کھلاڑیوں سے بہتر',
  challenge: 'کیا آپ اس سے بہتر کر سکتے ہیں؟',
  invite: '{name}: نقشے پر پاکستان کے شہر، اضلاع اور مشہور مقامات تلاش کریں۔',
  outOf: '100 میں سے',
  scoreWord: 'اسکور',
  play: 'آپ بھی کھیلیں',
  notFoundTitle: 'یہ صفحہ موجود نہیں',
  notFoundPlay: 'کھیل کھیلیں',
} as const;

export const SHARE_IMAGE = { width: 1200, height: 630 } as const;

export interface GameResult {
  score: number;
  count: QuestionCount;
  region: Region | null;
  /** Whole percent of recorded games with a lower score; absent until enough are recorded. */
  percentile?: number | null;
}

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

export const escapeHtml = (text: string | number) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

export const siteUrl = `${SHARE.siteUrl}/`;
export const inviteMessage = fill(SHARE.invite, { name: SHARE.name });

/** The name under which a game's scores are counted: `all-10`, `punjab-5`. */
export const gameType = (region: Region | null, count: QuestionCount) => `${region ?? 'all'}-${count}`;

/** The page for this result; Facebook and LinkedIn build their preview from it. */
export function resultUrl({ score, count, region }: GameResult): string {
  return `${SHARE.siteUrl}/s/${region ?? 'all'}/${count}/${score}/`;
}

/** "I scored 82 out of 100 in 10 questions." */
export function resultSentence({ score, count, region }: GameResult): string {
  const scope = region ? fill(SHARE.regionScope, { region: SHARE.regions[region] }) : '';
  return fill(SHARE.message, { name: SHARE.name, scope, count, score });
}

/** The full message a player shares: the result, the percentile when known, and the challenge. */
export function resultMessage(result: GameResult): string {
  const percentile = typeof result.percentile === 'number' ? ` ${fill(SHARE.percentile, { percent: result.percentile })}` : '';
  return `${resultSentence(result)}${percentile} ${SHARE.challenge}`;
}

// ---- The preview page --------------------------------------------------------------

const css = (assets: string) =>
  `@font-face{font-family:'Noto Nastaliq Urdu';src:url(${assets}/share/noto-nastaliq-urdu-arabic-400-normal.woff2) format('woff2');font-display:swap;unicode-range:U+0600-06FF,U+0750-077F,U+0870-088E,U+0890-0891,U+0898-08E1,U+08E3-08FF,U+200C-200E,U+2010-2011,U+204F,U+2E41,U+FB50-FDFF,U+FE70-FE74,U+FE76-FEFC}` +
  `@font-face{font-family:'Noto Nastaliq Urdu';src:url(${assets}/share/noto-nastaliq-urdu-latin-400-normal.woff2) format('woff2');font-display:swap;unicode-range:U+0000-00FF}` +
  `body{margin:0;min-height:100vh;display:grid;place-items:center;background:#f6f1e4;color:#26221c;font-family:'Noto Nastaliq Urdu',serif;line-height:2.2;text-align:center}` +
  `main{max-width:30rem;padding:1.5rem 1rem}h1{color:#17703f;font-size:2.2rem;margin:0}` +
  `img{width:100%;height:auto;border-radius:16px;margin:1rem 0}p{margin:.5rem 0}` +
  `a{display:inline-block;background:#17703f;color:#fff;text-decoration:none;font-weight:700;font-size:1.2rem;border-radius:12px;padding:.2rem 2rem;margin-top:1rem}`;

const head = (assets: string, title: string) =>
  `<!doctype html><html lang="ur" dir="rtl"><head><meta charset="utf-8">` +
  `<meta name="viewport" content="width=device-width, initial-scale=1">` +
  `<title>${escapeHtml(title)}</title><link rel="icon" type="image/svg+xml" href="${assets}/share/icon.svg"><meta name="robots" content="noindex">`;

/**
 * The page a share link opens. `assets` is where the images, fonts and the game
 * are: the site itself by default, or '' for a page served from the site.
 * Preview tags always carry absolute URLs.
 */
export function sharePage(result: GameResult, assets: string = SHARE.siteUrl): string {
  const e = escapeHtml;
  const url = resultUrl(result);
  const imageUrl = `${SHARE.siteUrl}/share/${result.score}.png`;
  const title = `${SHARE.name}: ${SHARE.outOf} ${result.score}`;
  const sentence = resultSentence(result);
  const description = `${sentence} ${SHARE.challenge}`;
  const { width, height } = SHARE_IMAGE;
  return (
    head(assets, title) +
    `<meta name="description" content="${e(description)}"><link rel="canonical" href="${e(url)}">` +
    `<meta property="og:type" content="website"><meta property="og:site_name" content="${e(SHARE.name)}"><meta property="og:locale" content="ur_PK">` +
    `<meta property="og:url" content="${e(url)}"><meta property="og:title" content="${e(title)}"><meta property="og:description" content="${e(description)}">` +
    `<meta property="og:image" content="${e(imageUrl)}"><meta property="og:image:width" content="${width}"><meta property="og:image:height" content="${height}"><meta property="og:image:alt" content="${e(title)}">` +
    `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${e(title)}"><meta name="twitter:description" content="${e(description)}"><meta name="twitter:image" content="${e(imageUrl)}">` +
    `<style>${css(assets)}</style></head><body><main>` +
    `<h1>${e(SHARE.name)}</h1><img src="${assets}/share/${e(result.score)}.png" width="${width}" height="${height}" alt="${e(title)}">` +
    `<p>${e(sentence)}</p><p>${e(SHARE.challenge)}</p>` +
    `<a href="${assets}/">${e(SHARE.play)}</a></main></body></html>\n`
  );
}

/** The page for a share link that names no possible result. */
export function shareNotFoundPage(assets: string = SHARE.siteUrl): string {
  const e = escapeHtml;
  return (
    head(assets, `${SHARE.name}: ${SHARE.notFoundTitle}`) +
    `<style>${css(assets)}</style></head><body><main>` +
    `<h1>${e(SHARE.name)}</h1><p>${e(SHARE.notFoundTitle)}</p>` +
    `<a href="${assets}/">${e(SHARE.notFoundPlay)}</a></main></body></html>\n`
  );
}
