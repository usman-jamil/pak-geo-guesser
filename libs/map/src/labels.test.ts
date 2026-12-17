import { describe, expect, it } from 'vitest';
import { placeLabels, type LabelBox } from './labels';
import { kmPerPixel, maxZoom } from './zoom-limits';

const box = (id: string, priority: number, left: number, top: number): LabelBox => ({ id, priority, left, top, width: 40, height: 20 });
const viewport = { width: 400, height: 300 };

describe('placeLabels', () => {
  it('keeps the more important of two overlapping labels', () => {
    const shown = placeLabels([box('small', 2, 105, 105), box('big', 1, 100, 100)], viewport);
    expect([...shown]).toEqual(['big']);
  });

  it('keeps both labels when they do not overlap', () => {
    const shown = placeLabels([box('a', 1, 0, 0), box('b', 2, 200, 200)], viewport);
    expect(shown.size).toBe(2);
  });

  it('drops labels outside the viewport', () => {
    const shown = placeLabels([box('off', 1, 500, 500), box('on', 2, 10, 10)], viewport);
    expect([...shown]).toEqual(['on']);
  });

  it('lets a less important label take the place of one that is off screen', () => {
    const shown = placeLabels([box('off', 1, -100, -100), box('on', 2, 10, 10)], viewport);
    expect(shown.has('on')).toBe(true);
  });
});

describe('zoom limits', () => {
  it('converts a projection scale to kilometres per pixel', () => {
    expect(kmPerPixel(6371.0088)).toBeCloseTo(1);
  });

  it('stops zooming when the short side shows the minimum span', () => {
    // 400 px short side at 4 km per pixel is 1,600 km; a 50 km limit allows 32x.
    expect(maxZoom(400, 800, 4, 50)).toBeCloseTo(32);
  });

  it('never goes below the minimum zoom', () => {
    expect(maxZoom(10, 10, 1, 50)).toBe(1);
  });
});
