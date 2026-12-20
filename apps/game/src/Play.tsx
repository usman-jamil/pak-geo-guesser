import { useCallback, useEffect, useRef, useState } from 'react';
import { REGION_UNITS, type GameLocation, type LineName, type MapTopology } from '@pkgeo/data';
import type { MultiPolygon } from '@pkgeo/geo-core';
import { createPakistanMap, type MapLabel, type MapLayer, type PakistanMap } from '@pkgeo/map';
import { FONT_FAMILY, LINE_NAME_MIN_ZOOM, LINE_NAME_STYLE, MAP_PADDING, PLAYER_LAYERS, type PlayerLayer } from './config';
import { scoreAnswer, type Answer } from './game';
import type { Settings } from './Home';
import { KIND_NAMES, LAYER_NAMES, PROVINCE_NAMES, S } from './strings';
import iconUrl from './assets/icon.svg';

interface Props {
  topology: MapTopology;
  /** River and motorway names: the only names the play screen may show. */
  lineNames: LineName[];
  districts: Map<string, MultiPolygon>;
  questions: GameLocation[];
  settings: Settings;
  layers: Record<PlayerLayer, boolean>;
  onLayersChange(layers: Record<PlayerLayer, boolean>): void;
  onFinish(answers: Answer[]): void;
  onQuit(): void;
}

type Guess = { lon: number; lat: number };

export function Play({ topology, lineNames, districts, questions, settings, layers, onLayersChange, onFinish, onQuit }: Props) {
  const host = useRef<HTMLDivElement>(null);
  const map = useRef<PakistanMap | null>(null);
  const [index, setIndex] = useState(0);
  const [guess, setGuess] = useState<Guess | null>(null);
  const [revealed, setRevealed] = useState<Answer | null>(null);
  const [hintUsed, setHintUsed] = useState(false);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [layersOpen, setLayersOpen] = useState(false);
  const [photoFailed, setPhotoFailed] = useState(false);
  // The tap handler lives as long as the map, so it reads the current phase from a ref.
  const acceptingTaps = useRef(true);
  acceptingTaps.current = revealed === null;

  const question = questions[index]!;
  const isLast = index === questions.length - 1;

  /** The view a question starts from: the chosen region, or the whole country. */
  const showStartView = useCallback(() => {
    if (settings.region) map.current?.focus({ units: REGION_UNITS[settings.region], padding: MAP_PADDING });
    else map.current?.reset();
  }, [settings.region]);

  // The map is created once per game. React only owns the interface around it.
  useEffect(() => {
    if (!host.current) return;
    const hiddenLayers: MapLayer[] = PLAYER_LAYERS.filter((layer) => !layers[layer]);
    const instance = createPakistanMap(host.current, topology, { fontFamily: FONT_FAMILY, hiddenLayers });
    map.current = instance;
    const stop = instance.onTap((point) => {
      // Taps outside the border are ignored.
      if (!acceptingTaps.current || !point.inside) return;
      const next = { lon: point.lon, lat: point.lat };
      setGuess(next);
      instance.setMarks({ guess: next });
    });
    showStartView();
    return () => {
      stop();
      instance.destroy();
      map.current = null;
    };
    // Layer changes are applied by the effect below, without rebuilding the map.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [topology, showStartView]);

  useEffect(() => {
    for (const layer of PLAYER_LAYERS) map.current?.setLayerVisible(layer, layers[layer]);
  }, [layers]);

  // A name is shown only while its own line is: river names go with the rivers, motorway names with the roads.
  const showRivers = layers.rivers;
  const showRoads = layers.roads;
  useEffect(() => {
    const labels: MapLabel[] = lineNames
      .filter((name) => (name.kind === 'river' ? showRivers : showRoads))
      .map((name) => ({
        id: name.id,
        lon: name.lon,
        lat: name.lat,
        text: name.nameUr,
        // Rivers before motorways, and a line's main label before its others.
        priority: (name.kind === 'river' ? 0 : 100) + name.order,
        minZoom: name.order === 0 ? LINE_NAME_MIN_ZOOM[name.kind].main : LINE_NAME_MIN_ZOOM[name.kind].more,
        marker: 'none',
        ...LINE_NAME_STYLE[name.kind],
      }));
    map.current?.setLabels(labels);
  }, [lineNames, showRivers, showRoads, topology]);

  const confirm = () => {
    if (!guess || revealed) return;
    const answer = scoreAnswer(question, guess, hintUsed, districts);
    setRevealed(answer);
    setAnswers((previous) => [...previous, answer]);
    const target = { lon: question.lon, lat: question.lat };
    map.current?.setMarks({ guess, answer: { ...target, radiusKm: question.radiusKm, districtId: question.pcode } });
    map.current?.focus({ points: [guess, target], padding: MAP_PADDING });
  };

  const next = () => {
    if (isLast) {
      onFinish(answers);
      return;
    }
    map.current?.setMarks(null);
    setIndex(index + 1);
    setGuess(null);
    setRevealed(null);
    setHintUsed(false);
    setPhotoFailed(false);
    showStartView();
  };

  const showProvince = question.showProvince || hintUsed;
  // The hint names the province, which a single-region game has already told the player.
  const hintOffered = !settings.region && !question.showProvince && !hintUsed && !revealed;

  return (
    <div className="play">
      <div className="map" ref={host} />

      <img className="brand-corner" src={iconUrl} alt={S.name} width="40" height="40" />

      <section className="question" aria-live="polite">
        <p className="progress">
          <span>{S.questionOf(index + 1, questions.length)}</span>
          <span className="kind">{KIND_NAMES[question.kind] ?? ''}</span>
        </p>
        <div className="question-body">
          {question.image && !photoFailed && (
            <img className="photo" src={`${import.meta.env.BASE_URL}img/${question.image}`} alt={S.photoAlt(question.nameUr)} onError={() => setPhotoFailed(true)} />
          )}
          <div>
            <h1>{question.nameUr}</h1>
            {showProvince && <p className="province">{S.province}: {PROVINCE_NAMES[question.province] ?? ''}</p>}
          </div>
        </div>
        {hintOffered && (
          <button type="button" className="hint" title={S.hintNote} onClick={() => setHintUsed(true)}>{S.hint}</button>
        )}
      </section>

      <div className="tools">
        <button type="button" className="tool" aria-label={S.layers} title={S.layers} aria-expanded={layersOpen} onClick={() => setLayersOpen(!layersOpen)}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3 2 8.5 12 14l10-5.5L12 3Zm-7.2 9L2 13.5 12 19l10-5.5-2.8-1.5L12 16l-7.2-4Z" /></svg>
        </button>
        <button type="button" className="tool" aria-label={S.resetView} title={S.resetView} onClick={() => map.current?.reset()}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9V4h5v2H6v3H4Zm11-5h5v5h-2V6h-3V4ZM4 15h2v3h3v2H4v-5Zm14 3v-3h2v5h-5v-2h3Z" /></svg>
        </button>
        <button type="button" className="tool" aria-label={S.quit} title={S.quit} onClick={onQuit}>
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.4 5 5.6 5.6L17.6 5 19 6.4 13.4 12l5.6 5.6-1.4 1.4-5.6-5.6L6.4 19 5 17.6l5.6-5.6L5 6.4 6.4 5Z" /></svg>
        </button>
        {layersOpen && (
          <fieldset className="layers">
            <legend>{S.layers}</legend>
            {PLAYER_LAYERS.map((layer) => (
              <label key={layer}>
                <input type="checkbox" checked={layers[layer]} onChange={(event) => onLayersChange({ ...layers, [layer]: event.target.checked })} />
                {LAYER_NAMES[layer]}
              </label>
            ))}
          </fieldset>
        )}
      </div>

      <div className="action-bar">
        {revealed ? (
          <>
            <p className={revealed.distanceKm === 0 ? 'outcome exact' : 'outcome'}>{revealed.distanceKm === 0 ? S.exact : S.kmAway(revealed.distanceKm)}</p>
            <button type="button" className="primary big" onClick={next}>{isLast ? S.seeResult : S.next}</button>
          </>
        ) : guess ? (
          <>
            <p className="prompt">{S.movePin}</p>
            <button type="button" className="primary big" onClick={confirm}>{S.confirm}</button>
          </>
        ) : (
          <p className="prompt">{S.tapMap}</p>
        )}
      </div>
    </div>
  );
}
