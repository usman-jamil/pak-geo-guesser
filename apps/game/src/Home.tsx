import { useEffect, useState } from 'react';
import type { GameLocation } from '@pkgeo/data';
import { DAILY, REGIONS, availableCounts, gameScore, msUntilNextPakistanDay, pakistanDate, photoCounts, streakOn, type Prompt, type QuestionCount, type Region } from '@pkgeo/geo-core';
import { dailyDateText } from '@pkgeo/share';
import { ShareButtons } from './ShareButtons';
import { Squares } from './Squares';
import { inviteMessage, siteUrl } from './share';
import type { DailyState } from './storage';
import { REGION_NAMES, S } from './strings';
import iconUrl from './assets/icon.svg';

export interface Settings {
  count: QuestionCount;
  region: Region | null;
  /** Named questions, or photo-only ones. */
  prompt: Prompt;
}

interface Props {
  locations: GameLocation[];
  settings: Settings;
  daily: DailyState;
  onChange(settings: Settings): void;
  onStart(settings: Settings): void;
  onDaily(): void;
  onExplore(): void;
  onCredits(): void;
}

const two = (n: number) => String(n).padStart(2, '0');
/** Hours, minutes and seconds, in Western digits. */
const clock = (ms: number) => {
  const seconds = Math.max(0, Math.ceil(ms / 1000));
  return `${two(Math.floor(seconds / 3600))}:${two(Math.floor((seconds % 3600) / 60))}:${two(seconds % 60)}`;
};

/** The current time, refreshed every second: the countdown, and the change of day at midnight in Pakistan. */
function useNow(): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);
  return now;
}

/** The first thing on the home screen: today's challenge before it is played, its result after. */
function DailyCard({ daily, onDaily }: { daily: DailyState; onDaily(): void }) {
  const now = useNow();
  const today = pakistanDate(now);
  const run = daily.run?.date === today ? daily.run : null;
  const streak = streakOn(daily.streak, today);
  const played = run ? run.answers.length : 0;
  const total = run ? run.ids.length : DAILY.count;

  return (
    <section className="card daily-card">
      <div className="daily-head">
        <h2>{S.dailyHeading}</h2>
        <span className="daily-date">{dailyDateText(today)}</span>
      </div>

      {run?.done ? (
        <>
          <p className="daily-done">{S.dailyDone}</p>
          <div className="daily-result">
            <strong>{S.dailyScore(gameScore(run.answers.map((a) => a.points)))}</strong>
            <Squares points={run.answers.map((a) => a.points)} />
          </div>
          <p className="daily-meta">
            <span>{S.streak(streak.days)}</span>
            <span>{S.dailyNext}: <bdi className="clock" dir="ltr">{clock(msUntilNextPakistanDay(now))}</bdi></span>
          </p>
          <button type="button" className="primary" onClick={onDaily}>{S.dailySeeResult}</button>
        </>
      ) : (
        <>
          <p className="card-text">{S.dailyIntro}</p>
          {streak.days > 0 && <p className="daily-meta"><span>{S.streak(streak.days)}</span></p>}
          {streak.ended && <p className="daily-note">{S.streakEnded}</p>}
          <button type="button" className="primary big" onClick={onDaily}>
            {played === 0 ? S.dailyPlay : played >= total ? S.dailySeeResult : S.dailyResume(played + 1, total)}
          </button>
        </>
      )}
    </section>
  );
}

export function Home({ locations, settings, daily, onChange, onStart, onDaily, onExplore, onCredits }: Props) {
  // Photo-only games are offered only once enough photos are approved; until then the switch is absent.
  const photo = photoCounts(locations);
  const prompt: Prompt = photo.length > 0 ? settings.prompt : 'name';
  const region = prompt === 'photo' ? null : settings.region;
  const counts: QuestionCount[] = prompt === 'photo' ? photo : availableCounts(locations, region);
  const count = counts.includes(settings.count) ? settings.count : (counts[counts.length - 1] ?? settings.count);
  const current: Settings = { prompt, region, count };

  const chooseRegion = (next: Region | null) => {
    // Keep the chosen length when the region offers it; otherwise take its longest game.
    const offered = availableCounts(locations, next);
    onChange({ prompt, region: next, count: offered.includes(count) ? count : (offered[offered.length - 1] ?? count) });
  };
  const choosePrompt = (next: Prompt) => {
    const offered: QuestionCount[] = next === 'photo' ? photo : availableCounts(locations, settings.region);
    onChange({ prompt: next, region: next === 'photo' ? null : settings.region, count: offered.includes(count) ? count : (offered[offered.length - 1] ?? count) });
  };
  const chip = (selected: boolean) => (selected ? 'chip selected' : 'chip');

  return (
    <main className="page home">
      <header className="hero compact">
        <img className="brand" src={iconUrl} alt="" width="60" height="60" />
        <h1>{S.name}</h1>
        <p className="tagline">{S.tagline}</p>
      </header>

      <DailyCard daily={daily} onDaily={onDaily} />

      <section className="card">
        <h2>{S.standardHeading}</h2>
        <p className="card-text">{S.howTo}</p>

        {photo.length > 0 && (
          <>
            <h3>{S.promptHeading}</h3>
            <div className="chips">
              <button type="button" className={chip(prompt === 'name')} aria-pressed={prompt === 'name'} onClick={() => choosePrompt('name')}>{S.promptName}</button>
              <button type="button" className={chip(prompt === 'photo')} aria-pressed={prompt === 'photo'} onClick={() => choosePrompt('photo')}>{S.promptPhoto}</button>
            </div>
            {prompt === 'photo' && <p className="card-note">{S.promptPhotoNote}</p>}
          </>
        )}

        <h3>{S.questions}</h3>
        <div className="chips">
          {counts.map((n) => (
            <button key={n} type="button" className={chip(count === n)} aria-pressed={count === n} onClick={() => onChange({ ...current, count: n })}>
              {n}
            </button>
          ))}
        </div>

        {prompt === 'name' && (
          <>
            <h3>{S.region}</h3>
            <div className="chips">
              <button type="button" className={chip(region === null)} aria-pressed={region === null} onClick={() => chooseRegion(null)}>
                {S.allPakistan}
              </button>
              {REGIONS.filter((r) => availableCounts(locations, r).length > 0).map((r) => (
                <button key={r} type="button" className={chip(region === r)} aria-pressed={region === r} onClick={() => chooseRegion(r)}>
                  {REGION_NAMES[r]}
                </button>
              ))}
            </div>
          </>
        )}

        <button type="button" className="primary big" onClick={() => onStart(current)} disabled={!counts.includes(count)}>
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
        <ShareButtons message={`${inviteMessage} ${siteUrl}`} text={inviteMessage} url={siteUrl} previewUrl={siteUrl} />
      </section>

      <footer>
        <button type="button" className="link-button" onClick={onCredits}>{S.credits}</button>
      </footer>
    </main>
  );
}
