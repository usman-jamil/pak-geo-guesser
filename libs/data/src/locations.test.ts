import { describe, expect, it } from 'vitest';
import file from '../assets/locations/locations.json';
import lineNames from '../assets/map/line-names.json';
import type { GameLocation } from './types';

const locations = file as GameLocation[];

describe('target sizes in the location list', () => {
  it('gives every city a radius of 25 to 40 km', () => {
    const cities = locations.filter((l) => l.category === 'city');
    expect(cities.length).toBeGreaterThan(200);
    expect(cities.filter((c) => !(c.radiusKm !== undefined && c.radiusKm >= 25 && c.radiusKm <= 40)).map((c) => c.id)).toEqual([]);
  });

  it('gives every place a radius of at least 10 km', () => {
    const places = locations.filter((l) => l.category === 'place');
    expect(places.filter((p) => !(p.radiusKm !== undefined && p.radiusKm >= 10)).map((p) => p.id)).toEqual([]);
  });

  it('scores a district by its boundary, not a circle', () => {
    const districts = locations.filter((l) => l.category === 'district');
    expect(districts.filter((d) => d.radiusKm !== undefined || !d.pcode).map((d) => d.id)).toEqual([]);
  });
});

describe('river and motorway names', () => {
  it('are Urdu with Western digits, and motorways read as ایم and a number', () => {
    expect(lineNames.length).toBeGreaterThan(0);
    for (const name of lineNames) {
      expect(name.nameUr).toMatch(/^[\u0600-\u06ff0-9 ]+$/);
      expect(name.nameUr).not.toMatch(/[\u0660-\u0669\u06f0-\u06f9]/);
      if (name.kind === 'motorway') expect(name.nameUr).toMatch(/^ایم [0-9]+$/);
    }
  });

  it('never name a place a question can ask about', () => {
    const asked = new Set(locations.map((l) => l.nameUr));
    expect(lineNames.filter((name) => asked.has(name.nameUr)).map((name) => name.id)).toEqual([]);
  });

  it('have one main label per line', () => {
    const lines = new Set(lineNames.map((name) => name.id.replace(/-\d+$/, '')));
    expect(lineNames.filter((name) => name.order === 0).length).toBe(lines.size);
  });
});
