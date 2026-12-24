import { DAILY_BANDS, bandOf } from '@pkgeo/geo-core';
import { S } from './strings';

/**
 * One square per question, coloured by its points. The page reads right to
 * left, so question 1 is the square on the right: the same end it lands on in
 * the shared message.
 */
export function Squares({ points }: { points: readonly number[] }) {
  return (
    <span className="squares" role="img" aria-label={`${S.dailySquaresLabel}: ${points.join('، ')}`}>
      {points.map((p, i) => (
        <span key={i} style={{ background: DAILY_BANDS[bandOf(p)]!.color }} />
      ))}
    </span>
  );
}
