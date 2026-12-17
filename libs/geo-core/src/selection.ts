import { QUESTION_COUNTS, QUOTAS, REGION_POOL_FACTOR, regionOf, type Category, type QuestionCount, type Region, type Tier } from './config';

/** The fields question selection needs from a location. */
export interface Selectable {
  id: string;
  category: Category;
  tier: Tier;
  province: string;
  /** Entries with the same key are never asked in one game (a district and the city it is named after). */
  pairKey?: string;
}

export interface SelectionOptions {
  count: QuestionCount;
  /** Restricts the game to one region; null or absent means all of Pakistan. */
  region?: Region | null;
  /** Returns a number in [0, 1). Defaults to Math.random; tests pass a seeded one. */
  random?: () => number;
}

const CATEGORIES: readonly Category[] = ['city', 'place', 'district'];
const TIERS: readonly Tier[] = [1, 2, 3, 4];

export function poolFor<T extends Selectable>(pool: readonly T[], region?: Region | null): T[] {
  return region ? pool.filter((entry) => regionOf(entry.province) === region) : [...pool];
}

/** The question counts a region can offer: it needs enough entries for a game to vary. */
export function availableCounts(pool: readonly Selectable[], region?: Region | null): QuestionCount[] {
  const size = poolFor(pool, region).length;
  return QUESTION_COUNTS.filter((count) => size >= count * REGION_POOL_FACTOR);
}

function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j]!, items[i]!];
  }
  return items;
}

/** Tiers ordered by how close they are to the wanted one; on a tie the easier tier comes first. */
function tiersNearest(wanted: Tier): Tier[] {
  return [...TIERS].sort((a, b) => Math.abs(a - wanted) - Math.abs(b - wanted) || a - b);
}

/**
 * Category slots for a game. When a category has too few entries (a single-region
 * game), its spare slots go to whichever category has the most entries to spare.
 */
function categorySlots(available: Record<Category, number>, wanted: Record<Category, number>): Record<Category, number> {
  const slots = { ...wanted };
  let spare = 0;
  for (const c of CATEGORIES) {
    if (slots[c] > available[c]) {
      spare += slots[c] - available[c];
      slots[c] = available[c];
    }
  }
  while (spare > 0) {
    const target = CATEGORIES.filter((c) => available[c] > slots[c]).sort((a, b) => available[b] - slots[b] - (available[a] - slots[a]))[0];
    if (!target) break;
    slots[target]++;
    spare--;
  }
  return slots;
}

/**
 * Picks the questions for one game by quota (category, tier and province), so the
 * skew in the data does not decide the game. Returns them easiest first.
 */
export function selectQuestions<T extends Selectable>(all: readonly T[], options: SelectionOptions): T[] {
  const random = options.random ?? Math.random;
  const quota = QUOTAS[options.count];
  const pool = poolFor(all, options.region);
  const provinceCap = options.region ? Infinity : quota.maxPerProvince;

  const available = { city: 0, place: 0, district: 0 };
  for (const entry of pool) available[entry.category]++;
  const perCategory = categorySlots(available, quota.category);

  // Pair each category slot with a tier slot at random.
  const categories = shuffle(CATEGORIES.flatMap((c) => Array<Category>(perCategory[c]).fill(c)), random);
  const tiers = shuffle(TIERS.flatMap((t) => Array<Tier>(quota.tier[t]).fill(t)), random);

  const chosen: T[] = [];
  const usedIds = new Set<string>();
  const usedPairs = new Set<string>();
  const perProvince = new Map<string, number>();

  const free = (entry: T, cap: number) =>
    !usedIds.has(entry.id) && !(entry.pairKey && usedPairs.has(entry.pairKey)) && (perProvince.get(entry.province) ?? 0) < cap;

  /** Weighted pick: a candidate from a province with n candidates has weight 1 / sqrt(n). */
  const pick = (candidates: T[]): T | undefined => {
    if (candidates.length === 0) return undefined;
    const counts = new Map<string, number>();
    for (const c of candidates) counts.set(c.province, (counts.get(c.province) ?? 0) + 1);
    const weights = candidates.map((c) => 1 / Math.sqrt(counts.get(c.province)!));
    let r = random() * weights.reduce((sum, w) => sum + w, 0);
    for (let i = 0; i < candidates.length; i++) {
      r -= weights[i]!;
      if (r < 0) return candidates[i];
    }
    return candidates[candidates.length - 1];
  };

  const find = (category: Category | null, wantedTier: Tier, cap: number): T | undefined => {
    for (const tier of tiersNearest(wantedTier)) {
      const found = pick(pool.filter((e) => (category === null || e.category === category) && e.tier === tier && free(e, cap)));
      if (found) return found;
    }
    return undefined;
  };

  categories.forEach((category, i) => {
    const tier = tiers[i] ?? 2;
    // Relax one rule at a time: first the category, then the province cap.
    const entry = find(category, tier, provinceCap) ?? find(null, tier, provinceCap) ?? find(null, tier, Infinity);
    if (!entry) return;
    chosen.push(entry);
    usedIds.add(entry.id);
    if (entry.pairKey) usedPairs.add(entry.pairKey);
    perProvince.set(entry.province, (perProvince.get(entry.province) ?? 0) + 1);
  });

  // Stable sort: easiest first, so a game warms up.
  return chosen.map((entry, i) => ({ entry, i })).sort((a, b) => a.entry.tier - b.entry.tier || a.i - b.i).map((x) => x.entry);
}
