// Seeds: every game is drawn from one, so the same seed on the same location list
// always gives the same questions in the same order. This file imports nothing, so
// the Node build scripts can load it directly.

/** FNV-1a, 32 bit: turns a text key into an unsigned 32-bit number. */
export function fnv1a(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32: a small seeded generator. Returns numbers in [0, 1), the same on every device. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A fresh seed for a game nobody has played yet. */
export const randomSeed = (random: () => number = Math.random): number => Math.floor(random() * 4294967296) >>> 0;

const SEED_PATTERN = /^(?:0|[1-9a-z][0-9a-z]{0,6})$/;

/** A seed is an unsigned 32-bit integer, written in base 36 in links. */
export const seedToText = (seed: number): string => (seed >>> 0).toString(36);

/** The seed a link carries, or null when the text is not one. */
export function parseSeed(text: string): number | null {
  if (!SEED_PATTERN.test(text)) return null;
  const seed = parseInt(text, 36);
  return seed <= 0xffffffff ? seed : null;
}

/** What the data version is computed from: everything that can change which questions a seed gives. */
export interface Versioned {
  id: string;
  category: string;
  tier: number;
  province: string;
  pairKey?: string;
  /** True when the entry's photo is approved for photo-only games. */
  photoMode?: boolean;
}

export const DATA_VERSION_PATTERN = /^[0-9a-z]{6}$/;

/**
 * A short name for one state of the location list, carried by every challenge
 * link. It changes when an entry is added, removed, moved, re-tiered or approved
 * for photo games; a spelling fix to a name does not change it.
 */
export function dataVersionOf(entries: readonly Versioned[]): string {
  const text = entries.map((e) => [e.id, e.category, e.tier, e.province, e.pairKey ?? '', e.photoMode ? 1 : 0].join('|')).join('\n');
  return fnv1a(text).toString(36).padStart(7, '0').slice(-6);
}
