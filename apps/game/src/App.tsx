import { useEffect, useMemo, useState } from 'react';
import { loadGameLocations, loadLineNames, loadMapTopology, loadMountainRanges, type GameLocation, type LineName, type MapTopology, type MountainRange } from '@pkgeo/data';
import { DEFAULT_QUESTION_COUNT, selectQuestions } from '@pkgeo/geo-core';
import { Credits } from './Credits';
import { DEFAULT_LAYERS } from './config';
import type { Answer } from './game';
import { Explore } from './Explore';
import { districtPolygons } from './geometry';
import { Home, type Settings } from './Home';
import { Play } from './Play';
import { Results } from './Results';
import { S } from './strings';

type Screen = { name: 'home' } | { name: 'credits' } | { name: 'explore' } | { name: 'play'; questions: GameLocation[]; game: number } | { name: 'results'; answers: Answer[] };
type Data = { topology: MapTopology; locations: GameLocation[]; lineNames: LineName[]; ranges: MountainRange[] };

export function App() {
  const [data, setData] = useState<Data | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [settings, setSettings] = useState<Settings>({ count: DEFAULT_QUESTION_COUNT, region: null });
  const [layers, setLayers] = useState(DEFAULT_LAYERS);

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
          onFinish={(answers) => setScreen({ name: 'results', answers })}
          onQuit={() => setScreen({ name: 'home' })}
        />
      );
    case 'results':
      return <Results topology={data.topology} answers={screen.answers} settings={settings} onPlayAgain={start} onHome={() => setScreen({ name: 'home' })} />;
    default:
      return <Home locations={data.locations} settings={settings} onChange={setSettings} onStart={start} onExplore={() => setScreen({ name: 'explore' })} onCredits={() => setScreen({ name: 'credits' })} />;
  }
}
