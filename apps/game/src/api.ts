// Every call the game makes to its own API goes through this module. The API is
// an extra: each call is tried once with a short timeout, and any failure (no
// network, a refusal, a slow or odd answer) comes back as null.
import { API_TIMEOUT_MS, API_URL } from './config';

/** How a finished game stands among the recorded games of its type. */
export interface Standing {
  /** Recorded games of this type, this one included. */
  games: number;
  /** How many of them scored lower. */
  lower: number;
}

const isCount = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;

/**
 * Reports a finished game. Only the game type ("all-10", "punjab-5") and the
 * score are sent: nothing that identifies the player.
 */
export async function reportScore(gameType: string, score: number): Promise<Standing | null> {
  try {
    const response = await fetch(`${API_URL}/api/scores`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ gameType, score }),
      signal: AbortSignal.timeout(API_TIMEOUT_MS),
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    });
    if (!response.ok) return null;
    const body: unknown = await response.json();
    if (typeof body !== 'object' || body === null) return null;
    const { games, lower } = body as Record<string, unknown>;
    return isCount(games) && isCount(lower) ? { games, lower } : null;
  } catch {
    return null;
  }
}
