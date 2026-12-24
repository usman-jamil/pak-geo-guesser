import type { GameLocation } from '@pkgeo/data';
import libraries from './generated/licenses.json';
import photos from './generated/photo-credits.json';
import { DATA_CREDITS, S } from './strings';

/** Headings and sentences are Urdu; proper names and licence identifiers stay in Latin script. */
/** Author, licence and source of a photo, as collected from Wikimedia Commons. */
interface PhotoCredit {
  id: string;
  author: string;
  license: string;
  source: string;
}

export function Credits({ locations, onBack }: { locations: GameLocation[]; onBack(): void }) {
  const names = new Map(locations.map((l) => [l.id, l.nameUr]));
  // Only photos the game can show, and only links to Commons.
  const shown = (photos as PhotoCredit[]).filter((photo) => names.has(photo.id) && photo.source.startsWith('https://commons.wikimedia.org/'));
  return (
    <main className="page credits">
      <header className="hero small">
        <h1>{S.credits}</h1>
      </header>

      <section className="card">
        <h2>{S.creditsPhotos}</h2>
        {shown.length === 0 ? (
          <p>{S.creditsPhotosNone}</p>
        ) : (
          <>
            <p>{S.creditsPhotosIntro(shown.length)}</p>
            <details className="photo-credits">
              <summary>{S.creditsPhotosShow}</summary>
              <ul className="credit-list">
                {shown.map((photo) => (
                  <li key={photo.id}>
                    <span>{names.get(photo.id)}</span>
                    <span className="latin" dir="ltr">
                      {photo.author} · {photo.license} · <a href={photo.source} target="_blank" rel="noopener noreferrer">{S.photoSource}</a>
                    </span>
                  </li>
                ))}
              </ul>
            </details>
          </>
        )}
      </section>

      <section className="card">
        <h2>{S.creditsData}</h2>
        <p>{S.creditsDataIntro}</p>
        <ul className="credit-list">
          {DATA_CREDITS.map((source) => (
            <li key={source.name}>
              <span>{source.use}</span>
              <span className="latin" dir="ltr">{source.name}{source.license ? ` · ${source.license}` : ''}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>{S.creditsLibraries}</h2>
        <p>{S.creditsLibrariesIntro}</p>
        <ul className="credit-list">
          {libraries.map((library) => (
            <li key={library.name}>
              <span className="latin" dir="ltr">{library.name} {library.version}</span>
              <span className="latin" dir="ltr">{library.license}{library.author ? ` · ${library.author}` : ''}</span>
            </li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>{S.privacyHeading}</h2>
        <p>{S.privacyText}</p>
      </section>

      <footer>
        <button type="button" className="primary" onClick={onBack}>{S.back}</button>
      </footer>
    </main>
  );
}
