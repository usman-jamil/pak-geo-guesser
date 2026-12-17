import { EARTH_RADIUS_KM } from './config';

/** Kilometres of ground per CSS pixel at zoom 1, for a d3 projection scale (pixels per radian). */
export function kmPerPixel(projectionScale: number): number {
  return EARTH_RADIUS_KM / projectionScale;
}

/**
 * The largest zoom factor allowed: at that zoom the shorter side of the viewport
 * shows exactly `minVisibleSpanKm` of ground. Never below 1, the minimum zoom,
 * at which the whole country fits.
 */
export function maxZoom(viewportWidth: number, viewportHeight: number, kmPerPixelAtZoom1: number, minVisibleSpanKm: number): number {
  const shortSideKm = Math.min(viewportWidth, viewportHeight) * kmPerPixelAtZoom1;
  return Math.max(1, shortSideKm / minVisibleSpanKm);
}
