import type { GameLocation } from '@pkgeo/data';
import { REGIONS, availableCounts, type QuestionCount, type Region } from '@pkgeo/geo-core';
import { ShareButtons } from './ShareButtons';
import { inviteMessage, siteUrl } from './share';
import { REGION_NAMES, S } from './strings';
import iconUrl from './assets/icon.svg';

export interface Settings {
  count: QuestionCount;
  region: Region | null;
}

interface Props {
  locations: GameLocation[];
  settings: Settings;
  onChange(settings: Settings): void;
  onStart(): void;
  onExplore(): void;
  onCredits(): void;
}

export function Home({ locations, settings, onChange, onStart, onExplore, onCredits }: Props) {
  const counts = availableCounts(locations, settings.region);

  const chooseRegion = (region: Region | null) => {
    // Keep the chosen length when the region offers it; otherwise take its longest game.
    const offered = availableCounts(locations, region);
    const count = offered.includes(settings.count) ? settings.count : (offered[offered.length - 1] ?? settings.count);
    onChange({ region, count });
  };

  return (
    <main className="page home">
      <header className="hero">
        <img className="brand" src={iconUrl} alt="" width="76" height="76" />
        <h1>{S.name}</h1>
        <p className="tagline">{S.tagline}</p>
        <p className="how-to">{S.howTo}</p>
      </header>

      <section className="card">
        <h2>{S.region}</h2>
        <div className="chips">
          <button type="button" className={settings.region === null ? 'chip selected' : 'chip'} aria-pressed={settings.region === null} onClick={() => chooseRegion(null)}>
            {S.allPakistan}
          </button>
          {REGIONS.filter((region) => availableCounts(locations, region).length > 0).map((region) => (
            <button key={region} type="button" className={settings.region === region ? 'chip selected' : 'chip'} aria-pressed={settings.region === region} onClick={() => chooseRegion(region)}>
              {REGION_NAMES[region]}
            </button>
          ))}
        </div>

        <h2>{S.questions}</h2>
        <div className="chips">
          {counts.map((count) => (
            <button key={count} type="button" className={settings.count === count ? 'chip selected' : 'chip'} aria-pressed={settings.count === count} onClick={() => onChange({ ...settings, count })}>
              {count}
            </button>
          ))}
        </div>

        <button type="button" className="primary big" onClick={onStart} disabled={!counts.includes(settings.count)}>
          {S.start}
        </button>
      </section>

      <section className="card">
        <h2>{S.exploreHeading}</h2>
        <p className="card-text">{S.exploreIntro}</p>
        <button type="button" className="secondary" onClick={onExplore}>{S.exploreOpen}</button>
      </section>

      <section className="card">
        <h2>{S.inviteHeading}</h2>
        <ShareButtons text={inviteMessage} url={siteUrl} />
      </section>

      <footer>
        <button type="button" className="link-button" onClick={onCredits}>{S.credits}</button>
      </footer>
    </main>
  );
}
