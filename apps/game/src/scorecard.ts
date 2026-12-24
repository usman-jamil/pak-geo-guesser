// The score-card image for sharing. This is the one place canvas text is used.
import { geoConicConformal, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import type { MapTopology } from '@pkgeo/data';
import { FONT_FAMILY } from './config';
import { countryOutline } from './geometry';
import { DAILY_BANDS, bandOf } from '@pkgeo/geo-core';
import { SHARE as shared } from '@pkgeo/share';

const SIZE = 1080;
/** The percentile pill above the score, in card pixels. */
const PERCENTILE = { y: 300, height: 104, font: 46, padding: 52 };

/** The lines under the score, in card pixels. */
const CAPTION_Y = 846;
const EXTRA_Y = 932;
const SQUARE = { size: 62, gap: 16, radius: 12 };

/** What the card states: the score, and the lines under it. */
export interface ScoreCard {
  score: number;
  /** Whole percent of recorded games with a lower score; absent until enough are recorded. */
  percentile?: number | null;
  /** The line under the score: the region and question count, or the daily challenge and its date. */
  caption: string;
  /** A standard game: the invitation to play the same questions. */
  attempt?: boolean;
  /** The daily challenge: each question's points, drawn as coloured squares. */
  points?: readonly number[];
}

export async function renderScoreCard(topology: MapTopology, result: ScoreCard): Promise<Blob | null> {
  // Canvas text falls back silently, so wait for the font first.
  try {
    await Promise.all([document.fonts.load(`700 80px ${FONT_FAMILY}`, shared.name), document.fonts.load(`400 40px ${FONT_FAMILY}`, shared.tagline)]);
  } catch {
    /* draw with the fallback font */
  }
  const canvas = document.createElement('canvas');
  canvas.width = SIZE;
  canvas.height = SIZE;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const background = ctx.createLinearGradient(0, 0, 0, SIZE);
  background.addColorStop(0, '#17703f');
  background.addColorStop(1, '#0d4a2a');
  ctx.fillStyle = background;
  ctx.fillRect(0, 0, SIZE, SIZE);

  // The outline of the country, faint, behind the score.
  const outline = countryOutline(topology) as unknown as GeoPermissibleObjects;
  const projection = geoConicConformal().parallels([26, 35]).rotate([-70, 0]).center([0, 30]).fitExtent([[110, 250], [SIZE - 110, SIZE - 190]], outline);
  ctx.beginPath();
  geoPath(projection, ctx)(outline);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.10)';
  ctx.fill('evenodd');
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.direction = 'rtl';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#ffffff';
  ctx.font = `700 84px ${FONT_FAMILY}`;
  ctx.fillText(shared.name, SIZE / 2, 150);

  // The percentile, once known: a light pill between the name and the score.
  if (typeof result.percentile === 'number') {
    const label = shared.cardPercentile.replace('{percent}', String(result.percentile));
    ctx.font = `700 ${PERCENTILE.font}px ${FONT_FAMILY}`;
    const width = ctx.measureText(label).width + PERCENTILE.padding * 2;
    ctx.fillStyle = '#eef6e6';
    ctx.beginPath();
    ctx.roundRect((SIZE - width) / 2, PERCENTILE.y - PERCENTILE.height / 2, width, PERCENTILE.height, PERCENTILE.height / 2);
    ctx.fill();
    ctx.fillStyle = '#17703f';
    ctx.fillText(label, SIZE / 2, PERCENTILE.y);
    ctx.fillStyle = '#ffffff';
  }

  ctx.font = `700 300px ${FONT_FAMILY}`;
  ctx.fillText(String(result.score), SIZE / 2, 520);
  ctx.font = `400 52px ${FONT_FAMILY}`;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.fillText(`${shared.outOf} ${shared.scoreWord}`, SIZE / 2, 716);

  ctx.font = `400 42px ${FONT_FAMILY}`;
  ctx.fillText(result.caption, SIZE / 2, CAPTION_Y);

  if (result.points?.length) {
    // One square per question. Question 1 is on the right, as the page reads.
    const { size, gap, radius } = SQUARE;
    const width = result.points.length * size + (result.points.length - 1) * gap;
    result.points.forEach((points, i) => {
      ctx.fillStyle = DAILY_BANDS[bandOf(points)]!.color;
      ctx.beginPath();
      ctx.roundRect((SIZE + width) / 2 - size - i * (size + gap), EXTRA_Y - size / 2, size, size, radius);
      ctx.fill();
    });
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
  } else if (result.attempt) {
    ctx.font = `700 44px ${FONT_FAMILY}`;
    ctx.fillStyle = '#ffe9a8';
    ctx.fillText(shared.cardAttempt, SIZE / 2, EXTRA_Y);
  }

  ctx.direction = 'ltr';
  ctx.font = '500 32px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillText(shared.siteUrl.replace(/^https?:\/\//, ''), SIZE / 2, 1022);

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
