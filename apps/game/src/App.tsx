import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { loadGameLocations, loadLineNames, loadMapTopology, loadMountainRanges, type GameLocation, type LineName, type MapTopology, type MountainRange } from '@pkgeo/data';
import {
  DEFAULT_QUESTION_COUNT,
  availableCounts,
  completeDay,
  dailyMode,
  dataVersionOf,
  gameScore,
  pakistanDate,
  parseFragment,
  percentileOf,
  photoCounts,
  randomSeed,
  selectDaily,
  selectGame,
  standardMode,
  type Challenge,
  type GameMode,
  type PhotoCount,
} from '@pkgeo/geo-core';
import { reportScore, type Standing } from './api';
import { ChallengeCard } from './ChallengeCard';
import { Credits } from './Credits';
import { DEFAULT_LAYERS } from './config';
import { restoreAnswers, storeAnswer, type Answer } from './game';
import { Explore } from './Explore';
import { districtPolygons } from './geometry';
import { Home, type Settings } from './Home';
import { Play } from './Play';
import { Results } from './Results';
import { loadDaily, loadSettings, saveDaily, saveSettings, type DailyState } from './storage';
import { S } from './strings';

type Screen =
  | { name: 'home' }
  | { name: 'credits' }
  | { name: 'explore' }
  /** A game opened from a shared link: a short card before it starts. */
  | { name: 'challenge'; challenge: Challenge }
  | { name: 'play'; mode: GameMode; questions: GameLocation[]; reserves: GameLocation[]; resumed: Answer[]; game: number }
  | { name: 'results'; mode: GameMode; answers: Answer[]; game: number };
type Data = { topology: MapTopology; locations: GameLocation[]; lineNames: LineName[]; ranges: MountainRange[] };

const DEFAULT_SETTINGS: Settings = { count: DEFAULT_QUESTION_COUNT, region: null, prompt: 'name' };

export function App() {
  const [data, setData] = useState<Data | null>(null);
  const [progress, setProgress] = useState<number | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [screen, setScreen] = useState<Screen>({ name: 'home' });
  const [settings, setSettings] = useState<Settings>(() => loadSettings() ?? DEFAULT_SETTINGS);
  const [layers, setLayers] = useState(DEFAULT_LAYERS);
  // The daily challenge as this device knows it: streak, past results, today's game.
  const [daily, setDaily] = useState<DailyState>(loadDaily);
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
  const byId = useMemo(() => new Map((data?.locations ?? []).map((l) => [l.id, l])), [data]);
  // The version of the list that was actually loaded: a challenge link is only good for the same one.
  const dataVersion = useMemo(() => (data ? dataVersionOf(data.locations) : ''), [data]);

  /** Storage is the record; the state mirrors it for the screens. */
  const updateDaily = useCallback((change: (state: DailyState) => DailyState) => {
    const next = change(loadDaily());
    saveDaily(next);
    setDaily(next);
  }, []);

  const changeSettings = (next: Settings) => {
    setSettings(next);
    saveSettings(next);
  };

  /** Starts a standard game: a fresh seed, or the one a shared link carries. */
  const startStandard = (spec: Settings, seed: number = randomSeed(), challenge?: { score: number }) => {
    if (!data) return;
    const mode = standardMode({ ...spec, seed, ...(challenge ? { challenge } : {}) });
    const { questions, reserves } = selectGame(data.locations, mode);
    if (questions.length) setScreen({ name: 'play', mode, questions, reserves, resumed: [], game: Date.now() });
  };

  /** Shows the results at once; the percentile is added if and when the API answers. */
  const finish = (mode: GameMode, answers: Answer[], game: number) => {
    setScreen({ name: 'results', mode, answers, game });
    const score = gameScore(answers.map((a) => a.points));
    if (mode.kind === 'daily') {
      // Only the first completion of a day counts, here and at the API.
      const run = loadDaily().run;
      if (!run || run.date !== mode.date || run.done) return;
      updateDaily((state) => ({
        streak: completeDay(state.streak, run.date),
        history: [...state.history.filter((entry) => entry.date !== run.date), { date: run.date, score, points: answers.map((a) => a.points) }],
        run: state.run && { ...state.run, done: true },
      }));
      void reportScore(mode.gameType, score).then((result) => {
        if (!result) return;
        setStanding({ ...result, game });
        const percentile = percentileOf(result.games, result.lower);
        updateDaily((state) => (state.run?.date === run.date ? { ...state, run: { ...state.run, percentile } } : state));
      });
      return;
    }
    // A game cut short by a small pool is not the game type its settings name.
    if (answers.length !== mode.count) return;
    void reportScore(mode.gameType, score).then((result) => result && setStanding({ ...result, game }));
  };

  /** Opens today's challenge: a new game, the next question of one in progress, or its result. */
  const openDaily = () => {
    if (!data) return;
    const today = pakistanDate(Date.now());
    const mode = dailyMode(today);
    const stored = loadDaily().run;
    let run = stored?.date === today ? stored : null;
    let questions = run ? run.ids.map((id) => byId.get(id)) : [];
    let answers = run ? restoreAnswers(run.answers, byId) : [];
    // A saved game whose places are no longer in the list starts again.
    if (!run || answers === null || questions.some((q) => !q)) {
      questions = selectDaily(data.locations, today);
      if (questions.length === 0) return;
      const fresh = { date: today, ids: questions.map((q) => q!.id), answers: [], done: false, percentile: null };
      run = fresh;
      answers = [];
      updateDaily((state) => ({ ...state, run: fresh }));
    }
    const game = Date.now();
    if (answers!.length >= questions.length) finish(mode, answers!, game);
    else setScreen({ name: 'play', mode, questions: questions as GameLocation[], reserves: [], resumed: answers!, game });
  };

  /** A daily answer is saved the moment it is confirmed, so a reload resumes at the next question. */
  const saveAnswer = (mode: GameMode, answer: Answer) => {
    if (mode.kind !== 'daily') return;
    updateDaily((state) => {
      const run = state.run;
      if (!run || run.date !== mode.date || run.done || run.ids[run.answers.length] !== answer.location.id) return state;
      return { ...state, run: { ...run, answers: [...run.answers, storeAnswer(answer)] } };
    });
  };

  // Deep links live in the fragment (#d, #c/...). A route is consumed once and then
  // removed from the address, so a reload does not start it again. Anything else
  // in the fragment is ignored and the home screen stays.
  const routed = useRef({ openDaily });
  routed.current = { openDaily };
  useEffect(() => {
    if (!data) return;
    const consume = () => {
      if (!window.location.hash) return;
      const route = parseFragment(window.location.hash);
      try {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch {
        /* the address keeps its fragment; nothing else changes */
      }
      if (route?.name === 'daily') routed.current.openDaily();
      else if (route?.name === 'challenge') setScreen({ name: 'challenge', challenge: route.challenge });
    };
    consume();
    window.addEventListener('hashchange', consume);
    return () => window.removeEventListener('hashchange', consume);
  }, [data]);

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

  const goHome = () => setScreen({ name: 'home' });
  /** Whether this list can still start the game a set of settings names. */
  const offered = (spec: Settings) =>
    spec.prompt === 'photo' ? spec.region === null && photoCounts(data.locations).includes(spec.count as PhotoCount) : availableCounts(data.locations, spec.region).includes(spec.count);
  const percentile = (game: number) => (standing?.game === game ? percentileOf(standing.games, standing.lower) : null);

  switch (screen.name) {
    case 'credits':
      return <Credits locations={data.locations} onBack={goHome} />;
    case 'explore':
      return <Explore topology={data.topology} locations={data.locations} lineNames={data.lineNames} ranges={data.ranges} districts={districts} onBack={goHome} />;
    case 'challenge': {
      const { challenge } = screen;
      const spec: Settings = { count: challenge.count, region: challenge.region, prompt: challenge.prompt };
      return (
        <ChallengeCard
          challenge={challenge}
          // The identical game can only be rebuilt on the list it was played on.
          sameData={challenge.version === dataVersion && offered(spec)}
          canStartFresh={offered(spec)}
          onStart={() => startStandard(spec, challenge.seed, { score: challenge.score })}
          onStartFresh={() => startStandard(spec)}
          onHome={goHome}
        />
      );
    }
    case 'play':
      return (
        <Play
          key={screen.game}
          topology={data.topology}
          lineNames={data.lineNames}
          districts={districts}
          mode={screen.mode}
          questions={screen.questions}
          reserves={screen.reserves}
          resumed={screen.resumed}
          layers={layers}
          onLayersChange={setLayers}
          onAnswer={(answer) => saveAnswer(screen.mode, answer)}
          onFinish={(answers) => finish(screen.mode, answers, screen.game)}
          onQuit={goHome}
        />
      );
    case 'results': {
      const { mode } = screen;
      const again: Settings = { count: mode.count, region: mode.region, prompt: mode.prompt };
      return (
        <Results
          topology={data.topology}
          mode={mode}
          answers={screen.answers}
          dataVersion={dataVersion}
          percentile={percentile(screen.game) ?? (mode.kind === 'daily' && daily.run && daily.run.date === mode.date ? daily.run.percentile : null)}
          streak={daily.streak}
          onPlayAgain={() => startStandard(offered(again) ? again : DEFAULT_SETTINGS)}
          onHome={goHome}
        />
      );
    }
    default:
      return (
        <Home
          locations={data.locations}
          settings={settings}
          daily={daily}
          onChange={changeSettings}
          onStart={(spec) => startStandard(spec)}
          onDaily={openDaily}
          onExplore={() => setScreen({ name: 'explore' })}
          onCredits={() => setScreen({ name: 'credits' })}
        />
      );
  }
}

