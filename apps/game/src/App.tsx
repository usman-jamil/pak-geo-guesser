import { useEffect, useMemo, useState } from 'react';
import { loadGameLocations, loadLineNames, loadMapTopology, loadMountainRanges, type GameLocation, type LineName, type MapTopology, type MountainRange } from '@pkgeo/data';
import { DEFAULT_QUESTION_COUNT, gameScore, percentileOf, selectQuestions } from '@pkgeo/geo-core';
import { gameType } from '@pkgeo/share';
import { reportScore, type Standing } from './api';
import { Credits } from './Credits';
import { DEFAULT_LAYERS } from './config';
import type { Answer } from './game';
import { Explore } from './Explore';
import { districtPolygons } from './geometry';
import { Home, type Settings } from './Home';
import { Play } from './Play';
import { Results } from './Results';
import { S } from './strings';

type Screen = { name: 'home' } | { name: 'credits' } | { name: 'explore' } | { name: 'play'; questions: GameLocation[]; game: number } | { name: 'results'; answers: Answer[]; game: number };
type Data = { topology: MapTopology; locations: GameLocation[]; lineNames: LineName[]; ranges: MountainRange[] };

export function App() {
  const [data, setData] = useState<Data | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [settings, setSettings] = useState<Settings>({ count: DEFAULT_QUESTION_COUNT, region: null });
  const [layers, setLayers] = useState(DEFAULT_LAYERS);
  // How the last finished game stands among recorded games; null until the API answers, and for good if it does not.
  const [standing, setStanding] = useState<(Standing & { game: number }) | null>(null);

  // All map data loads once, behind a progress indicator.
  useEffect(() => {
    let cancelled = false;
    setFailed(false);
    const base = import.meta.env.BASE_URL;
    Promise.all([
      loadMapTopology(base, (loaded, total) => !cancelled && setProgress(total ? loaded / total : null)),
      loadGameLocations(base),
      // The names are an extra: the game plays without them.
      loadLineNames(base).catch((): LineName[] => []),
      // Range names are only shown in exploration mode.
      loadMountainRanges(base).catch((): MountainRange[] => []),
    ])
      .then(([topology, locations, lineNames, ranges]) => !cancelled && setData({ topology, locations, lineNames, ranges }))
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [attempt]);

  const districts = useMemo(() => (data ? districtPolygons(data.topology) : new Map()), [data]);

  if (failed) {
    return (
      <main className="page loading">
        <p role="alert">{S.loadFailed}</p>
        <button type="button" className="primary" onClick={() => setAttempt(attempt + 1)}>{S.retry}</button>
      </main>
    );
  }
  if (!data) {
    return (
      <main className="page loading">
        <h1>{S.name}</h1>
        <p>{S.loading}</p>
        <progress aria-label={S.loading} {...(progress === null ? {} : { value: progress, max: 1 })} />
      </main>
    );
  }

  const start = () => {
    const questions = selectQuestions(data.locations, settings);
    if (questions.length) setScreen({ name: 'play', questions, game: Date.now() });
  };

  /** Shows the results at once; the percentile is added if and when the API answers. */
  const finish = (answers: Answer[], game: number) => {
    setScreen({ name: 'results', answers, game });
    // A game cut short by a small pool is not the game type its settings name.
    if (answers.length !== settings.count) return;
    void reportScore(gameType(settings.region, settings.count), gameScore(answers.map((a) => a.points))).then((result) => result && setStanding({ ...result, game }));
  };

  switch (screen.name) {
    case 'credits':
      return <Credits onBack={() => setScreen({ name: 'home' })} />;
    case 'explore':
      return <Explore topology={data.topology} locations={data.locations} lineNames={data.lineNames} ranges={data.ranges} districts={districts} onBack={() => setScreen({ name: 'home' })} />;
    case 'play':
      return (
        <Play
          key={screen.game}
          topology={data.topology}
          lineNames={data.lineNames}
          districts={districts}
          questions={screen.questions}
          settings={settings}
          layers={layers}
          onLayersChange={setLayers}
          onFinish={(answers) => finish(answers, screen.game)}
          onQuit={() => setScreen({ name: 'home' })}
        />
      );
    case 'results':
      return <Results topology={data.topology} answers={screen.answers} settings={settings} percentile={standing?.game === screen.game ? percentileOf(standing.games, standing.lower) : null} onPlayAgain={start} onHome={() => setScreen({ name: 'home' })} />;
    default:
      return <Home locations={data.locations} settings={settings} onChange={setSettings} onStart={start} onExplore={() => setScreen({ name: 'explore' })} onCredits={() => setScreen({ name: 'credits' })} />;
  }
}
