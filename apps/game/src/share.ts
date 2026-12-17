// Share links and messages. The text templates are shared with the script that
// generates the static share pages, so the two can never drift apart.
import type { QuestionCount, Region } from '@pkgeo/geo-core';
import shared from './share-strings.json';

export interface GameResult {
  score: number;
  count: QuestionCount;
  region: Region | null;
}

const fill = (template: string, values: Record<string, string | number>) =>
  template.replace(/\{(\w+)\}/g, (_, key: string) => String(values[key] ?? ''));

export const siteUrl = `${shared.siteUrl}/`;

/** The static page for this result; Facebook and LinkedIn build their preview from it. */
export function resultUrl({ score, count, region }: GameResult): string {
  return `${shared.siteUrl}/s/${region ?? 'all'}/${count}/${score}/`;
}

export function resultMessage({ score, count, region }: GameResult): string {
  const scope = region ? fill(shared.regionScope, { region: shared.regions[region] }) : '';
  return `${fill(shared.message, { name: shared.name, scope, count, score })} ${shared.challenge}`;
}

export const inviteMessage = fill(shared.invite, { name: shared.name });

/**
 * wa.me opens the WhatsApp app on a phone and, on a computer, offers the desktop
 * app and falls back to WhatsApp Web.
 */
export const whatsappLink = (text: string, url: string) => `https://wa.me/?text=${encodeURIComponent(`${text} ${url}`)}`;
/** Facebook and LinkedIn accept only a URL; the text comes from that page's preview. */
export const facebookLink = (url: string) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
export const linkedinLink = (url: string) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;

export const canNativeShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

/** Opens the system share sheet, with the score card when the device can share files. */
export async function nativeShare(text: string, url: string, image: Blob | null): Promise<void> {
  const data: ShareData = { text, url, title: shared.name };
  if (image) {
    const file = new File([image], 'safar-e-pakistan.png', { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) data.files = [file];
  }
  try {
    await navigator.share(data);
  } catch (error) {
    // The player closing the sheet is not an error.
    if (!(error instanceof DOMException && error.name === 'AbortError')) throw error;
  }
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
