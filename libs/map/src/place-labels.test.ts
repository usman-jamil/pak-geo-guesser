import { describe, expect, it } from 'vitest';
import { tapTargetAt, type TapTarget } from './place-labels';

const lahore: TapTarget<string> = { item: 'lahore', lon: 74.34, lat: 31.55, minZoom: 1, rank: 1 };
const muridke: TapTarget<string> = { item: 'muridke', lon: 74.26, lat: 31.8, minZoom: 6, rank: 4 };
// 1,600 km across 800 px: 2 km per pixel, so the default reach is 68 km.
const wide = { zoom: 1, visibleSpanKm: 1600 };

describe('tapTargetAt', () => {
  it('finds the name under the tap', () => {
    expect(tapTargetAt({ lon: 74.4, lat: 31.6 }, [lahore], wide, 800)).toBe('lahore');
  });

  it('finds nothing far from any name', () => {
    expect(tapTargetAt({ lon: 70, lat: 28 }, [lahore, muridke], wide, 800)).toBeNull();
  });

  it('ignores a name that cannot be on the map yet at this zoom', () => {
    expect(tapTargetAt({ lon: 74.26, lat: 31.8 }, [lahore, muridke], wide, 800)).toBe('lahore');
  });

  it('prefers the better-known place when both are in reach', () => {
    const close = { zoom: 8, visibleSpanKm: 200 };
    // 0.25 km per pixel: reach 8.5 km. A tap between them, nearer Muridke, but only Muridke is in reach.
    expect(tapTargetAt({ lon: 74.26, lat: 31.78 }, [lahore, muridke], close, 800)).toBe('muridke');
    const mid = { zoom: 6, visibleSpanKm: 800 };
    expect(tapTargetAt({ lon: 74.28, lat: 31.72 }, [lahore, muridke], mid, 800)).toBe('lahore');
  });

  it('finds nothing when the map has no size', () => {
    expect(tapTargetAt({ lon: 74.34, lat: 31.55 }, [lahore], wide, 0)).toBeNull();
  });
});
