// The wording of everything that is shared: the result message, the invitation
// and the preview page a share link opens. The game and the API Worker both use
// this module, so the two cannot drift apart. It is one self-contained file with
// no imports that survive type-stripping, so Node build scripts can load it too.
import type { Prompt, QuestionCount, Region } from '@pkgeo/geo-core';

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
  /** A photo-only game: the places were recognised from their photos. */
  photoMessage: 'میں نے {name} میں تصویریں دیکھ کر {count} مقامات پہچانے اور 100 میں سے {score} اسکور حاصل کیا۔',
  /** Every shared result invites the reader to play the identical game. */
  attempt: 'یہی سوالات آزمائیں: کیا آپ یہ اسکور توڑ سکتے ہیں؟',
  /** The same invitation on the score-card image, under the score. */
  cardAttempt: 'یہی سوالات آزمائیں',
  challengeTitle: '100 میں سے {score}: کیا آپ یہ اسکور توڑ سکتے ہیں؟',
  challengeDescription: '{scope}{count} سوالات۔ یہی سوالات آزمائیں اور دیکھیں کہ آپ کا اسکور کتنا بنتا ہے۔',
  photoChallengeDescription: 'تصویر دیکھ کر {count} مقامات پہچانیں۔ یہی سوالات آزمائیں اور دیکھیں کہ آپ کا اسکور کتنا بنتا ہے۔',
  challengePlay: 'یہی سوالات کھیلیں',
  // The daily challenge. Its messages never name a place, so they cannot spoil the day.
  months: ['جنوری', 'فروری', 'مارچ', 'اپریل', 'مئی', 'جون', 'جولائی', 'اگست', 'ستمبر', 'اکتوبر', 'نومبر', 'دسمبر'],
  dailyName: 'روزانہ چیلنج',
  dailyHeader: '{name}، {daily}، {date}',
  dailyStreak: 'سلسلہ: {days} دن',
  dailyTitle: '{daily}، {date}: 100 میں سے {score}',
  dailyDescription: 'میں نے {date} کے روزانہ چیلنج میں 100 میں سے {score} اسکور حاصل کیا۔ آج کے پانچ مقامات آپ بھی آزمائیں۔',
  dailyPlay: 'آج کا چیلنج کھیلیں',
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
  /** Named questions (the default) or photo-only ones. */
  prompt?: Prompt;
}

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

export const escapeHtml = (text: string | number) =>
  String(text).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c] ?? c);

export const siteUrl = `${SHARE.siteUrl}/`;
export const inviteMessage = fill(SHARE.invite, { name: SHARE.name });

/** The name under which a game's scores are counted: `all-10`, `punjab-5`. */
export const gameType = (region: Region | null, count: QuestionCount) => `${region ?? 'all'}-${count}`;

/** The Revision 1 page for a result. Links shared before Revision 2 still open it; the game no longer makes them. */
export function resultUrl({ score, count, region }: GameResult): string {
  return `${SHARE.siteUrl}/s/${region ?? 'all'}/${count}/${score}/`;
}

/** "I scored 82 out of 100 in 10 questions." */
export function resultSentence({ score, count, region, prompt }: GameResult): string {
  if (prompt === 'photo') return fill(SHARE.photoMessage, { name: SHARE.name, count, score });
  const scope = region ? fill(SHARE.regionScope, { region: SHARE.regions[region] }) : '';
  return fill(SHARE.message, { name: SHARE.name, scope, count, score });
}

/** The full message a player shares: the result, the percentile when known, and the invitation to play the same game. */
export function resultMessage(result: GameResult): string {
  const percentile = typeof result.percentile === 'number' ? ` ${fill(SHARE.percentile, { percent: result.percentile })}` : '';
  return `${resultSentence(result)}${percentile} ${SHARE.attempt}`;
}

/**
 * A challenge code (`c/...`, built in libs/geo-core) names one game and the
 * sender's score. The game link opens that game; the preview page is what
 * Facebook and LinkedIn read, and its play button is the game link.
 */
export const gameLink = (code: string): string => `${SHARE.siteUrl}/#${code}`;
export const previewUrl = (code: string): string => `${SHARE.siteUrl}/s/${code}/`;

// ---- The daily challenge ---------------------------------------------------------

/** What a shared daily result states. It carries no place name. */
export interface DailyResult {
  /** The Pakistan date of the challenge, YYYY-MM-DD. */
  date: string;
  score: number;
  /** One square per question, in question order. */
  squares?: string;
  /** Consecutive days completed, this one included. */
  streak?: number;
}

/** "24 دسمبر", with Western digits. */
export function dailyDateText(date: string): string {
  const [, month = '1', day = '1'] = date.split('-');
  return `${Number(day)} ${SHARE.months[Number(month) - 1] ?? ''}`;
}

export const dailyLink = `${SHARE.siteUrl}/#d`;
export const dailyPreviewUrl = ({ date, score }: DailyResult): string => `${SHARE.siteUrl}/s/d/${date}/${score}/`;

/**
 * The daily result as text: a heading, the score with its squares, the streak.
 * The squares line has no letters, so a right-to-left mark opens it: question 1
 * is then the square nearest the score, on the right, as on the results screen.
 */
export function dailyMessage({ date, score, squares = '', streak = 0 }: DailyResult): string {
  const lines = [fill(SHARE.dailyHeader, { name: SHARE.name, daily: SHARE.dailyName, date: dailyDateText(date) }), `\u200F${score}/100 ${squares}`.trimEnd()];
  if (streak > 0) lines.push(fill(SHARE.dailyStreak, { days: streak }));
  return lines.join('\n');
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

interface Preview {
  /** The page's own address, for the canonical and og:url tags. */
  url: string;
  title: string;
  description: string;
  score: number;
  /** The sentences under the image. */
  lines: string[];
  /** Where the play button leads on the game's site: '' for the home screen, or a fragment such as '#d'. */
  play: string;
  playLabel: string;
}

/**
 * A page a share link opens. `assets` is where the images, fonts and the game
 * are: the site itself by default, or '' for a page served from the site.
 * Preview tags always carry absolute URLs. Every value is escaped.
 */
function previewPage(p: Preview, assets: string): string {
  const e = escapeHtml;
  const imageUrl = `${SHARE.siteUrl}/share/${p.score}.png`;
  const { width, height } = SHARE_IMAGE;
  return (
    head(assets, p.title) +
    `<meta name="description" content="${e(p.description)}"><link rel="canonical" href="${e(p.url)}">` +
    `<meta property="og:type" content="website"><meta property="og:site_name" content="${e(SHARE.name)}"><meta property="og:locale" content="ur_PK">` +
    `<meta property="og:url" content="${e(p.url)}"><meta property="og:title" content="${e(p.title)}"><meta property="og:description" content="${e(p.description)}">` +
    `<meta property="og:image" content="${e(imageUrl)}"><meta property="og:image:width" content="${width}"><meta property="og:image:height" content="${height}"><meta property="og:image:alt" content="${e(p.title)}">` +
    `<meta name="twitter:card" content="summary_large_image"><meta name="twitter:title" content="${e(p.title)}"><meta name="twitter:description" content="${e(p.description)}"><meta name="twitter:image" content="${e(imageUrl)}">` +
    `<style>${css(assets)}</style></head><body><main>` +
    `<h1>${e(SHARE.name)}</h1><img src="${assets}/share/${e(p.score)}.png" width="${width}" height="${height}" alt="${e(p.title)}">` +
    p.lines.map((line) => `<p>${e(line)}</p>`).join('') +
    `<a href="${assets}/${e(p.play)}">${e(p.playLabel)}</a></main></body></html>\n`
  );
}

/** The Revision 1 result page, kept for links shared before Revision 2. */
export function sharePage(result: GameResult, assets: string = SHARE.siteUrl): string {
  const sentence = resultSentence(result);
  return previewPage(
    { url: resultUrl(result), title: `${SHARE.name}: ${SHARE.outOf} ${result.score}`, description: `${sentence} ${SHARE.challenge}`, score: result.score, lines: [sentence, SHARE.challenge], play: '', playLabel: SHARE.play },
    assets,
  );
}

/** The page behind a shared game: the score, and a button that opens the identical game. */
export function challengePage(result: GameResult & { code: string }, assets: string = SHARE.siteUrl): string {
  const scope = result.region ? fill(SHARE.regionScope, { region: SHARE.regions[result.region] }) : '';
  const title = fill(SHARE.challengeTitle, { score: result.score });
  const description = result.prompt === 'photo' ? fill(SHARE.photoChallengeDescription, { count: result.count }) : fill(SHARE.challengeDescription, { scope, count: result.count });
  return previewPage({ url: previewUrl(result.code), title, description, score: result.score, lines: [title, description], play: `#${result.code}`, playLabel: SHARE.challengePlay }, assets);
}

/** The page behind a shared daily result: the date and the score, and a button to today's challenge. */
export function dailyPage(result: DailyResult, assets: string = SHARE.siteUrl): string {
  const date = dailyDateText(result.date);
  const title = fill(SHARE.dailyTitle, { daily: SHARE.dailyName, date, score: result.score });
  const description = fill(SHARE.dailyDescription, { date, score: result.score });
  return previewPage({ url: dailyPreviewUrl(result), title: `${SHARE.name}: ${title}`, description, score: result.score, lines: [title, description], play: '#d', playLabel: SHARE.dailyPlay }, assets);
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
