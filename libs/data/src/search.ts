import type { GameLocation } from './types';

/**
 * Search over the location list, by English or Urdu name.
 *
 * Pure functions: no DOM, no React. The map lab and the game's exploration
 * mode both use this module, so they cannot drift apart. English names are
 * matched here but must never be shown by the game.
 */

/** A query shorter than this finds nothing. */
export const SEARCH_MIN_CHARS = 2;
export const SEARCH_MAX_RESULTS = 8;

/** How a name matched; lower is better and is listed first. */
export const enum MatchRank {
  Exact = 0,
  /** The query starts the name. */
  NameStart = 1,
  /** The query starts a later word of the name. */
  WordStart = 2,
  /** The query is made of the starts of consecutive words: "dg khan". Latin only. */
  Initials = 3,
  /** The query appears somewhere inside the name. */
  Inside = 4,
  /** The query matches once vowels are ignored: "faislabad". Latin only. */
  Skeleton = 5,
}

export interface SearchMatch {
  location: GameLocation;
  rank: MatchRank;
}

interface IndexEntry {
  location: GameLocation;
  order: number;
  latinWords: string[];
  latin: string;
  latinSkeleton: string;
  latinWordSkeletons: string[];
  urduWords: string[];
  urdu: string;
}

export interface SearchIndex {
  entries: IndexEntry[];
}

const CATEGORY_ORDER: Record<string, number> = { city: 0, district: 1, place: 2 };
const DISTRICT_WORD = 'ضلع';

/** Lower-case Latin words with accents removed and doubled letters made single. */
export function latinWords(text: string): string[] {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’`]/g, '')
    .split(/[^a-z0-9]+/)
    .filter(Boolean)
    .map((word) => word.replace(/([a-z])\1+/g, '$1'));
}

/** A word with common spelling swaps levelled and every vowel and h after the first letter removed. */
export function latinSkeleton(word: string): string {
  const levelled = word.replace(/ph/g, 'f').replace(/q/g, 'k').replace(/w/g, 'v').replace(/y/g, 'i');
  return (levelled.slice(0, 1) + levelled.slice(1).replace(/[aeiouh]/g, '')).replace(/([a-z])\1+/g, '$1');
}

/**
 * Urdu words with diacritics and joiners removed and letter variants levelled:
 * the Arabic forms of ی and ک, every form of ہ, and alif with a madda or hamza.
 * The word ضلع is dropped, so a district is found with or without it.
 */
export function urduWords(text: string): string[] {
  return text
    .normalize('NFC')
    .replace(/[\u064b-\u065f\u0670\u06d6-\u06ed\u0640\u200c\u200d]/g, '')
    .replace(/[يىئے]/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/[هھۂةۃ]/g, 'ہ')
    .replace(/[آأإٱ]/g, 'ا')
    .replace(/ؤ/g, 'و')
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06f0))
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660))
    .split(/[^\u0621-\u064a\u0671-\u06d3\u06d50-9]+/)
    .filter((word) => word && word !== DISTRICT_WORD);
}

const hasUrdu = (text: string) => /[\u0600-\u06ff]/.test(text);

export function buildSearchIndex(locations: readonly GameLocation[]): SearchIndex {
  return {
    entries: locations.map((location, order) => {
      const lw = latinWords(location.nameEn ?? '');
      const uw = urduWords(location.nameUr);
      return {
        location,
        order,
        latinWords: lw,
        latin: lw.join(''),
        latinSkeleton: latinSkeleton(lw.join('')),
        latinWordSkeletons: lw.map(latinSkeleton),
        urduWords: uw,
        urdu: uw.join(''),
      };
    }),
  };
}

/** True when `query` is made of a non-empty start of each of some consecutive words, from `from` on. */
function isInitials(query: string, words: readonly string[], from: number): boolean {
  if (query === '') return true;
  if (from >= words.length) return false;
  const word = words[from] ?? '';
  let common = 0;
  while (common < word.length && common < query.length && word[common] === query[common]) common++;
  for (let take = common; take >= 1; take--) {
    if (isInitials(query.slice(take), words, from + 1)) return true;
  }
  return false;
}

/** Rank of a compact query against a name's words, by exact, start, word start and inside. */
function plainRank(query: string, words: readonly string[], whole: string): MatchRank | null {
  if (whole === query) return MatchRank.Exact;
  if (whole.startsWith(query)) return MatchRank.NameStart;
  for (let i = 1; i < words.length; i++) {
    if (words.slice(i).join('').startsWith(query)) return MatchRank.WordStart;
  }
  return null;
}

function latinRank(entry: IndexEntry, query: string, querySkeleton: string): MatchRank | null {
  if (!entry.latin) return null;
  const plain = plainRank(query, entry.latinWords, entry.latin);
  if (plain !== null) return plain;
  for (let i = 0; i < entry.latinWords.length - 1; i++) {
    if (isInitials(query, entry.latinWords, i)) return MatchRank.Initials;
  }
  if (query.length >= 3 && entry.latin.includes(query)) return MatchRank.Inside;
  // Too short a skeleton matches almost anything.
  if (querySkeleton.length >= 3) {
    if (entry.latinSkeleton.startsWith(querySkeleton)) return MatchRank.Skeleton;
    if (entry.latinWordSkeletons.some((s, i) => i > 0 && s.startsWith(querySkeleton))) return MatchRank.Skeleton;
  }
  return null;
}

function urduRank(entry: IndexEntry, query: string): MatchRank | null {
  const plain = plainRank(query, entry.urduWords, entry.urdu);
  if (plain !== null) return plain;
  return entry.urdu.includes(query) ? MatchRank.Inside : null;
}

/**
 * The best matches for what the player typed, best first.
 * Urdu text is matched against Urdu names, anything else against English names.
 */
export function searchLocations(index: SearchIndex, rawQuery: string, limit = SEARCH_MAX_RESULTS): SearchMatch[] {
  const urdu = hasUrdu(rawQuery);
  // Typing ضلع asks for districts only.
  const districtsOnly = urdu && rawQuery.split(/\s+/).includes(DISTRICT_WORD);
  const query = (urdu ? urduWords(rawQuery) : latinWords(rawQuery)).join('');
  if (query.length < SEARCH_MIN_CHARS) return [];
  const skeleton = urdu ? '' : latinSkeleton(query);

  const found: Array<SearchMatch & { order: number }> = [];
  for (const entry of index.entries) {
    if (districtsOnly && entry.location.category !== 'district') continue;
    const rank = urdu ? urduRank(entry, query) : latinRank(entry, query, skeleton);
    if (rank !== null) found.push({ location: entry.location, rank, order: entry.order });
  }
  found.sort(
    (a, b) =>
      a.rank - b.rank ||
      a.location.tier - b.location.tier ||
      (CATEGORY_ORDER[a.location.category] ?? 9) - (CATEGORY_ORDER[b.location.category] ?? 9) ||
      a.order - b.order,
  );
  return found.slice(0, limit).map(({ location, rank }) => ({ location, rank }));
}
