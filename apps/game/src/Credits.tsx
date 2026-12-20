import libraries from './generated/licenses.json';
import { DATA_CREDITS, S } from './strings';

/** Headings and sentences are Urdu; proper names and licence identifiers stay in Latin script. */
export function Credits({ onBack }: { onBack(): void }) {
  return (
    <main className="page credits">
      <header className="hero small">
        <h1>{S.credits}</h1>
      </header>

      <section className="card">
        <h2>{S.creditsPhotos}</h2>
        <p>{S.creditsPhotosNone}</p>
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
