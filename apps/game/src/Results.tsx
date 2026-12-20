import { useEffect, useMemo, useState } from 'react';
import type { MapTopology } from '@pkgeo/data';
import { gameScore } from '@pkgeo/geo-core';
import type { Answer } from './game';
import type { Settings } from './Home';
import { renderScoreCard } from './scorecard';
import { ShareButtons } from './ShareButtons';
import { resultMessage, resultUrl, type GameResult } from './share';
import { KIND_NAMES, REGION_NAMES, S } from './strings';

interface Props {
  topology: MapTopology;
  answers: Answer[];
  settings: Settings;
  /** Whole percent of recorded games this one beat; null until known, or when too few are recorded. */
  percentile: number | null;
  onPlayAgain(): void;
  onHome(): void;
}

export function Results({ topology, answers, settings, percentile, onPlayAgain, onHome }: Props) {
  const score = useMemo(() => gameScore(answers.map((a) => a.points)), [answers]);
  // The share page exists for the three standard lengths; a short pool can end a game early.
  // The percentile arrives after the score; the card and the message are made again when it does.
  const result: GameResult = useMemo(() => ({ score, count: settings.count, region: settings.region, percentile }), [score, settings, percentile]);
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null);

  // Render the score card as soon as the results appear, so it is ready before the player taps share.
  useEffect(() => {
    let cancelled = false;
    let url = '';
    void renderScoreCard(topology, result).then((blob) => {
      if (cancelled || !blob) return;
      url = URL.createObjectURL(blob);
      setCard({ blob, url });
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [topology, result]);

  return (
    <main className="page results">
      <header className="hero small">
        <p className="eyebrow">{S.yourScore}{settings.region ? ` · ${REGION_NAMES[settings.region]}` : ''}</p>
        <p className="score" aria-label={`${S.outOf} ${score}`}>
          <strong>{score}</strong>
          <span>{S.outOf}</span>
        </p>
        <p className="verdict">{S.verdict(score)}</p>
        {/* Arrives a moment after the score, or not at all when the API is unreachable. */}
        <p className="percentile" aria-live="polite">{percentile === null ? '' : S.percentile(percentile)}</p>
      </header>

      <section className="card share-card">
        <h2>{S.shareHeading}</h2>
        {card && <img className="score-card" src={card.url} alt={S.scoreCardAlt} width={1080} height={1080} />}
        <ShareButtons text={resultMessage(result)} url={resultUrl(result)} image={card?.blob ?? null} />
        {card && (
          <a className="link-button" href={card.url} download="safar-e-pakistan.png">{S.saveImage}</a>
        )}
      </section>

      <div className="actions">
        <button type="button" className="primary big" onClick={onPlayAgain}>{S.playAgain}</button>
        <button type="button" className="secondary" onClick={onHome}>{S.home}</button>
      </div>

      <section className="card">
        <h2>{S.yourAnswers}</h2>
        <ol className="answers">
          {answers.map((answer) => (
            <li key={answer.location.id}>
              <span className="answer-name">
                {answer.location.nameUr}
                <small>{KIND_NAMES[answer.location.kind] ?? ''}{answer.hintUsed ? ` · ${S.withHint}` : ''}</small>
              </span>
              <span className="answer-distance">{answer.distanceKm === 0 ? S.exact : S.kmAway(answer.distanceKm)}</span>
              <span className="answer-points">{S.points(answer.points)}</span>
            </li>
          ))}
        </ol>
      </section>
    </main>
  );
}
