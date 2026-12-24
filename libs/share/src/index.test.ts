import { describe, expect, it } from 'vitest';
import { SHARE, challengePage, dailyDateText, dailyLink, dailyMessage, dailyPage, dailyPreviewUrl, escapeHtml, gameLink, gameType, previewUrl, resultMessage, resultUrl, shareNotFoundPage, sharePage } from './index';

describe('share messages', () => {
  it('states the score, the question count and the link target', () => {
    const result = { score: 82, count: 10, region: null } as const;
    expect(resultMessage(result)).toBe('میں نے سفرِ پاکستان میں 10 سوالات میں 100 میں سے 82 اسکور حاصل کیا۔ یہی سوالات آزمائیں: کیا آپ یہ اسکور توڑ سکتے ہیں؟');
    expect(resultUrl(result)).toBe('https://geo.logfn.io/s/all/10/82/');
  });

  it('names the region of a single-region game', () => {
    expect(resultMessage({ score: 82, count: 10, region: 'punjab' })).toContain('پنجاب کے 10 سوالات');
    expect(resultUrl({ score: 7, count: 5, region: 'azad-kashmir' })).toBe('https://geo.logfn.io/s/azad-kashmir/5/7/');
  });

  it('adds the percentile only when there is one', () => {
    expect(resultMessage({ score: 82, count: 10, region: null, percentile: 64 })).toContain('میرا اسکور 64% کھلاڑیوں سے بہتر ہے۔ یہی سوالات');
    expect(resultMessage({ score: 82, count: 10, region: null, percentile: 0 })).toContain('0%');
    expect(resultMessage({ score: 82, count: 10, region: null, percentile: null })).not.toContain('%');
  });

  it('uses Western digits and no Latin letters apart from the percent sign', () => {
    const text = resultMessage({ score: 100, count: 20, region: 'khyber-pakhtunkhwa', percentile: 99 });
    expect(text).not.toMatch(/[A-Za-z\u0660-\u0669\u06F0-\u06F9]/);
  });

  it('names game types as the API counts them', () => {
    expect(gameType(null, 10)).toBe('all-10');
    expect(gameType('gilgit-baltistan', 5)).toBe('gilgit-baltistan-5');
  });
});

describe('share page', () => {
  const html = sharePage({ score: 82, count: 10, region: 'sindh' });

  it('carries absolute preview tags', () => {
    expect(html).toContain('<meta property="og:url" content="https://geo.logfn.io/s/sindh/10/82/">');
    expect(html).toContain('<meta property="og:image" content="https://geo.logfn.io/share/82.png">');
    expect(html).toContain('<link rel="canonical" href="https://geo.logfn.io/s/sindh/10/82/">');
    expect(html).toContain('lang="ur" dir="rtl"');
    expect(html).toContain(`<a href="https://geo.logfn.io/">${SHARE.play}</a>`);
  });

  it('can be written with site-relative links for a page served from the site', () => {
    const local = sharePage({ score: 5, count: 5, region: null }, '');
    expect(local).toContain('<img src="/share/5.png"');
    expect(local).toContain('<a href="/">');
    expect(local).toContain('content="https://geo.logfn.io/share/5.png"');
  });

  it('has a not-found page with a play link', () => {
    expect(shareNotFoundPage()).toContain(SHARE.notFoundTitle);
    expect(shareNotFoundPage()).toContain('<a href="https://geo.logfn.io/">');
  });

  it('escapes HTML', () => {
    expect(escapeHtml(`<a href="x">'&`)).toBe('&lt;a href=&quot;x&quot;&gt;&#39;&amp;');
  });
});

describe('challenge links', () => {
  const code = 'c/a1b2c3/n/punjab/10/21i3v9/82';

  it('open the game through the fragment and the preview under /s/', () => {
    expect(gameLink(code)).toBe('https://geo.logfn.io/#c/a1b2c3/n/punjab/10/21i3v9/82');
    expect(previewUrl(code)).toBe('https://geo.logfn.io/s/c/a1b2c3/n/punjab/10/21i3v9/82/');
  });

  it('have a preview page whose button opens the identical game', () => {
    const html = challengePage({ score: 82, count: 10, region: 'punjab', code });
    expect(html).toContain('<meta property="og:url" content="https://geo.logfn.io/s/c/a1b2c3/n/punjab/10/21i3v9/82/">');
    expect(html).toContain('<meta property="og:title" content="100 میں سے 82: کیا آپ یہ اسکور توڑ سکتے ہیں؟">');
    expect(html).toContain('<meta property="og:image" content="https://geo.logfn.io/share/82.png">');
    expect(html).toContain('پنجاب کے 10 سوالات');
    expect(html).toContain(`<a href="https://geo.logfn.io/#c/a1b2c3/n/punjab/10/21i3v9/82">${SHARE.challengePlay}</a>`);
  });

  it('describe a photo game as one', () => {
    expect(resultMessage({ score: 60, count: 5, region: null, prompt: 'photo' })).toContain('تصویریں دیکھ کر 5 مقامات');
    expect(challengePage({ score: 60, count: 5, region: null, prompt: 'photo', code: 'c/a1b2c3/p/all/5/1/60' })).toContain('تصویر دیکھ کر 5 مقامات');
  });
});

describe('daily challenge sharing', () => {
  const result = { date: '2026-12-24', score: 82, squares: '🟩🟩🟨🟧🟥', streak: 5 };

  it('writes the date in Urdu with Western digits', () => {
    expect(dailyDateText('2026-12-24')).toBe('24 دسمبر');
    expect(dailyDateText('2027-01-05')).toBe('5 جنوری');
  });

  it('states the date, the score, the squares and the streak, and no place', () => {
    expect(dailyMessage(result)).toBe('سفرِ پاکستان، روزانہ چیلنج، 24 دسمبر\n\u200F82/100 🟩🟩🟨🟧🟥\nسلسلہ: 5 دن');
    expect(dailyMessage({ date: '2026-12-24', score: 40 })).toBe('سفرِ پاکستان، روزانہ چیلنج، 24 دسمبر\n\u200F40/100');
    expect(dailyMessage(result)).not.toMatch(/[A-Za-z\u0660-\u0669\u06F0-\u06F9]/);
    expect(dailyLink).toBe('https://geo.logfn.io/#d');
  });

  it('has a preview page that states the date and the score and opens today\'s challenge', () => {
    expect(dailyPreviewUrl(result)).toBe('https://geo.logfn.io/s/d/2026-12-24/82/');
    const html = dailyPage(result);
    expect(html).toContain('<meta property="og:url" content="https://geo.logfn.io/s/d/2026-12-24/82/">');
    expect(html).toContain('روزانہ چیلنج، 24 دسمبر: 100 میں سے 82');
    expect(html).toContain('<meta property="og:image" content="https://geo.logfn.io/share/82.png">');
    expect(html).toContain(`<a href="https://geo.logfn.io/#d">${SHARE.dailyPlay}</a>`);
  });
});
