import { useEffect, useMemo, useState } from 'react';
import type { MapTopology } from '@pkgeo/data';
import { challengeCode, challengeOutcome, dailySquares, gameScore, msUntilNextPakistanDay, streakOn, type GameMode, type Streak } from '@pkgeo/geo-core';
import { dailyDateText } from '@pkgeo/share';
import type { Answer } from './game';
import { renderScoreCard, type ScoreCard } from './scorecard';
import { ShareButtons } from './ShareButtons';
import { Squares } from './Squares';
import { dailyLink, dailyMessage, dailyPreviewUrl, gameLink, previewUrl, resultMessage } from './share';
import { KIND_NAMES, REGION_NAMES, S } from './strings';

interface Props {
  topology: MapTopology;
  mode: GameMode;
  answers: Answer[];
  /** The version of the location list in use; a shared link carries it. */
  dataVersion: string;
  /** Whole percent of recorded games this one beat; null until known, or when too few are recorded. */
  percentile: number | null;
  /** The daily streak as the device has it. */
  streak: Streak;
  onPlayAgain(): void;
  onHome(): void;
}

const OUTCOME = { won: S.outcomeWon, lost: S.outcomeLost, draw: S.outcomeDraw } as const;
const two = (n: number) => String(n).padStart(2, '0');

/** Time to the next daily challenge, refreshed every second. */
function Countdown() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  const seconds = Math.ceil(msUntilNextPakistanDay(now) / 1000);
  return <bdi className="clock" dir="ltr">{`${two(Math.floor(seconds / 3600))}:${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`}</bdi>;
}

export function Results({ topology, mode, answers, dataVersion, percentile, streak, onPlayAgain, onHome }: Props) {
  const points = useMemo(() => answers.map((a) => a.points), [answers]);
  const score = useMemo(() => gameScore(points), [points]);
  const daily = mode.kind === 'daily' && mode.date ? mode.date : null;
  const streakDays = daily ? streakOn(streak, daily).days : 0;

  // What is shared. A standard game always shares the game itself: the link opens
  // the identical questions, with this score to beat. The daily result shares the
  // score and its squares, never a place.
  const sharing = useMemo(() => {
    if (daily) {
      const result = { date: daily, score, squares: dailySquares(points), streak: streakDays };
      const text = dailyMessage(result);
      return { message: `${text}\n${dailyLink}`, text, url: dailyLink, previewUrl: dailyPreviewUrl(result), copy: `${text}\n${dailyLink}`, copyLabel: S.copyResult, copiedLabel: S.copiedResult };
    }
    const code = challengeCode({ version: dataVersion, prompt: mode.prompt, region: mode.region, count: mode.count, seed: mode.seed, score });
    const text = resultMessage({ score, count: mode.count, region: mode.region, prompt: mode.prompt, percentile });
    const url = gameLink(code);
    return { message: `${text} ${url}`, text, url, previewUrl: previewUrl(code), copy: url, copyLabel: S.copyLink, copiedLabel: S.copied };
  }, [daily, score, points, streakDays, dataVersion, mode, percentile]);

  // The percentile arrives after the score; the card is made again when it does.
  const cardSpec: ScoreCard = useMemo(
    () =>
      daily
        ? { score, percentile, caption: S.dailyTitle(dailyDateText(daily)), points }
        : { score, percentile, caption: `${mode.region ? `${REGION_NAMES[mode.region]}، ` : ''}${S.questionsCount(mode.count)}`, attempt: true },
    [daily, score, percentile, points, mode],
  );
  const [card, setCard] = useState<{ blob: Blob; url: string } | null>(null);

  // Render the score card as soon as the results appear, so it is ready before the player taps share.
  useEffect(() => {
    let cancelled = false;
    let url = '';
    void renderScoreCard(topology, cardSpec).then((blob) => {
      if (cancelled || !blob) return;
      url = URL.createObjectURL(blob);
      setCard({ blob, url });
    });
    return () => {
      cancelled = true;
      if (url) URL.revokeObjectURL(url);
    };
  }, [topology, cardSpec]);

  const outcome = mode.challenge ? challengeOutcome(score, mode.challenge.score) : null;

  return (
    <main className="page results">
      <header className="hero small">
        <p className="eyebrow">{daily ? S.dailyTitle(dailyDateText(daily)) : `${S.yourScore}${mode.region ? ` · ${REGION_NAMES[mode.region]}` : ''}`}</p>
        {mode.challenge ? (
          // Opened from a shared link: both scores side by side, and who did better.
          <>
            <div className="versus">
              <p className="score"><strong>{score}</strong><span>{S.compareYou}</span></p>
              <p className="score other"><strong>{mode.challenge.score}</strong><span>{S.compareFriend}</span></p>
            </div>
            <p className="verdict">{OUTCOME[outcome!]}</p>
          </>
        ) : (
          <>
            <p className="score" aria-label={`${S.outOf} ${score}`}>
              <strong>{score}</strong>
              <span>{S.outOf}</span>
            </p>
            {daily ? <Squares points={points} /> : <p className="verdict">{S.verdict(score)}</p>}
          </>
        )}
        {/* Arrives a moment after the score, or not at all when the API is unreachable. */}
        <p className="percentile" aria-live="polite">{percentile === null ? '' : daily ? S.dailyPercentile(percentile) : S.percentile(percentile)}</p>
        {daily && (
          <p className="daily-meta">
            <span>{S.streak(streakDays)}</span>
            {streak.best > streakDays && <span>{S.bestStreak(streak.best)}</span>}
            <span>{S.dailyNext}: <Countdown /></span>
          </p>
        )}
      </header>

      <section className="card share-card">
        <h2>{daily ? S.dailyShareHeading : S.shareHeading}</h2>
        {card && <img className="score-card" src={card.url} alt={S.scoreCardAlt} width={1080} height={1080} />}
        <ShareButtons {...sharing} image={card?.blob ?? null} />
        {card && (
          <a className="link-button" href={card.url} download="safar-e-pakistan.png">{S.saveImage}</a>
        )}
      </section>

      <div className="actions">
        {daily ? <p className="card-note">{S.dailyOnce}</p> : <button type="button" className="primary big" onClick={onPlayAgain}>{S.playAgain}</button>}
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
