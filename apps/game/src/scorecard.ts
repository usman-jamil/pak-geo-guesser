// The score-card image for sharing. This is the one place canvas text is used.
import { geoConicConformal, geoPath, type GeoPermissibleObjects } from 'd3-geo';
import type { MapTopology } from '@pkgeo/data';
import { FONT_FAMILY } from './config';
import { countryOutline } from './geometry';
import type { GameResult } from './share';
import { SHARE as shared } from '@pkgeo/share';

const SIZE = 1080;
/** The percentile pill above the score, in card pixels. */
const PERCENTILE = { y: 300, height: 104, font: 46, padding: 52 };

export async function renderScoreCard(topology: MapTopology, result: GameResult): Promise<Blob | null> {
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
  ctx.fillText(`${shared.outOf} ${shared.scoreWord}`, SIZE / 2, 740);

  const scope = result.region ? `${shared.regions[result.region]}، ` : '';
  ctx.font = `400 42px ${FONT_FAMILY}`;
  ctx.fillText(`${scope}${result.count} سوالات`, SIZE / 2, 850);

  ctx.direction = 'ltr';
  ctx.font = '500 36px system-ui, sans-serif';
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  ctx.fillText(shared.siteUrl.replace(/^https?:\/\//, ''), SIZE / 2, 990);

  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}
