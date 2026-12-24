import { useState } from 'react';
import { canNativeShare, copyText, facebookLink, linkedinLink, nativeShare, whatsappLink } from './share';
import { S } from './strings';

interface Props {
  /** The whole message, link included: what WhatsApp sends. */
  message: string;
  /** The Urdu text and the link, apart, for the system share sheet. */
  text: string;
  url: string;
  /** The page Facebook and LinkedIn read their preview from. */
  previewUrl: string;
  /** What "copy" copies; the whole message by default. */
  copy?: string;
  copyLabel?: string;
  copiedLabel?: string;
  /** The score card, once it has been rendered. */
  image?: Blob | null;
}

/** The share row: WhatsApp, Facebook, LinkedIn, then the system share sheet and copy. */
export function ShareButtons({ message, text, url, previewUrl, copy = message, copyLabel = S.copyLink, copiedLabel = S.copied, image = null }: Props) {
  const [copied, setCopied] = useState(false);
  const external = { target: '_blank', rel: 'noopener noreferrer' } as const;

  const copyNow = async () => {
    if (await copyText(copy)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className="share">
      <div className="share-main">
        <a className="share-button whatsapp" href={whatsappLink(message)} {...external}>{S.whatsapp}</a>
        <a className="share-button facebook" href={facebookLink(previewUrl)} {...external}>{S.facebook}</a>
        <a className="share-button linkedin" href={linkedinLink(previewUrl)} {...external}>{S.linkedin}</a>
      </div>
      <div className="share-more">
        {canNativeShare() && (
          <button type="button" className="link-button" onClick={() => void nativeShare(text, url, image)}>{S.shareMore}</button>
        )}
        <button type="button" className="link-button" onClick={() => void copyNow()} aria-live="polite">{copied ? copiedLabel : copyLabel}</button>
      </div>
    </div>
  );
}
