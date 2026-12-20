import { describe, expect, it } from 'vitest';
import { distanceToCircleKm, distanceToMultiPolygonKm, haversineKm, pointInMultiPolygon, type MultiPolygon } from './distance';

const lahore = { lon: 74.3436, lat: 31.5497 };
const karachi = { lon: 67.0099, lat: 24.8608 };

describe('haversineKm', () => {
  it('measures Lahore to Karachi as about 1,025 km', () => {
    expect(haversineKm(lahore, karachi)).toBeGreaterThan(1015);
    expect(haversineKm(lahore, karachi)).toBeLessThan(1035);
  });
  it('is 0 for the same point', () => expect(haversineKm(lahore, lahore)).toBe(0));
});

describe('distanceToCircleKm', () => {
  it('is 0 anywhere inside the circle', () => {
    expect(distanceToCircleKm({ lon: 74.4, lat: 31.6 }, lahore, 20.3)).toBe(0);
  });
  it('counts a tap 20 km from the centre of a 25 km city as inside', () => {
    // 0.18 degrees of latitude is about 20 km.
    const tap = { lon: lahore.lon, lat: lahore.lat + 0.18 };
    expect(haversineKm(tap, lahore)).toBeGreaterThan(19);
    expect(distanceToCircleKm(tap, lahore, 25)).toBe(0);
  });
  it('measures to the edge outside it', () => {
    const d = distanceToCircleKm(karachi, lahore, 20);
    expect(d).toBeCloseTo(haversineKm(karachi, lahore) - 20, 6);
  });
});

// A one-degree square with a hole in the middle.
const square: MultiPolygon = [
  [
    [[70, 30], [71, 30], [71, 31], [70, 31], [70, 30]],
    [[70.4, 30.4], [70.6, 30.4], [70.6, 30.6], [70.4, 30.6], [70.4, 30.4]],
  ],
];

describe('distanceToMultiPolygonKm', () => {
  it('is 0 inside the area', () => {
    expect(pointInMultiPolygon({ lon: 70.1, lat: 30.1 }, square)).toBe(true);
    expect(distanceToMultiPolygonKm({ lon: 70.1, lat: 30.1 }, square)).toBe(0);
  });
  it('treats a hole as outside and measures to its edge', () => {
    const centre = { lon: 70.5, lat: 30.5 };
    expect(pointInMultiPolygon(centre, square)).toBe(false);
    expect(distanceToMultiPolygonKm(centre, square)).toBeCloseTo(haversineKm(centre, { lon: 70.6, lat: 30.5 }), 0); // the east and west edges are nearer than north and south
  });
  it('measures to the nearest edge from outside', () => {
    const tap = { lon: 70.5, lat: 29 };
    expect(distanceToMultiPolygonKm(tap, square)).toBeCloseTo(haversineKm(tap, { lon: 70.5, lat: 30 }), 0);
  });
  it('measures to a corner when that is nearest', () => {
    const tap = { lon: 72, lat: 32 };
    const d = distanceToMultiPolygonKm(tap, square);
    const exact = haversineKm(tap, { lon: 71, lat: 31 });
    expect(Math.abs(d - exact) / exact).toBeLessThan(0.01);
  });
});
