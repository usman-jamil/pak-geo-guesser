import { describe, expect, it } from 'vitest';
import { SHARE, escapeHtml, gameType, resultMessage, resultUrl, shareNotFoundPage, sharePage } from './index';

describe('share messages', () => {
  it('states the score, the question count and the link target', () => {
    const result = { score: 82, count: 10, region: null } as const;
    expect(resultMessage(result)).toBe('میں نے سفرِ پاکستان میں 10 سوالات میں 100 میں سے 82 اسکور حاصل کیا۔ کیا آپ اس سے بہتر کر سکتے ہیں؟');
    expect(resultUrl(result)).toBe('https://geo.logfn.io/s/all/10/82/');
  });

  it('names the region of a single-region game', () => {
    expect(resultMessage({ score: 82, count: 10, region: 'punjab' })).toContain('پنجاب کے 10 سوالات');
    expect(resultUrl({ score: 7, count: 5, region: 'azad-kashmir' })).toBe('https://geo.logfn.io/s/azad-kashmir/5/7/');
  });

  it('adds the percentile only when there is one', () => {
    expect(resultMessage({ score: 82, count: 10, region: null, percentile: 64 })).toContain('میرا اسکور 64% کھلاڑیوں سے بہتر ہے۔ کیا آپ');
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
