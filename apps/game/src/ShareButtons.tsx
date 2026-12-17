import { useState } from 'react';
import { canNativeShare, copyText, facebookLink, linkedinLink, nativeShare, whatsappLink } from './share';
import { S } from './strings';

interface Props {
  /** The Urdu text that goes with the link. */
  text: string;
  url: string;
  /** The score card, once it has been rendered. */
  image?: Blob | null;
}

/** The share row: WhatsApp, Facebook, LinkedIn, then the system share sheet and copy link. */
export function ShareButtons({ text, url, image = null }: Props) {
  const [copied, setCopied] = useState(false);
  const external = { target: '_blank', rel: 'noopener noreferrer' } as const;

  const copy = async () => {
    if (await copyText(`${text} ${url}`)) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    }
  };

  return (
    <div className="share">
      <div className="share-main">
        <a className="share-button whatsapp" href={whatsappLink(text, url)} {...external}>{S.whatsapp}</a>
        <a className="share-button facebook" href={facebookLink(url)} {...external}>{S.facebook}</a>
        <a className="share-button linkedin" href={linkedinLink(url)} {...external}>{S.linkedin}</a>
      </div>
      <div className="share-more">
        {canNativeShare() && (
          <button type="button" className="link-button" onClick={() => void nativeShare(text, url, image)}>{S.shareMore}</button>
        )}
        <button type="button" className="link-button" onClick={() => void copy()} aria-live="polite">{copied ? S.copied : S.copyLink}</button>
      </div>
    </div>
  );
}
