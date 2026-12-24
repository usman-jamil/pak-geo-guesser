// Share links for the browser. The wording of what is shared lives in the shared
// library, which the API Worker also uses for the preview pages.
import { SHARE } from '@pkgeo/share';

export { dailyLink, dailyMessage, dailyPreviewUrl, gameLink, inviteMessage, previewUrl, resultMessage, siteUrl, type DailyResult, type GameResult } from '@pkgeo/share';

/**
 * wa.me opens the WhatsApp app on a phone and, on a computer, offers the desktop
 * app and falls back to WhatsApp Web.
 */
export const whatsappLink = (message: string) => `https://wa.me/?text=${encodeURIComponent(message)}`;
/** Facebook and LinkedIn accept only a URL; the text comes from that page's preview. */
export const facebookLink = (url: string) => `https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`;
export const linkedinLink = (url: string) => `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(url)}`;

export const canNativeShare = () => typeof navigator !== 'undefined' && typeof navigator.share === 'function';

/** Opens the system share sheet, with the score card when the device can share files. */
export async function nativeShare(text: string, url: string, image: Blob | null): Promise<void> {
  const data: ShareData = { text, url, title: SHARE.name };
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
