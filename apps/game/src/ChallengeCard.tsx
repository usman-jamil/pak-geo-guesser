import type { Challenge } from '@pkgeo/geo-core';
import { REGION_NAMES, S } from './strings';
import iconUrl from './assets/icon.svg';

interface Props {
  challenge: Challenge;
  /** False when the link was made on another version of the location list: the same questions cannot be rebuilt. */
  sameData: boolean;
  canStartFresh: boolean;
  onStart(): void;
  onStartFresh(): void;
  onHome(): void;
}

/** What a shared link opens: the friend's score and the game it was made in, before anything starts. */
export function ChallengeCard({ challenge, sameData, canStartFresh, onStart, onStartFresh, onHome }: Props) {
  return (
    <main className="page challenge">
      <header className="hero compact">
        <img className="brand" src={iconUrl} alt="" width="60" height="60" />
        <h1>{S.name}</h1>
      </header>

      <section className="card challenge-card">
        <h2>{S.challengeHeading}</h2>
        {sameData ? (
          <>
            <p className="score" aria-label={S.challengeScore(challenge.score)}>
              <strong>{challenge.score}</strong>
              <span>{S.outOf}</span>
            </p>
            <p className="challenge-line">{S.challengeScore(challenge.score)}</p>
            <ul className="tags">
              <li>{S.questionsCount(challenge.count)}</li>
              <li>{challenge.region ? REGION_NAMES[challenge.region] : S.allPakistan}</li>
              <li>{challenge.prompt === 'photo' ? S.promptPhoto : S.promptName}</li>
            </ul>
            <p className="card-text">{S.challengeAsk}</p>
            <button type="button" className="primary big" onClick={onStart}>{S.challengeStart}</button>
          </>
        ) : (
          <>
            <p className="card-text" role="status">{S.challengeOld}</p>
            {canStartFresh && <button type="button" className="primary big" onClick={onStartFresh}>{S.challengeFresh}</button>}
          </>
        )}
        <button type="button" className="secondary" onClick={onHome}>{S.home}</button>
      </section>
    </main>
  );
}
